import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, reduce, toView, slipperChampions, SLIPPER_COOLDOWN_MS, SLIPPER_COMBO_MS, type State } from '../supabase/functions/_shared/game';

function game(count = 4, manager = false): State {
  let s = createState('ABC123','host',manager ? null : 'Host',{decks:1,startingCards:7,targetScore:0});
  for(let i=manager?0:1;i<count;i++) s=reduce(s,`p${i}`,{type:'join',name:`P${i}`},0);
  s.players.forEach(p=>{p.ready=true;});
  return reduce(s,'host',{type:'start'},0);
}
function throwAt(s: State, actor: string, targetId: string, now: number) {
  return reduce(s,actor,{type:'slipper',targetId,round:s.round},now);
}
test('first slipper charges in 30 seconds; cooldown is per thrower and survives views',()=>{
  const s=game();assert.throws(()=>throwAt(s,'host','p1',SLIPPER_COOLDOWN_MS-1),/bekle/);
  const hit=throwAt(s,'host','p1',SLIPPER_COOLDOWN_MS);
  assert.equal(hit.slippers.nextAt.host,60_000);assert.equal(toView(hit,'host',31_000).slippers.nextAt.host,60_000);
  assert.throws(()=>throwAt(hit,'host','p2',59_999),/bekle/);
  assert.equal(throwAt(hit,'host','p2',60_000).slippers.thrown.host,2);
  assert.equal(throwAt(hit,'p2','p1',30_000).slippers.thrown.p2,1);
});
test('slippers are out-of-turn entertainment and preserve all UNO mechanics',()=>{
  const s=game();s.turn=1;s.drawnId='some-card';s.vulnerable='p3';
  s.pending={actor:'p2',target:'p1',illegal:true,evidence:[...s.players[2].hand]};
  const n=throwAt(s,'host','p3',30_000);
  for(const key of ['players','deck','discard','turn','direction','activeColor','drawnId','vulnerable','pending','winner','challengeEvidence','gameVersion'] as const) assert.deepEqual(n[key],s[key],key);
  assert.equal(n.eventSeq,s.eventSeq+1);assert.equal(s.slippers.received.p3,undefined);
});
test('invalid targets, managers, outsiders, wrong rounds and non-playing phases are rejected',()=>{
  const s=game();assert.throws(()=>throwAt(s,'host','host',30_000),/oyuncusunu/);
  assert.throws(()=>throwAt(s,'host','missing',30_000),/oyuncusunu/);
  assert.throws(()=>throwAt(s,'outsider','host',30_000),/üye/);
  const managed=game(4,true);assert.throws(()=>throwAt(managed,'host','p1',30_000),/hamle/);
  assert.throws(()=>reduce(s,'host',{type:'slipper',targetId:'p1',round:0},30_000),/önceki/);
  for(const phase of ['lobby','finished','closed'] as const) {const copy=structuredClone(s);copy.phase=phase;assert.throws(()=>throwAt(copy,'host','p1',30_000));}
});
test('10 simultaneous throwers stack on one target without losing hits',()=>{
  let s=game(11);const target='host';
  for(const [i,p] of s.players.filter(p=>p.id!==target).entries()) {
    s=throwAt(s,p.id,target,30_000);
    assert.equal(s.events.at(-1)?.amount,i+1);
  }
  assert.equal(s.slippers.received[target],10);assert.equal(Object.values(s.slippers.thrown).reduce((a,b)=>a+b,0),10);
  assert.deepEqual(slipperChampions(s.players,s.slippers),['host']);
});
test('combos are target-specific and expire after a three-second gap',()=>{
  let s=game(5);s=throwAt(s,'host','p1',30_000);
  s=throwAt(s,'p2','p1',30_000+SLIPPER_COMBO_MS);assert.equal(s.events.at(-1)?.amount,2);
  s=throwAt(s,'p3','p4',33_000);assert.equal(s.events.at(-1)?.amount,1);
  s=throwAt(s,'p4','p1',36_001);assert.equal(s.events.at(-1)?.amount,1);assert.equal(s.slippers.received.p1,3);
});
test('champions are most hit players; ties share the title; no throws means no champion',()=>{
  let s=game();assert.deepEqual(slipperChampions(s.players,s.slippers),[]);
  s=throwAt(s,'host','p1',30_000);s=throwAt(s,'p2','p3',30_000);
  assert.deepEqual(slipperChampions(s.players,s.slippers),['p1','p3']);
  s=throwAt(s,'p3','p1',30_000);assert.deepEqual(slipperChampions(s.players,s.slippers),['p1']);
});
test('slippers preserve the gameplay version; the next UNO action advances it',()=>{
  let s=game();const version=s.gameVersion;s=throwAt(s,'host','p1',30_000);assert.equal(s.gameVersion,version);
  const actor=s.players[s.turn].id;s=reduce(s,actor,s.drawnId==='opening-color'?{type:'play',cardId:'opening-color',color:'red'}:{type:'draw'},30_001);
  assert.equal(s.gameVersion,version+1);
});
test('a new single-hand game resets scores; 500-point sessions retain them until match end',()=>{
  let s=throwAt(game(),'host','p1',30_000);s.phase='finished';
  s=reduce(s,'host',{type:'rematch'},31_000);assert.equal(s.slippers.received.p1,undefined);
  let match=game();match.options.targetScore=500;match=throwAt(match,'host','p1',30_000);match.phase='finished';
  match=reduce(match,'host',{type:'rematch'},31_000);assert.equal(match.slippers.received.p1,1);
  match.players.forEach(p=>{p.ready=true;});match=reduce(match,'host',{type:'start'},40_000);
  assert.equal(match.slippers.nextAt.host,70_000);assert.deepEqual(match.slippers.combos,{});
  match.phase='finished';match.players[0].score=500;match=reduce(match,'host',{type:'rematch'},45_000);
  assert.deepEqual(match.slippers.received,{});assert.equal(match.players[0].score,0);
});
test('older rooms without side-game fields remain readable and accept valid throws',()=>{
  const s=game();delete (s as Partial<State>).slippers;delete (s as Partial<State>).gameVersion;
  const view=toView(s,'host');assert.deepEqual(view.slippers.received,{});assert.equal(view.gameVersion,0);
  const n=throwAt(s,'host','p1',30_000);assert.equal(n.slippers.received.p1,1);
});
