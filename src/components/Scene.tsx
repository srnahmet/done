import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X, Zap } from 'lucide-react';
import type { GameEvent, View } from '../../supabase/functions/_shared/game';
import type { Photo } from '../lib/photos';
export function Portrait({ name, photo, tone = 0, large = false }: { name: string; photo?: string; tone?: number; large?: boolean }) {
  return <div className={`portrait tone-${tone % 6} ${large ? 'large' : ''} ${photo ? '' : 'name-only'}`}>{photo ? <img src={photo} alt={name} draggable="false"/> : <span>{name}</span>}<i/></div>;
}
export default function Scene({ event, players, photos, close }: { event: GameEvent | null; players: View['players']; photos: Photo[]; close: () => void }) {
  const reduced = useReducedMotion();
  const actor = players.find(p => p.id === event?.actor); const target = players.find(p => p.id === event?.target);
  const photo = (id?: string | null) => photos.find(p => p.id === id)?.data;
  const win = event?.type === 'win';
  const challenge = event?.type.startsWith('challenge');
  const title = win ? 'DONE!' : challenge ? (event?.type === 'challenge-won' ? 'İTİRAZ BAŞARILI!' : 'İTİRAZ BAŞARISIZ!') : event?.card?.value === 'reverse' ? 'ROLLBACK!' : event?.card?.value === 'skip' ? 'BLOCKED!' : 'SCOPE ARTTI!';
  return <AnimatePresence>{event && <motion.div className={`event-scene ${win ? 'victory' : ''}`} role="status" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
    <div className="scene-rays"/><div className="scene-dots"/>
    <button className="icon-button scene-close" onClick={close} aria-label="Animasyonu kapat"><X/></button>
    <motion.div className="scene-eyebrow" initial={{ y: 20 }} animate={{ y: 0 }}>RETRO ARENA · {win ? 'SPRINT TAMAMLANDI' : 'ÖZEL HAMLE'}</motion.div>
    <motion.h2 initial={{ scale: reduced ? 1 : 2, rotate: -5 }} animate={{ scale: 1, rotate: -5 }} transition={{ type: 'spring', damping: 15 }}>{title}</motion.h2>
    <div className="versus-layout">
      <motion.div className="fighter attacker" initial={{ x: reduced ? 0 : -400 }} animate={{ x: 0 }} transition={{ type: 'spring', damping: 20 }}><Portrait name={actor?.name || 'Oyuncu'} photo={photo(actor?.characterId)} large/><strong>{actor?.name || 'Oyuncu'}</strong><span>{win ? 'EKİBİN YILDIZI' : challenge ? 'İTİRAZ' : 'HAMLEYİ YAPAN'}</span></motion.div>
      {!win && <><motion.div className="versus-mark" initial={{ scale: .1 }} animate={{ scale: 1 }} transition={{ delay: .15, type: 'spring' }}>{event.card?.value === 'reverse' ? '⇄' : 'VS'}<Zap/></motion.div><motion.div className="fighter defender" initial={{ x: reduced ? 0 : 400 }} animate={{ x: 0 }} transition={{ type: 'spring', damping: 20 }}><Portrait name={target?.name || 'Oyuncu'} photo={photo(target?.characterId)} large tone={3}/><strong>{target?.name || 'Oyuncu'}</strong><span>{event.card?.value === 'draw4' ? '+4 · İTİRAZ HAKKI VAR' : event.card?.value === 'draw2' ? '+2 KART' : 'SIRADAKİ OYUNCU'}</span></motion.div></>}
    </div>
    <span className="scene-footer">{win ? `+${event.amount || 0} PUAN · İYİ OYNADIN!` : 'Kartlar konuşur. Ekip unutmaz.'}</span>
  </motion.div>}</AnimatePresence>;
}
