import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { createPortal } from 'react-dom';
import { Crown, Crosshair, Timer, X } from 'lucide-react';
import { slipperChampions, type View } from '../../supabase/functions/_shared/game';
import type { Photo } from '../lib/photos';
import { playSound } from '../lib/sound';
import './SlipperGame.css';

export function SlipperIcon({ className = '' }: { className?: string }) {
  return <svg className={`slipper-icon ${className}`} viewBox="0 0 80 120" fill="none" aria-hidden="true"><path d="M24 110C8 101 13 83 15 66L19 31C20 10 34 3 49 7C66 11 68 28 63 47L55 91C52 108 40 118 24 110Z" fill="#64C5AB" stroke="#261731" strokeWidth="5"/><path d="M27 102C17 97 22 78 23 65L27 32C29 18 35 13 46 16C57 19 59 29 55 44L47 89C45 101 37 106 27 102Z" fill="#AEF1D4"/><path d="M24 49L40 30L56 52" stroke="#261731" strokeWidth="13" strokeLinecap="round" strokeLinejoin="round"/><path d="M24 47L40 30L56 50" stroke="#FF82A3" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round"/><path d="M40 30L39 53" stroke="#261731" strokeWidth="8" strokeLinecap="round"/><path d="M40 31L39 51" stroke="#FF82A3" strokeWidth="4" strokeLinecap="round"/><path d="M27 82L31 71M34 93L38 82" stroke="#64C5AB" strokeWidth="3" strokeLinecap="round"/></svg>;
}

type Impact = { id: number; actor: string; target: string; combo: number; expires: number; fromX: number; fromY: number; toX: number; toY: number };
export function useSlipperEffects(view: View | null, userId: string, sound: boolean) {
  const screenRef = useRef<HTMLDivElement>(null);
  const [impacts, setImpacts] = useState<Impact[]>([]);
  const seen = useRef({ room: '', round: 0, seq: 0 });
  const reduced = useReducedMotion();
  const soundRef = useRef(sound); soundRef.current = sound;
  useEffect(() => {
    if (!view || view.phase !== 'playing') {
      seen.current = { room: view?.code || '', round: view?.round || 0, seq: view?.eventSeq || 0 };
      setImpacts([]); return;
    }
    const old = seen.current;
    seen.current = { room: view.code, round: view.round, seq: view.eventSeq };
    if (old.room !== view.code || old.round !== view.round) return;
    const hits = view.events.filter(e => e.id > old.seq && e.type === 'slipper' && e.at && view.serverTime - e.at < 4500);
    if (!hits.length) return;
    const point = (id: string, fallbackX: number) => {
      const node = document.querySelector(`[data-player-id="${CSS.escape(id)}"]`);
      const rect = node?.getBoundingClientRect();
      return rect && rect.bottom > 0 && rect.top < innerHeight
        ? { x: Math.max(35, Math.min(innerWidth - 35, rect.x + rect.width / 2)), y: Math.max(70, Math.min(innerHeight - 70, rect.y + rect.height / 2)) }
        : { x: innerWidth * fallbackX, y: innerHeight * .35 };
    };
    setImpacts(current => {
      const byTarget = new Map(current.map(hit => [hit.target, hit]));
      for (const hit of hits) {
        const from = point(hit.actor!, .15); const to = point(hit.target!, .8);
        byTarget.set(hit.target!, { id: hit.id, actor: hit.actor!, target: hit.target!, combo: hit.amount || 1, expires: Date.now() + 3300,
          fromX: from.x, fromY: from.y, toX: to.x, toY: to.y });
      }
      return [...byTarget.values()].slice(-4);
    });
    if (hits.some(hit => hit.target === userId)) {
      if (!reduced) screenRef.current?.animate([
        { transform: 'translate(0,0) rotate(0deg)' }, { transform: 'translate(-8px,3px) rotate(-.35deg)' },
        { transform: 'translate(8px,-3px) rotate(.35deg)' }, { transform: 'translate(-5px,2px) rotate(-.2deg)' },
        { transform: 'translate(4px,-1px) rotate(.15deg)' }, { transform: 'translate(0,0) rotate(0deg)' },
      ], { duration: 440, easing: 'ease-out' });
      playSound('slipper', soundRef.current);
    }
  }, [view?.code, view?.round, view?.eventSeq, view?.phase, userId, reduced]);
  useEffect(() => {
    const timer = setInterval(() => setImpacts(current => {
      const next = current.filter(hit => hit.expires > Date.now());
      return next.length === current.length ? current : next;
    }), 250);
    return () => clearInterval(timer);
  }, []);
  return { screenRef, impacts };
}

export function SlipperEffects({ impacts, view, userId }: { impacts: Impact[]; view: View | null; userId: string }) {
  const reduced = useReducedMotion();
  const name = (id: string) => view?.players.find(p => p.id === id)?.name || 'Oyuncu';
  return createPortal(<div className="slipper-effects" aria-live="polite" aria-atomic="false">
    <AnimatePresence>{impacts.map((hit, i) => <motion.div className={`slipper-impact ${hit.target === userId ? 'on-you' : ''}`} key={hit.target}
      initial={{ opacity: 0, scale: reduced ? 1 : .7, y: -15 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: .9 }} style={{ top: `calc(100px + ${i * 115}px)` }}>
      <div className="slipper-impact-art"><SlipperIcon/><span>✦</span></div><div><span className="slipper-impact-title">{hit.target === userId ? 'TERLİK YAĞMURU!' : 'ŞAAAK!'}</span><strong>{name(hit.target)}</strong><small>{name(hit.actor)} terliği gönderdi.</small></div>
      <motion.b key={hit.id} initial={{ scale: reduced ? 1 : 1.7, rotate: -10 }} animate={{ scale: 1, rotate: -10 }}>×{hit.combo}</motion.b>
    </motion.div>)}</AnimatePresence>
    {!reduced && impacts.map(hit => <motion.div key={hit.id} className="flying-slipper" initial={{ x: hit.fromX - 25, y: hit.fromY - 40, rotate: -60, opacity: 1, scale: .8 }} animate={{ x: [hit.fromX - 25, (hit.fromX + hit.toX) / 2 - 25, hit.toX - 25], y: [hit.fromY - 40, Math.min(hit.fromY, hit.toY) - 120, hit.toY - 40], rotate: [-60, 180, 420], opacity: [1, 1, 0], scale: [.8, 1.3, .7] }} transition={{ duration: .8 }} aria-hidden="true"><SlipperIcon/></motion.div>)}
  </div>, document.body);
}

export function SlipperPanel({ view, userId, photos, aiming, setAiming, throwAt, busy }: { view: View; userId: string; photos: Photo[]; aiming: boolean; setAiming: (value: boolean) => void; throwAt: (id: string) => void; busy: boolean }) {
  const offset = useRef(0);
  const [time, setTime] = useState(Date.now());
  useEffect(() => { offset.current = view.serverTime - Date.now(); setTime(Date.now()); }, [view.serverTime]);
  useEffect(() => { const timer = setInterval(() => setTime(Date.now()), 250); return () => clearInterval(timer); }, []);
  if (view.phase !== 'playing') return null;
  const me = view.players.find(p => p.id === userId);
  const remaining = me ? Math.max(0, Math.ceil(((view.slippers.nextAt[userId] || 0) - (time + offset.current)) / 1000)) : 0;
  const ready = !!me && !remaining;
  const received = view.slippers.received[userId] || 0;
  return <section className={`slipper-panel ${ready ? 'slipper-ready' : ''} ${aiming ? 'aiming' : ''}`} aria-label="Terlik eğlencesi">
    <div className="slipper-panel-bar"><span className="slipper-panel-art"><SlipperIcon/></span><div className="slipper-panel-copy"><h2>RETRO TERLİĞİ <span>KÜÇÜK BİR EKİP MESELESİ.</span></h2><p>{!me ? 'Her oyuncuya 30 saniyede bir terlik. En çok yiyen şampiyon!' : aiming ? 'Bir oyuncuya dokun. Terlik yola çıksın!' : ready ? 'Terlik hazır. Kime gönderiyoruz?' : `Yeni terlik ${remaining} saniye sonra hazır.`}</p></div>
      {me && <div className="slipper-panel-actions"><span className="slipper-your-score" title="Yediğin terlik sayısı"><SlipperIcon/> {received}</span><button className={`button compact ${ready ? 'primary' : 'outline'}`} disabled={busy || !ready} onClick={() => setAiming(!aiming)} aria-pressed={aiming}>{aiming ? <X size={16}/> : ready ? <Crosshair size={16}/> : <Timer size={16}/>} {aiming ? 'Vazgeç' : ready ? 'Terlik at' : `${remaining} sn`}</button></div>}
    </div>
    {aiming && ready && <div className="slipper-target-grid">{view.players.filter(p => p.id !== userId).map(p => {
      const photo = photos.find(photo => photo.id === p.characterId);
      return <button className="slipper-target-choice" disabled={busy} key={p.id} onClick={() => throwAt(p.id)} aria-label={`${p.name} kişisine terlik at`}>{photo && <img src={photo.data} alt=""/>}<strong>{p.name}</strong><SlipperIcon/></button>;
    })}</div>}
  </section>;
}

export function SlipperResults({ view, photos }: { view: View; photos: Photo[] }) {
  const ids = slipperChampions(view.players, view.slippers);
  const ranking = [...view.players].sort((a, b) => (view.slippers.received[b.id] || 0) - (view.slippers.received[a.id] || 0));
  const total = Object.values(view.slippers.thrown).reduce((sum, count) => sum + count, 0);
  return <section className="slipper-results" aria-label="Terlik Şampiyonu"><div className="slipper-results-heading"><span className="slipper-trophy"><Crown/><SlipperIcon/></span><div><span className="eyebrow">UNO BİTTİ. TERLİKLER UNUTULMADI.</span><h2>{ids.length > 1 ? 'Terlik Şampiyonları' : 'Terlik Şampiyonu'}</h2><p>{ids.length ? 'Bu masada en çok terliği yiyen efsane!' : 'Bu elde terlikler ayaklarda kaldı. Henüz şampiyon yok.'}</p></div><span className="slipper-total">{total}<small>terlik uçtu</small></span></div>
    {ids.length > 0 && <div className="slipper-winners">{ranking.filter(p => ids.includes(p.id)).map(p => {
      const photo = photos.find(photo => photo.id === p.characterId);
      return <div className="slipper-champion" key={p.id}>{photo && <img src={photo.data} alt={p.name}/>}<div><Crown size={18}/><strong>{p.name}</strong><span>{view.slippers.received[p.id]} terlik yedi</span></div><b>×{view.slippers.received[p.id]}</b></div>;
    })}</div>}
    {total > 0 && <div className="slipper-ranking">{ranking.map(p => <span key={p.id}><strong>{p.name}</strong><span>{view.slippers.received[p.id] || 0} yedi · {view.slippers.thrown[p.id] || 0} attı</span></span>)}</div>}
    <small className="slipper-result-note">Terlik puanları UNO skorundan bağımsızdır.{view.options.targetScore ? ' Maç bitene kadar toplamlar korunur.' : ''}</small>
  </section>;
}
