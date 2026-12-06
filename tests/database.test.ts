import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { createState, reduce } from '../supabase/functions/_shared/game';

test('PostgreSQL gateway, channel policies and atomic revisions',async t=>{
  const db=new PGlite();
  const host='10000000-0000-0000-0000-000000000001';
  const player='20000000-0000-0000-0000-000000000002';
  const outsider='30000000-0000-0000-0000-000000000003';
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
      $$;
      create schema realtime;
      create table realtime.messages(id bigint generated always as identity, topic text);
      alter table realtime.messages enable row level security;
      create function realtime.topic() returns text language sql stable as $$
        select current_setting('realtime.topic',true);
      $$;
      grant usage on schema auth,realtime to authenticated;
      grant select,insert on realtime.messages to authenticated;
      grant execute on function auth.uid(),realtime.topic() to authenticated;
    `);
    await db.query('insert into auth.users(id) values ($1),($2),($3)',[host,player,outsider]);
    await db.exec(await readFile(new URL('../supabase/migrations/001_done.sql',import.meta.url),'utf8'));
    const hardening=await readFile(new URL('../supabase/migrations/20261206084415_done_hardening_retention.sql',import.meta.url),'utf8');
    // PGlite has no pg_cron; hosted retention is checked separately.
    await db.exec(hardening.split('-- Retire abandoned')[0]);
    let state=createState('ABC123',host,null,{decks:1,startingCards:7,targetScore:0});
    state=reduce(state,player,{type:'join',name:'Oyuncu'});
    await db.query('select public.done_create($1,$2,$3::jsonb)',['ABC123',host,JSON.stringify(state)]);
    await t.test('authenticated user cannot read raw room or service RPC',async()=>{
      await db.exec('set role authenticated');
      await assert.rejects(db.query('select * from done_private.rooms'),/permission denied/);
      await assert.rejects(db.query("select public.done_read('ABC123')"),/permission denied/);
      await assert.rejects(db.query("select public.done_commit('ABC123',0,'{}')"),/permission denied/);
      await db.exec('reset role');
    });
    await t.test('only host may send photos; participants can request; no client can forge game events',async()=>{
      await db.exec('set role authenticated');
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[player]);
      for(const [topic,write,allowed] of [
        ['done:ABC123:photos',false,true],['done:ABC123:photos',true,false],
        ['done:ABC123:requests',true,true],['done:ABC123:events',true,false],
        ['done:OTHER1:photos',false,false],['done:ABC123:photos:extra',false,false],
      ] as const){
        const result=await db.query<{allowed:boolean}>('select done_private.channel_access($1,$2) as allowed',[topic,write]);
        assert.equal(result.rows[0].allowed,allowed,`${topic} write=${write}`);
      }
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[host]);
      assert.equal((await db.query<{ok:boolean}>("select done_private.channel_access('done:ABC123:photos',true) as ok")).rows[0].ok,true);
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[outsider]);
      assert.equal((await db.query<{ok:boolean}>("select done_private.channel_access('done:ABC123:photos',false) as ok")).rows[0].ok,false);
      await db.exec('reset role');
    });
    await t.test('real RLS policy blocks photo publish by a player',async()=>{
      await db.exec('set role authenticated');
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[player]);
      await db.query("select set_config('realtime.topic','done:ABC123:photos',false)");
      await assert.rejects(db.query("insert into realtime.messages(topic) values('done:ABC123:photos')"),/row-level security/);
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[host]);
      await db.query("insert into realtime.messages(topic) values('done:ABC123:photos')");
      await db.exec('reset role');
    });
    await t.test('same revision can be committed only once',async()=>{
      const first=await db.query<{revision:number}>('select public.done_commit($1,0,$2::jsonb) as revision',['ABC123',JSON.stringify(state)]);
      const second=await db.query<{revision:number|null}>('select public.done_commit($1,0,$2::jsonb) as revision',['ABC123',JSON.stringify(state)]);
      assert.equal(first.rows[0].revision,1);assert.equal(second.rows[0].revision,null);
    });
    await t.test('photo heartbeat does not stale a gameplay revision and rejects other owners',async()=>{
      state=reduce(state,host,{type:'photos',ids:['photo-id'],epoch:'epoch'},1000);
      await db.query('select public.done_commit($1,1,$2::jsonb)',['ABC123',JSON.stringify(state)]);
      await db.query('select public.done_photo_heartbeat($1,$2)',['ABC123',player]);
      const before=await db.query<{state:{photoLeaseUntil:number};revision:number}>("select state,revision from done_private.rooms where code='ABC123'");
      assert.equal(before.rows[0].state.photoLeaseUntil,16000);
      await db.query('select public.done_photo_heartbeat($1,$2)',['ABC123',host]);
      const after=await db.query<{state:{photoLeaseUntil:number};revision:number}>("select state,revision from done_private.rooms where code='ABC123'");
      assert.equal(after.rows[0].revision,before.rows[0].revision);assert.ok(after.rows[0].state.photoLeaseUntil>Date.now());
    });
    await t.test('closing a room revokes channel access',async()=>{
      state=reduce(state,host,{type:'close'});
      await db.query('select public.done_commit($1,2,$2::jsonb)',['ABC123',JSON.stringify(state)]);
      await db.query("select set_config('request.jwt.claim.sub',$1,false)",[host]);
      assert.equal((await db.query<{ok:boolean}>("select done_private.channel_access('done:ABC123:photos',false) as ok")).rows[0].ok,false);
    });
    await t.test('10 concurrent slipper commits merge exactly once without invalidating a pending UNO move',async()=>{
      let game=createState('SHOE11',host,'Host',{decks:1,startingCards:7,targetScore:0});
      for(let i=0;i<10;i++)game=reduce(game,`thrower-${i}`,{type:'join',name:`P${i}`},0);
      game.players.forEach(p=>{p.ready=true;});game=reduce(game,host,{type:'start'},0);
      const gameVersion=game.gameVersion;
      await db.query('select public.done_create($1,$2,$3::jsonb)',['SHOE11',host,JSON.stringify(game)]);
      await Promise.all(Array.from({length:10},async(_,i)=>{
        for(let attempt=0;attempt<16;attempt++){
          const read=await db.query<{data:{state:typeof game;revision:number}}>("select public.done_read('SHOE11') as data");
          const current=read.rows[0].data;
          const next=reduce(current.state,`thrower-${i}`,{type:'slipper',targetId:host,round:1},30_000);
          const write=await db.query<{revision:number|null}>('select public.done_commit($1,$2,$3::jsonb) as revision',['SHOE11',current.revision,JSON.stringify(next)]);
          if(write.rows[0].revision!==null)return;
        }
        assert.fail('Concurrent throw exhausted retries');
      }));
      const end=await db.query<{data:{state:typeof game;revision:number}}>("select public.done_read('SHOE11') as data");
      const result=end.rows[0].data;
      assert.equal(result.revision,10);assert.equal(result.state.gameVersion,gameVersion);
      assert.equal(result.state.slippers.received[host],10);
      assert.equal(result.state.events.filter(e=>e.type==='slipper').length,10);
      assert.equal(result.state.events.at(-1)?.amount,10);
      assert.deepEqual(result.state.players,game.players);assert.equal(result.state.turn,game.turn);
      assert.throws(()=>reduce(result.state,'thrower-0',{type:'slipper',targetId:host,round:1},30_001),/bekle/);
      const actor=result.state.players[result.state.turn].id;
      const action=result.state.drawnId==='opening-color'?{type:'play' as const,cardId:'opening-color',color:'red' as const}:{type:'draw' as const};
      const next=reduce(result.state,actor,action,30_100);
      assert.equal(next.gameVersion,gameVersion+1);
      assert.equal((await db.query<{revision:number|null}>('select public.done_commit($1,$2,$3::jsonb) as revision',['SHOE11',result.revision,JSON.stringify(next)])).rows[0].revision,11);
      assert.equal((await db.query<{revision:number|null}>('select public.done_commit($1,$2,$3::jsonb) as revision',['SHOE11',result.revision,JSON.stringify(next)])).rows[0].revision,null);
    });
  } finally { await db.close(); }
});
