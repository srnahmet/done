import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Crown, Sparkles, Zap } from 'lucide-react';
import type { View } from '../../supabase/functions/_shared/game';
import type { Photo } from '../lib/photos';
import { tableLayout } from '../lib/tableLayout';
import { SlipperIcon } from './SlipperGame';
import './TableView.css';

export default function TableView({ view, photos, userId, children, throwAt }: { view: View; photos: Photo[]; userId: string; children?: ReactNode; throwAt?: (id: string) => void }) {
  const board = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  const reduced = useReducedMotion();
  const beamId = useId().replace(/:/g, '');
  useEffect(() => {
    const node = board.current!;
    const observer = new ResizeObserver(entries => setWidth(entries[0].contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const selfIndex = view.players.findIndex(p => p.id === userId);
  const { narrow, crowded, height, seatWidth, seatHeight, seats } = tableLayout(view.players.length, width, selfIndex);
  const active = view.phase === 'playing' ? seats[view.turn] : null;
  const lastPlay = [...view.events].reverse().find(event => event.type === 'play');
  const from = seats[view.players.findIndex(p => p.id === lastPlay?.actor)];
  const ready = view.players.filter(p => p.ready).length;

  return <div className={`table-view ${narrow ? 'narrow' : ''} ${crowded ? 'crowded' : ''}`}>
    <div className="table-view-caption"><span><Sparkles size={15}/> AYNI MASADA, AYNI EKİP.</span><span>{view.phase === 'lobby' ? 'YERİNİ AL.' : `${view.players.length} OYUNCU · ${view.direction === 1 ? 'SAAT YÖNÜNDE' : 'TERS YÖNDE'}`}</span></div>
    <div ref={board} className="table-board" style={{ height, '--seat-width': `${seatWidth}px`, '--seat-height': `${seatHeight}px` } as CSSProperties}>
      <div className="table-floor" aria-hidden="true"/>
      <div className="table-felt" aria-hidden="true"><div className="felt-stitch"/><div className={`felt-flow ${view.direction === -1 ? 'reverse' : ''}`}/><span className="felt-wordmark">DONE!</span><span className="felt-spark left">✦</span><span className="felt-spark right">✦</span></div>
      {active && <svg className="table-beam" viewBox={`0 0 ${width} ${height}`} aria-hidden="true"><defs><linearGradient id={beamId} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#f5ff79" stopOpacity="0"/><stop offset="1" stopColor="#f5ff79" stopOpacity=".36"/></linearGradient></defs><motion.line initial={false} animate={{ x1: width / 2, y1: height / 2, x2: active.x, y2: active.y }} transition={{ duration: reduced ? 0 : .4 }} stroke={`url(#${beamId})`} strokeWidth={45} strokeLinecap="round"/></svg>}
      {view.phase === 'lobby' ? <div className="table-lobby-center"><span className="felt-live-label">RETRO CARD CLUB</span><strong>DONE!</strong><p>Ekip toplanıyor.</p><span className="table-ready-count"><Check size={15}/>{ready} / {view.players.length} hazır</span></div> : <div className="table-center">{children}</div>}
      <ul className="table-seats" aria-label="Masanın etrafındaki oyuncular">{view.players.map((player, index) => {
        const point = seats[index];
        const photo = photos.find(p => p.id === player.characterId)?.data;
        const turn = view.phase === 'playing' && index === view.turn;
        const winner = view.phase === 'finished' && player.id === view.winner;
        const self = player.id === userId;
        const received = view.slippers.received[player.id] || 0;
        return <li className={`table-seat ${turn ? 'is-turn' : ''} ${self ? 'is-self' : ''} ${photo ? 'has-photo' : 'only-name'} ${winner ? 'is-winner' : ''}`} key={player.id} data-player-id={player.id} style={{ left: point.x, top: point.y }} aria-current={turn ? 'step' : undefined}>
          {throwAt && !self && <button className="slipper-target-button" onClick={() => throwAt(player.id)} aria-label={`${player.name} kişisine terlik at`}/>}
          {received > 0 && <span className="slipper-received-badge" aria-label={`${received} terlik yedi`}><SlipperIcon/>{received}</span>}
          <AnimatePresence>{turn && <motion.span className="seat-turn-label" initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}><Zap size={12}/>{self ? 'SIRA SENDE' : 'OYNUYOR'}</motion.span>}</AnimatePresence>
          <motion.div className="seat-body" animate={{ y: turn && !reduced ? -4 : 0 }} transition={{ type: 'spring', stiffness: 220, damping: 20 }}>
            {photo && <div className="seat-photo"><img src={photo} alt={`${player.name} karakteri`} draggable="false"/><span className="seat-photo-shine"/></div>}
            <div className="seat-nameplate"><strong title={player.name}>{player.name}</strong>{self && <span className="seat-you">SEN</span>}</div>
            <span className={`seat-status ${view.phase === 'lobby' && player.ready ? 'ready' : ''}`}>{winner ? <><Crown size={13}/> Kazanan · {player.score} puan</> : view.phase === 'lobby' ? player.ready ? <><Check size={13}/> Hazır</> : 'Hazırlanıyor' : <><span className="seat-card-icon"/>{player.cardCount} kart <span className="seat-score">· {player.score} puan</span></>}</span>
          </motion.div>
          {view.phase !== 'lobby' && player.cardCount > 0 && <div className="seat-card-fan" aria-hidden="true">{Array.from({ length: Math.min(3, player.cardCount) }, (_, i) => <i key={i}/>)}</div>}
        </li>;
      })}</ul>
      {!reduced && lastPlay && from && view.phase === 'playing' && <motion.span className="table-play-spark" key={`${view.round}-${lastPlay.id}`} initial={{ x: from.x, y: from.y, opacity: .9, scale: .5 }} animate={{ x: width / 2, y: height / 2, opacity: 0, scale: 1.5 }} transition={{ duration: .6 }} aria-hidden="true">✦</motion.span>}
      {!view.players.length && <p className="table-awaiting">İlk oyuncu bekleniyor.</p>}
    </div>
    <div className="table-view-foot"><span className="table-foot-icon">✦</span>{selfIndex >= 0 ? 'Senin yerin masanın alt tarafında. Kartların yalnızca sana görünür.' : 'Ortak masa ekranı · Oyuncuların elleri telefonlarında.'}</div>
  </div>;
}
