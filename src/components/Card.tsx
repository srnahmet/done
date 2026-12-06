import { Ban, Repeat2, Sparkles } from 'lucide-react';
import type { Card as CardType } from '../../supabase/functions/_shared/game';
export function cardLabel(value: CardType['value']) { return value === 'draw2' ? '+2' : value === 'draw4' ? '+4' : value === 'wild' ? '✦' : value === 'skip' ? '⊘' : value === 'reverse' ? '⇄' : String(value); }
export default function Card({ card, back = false, small = false, disabled = false, selected = false, onClick }: { card?: CardType; back?: boolean; small?: boolean; disabled?: boolean; selected?: boolean; onClick?: () => void }) {
  const Icon = card?.value === 'skip' ? Ban : card?.value === 'reverse' ? Repeat2 : card?.value === 'wild' ? Sparkles : null;
  const value = card ? cardLabel(card.value) : '';
  const content = back ? <><span className="card-back-mark">D!</span><span className="card-back-caption">RETRO ARENA</span></> : <><span className="card-corner">{value}</span><span className="card-orbit"/><span className="card-value">{Icon ? <Icon strokeWidth={3} /> : value}</span><span className="card-corner bottom">{value}</span><span className="card-grain"/></>;
  const cls = `playing-card ${back ? 'card-back' : `card-${card?.color || 'red'}`} ${small ? 'small' : ''} ${selected ? 'selected' : ''}`;
  return onClick ? <button type="button" className={cls} onClick={onClick} disabled={disabled} aria-label={`${card?.color === 'wild' ? 'Joker' : ({ red:'Kırmızı',blue:'Mavi',green:'Yeşil',yellow:'Sarı' }[card?.color || 'red'])} ${value}`}>{content}</button> : <div className={cls} aria-hidden="true">{content}</div>;
}
