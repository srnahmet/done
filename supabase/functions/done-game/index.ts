import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { createState, reduce, toView, RuleError, type Action, type Options, type State } from '../_shared/game.ts';
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const reply = (value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{headers:cors});
  if(req.method!=='POST')return reply({error:'POST gerekli.'},405);
  try {
    const authorization=req.headers.get('Authorization')||'';
    const url=Deno.env.get('SUPABASE_URL')!;
    const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:{user},error:authError}=await admin.auth.getUser(authorization.replace(/^Bearer\s+/i,''));
    if(authError||!user)return reply({error:'Geçerli bir misafir oturumu gerekli.'},401);
    const text=await req.text();if(text.length>12000)return reply({error:'İstek çok büyük.'},413);
    const body=JSON.parse(text);const actor=user.id;
    if(body.op==='create'){
      if(body.name!==null&&typeof body.name!=='string')return reply({error:'İsim gerekli.'},400);
      const options=body.options as Options;
      if(!options)return reply({error:'Masa ayarları gerekli.'},400);
      for(let attempt=0;attempt<4;attempt++){
        const bytes=crypto.getRandomValues(new Uint8Array(6));const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        const code=Array.from(bytes,b=>alphabet[b%alphabet.length]).join('');
        const state=createState(code,actor,body.name,options);
        const {error}=await admin.rpc('done_create',{p_code:code,p_host:actor,p_state:state});
        if(error?.code==='23505')continue;
        if(error)throw new Error(error.message);
        return reply({state:toView(state,actor),revision:0,userId:actor});
      }
      throw new Error('Masa kodu üretilemedi. Tekrar dene.');
    }
    const code=body.code;
    if(typeof code!=='string'||!/^[A-Z0-9]{6}$/.test(code))return reply({error:'Geçersiz masa kodu.'},400);
    // All simultaneous slipper throws are revalidated against the last committed state.
    const maxAttempts = 16;
    for(let attempt=0;attempt<maxAttempts;attempt++){
      const {data:record,error}=await admin.rpc('done_read',{p_code:code});
      if(error)throw new Error('Masa okunamadı.');
      if(!record)return reply({error:'Bu kodla bir masa bulunamadı.'},404);
      const current=record.state as State;
      if(body.op==='state')return reply({state:toView(current,actor),revision:record.revision,userId:actor});
      if(body.op==='act'&&body.action?.type==='photo_heartbeat'){
        if(current.hostId!==actor)return reply({error:'Yetkisiz işlem.'},403);
        const {error:leaseError}=await admin.rpc('done_photo_heartbeat',{p_code:code,p_actor:actor});
        if(leaseError)throw new Error('Oturum yenilenemedi.');
        current.photoLeaseUntil=Date.now()+15000;
        return reply({state:toView(current,actor),revision:record.revision,userId:actor});
      }
      let action:Action;
      if(body.op==='join'){
        if(typeof body.name!=='string')return reply({error:'İsim gerekli.'},400);
        action={type:'join',name:body.name};
      } else if(body.op==='act'){
        action=body.action;
        if(!action||typeof action.type!=='string')return reply({error:'Geçersiz işlem.'},400);
        // Join is only reachable through the explicit entry endpoint.
        if(action.type==='join')return reply({error:'Katılım işlemini kullan.'},400);
        const mergeable=['photo_heartbeat','ready','character','photos','close','slipper'].includes(action.type);
        const stale = Number.isSafeInteger(body.gameVersion)
          ? body.gameVersion !== (current.gameVersion || 0)
          : body.revision !== record.revision;
        if(!mergeable&&stale)return reply({error:'Masa değişti. Güncel ekrandan yeniden dene.'},409);
      } else return reply({error:'Geçersiz işlem.'},400);
      const next=reduce(current,actor,action);
      const {data:committed,error:writeError}=await admin.rpc('done_commit',{p_code:code,p_revision:record.revision,p_state:next});
      if(writeError)throw new Error('Hamle kaydedilemedi.');
      if(committed===null){
        await new Promise(resolve=>setTimeout(resolve,10+Math.random()*25));
        continue;
      }
      // Only a revision notification is broadcast. Each client fetches its own authorized view.
      if(action.type!=='photo_heartbeat'){
        const channel=admin.channel(`done:${code}:events`,{config:{private:true}});
        try{await channel.httpSend('changed',{revision:committed});}
        catch{ /* The committed result is authoritative; clients also reconcile by polling. */ }
        finally{await admin.removeChannel(channel);}
      }
      return reply({state:toView(next,actor),revision:committed,userId:actor});
    }
    return reply({error:'Masa aynı anda güncellendi. Tekrar dene.'},409);
  }catch(e){
    if(e instanceof RuleError)return reply({error:e.message},400);
    if(e instanceof SyntaxError||e instanceof TypeError)return reply({error:'İstek biçimi geçersiz.'},400);
    // Never log requests, state, tokens, names or photo messages.
    return reply({error:'İşlem tamamlanamadı. Bağlantıyı ve backend kurulumunu kontrol et.'},500);
  }
});
