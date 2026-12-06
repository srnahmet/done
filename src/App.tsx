import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Armchair, Check, CheckCircle2, ChevronRight, Copy, Crown, Expand, Gamepad2, HelpCircle, ImagePlus, Layers3, Monitor, Play, Plus, RotateCcw, ScanLine, ShieldCheck, Smartphone, Sparkles, Swords, Trash2, Users, Volume2, VolumeX, X, Zap } from 'lucide-react';
import QRCode from 'qrcode';
import Card, { cardLabel } from './components/Card';
import Scene, { Portrait } from './components/Scene';
import TableView from './components/TableView';
import { SlipperEffects, SlipperIcon, SlipperPanel, SlipperResults, useSlipperEffects } from './components/SlipperGame';
import { botAction, COLORS, createState, reduce, toView, type Action, type Card as CardType, type Color, type GameEvent, type Options, type State, type View } from '../supabase/functions/_shared/game';
import { online, supabase, type Reply } from './lib/client';
import { preparePhoto } from './lib/photos';
import { playSound } from './lib/sound';
import { usePhotos } from './hooks/usePhotos';
import { createRefreshQueue } from './lib/refreshQueue';
import { activeRoom, rememberRoom } from './lib/activeRoom';

const colorNames: Record<Color, string> = { red:'Kırmızı', blue:'Mavi', yellow:'Sarı', green:'Yeşil' };
type Dialog = 'setup' | 'rules' | 'photos' | 'leave' | null;
const eventText = (e: GameEvent, players: View['players']) => {
  const name = (id?: string) => players.find(p => p.id === id)?.name || 'Oyuncu';
  if (e.type === 'play') return `${name(e.actor)} ${cardLabel(e.card!.value)} oynadı.`;
  if (e.type === 'draw') return `${name(e.actor)} kart çekti.`;
  if (e.type === 'uno') return `${name(e.actor)}: UNO!`;
  if (e.type === 'win') return `${name(e.actor)} eli bitirdi! +${e.amount} puan`;
  if (e.type === 'start') return 'Yeni el başladı. Kartlar konuşsun!';
  if (e.type === 'slipper') return `${name(e.actor)}, ${name(e.target)} kişisine terlik attı! ×${e.amount || 1}`;
  if (e.type === 'color') return `${name(e.actor)} ${colorNames[e.color!]} seçti.`;
  if (e.type === 'catch') return `${name(e.target)} yakalandı! +2 kart.`;
  if (e.type === 'challenge-won') return `${name(e.actor)} itirazı kazandı. ${name(e.target)} +4 çekti.`;
  if (e.type === 'challenge-lost') return `${name(e.target)} itirazı kaybetti. +6 kart.`;
  return `${name(e.target)} +${e.amount} kart çekti.`;
};

function Modal({ title, eyebrow, children, close, wide = false }: { title:string; eyebrow?:string; children:React.ReactNode; close:()=>void; wide?:boolean }) {
  const ref = useRef<HTMLDivElement>(null); const onClose = useRef(close); onClose.current = close;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose.current();
      if (e.key !== 'Tab') return;
      const nodes = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select, a[href], [tabindex="0"]')];
      const first = nodes[0]; const last = nodes.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown',handler); ref.current?.focus();
    return () => { document.removeEventListener('keydown',handler); previous?.focus(); };
  }, []);
  return <motion.div className="modal-backdrop" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={close}>
    <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`modal ${wide ? 'wide' : ''}`} initial={{y:24,scale:.97}} animate={{y:0,scale:1}} onClick={e=>e.stopPropagation()}>
      <div className="modal-top"><div><span className="eyebrow">{eyebrow || 'DONE! RETRO ARENA'}</span><h2>{title}</h2></div><button className="icon-button" onClick={close} aria-label="Pencereyi kapat"><X/></button></div>{children}
    </motion.div>
  </motion.div>;
}

export default function App() {
  const [view, setView] = useState<View | null>(null);
  const [local, setLocal] = useState(false); const localRef = useRef<State | null>(null);
  const [userId, setUserId] = useState<string>(() => crypto.randomUUID()); const userRef = useRef(userId); userRef.current = userId;
  const viewRef = useRef(view); viewRef.current = view; const localMode = useRef(local); localMode.current = local;
  const revision = useRef(0); const applied = useRef(-1); const [busy, setBusy] = useState(false);
  const [name, setName] = useState(''); const [code, setCode] = useState(() => new URLSearchParams(location.search).get('oda')?.toUpperCase() || '');
  const [mode, setMode] = useState<'player' | 'manager'>('player');
  const [tableMode, setTableMode] = useState(false);
  const [slipperAim, setSlipperAim] = useState(false);
  const [options, setOptions] = useState<Options>({decks:1,startingCards:7,targetScore:0}); const [botCount,setBotCount] = useState(3);
  const [dialog,setDialog] = useState<Dialog>(null); const [toast,setToast] = useState(''); const [sound,setSound] = useState(false);
  const [scene,setScene] = useState<GameEvent | null>(null); const [wild,setWild] = useState<CardType | null>(null); const [announceUno,setAnnounceUno] = useState(false);
  const [qr,setQr] = useState(''); const [copy,setCopy] = useState(false); const [photoBusy,setPhotoBusy] = useState(false);
  const lastEvent = useRef(0); const soundRef = useRef(sound); soundRef.current = sound;
  const notify = useCallback((message:string) => setToast(message), []);
  const applyReply = useCallback((reply:Reply) => {
    if (reply.revision < applied.current) return;
    applied.current = reply.revision; revision.current = reply.revision;
    rememberRoom(reply.state.phase === 'closed' ? null : reply.state.code);
    setUserId(reply.userId); setView(reply.state);
  }, []);
  useEffect(() => {
    const stored = activeRoom();
    const invitation = new URLSearchParams(location.search).get('oda')?.toUpperCase();
    if (!stored || (invitation && invitation !== stored)) return;
    let disposed = false;
    setBusy(true);
    void online({ op: 'state', code: stored }).then(reply => {
      if (disposed) return;
      lastEvent.current = reply.state.eventSeq;
      applyReply(reply);
    }).catch(() => {
      if (!disposed) { rememberRoom(null); notify('Önceki masaya dönülemedi. Masa koduyla yeniden katılabilirsin.'); }
    }).finally(() => { if (!disposed) setBusy(false); });
    return () => { disposed = true; };
  }, [applyReply, notify]);
  const dispatch = useCallback(async (action:Action) => {
    if (localMode.current) {
      if (!localRef.current) return;
      localRef.current = reduce(localRef.current, userRef.current, action);
      setView(toView(localRef.current,userRef.current)); return;
    }
    const current = viewRef.current; if (!current) return;
    try { applyReply(await online({op:'act',code:current.code,action,revision:revision.current,gameVersion:current.gameVersion})); }
    catch (e) {
      try { applyReply(await online({op:'state',code:current.code})); } catch { /* report original action failure */ }
      throw e;
    }
  },[applyReply]);
  const act = useCallback(async (action:Action) => {
    setBusy(true);
    try { await dispatch(action); playSound('click',soundRef.current); }
    catch (e) { notify((e as Error).message); }
    finally { setBusy(false); }
  },[dispatch,notify]);
  const {photos,replace:replacePhotos,clear:clearPhotos} = usePhotos(view,userId,local,dispatch);
  const {screenRef,impacts} = useSlipperEffects(view,userId,sound);
  const isHost = view?.hostId === userId;
  const me = view?.me; const myTurn = view?.phase === 'playing' && view.players[view.turn]?.id === userId;
  const invite = view ? `${location.origin}${location.pathname}?oda=${view.code}` : '';
  const throwSlipper = (targetId:string) => {
    if (!view || busy || view.phase !== 'playing') return;
    setSlipperAim(false); void act({type:'slipper',targetId,round:view.round});
  };
  useEffect(()=>{setSlipperAim(false);},[view?.code,view?.round,view?.phase]);

  useEffect(() => { if (!toast) return; const t = setTimeout(()=>setToast(''),5500); return ()=>clearTimeout(t); },[toast]);
  useEffect(() => {
    if (!view || local || !supabase) return;
    let disposed = false;
    const queue = createRefreshQueue(async () => { try { const reply = await online({op:'state',code:view.code}); if (!disposed) applyReply(reply); } catch { if (!disposed) notify('Bağlantı bekleniyor. Oyunun sunucudaki durumu korunuyor.'); } });
    const refresh = queue.refresh;
    const c = supabase.channel(`done:${view.code}:events`,{config:{private:true}}).on('broadcast',{event:'changed'},()=>void refresh()).subscribe(s=>{ if(s==='SUBSCRIBED') void refresh(); });
    const t = setInterval(()=>void refresh(),8000);
    const visible=()=>{if(document.visibilityState==='visible') void refresh();}; document.addEventListener('visibilitychange',visible);
    return ()=>{disposed=true;queue.dispose();clearInterval(t);document.removeEventListener('visibilitychange',visible);void supabase!.removeChannel(c);};
  },[view?.code,local,applyReply,notify]);
  useEffect(() => {
    if (!view || !local || view.phase!=='playing') return;
    const state = localRef.current!; const current = state.players[state.turn]; if (!current.bot) return;
    const t = setTimeout(()=>{
      try { const s = localRef.current!; localRef.current = reduce(s,s.players[s.turn].id,botAction(s)); setView(toView(localRef.current,userRef.current)); }
      catch (e) { notify((e as Error).message); }
    },scene ? 1900 : 1150);
    return ()=>clearTimeout(t);
  },[view,local,scene,notify]);
  useEffect(() => {
    if (!local || !view?.code) return;
    const timer = setInterval(() => {
      let state = localRef.current;
      if (!state || state.phase !== 'playing') return;
      let changed = false; const now = Date.now();
      for (const bot of state.players.filter(p => p.bot)) {
        if ((state.slippers.nextAt[bot.id] || 0) > now) continue;
        const targets = state.players.filter(p => p.id !== bot.id);
        const target = targets[Math.floor(Math.random() * targets.length)];
        if (!target) continue;
        state = reduce(state,bot.id,{type:'slipper',targetId:target.id,round:state.round},now); changed = true;
      }
      if (changed) { localRef.current=state;setView(toView(state,userRef.current)); }
    }, 1000);
    return () => clearInterval(timer);
  },[local,view?.code]);
  useEffect(()=>{
    if (!view) { lastEvent.current=0; return; }
    const fresh = view.events.filter(e=>e.id>lastEvent.current); lastEvent.current = view.eventSeq;
    const effect = [...fresh].reverse().find(e=>e.type==='win' || e.type.startsWith('challenge') || (e.type==='play' && typeof e.card?.value !== 'number' && e.card?.value!=='wild'));
    if(effect) { setScene(effect);playSound(effect.type==='win'?'win':'impact',soundRef.current); }
    else if(fresh.some(e=>e.type==='play')) playSound('card',soundRef.current);
  },[view?.eventSeq]);
  useEffect(()=>{if(!scene||scene.id<0)return;const t=setTimeout(()=>setScene(null),scene.type==='win'?2800:1650);return()=>clearTimeout(t);},[scene]);
  useEffect(()=>{if(view && !local) void QRCode.toDataURL(invite,{width:200,margin:1,color:{dark:'#19152eff',light:'#ffffffff'}}).then(setQr);},[invite,local]);
  useEffect(()=>{setAnnounceUno(false);setWild(null);},[view?.turn,view?.round]);
  const beginDemo = () => {
    if(mode==='player' && !name.trim()) { notify('Oyundaki adını yaz.'); return; }
    const id = userRef.current; let state = createState('PROVA',id,mode==='player'?name.trim():null,options);
    const names = ['Mika','Eren','Yuki','Deniz','Ada','Kaan','Luna','Arda','Ece','Rin'];
    for(let i=0;i<botCount;i++){state=reduce(state,`bot-${i}`,{type:'join',name:names[i]});const bot=state.players.at(-1)!;bot.ready=true;bot.bot=true;}
    localRef.current=state;localMode.current=true;setLocal(true);setView(toView(state,id));setDialog(null);lastEvent.current=state.eventSeq;
  };
  const createRoom = async () => {
    if(mode==='player' && !name.trim()){notify('Oyundaki adını yaz.');return;}
    setBusy(true);try { const reply=await online({op:'create',name:mode==='player'?name.trim():null,options});applied.current=-1;applyReply(reply);setLocal(false);setDialog(null); }
    catch(e){notify((e as Error).message);}finally{setBusy(false);}
  };
  const joinRoom = async (e:React.FormEvent) => {
    e.preventDefault();if(!name.trim()){notify('Oyundaki adını yaz.');return;} if(!/^[A-Z0-9]{6}$/.test(code)){notify('6 karakterli masa kodunu yaz.');return;}
    setBusy(true);try{const reply=await online({op:'join',code,name:name.trim()});applied.current=-1;applyReply(reply);lastEvent.current=reply.state.eventSeq;setLocal(false);}
    catch(e){notify((e as Error).message);}finally{setBusy(false);}
  };
  const leave = () => { rememberRoom(null);clearPhotos();setView(null);localRef.current=null;setLocal(false);setDialog(null);setScene(null);applied.current=-1;history.replaceState(null,'',location.pathname); };
  const upload = async (files:FileList|null) => {
    if(!files?.length)return;setPhotoBusy(true);
    try {if(photos.length+files.length>22)throw new Error('En fazla 22 fotoğraf ekleyebilirsin.');const next=[];for(const file of Array.from(files))next.push(await preparePhoto(file));await replacePhotos([...photos,...next]);}
    catch(e){notify((e as Error).message);}finally{setPhotoBusy(false);}
  };
  const play = (card:CardType) => {
    if(card.color==='wild')setWild(card);else void act({type:'play',cardId:card.id,uno:announceUno});
  };
  const copyLink=async()=>{try{await navigator.clipboard.writeText(invite);setCopy(true);setTimeout(()=>setCopy(false),2000);}catch{notify(`Davet bağlantısı: ${invite}`);}};
  const demoVs = () => {const players=view?.players||[{id:'a',name:name||'Sen'},{id:'b',name:'Eren'}];setScene({id:-1,type:'play',actor:players[0]?.id,target:players[1]?.id,card:{id:'demo',color:'wild',value:'draw4'}});};

  const pendingBanner = view && view.pending&&<div className="pending-banner"><span><Swords size={18}/>{view.players.find(p=>p.id===view.pending?.actor)?.name} +4 oynadı.</span>{view.pending.target===userId?<div><button className="button compact primary" disabled={busy} onClick={()=>void act({type:'resolve4',challenge:false})}>4 kartı çek</button><button className="button compact outline" disabled={busy} onClick={()=>void act({type:'resolve4',challenge:true})}>İtiraz et</button></div>:<small>Hedef oyuncunun kararı bekleniyor.</small>}</div>;
  const arena = view && <section className="arena"><div className="arena-grid"/><span className="arena-watermark">DONE!</span><div className="arena-topline"><span>EL {view.round.toString().padStart(2,'0')}</span><span>{view.direction===1?'SAAT YÖNÜNDE':'TERS YÖNDE'} <RotateCcw size={13}/></span></div><div className="turn-banner"><Zap size={15}/>{view.phase==='finished'?`${view.players.find(p=>p.id===view.winner)?.name} kazandı!`:myTurn?'SIRA SENDE. SAHNE SENİN.':`${view.players[view.turn]?.name.toLocaleUpperCase('tr')} OYNUYOR`}</div><div className="table-cards"><button className="draw-pile" disabled={!myTurn||busy||view.drawn||!!view.pending||view.phase!=='playing'} onClick={()=>void act({type:'draw'})} aria-label="Desteden bir kart çek"><span className="deck-under"/><Card back/><span className="pile-label">KART ÇEK <small>{view.deckCount} kart</small></span></button><div className="discard-pile"><AnimatePresence mode="popLayout"><motion.div key={view.topCard?.id} initial={{y:-70,rotate:15,scale:1.1}} animate={{y:0,rotate:-7,scale:1}} transition={{type:'spring',damping:17}}>{view.topCard&&<Card card={view.topCard}/>}</motion.div></AnimatePresence><span className={`active-color ${view.activeColor}`}>{colorNames[view.activeColor]}</span></div></div>{view.phase==='finished'&&<div className="round-result"><strong>{view.options.targetScore&&view.players.some(p=>p.score>=500)?'500 PUAN! MAÇ TAMAMLANDI.':'SPRINT TAMAMLANDI.'}</strong>{isHost&&<button className="button primary compact" onClick={()=>void act({type:'rematch'})}><RotateCcw size={16}/> Rövanş</button>}</div>}{view.pending&&!tableMode&&<div className="pending-banner"><span><Swords size={18}/>{view.players.find(p=>p.id===view.pending?.actor)?.name} +4 oynadı.</span>{view.pending.target===userId?<div><button className="button compact primary" disabled={busy} onClick={()=>void act({type:'resolve4',challenge:false})}>4 kartı çek</button><button className="button compact outline" disabled={busy} onClick={()=>void act({type:'resolve4',challenge:true})}>İtiraz et</button></div>:<small>Hedef oyuncunun kararı bekleniyor.</small>}</div>}</section>;

  return <div ref={screenRef} className={`app ${view ? 'in-room' : ''}`}>
    <header className={`topbar ${!view ? 'home-topbar' : ''}`}><a href={location.pathname} className="brand" onClick={e=>{e.preventDefault();if(view)setDialog('leave');}} aria-label="DONE! ana sayfa"><span className="brand-symbol">D!</span><span className="brand-name">DONE!<small>RETRO ARENA</small></span></a>
      {!view && <strong className="production-credit">GISM <span role="img" aria-label="el sıkışma">🤝</span> SPTLS <span className="production-suffix">ortak yapımı</span></strong>}
      <div className="topbar-right"><span className="club-label">SAME TEAM. NEW RIVALRY.</span><button className="text-button" aria-label="Nasıl oynanır?" onClick={()=>setDialog('rules')}><HelpCircle size={18}/><span>Nasıl oynanır?</span></button><button className="icon-button" onClick={()=>{setSound(!sound);playSound('click',!sound);}} aria-label={sound?'Sesi kapat':'Sesi aç'} aria-pressed={sound}>{sound?<Volume2 size={20}/>:<VolumeX size={20}/>}</button>{view&&<button className="icon-button fullscreen" aria-label="Tam ekran" onClick={()=>{void (document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>notify('Bu tarayıcıda tam ekran kullanılamıyor.'));}}><Expand size={19}/></button>}</div>
    </header>

    {!view ? <main className="home">
      <section className="hero">
        <div className="hero-copy"><div className="edition"><span/> EKİBİN YENİ RETRO RİTÜELİ <Sparkles size={14}/></div><h1>SPRINT BİTTİ.<br/>ŞİMDİ <span>OYUN<br className="desktop-br"/> BAŞLASIN<i>!</i></span></h1><p>Backlog’u bir kenara bırak.<br/>Ekibini topla, kartlarını konuştur.</p><div className="hero-actions"><button className="button primary" onClick={()=>setDialog('setup')}><Plus size={21}/> Masayı kur <span className="button-mini">LET'S PLAY</span></button><button className="button ghost" onClick={()=>{if(!name)setName('Sen');setDialog('setup');}}><Gamepad2 size={20}/> Botlarla prova</button></div><div className="hero-facts"><span><Users size={16}/> 2–11 oyuncu</span><span><Smartphone size={16}/> Telefondan katıl</span><span><ShieldCheck size={16}/> Hesap gerekmez</span></div></div>
        <div className="hero-art" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="art-speed"/><span className="art-spark spark-one">✦</span><span className="art-spark spark-two">✧</span><span className="art-spark spark-three">✦</span><div className="comic-label">BİRAZ REKABET<br/><b>EKİBE İYİ GELİR.</b></div><motion.div className="hero-card card-one" animate={{y:[0,-13,0],rotate:[-22,-25,-22]}} transition={{duration:5,repeat:Infinity}}><Card card={{id:'h1',color:'blue',value:7}}/></motion.div><motion.div className="hero-card card-two" animate={{y:[0,12,0],rotate:[18,21,18]}} transition={{duration:5.8,repeat:Infinity}}><Card card={{id:'h2',color:'red',value:4}}/></motion.div><motion.div className="hero-card card-three" animate={{y:[0,-10,0],rotate:[-6,-3,-6]}} transition={{duration:4.8,repeat:Infinity}}><Card card={{id:'h3',color:'yellow',value:'draw2'}}/></motion.div><div className="pow-sticker"><span>ARKADAŞLIK</span><b>+4</b><span>BURAYA KADAR!</span></div><div className="floating-tag"><Swords size={17}/> BİR SONRAKİ HAMLE SENİN.</div></div>
      </section>
      <section className="join-strip"><div className="join-intro"><span className="join-icon"><ScanLine/></span><div><h2>Ekip çoktan toplandı mı?</h2><p>Kodunu gir, masadaki yerini al.</p></div></div><form onSubmit={joinRoom} className="join-form"><label className="sr-only" htmlFor="join-name">Oyundaki adın</label><input id="join-name" maxLength={24} placeholder="Oyundaki adın" value={name} onChange={e=>setName(e.target.value)}/><label className="sr-only" htmlFor="join-code">Masa kodu</label><input id="join-code" className="code-input" placeholder="MASA KODU" maxLength={6} value={code} onChange={e=>setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''))}/><button className="button dark" disabled={busy} type="submit">Masaya katıl <ChevronRight size={19}/></button></form></section>
      <section className="feature-row"><div><span className="feature-icon violet"><ImagePlus/></span><div><h3>Ekibin, senin karakterlerin.</h3><p>Fotoğrafını seç. Arenaya isminle çık.</p></div></div><div><span className="feature-icon pink"><Zap/></span><div><h3>Küçük hamle. Epik karşılaşma.</h3><p>O +4 kartı artık kişisel bir mesele.</p></div></div><div><span className="feature-icon green"><Monitor/></span><div><h3>Bir ekran, bütün ekip.</h3><p>Masayı yansıt. Telefonundan oyna.</p></div></div></section>
      <footer className="home-footer"><span>İYİ EKİPLER BİRLİKTE OYNAR.</span><span>KLASİK KURALLAR. EKİBE ÖZEL ENERJİ. <span className="tiny-star">✦</span></span></footer>
    </main> : <main className={`room-shell ${tableMode ? "table-mode" : ""}`}>
      <div className="room-heading"><div><span className="eyebrow">{local?'BOTLARLA PROVA · YALNIZCA BU CİHAZDA':`MASA ${view.code} · ${view.me?'OYUNCU EKRANI':'ORTAK EKRAN'}`}</span><h1>{view.phase==='lobby'?'Ekip toplansın.':view.phase==='closed'?'Masa kapatıldı.':view.phase==='finished'?'Bu el tamam!':'Kartlar konuşsun.'} <span>✦</span></h1></div><div className="room-tools"><div className="view-switch" role="group" aria-label="Oyun görünümü"><button aria-pressed={!tableMode} onClick={()=>setTableMode(false)}><Layers3 size={16}/> Klasik</button><button aria-pressed={tableMode} onClick={()=>setTableMode(true)}><Armchair size={16}/> Masa görünümü</button></div><span className="pill"><Users size={15}/>{view.players.length}/11</span><button className="text-button" onClick={()=>setDialog('leave')}><X size={17}/> Ayrıl</button></div></div>
      {view.phase==='closed' ? <div className="empty-state"><h2>Bir sonraki retroda görüşürüz.</h2><button className="button primary" onClick={leave}>Ana sayfaya dön</button></div> : <div className="room-layout">
        <div className="main-table">
          {!tableMode && <div className="player-rail">{view.players.map((p,i)=><div key={p.id} data-player-id={p.id} className={`player-badge ${view.phase==='playing' && view.turn===i?'active':''} ${p.id===userId?'self':''}`}>{slipperAim && !busy && p.id!==userId && <button className="slipper-target-button" onClick={()=>throwSlipper(p.id)} aria-label={`${p.name} kişisine terlik at`}/>}{(view.slippers.received[p.id]||0)>0 && <span className="slipper-received-badge" aria-label={`${view.slippers.received[p.id]} terlik yedi`}><SlipperIcon/>{view.slippers.received[p.id]}</span>}<Portrait name={p.name} photo={photos.find(photo=>photo.id===p.characterId)?.data} tone={i}/><div><strong>{p.name}{p.id===userId&&<small> SEN</small>}</strong><span>{view.phase==='lobby'?(p.ready?'Hazır!':'Hazırlanıyor'): `${p.cardCount} kart · ${p.score} puan`}</span></div>{view.phase==='lobby'&&p.ready?<CheckCircle2 className="ready-mark" size={17}/>:view.phase==='playing'&&view.turn===i?<Zap className="turn-mark" size={17}/>:null}{p.id===view.hostId&&<Crown className="host-crown" size={12}/>}</div>)}</div>}
          {tableMode && view.phase==='lobby' && <div className="table-lobby-preview"><TableView view={view} photos={photos} userId={userId}/></div>}
          {view.phase==='lobby' ? <section className="lobby-panel"><div className="panel-caption"><span>CHOOSE YOUR PLAYER</span><span>{photos.length ? `${photos.length} KARAKTER` : 'TAMAMEN SANA ÖZEL'}</span></div><div className="lobby-title"><span className="eyebrow">AYNI EKİP. YENİ RAKİPLER.</span><h2>Arenada <em>kimsin?</em></h2><p>Bir karakter seç veya yalnızca isminle katıl.</p></div><div className="character-grid"><button className={`character-choice no-character ${!me?.characterId?'picked':''}`} disabled={!me||busy} onClick={()=>void act({type:'character',id:null})}><div className="anonymous-portrait"><Users size={40}/><span>?</span></div><strong>İsmim yeter.</strong><span>Karakter seçmeden oyna</span>{!me?.characterId&&me&&<Check className="selection-tick" size={18}/>}</button>{photos.map((p,i)=>{const owner=view.players.find(player=>player.characterId===p.id);return <button className={`character-choice ${owner?.id===userId?'picked':''}`} key={p.id} disabled={!me||!!owner&&owner.id!==userId||busy} onClick={()=>void act({type:'character',id:p.id})}><Portrait name={`Karakter ${i+1}`} photo={p.data} tone={i} large/><strong>{owner?.name||`Karakter ${i+1}`}</strong><span>{owner?(owner.id===userId?'Senin karakterin':'Seçildi'):'Seçilmeyi bekliyor'}</span>{owner&&<Check className="selection-tick" size={18}/>}</button>;})}{!photos.length&&<div className="character-placeholder"><div className="placeholder-stack"><span/><span/><ImagePlus size={35}/></div><strong>Ekibi arenaya taşı.</strong><p>{isHost?'Fotoğrafları ekle, herkes karakterini seçsin.':'Yönetici fotoğraf eklediğinde burada görünecek.'}</p>{isHost&&<button className="button compact outline" onClick={()=>setDialog('photos')}><Plus size={16}/> Fotoğraf ekle</button>}</div>}</div><div className="lobby-bottom"><span><ShieldCheck size={15}/> Fotoğraflar yalnızca açık oturumda yaşar.</span>{me&&<button className={`button ${me.ready?'ready-button':'primary'}`} disabled={busy} onClick={()=>void act({type:'ready',ready:!me.ready})}><Check size={19}/>{me.ready?'Hazırım!':'Hazırım'}</button>}</div></section> : tableMode ? <TableView view={view} photos={photos} userId={userId} throwAt={slipperAim && !busy ? throwSlipper : undefined}>{arena}</TableView> : arena}
          {tableMode && pendingBanner}
          {view.phase==='playing' && <SlipperPanel view={view} userId={userId} photos={photos} aiming={slipperAim} setAiming={setSlipperAim} throwAt={throwSlipper} busy={busy}/>}
          {view.phase==='finished' && <SlipperResults view={view} photos={photos}/>}
          {view.phase==='playing'&&me&&<section className="hand-panel"><div className="hand-topline"><div><strong>SENİN KARTLARIN <span>{me.hand.length}</span></strong><p>{view.pending?'Önce +4 hamlesi sonuçlanacak.':myTurn?(view.drawn?'Çektiğin kartı oyna veya pas geç.':'Parlayan bir kartı oyna veya desteden bir kart çek.'):'Bir sonraki hamleni düşün.'}</p></div><div className="hand-actions">{view.drawn&&!view.openingColor&&myTurn&&!view.pending&&<button className="button compact outline" disabled={busy} onClick={()=>void act({type:'pass'})}>Pas geç</button>}{me.hand.length===2&&<button className={`button compact ${announceUno?'primary':'outline'}`} aria-pressed={announceUno} onClick={()=>setAnnounceUno(!announceUno)}>UNO! {announceUno&&<Check size={15}/>}</button>}{view.vulnerable===userId&&<button className="button compact primary" onClick={()=>void act({type:'uno'})}>UNO!</button>}{view.vulnerable&&view.vulnerable!==userId&&<button className="button compact pink-button" disabled={busy} onClick={()=>void act({type:'catch'})}>Yakala! +2</button>}</div></div><div className="hand-cards">{me.hand.map((c,i)=><motion.div key={c.id} className={me.playable.includes(c.id)?'playable':'unplayable'} initial={{y:45,opacity:0}} animate={{y:0,opacity:1}} transition={{delay:Math.min(i*.025,.2)}}><Card card={c} onClick={()=>play(c)} disabled={!myTurn||!me.playable.includes(c.id)||busy} selected={me.playable.includes(c.id)}/></motion.div>)}</div></section>}
          {view.phase==='playing'&&!me&&<div className="shared-screen-note"><Monitor size={17}/><span>Bu ortak ekran. Elindeki kartları telefonundan oyna.</span></div>}
        </div>
        <aside className="room-sidebar"><section className="side-panel"><div className="panel-caption"><span>{local?'PROVA MASASI':'DAVET ET'}</span><ScanLine size={17}/></div>{local?<><h3>Isınma turu.</h3><p>Botlar gerçek kurallarla oynar. Bu masa başka cihazlara açık değildir.</p><button className="button compact outline full" onClick={demoVs}><Swords size={16}/> +4 sahnesini gör</button></>:<><div className="qr-box">{qr&&<img src={qr} alt="Masaya katılmak için QR kod"/>}</div><strong className="room-code">{view.code}</strong><p>Telefon kameranı aç.<br/>QR’ı okut, oyuna katıl.</p><button className="button compact outline full" onClick={()=>void copyLink()}>{copy?<Check size={16}/>:<Copy size={16}/>} {copy?'Kopyalandı':'Davet linkini kopyala'}</button></>}</section><section className="side-panel settings-summary"><div className="panel-caption"><span>MASANIN KURALLARI</span><Layers3 size={17}/></div><div><span>Deste</span><strong>{view.options.decks} deste</strong></div><div><span>Başlangıç</span><strong>{view.options.startingCards} kart</strong></div><div><span>Hedef</span><strong>{view.options.targetScore?'500 puan':'Tek el'}</strong></div><small>{view.players.length>10||view.options.decks!==1||view.options.startingCards!==7?'Özel masa ayarları · klasik hamle kuralları':'Klasik 108 kart · standart hamle kuralları'}</small>{isHost&&view.phase==='lobby'&&<><button className="button compact outline full" onClick={()=>setDialog('photos')}><ImagePlus size={16}/> Fotoğrafları yönet</button><button className="button primary full" disabled={busy||view.players.length<2||!view.players.every(p=>p.ready)} onClick={()=>void act({type:'start'})}><Play size={17}/> Oyunu başlat</button><p className="start-hint">{view.players.length<2?'En az 2 oyuncu bekleniyor.':!view.players.every(p=>p.ready)?'Herkesin hazır olması bekleniyor.':'Ekip hazır. Sahne sizin!'}</p></>}</section>{view.events.length>0&&<section className="side-panel event-log"><div className="panel-caption"><span>MASADA NELER OLUYOR?</span><Zap size={16}/></div>{view.events.slice(-5).reverse().map(e=><p key={e.id}>{eventText(e,view.players)}</p>)}</section>}</aside>
      </div>}
      {view.challengeEvidence&&<details className="challenge-evidence"><summary>İtiraz edilen oyuncunun hamle öncesi eli</summary><div>{view.challengeEvidence.map(c=><Card key={c.id} card={c} small/>)}</div></details>}
    </main>}

    <AnimatePresence>{dialog==='setup'&&<Modal key={dialog || 'color'} title="Ekibi arenaya çağır." eyebrow="YENİ MASA" close={()=>setDialog(null)}><div className="mode-picker"><button className={mode==='player'?'chosen':''} onClick={()=>setMode('player')}><Gamepad2/><strong>Ben de oynayacağım</strong><span>Kartların bu cihazda görünür.</span></button><button className={mode==='manager'?'chosen':''} onClick={()=>{setMode('manager');setBotCount(n=>Math.max(2,n));}}><Monitor/><strong>Masayı yönet</strong><span>Ortak ekranı yansıt, telefondan katıl.</span></button></div>{mode==='player'&&<label className="field-label">Oyundaki adın<input autoComplete="nickname" maxLength={24} placeholder="Ekibin seni ne diye çağırsın?" value={name} onChange={e=>setName(e.target.value)}/></label>}<div className="settings-fields"><label className="field-label">Deste sayısı<select value={options.decks} onChange={e=>setOptions({...options,decks:Number(e.target.value) as 1|2})}><option value={1}>1 deste · klasik</option><option value={2}>2 deste · özel masa</option></select></label><label className="field-label">Başlangıç eli<select value={options.startingCards} onChange={e=>setOptions({...options,startingCards:Number(e.target.value) as 5|7})}><option value={7}>7 kart · klasik</option><option value={5}>5 kart · özel masa</option></select></label><label className="field-label">Oyun hedefi<select value={options.targetScore} onChange={e=>setOptions({...options,targetScore:Number(e.target.value) as 0|500})}><option value={0}>Tek el</option><option value={500}>500 puan</option></select></label></div><button className="button primary full" disabled={busy||!supabase} onClick={()=>void createRoom()}><Plus size={18}/>{busy?'Masa hazırlanıyor…':'Çevrimiçi masayı kur'}</button>{!supabase&&<p className="connection-note">Çevrimiçi masalar Supabase kurulumu tamamlandığında açılacak. Şimdi botlarla tüm akışı deneyebilirsin.</p>}<div className="demo-setup"><div><strong>Önce bir ısınma turu?</strong><label htmlFor="bot-count">Bot sayısı<select id="bot-count" value={botCount} onChange={e=>setBotCount(Number(e.target.value))}>{Array.from({length:mode==='player'?10:9},(_,i)=>i+(mode==='player'?1:2)).map(n=><option key={n} value={n}>{n} bot</option>)}</select></label></div><button className="button dark" onClick={beginDemo}><Gamepad2 size={18}/> Provayı aç</button></div></Modal>}
      {dialog==='rules'&&<Modal key={dialog || 'color'} title="Kurallar tanıdık. Rekabet yeni." close={()=>setDialog(null)} wide><div className="rules-grid"><div><span className="rule-symbol">7</span><h3>Kartlarını bitir.</h3><p>Herkes 7 kartla başlar. Renk, sayı veya sembolü eşleştir. Jokerle rengi değiştir.</p></div><div><span className="rule-symbol pink">+1</span><h3>Oyna veya bir kart çek.</h3><p>Çektiğin kart uygunsa oynayabilir veya pas geçebilirsin. Oynayana kadar kart çekme yok.</p></div><div><span className="rule-symbol blue">+4</span><h3>İtiraz hakkın var.</h3><p>+4 yalnızca elde mevcut renkten kart yokken kurallıdır. Hedef itiraz edebilir. Haksız oynayan 4, haksız itiraz eden 6 kart çeker.</p></div><div><span className="rule-symbol green">1!</span><h3>UNO demeyi unutma.</h3><p>İki kartın varken UNO düğmesini işaretleyip oyna. Unutursan sonraki oyuncu hamleye başlamadan yakalanıp 2 kart çekebilirsin.</p></div></div><div className="rules-note"><strong>+2 ve +4 biriktirilmez.</strong><p>+2 iki kart çektirir ve sıra atlatır. Reverse yönü değiştirir, Skip sıradakini atlar. İki kişide Reverse oynayan tekrar oynar. Deste biterse ortadaki son kart korunup diğerleri karıştırılır.</p><p>Sayılar kendi değerinde, aksiyonlar 20, jokerler 50 puan. 11 kişi, iki deste ve 5 kart başlangıç özel masa seçenekleridir. Anime efektleri ve agile terimleri kuralları değiştirmez.</p></div><button className="button primary full" onClick={()=>setDialog(null)}>Anlaşıldı. Kartlar konuşsun!</button></Modal>}
      {dialog==='photos'&&view&&<Modal key={dialog || 'color'} title="Ekibi karakterlere dönüştür." eyebrow="GEÇİCİ FOTOĞRAF GALERİSİ" close={()=>setDialog(null)} wide><p className="modal-description">JPG, PNG veya WebP ekle. Fotoğraflar ortadan kare kırpılır; kare bir portre en iyi sonucu verir. En fazla 22 fotoğraf, dosya başına 12 MB.</p><label className={`upload-area ${photoBusy?'loading':''}`}><ImagePlus size={32}/><strong>{photoBusy?'Fotoğraflar hazırlanıyor…':'Fotoğrafları seç'}</strong><span>Birden fazla dosya ekleyebilirsin</span><input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={photoBusy||view.phase!=='lobby'} onChange={e=>{void upload(e.target.files);e.target.value='';}}/></label>{photos.length>0&&<div className="photo-manager-grid">{photos.map((p,i)=><div key={p.id}><img src={p.data} alt={`Karakter ${i+1}`}/><button className="icon-button" disabled={photoBusy} aria-label={`Karakter ${i+1} fotoğrafını kaldır`} onClick={()=>void replacePhotos(photos.filter(x=>x.id!==p.id)).catch(e=>notify(e.message))}><Trash2 size={16}/></button></div>)}</div>}<div className="privacy-note"><ShieldCheck size={20}/><p><strong>Bu fotoğraflar kaydedilmez.</strong> Bu sekmeyi yenilersen yeniden eklemen gerekir. Sekme kapanınca diğer cihazlar bağlantı kontrolü sonrası fotoğrafları kaldırır; oyun isimlerle devam eder.</p></div><button className="button primary full" disabled={photoBusy} onClick={()=>setDialog(null)}>Karakter ekranına dön</button></Modal>}
      {dialog==='leave'&&<Modal key={dialog || 'color'} title="Masadan ayrılıyor musun?" close={()=>setDialog(null)}><p className="modal-description">{isHost?'Bu cihaz fotoğrafların kaynağıysa fotoğraflar kaldırılacak. Masayı tamamen kapatmayı da seçebilirsin.':'Tekrar katılmak için aynı tarayıcı ve masa kodunu kullanabilirsin.'}</p><div className="leave-actions"><button className="button outline" onClick={()=>setDialog(null)}>Oyunda kal</button><button className="button dark" onClick={leave}>Bu ekrandan ayrıl</button>{isHost&&<button className="button pink-button" disabled={busy} onClick={async()=>{await act({type:'close'});setDialog(null);clearPhotos();}}>Masayı kapat</button>}</div></Modal>}
      {(wild||myTurn&&view?.openingColor)&&<Modal key={dialog || 'color'} title="Sıradaki renk senin seçimin." eyebrow="RENK DEĞİŞİMİ" close={()=>{if(!view?.openingColor)setWild(null);}}><div className="color-picker">{COLORS.map(color=><button key={color} className={color} aria-label={colorNames[color]} disabled={busy} onClick={async()=>{await act({type:'play',cardId:wild?.id||'opening-color',color,uno:announceUno});setWild(null);}}><span/>{colorNames[color]}</button>)}</div></Modal>}
    </AnimatePresence>
    <Scene event={scene} players={view?.players||[]} photos={photos} close={()=>setScene(null)}/>
    <SlipperEffects impacts={impacts} view={view} userId={userId}/>
    <AnimatePresence>{toast&&<motion.div role="alert" className="toast" initial={{y:30,opacity:0}} animate={{y:0,opacity:1}} exit={{opacity:0}}><span>{toast}</span><button onClick={()=>setToast('')} aria-label="Bildirimi kapat"><X size={17}/></button></motion.div>}</AnimatePresence>
  </div>;
}
