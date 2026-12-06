/** Shared authoritative rules. The browser uses this only for the explicitly local demo. */
export const COLORS = ['red', 'blue', 'yellow', 'green'] as const;
export const SLIPPER_COOLDOWN_MS = 30_000;
export const SLIPPER_COMBO_MS = 3_000;
export type Color = typeof COLORS[number];
export type Value = number | 'skip' | 'reverse' | 'draw2' | 'wild' | 'draw4';
export type Card = { id: string; color: Color | 'wild'; value: Value };
export type Options = { decks: 1 | 2; startingCards: 5 | 7; targetScore: 0 | 500 };
export type Player = { id: string; name: string; hand: Card[]; ready: boolean; characterId: string | null; score: number; bot?: boolean };
export type GameEvent = { id: number; type: string; actor?: string; target?: string; card?: Card; color?: Color; amount?: number; text?: string; at?: number };
export type SlipperState = {
  nextAt: Record<string, number>; thrown: Record<string, number>; received: Record<string, number>;
  combos: Record<string, { count: number; lastAt: number }>;
};
export const emptySlippers = (): SlipperState => ({ nextAt: {}, thrown: {}, received: {}, combos: {} });
export function slipperChampions(players: { id: string }[], slippers: SlipperState): string[] {
  const most = Math.max(0, ...players.map(p => slippers.received[p.id] || 0));
  return most ? players.filter(p => slippers.received[p.id] === most).map(p => p.id) : [];
}
export type State = {
  code: string; hostId: string; phase: 'lobby' | 'playing' | 'finished' | 'closed'; options: Options;
  players: Player[]; deck: Card[]; discard: Card[]; turn: number; direction: 1 | -1; activeColor: Color;
  drawnId: string | null; vulnerable: string | null; winner: string | null; round: number; dealer: number;
  characters: string[]; photoEpoch: string; photoLeaseUntil: number;
  pending: { actor: string; target: string; illegal: boolean; evidence: Card[] } | null;
  challengeEvidence: { viewer: string; hand: Card[] } | null; events: GameEvent[]; eventSeq: number;
  gameVersion: number; slippers: SlipperState;
};
export type Action =
 | { type: 'join'; name: string }
 | { type: 'ready'; ready: boolean }
 | { type: 'character'; id: string | null }
 | { type: 'photos'; ids: string[]; epoch: string }
 | { type: 'photo_heartbeat' }
 | { type: 'slipper'; targetId: string; round: number }
 | { type: 'start' | 'rematch' | 'close' | 'draw' | 'pass' | 'uno' | 'catch' }
 | { type: 'play'; cardId: string; color?: Color; uno?: boolean }
 | { type: 'resolve4'; challenge: boolean };
export type View = Omit<State, 'deck' | 'discard' | 'players' | 'pending' | 'challengeEvidence' | 'drawnId'> & {
  players: (Omit<Player, 'hand'> & { cardCount: number })[];
  me: (Player & { playable: string[] }) | null; topCard: Card | null; deckCount: number;
  drawn: boolean; openingColor: boolean; pending: { actor: string; target: string } | null; challengeEvidence: Card[] | null;
  serverTime: number;
};
export class RuleError extends Error {}
function assert(ok: unknown, message: string): asserts ok { if (!ok) throw new RuleError(message); }
export function shuffled<T>(items: T[], random: () => number = secureRandom): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
function secureRandom() { return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296; }
export function makeDeck(count = 1): Card[] {
  const cards: Card[] = [];
  const add = (color: Card['color'], value: Value) => cards.push({ id: `c${cards.length}`, color, value });
  for (let d = 0; d < count; d++) {
    for (const color of COLORS) {
      add(color, 0);
      for (const value of [1,2,3,4,5,6,7,8,9,'skip','reverse','draw2'] as Value[]) { add(color, value); add(color, value); }
    }
    for (let i = 0; i < 4; i++) { add('wild', 'wild'); add('wild', 'draw4'); }
  }
  return cards;
}
export function createState(code: string, hostId: string, name: string | null, options: Options): State {
  assert([1,2].includes(options.decks) && [5,7].includes(options.startingCards) && [0,500].includes(options.targetScore), 'Geçersiz masa ayarı.');
  const state: State = { code, hostId, phase: 'lobby', options, players: [], deck: [], discard: [], turn: 0, direction: 1, activeColor: 'red', drawnId: null, vulnerable: null, winner: null, round: 1, dealer: -1, characters: [], photoEpoch: '', photoLeaseUntil: 0, pending: null, challengeEvidence: null, events: [], eventSeq: 0, gameVersion: 0, slippers: emptySlippers() };
  if (name !== null) state.players.push(newPlayer(hostId, name));
  return state;
}
function newPlayer(id: string, name: string): Player {
  name = name.trim(); assert(name.length > 0 && name.length <= 24, 'İsim 1–24 karakter olmalı.');
  return { id, name, hand: [], ready: false, characterId: null, score: 0 };
}
function event(s: State, data: Omit<GameEvent, 'id'>) { s.events.push({ ...data, id: ++s.eventSeq }); s.events = s.events.slice(-30); }
function next(s: State, steps = 1) { return (s.turn + s.direction * steps + s.players.length * 3) % s.players.length; }
function advance(s: State, steps = 1) { s.turn = next(s, steps); s.drawnId = null; }
function drawCards(s: State, p: Player, count: number) {
  for (let i = 0; i < count; i++) {
    if (!s.deck.length && s.discard.length > 1) { const top = s.discard.pop()!; s.deck = shuffled(s.discard); s.discard = [top]; }
    const card = s.deck.pop(); if (card) p.hand.push(card);
  }
}
export function matches(card: Card, top: Card | null, color: Color) { return card.color === 'wild' || card.color === color || card.value === top?.value; }
function points(card: Card) { return typeof card.value === 'number' ? card.value : card.color === 'wild' ? 50 : 20; }
function finish(s: State, player: Player) {
  const score = s.players.filter(p => p.id !== player.id).flatMap(p => p.hand).reduce((sum, c) => sum + points(c), 0);
  player.score += score; s.winner = player.id; s.phase = 'finished'; s.pending = null; s.vulnerable = null;
  event(s, { type: 'win', actor: player.id, amount: score });
}
function start(s: State, now: number) {
  assert(s.players.length >= 2 && s.players.length <= 11, 'Başlamak için 2–11 oyuncu gerekir.');
  assert(s.players.every(p => p.ready), 'Önce herkes hazır olmalı.');
  if (s.dealer < 0) {
    let candidates = s.players.map((_, i) => i);
    while (candidates.length > 1) {
      const selection = shuffled(makeDeck());
      const drawn = candidates.map(i => { const c = selection.pop()!; return { i, n: typeof c.value === 'number' ? c.value : 0 }; });
      const highest = Math.max(...drawn.map(x => x.n)); candidates = drawn.filter(x => x.n === highest).map(x => x.i);
    }
    s.dealer = candidates[0];
  } else s.dealer = (s.dealer + 1) % s.players.length;
  s.deck = shuffled(makeDeck(s.options.decks)); s.discard = []; s.turn = (s.dealer + 1) % s.players.length; s.direction = 1;
  s.pending = null; s.drawnId = null; s.vulnerable = null; s.winner = null; s.challengeEvidence = null;
  s.slippers ??= emptySlippers();
  s.slippers.nextAt = Object.fromEntries(s.players.map(p => [p.id, now + SLIPPER_COOLDOWN_MS]));
  s.slippers.combos = {};
  s.players.forEach(p => { p.hand = []; });
  for (let i = 0; i < s.options.startingCards; i++) s.players.forEach(p => drawCards(s, p, 1));
  // Wild Draw Four may never be the opening card.
  let top = s.deck.pop()!;
  while (top.value === 'draw4') { s.deck.unshift(top); top = s.deck.pop()!; }
  s.discard.push(top); s.activeColor = top.color === 'wild' ? 'red' : top.color;
  s.phase = 'playing'; event(s, { type: 'start', card: top });
  // Dealer is immediately before the initial player. Opening reverse makes the dealer play first.
  if (top.value === 'reverse') { s.direction = -1; s.turn = (s.turn - 1 + s.players.length) % s.players.length; }
  if (top.value === 'skip') advance(s);
  if (top.value === 'draw2') { const target = s.players[s.turn]; drawCards(s, target, 2); event(s, { type: 'penalty', target: target.id, amount: 2 }); advance(s); }
  // Opening wild: the starting player chooses the color in a separate prompt.
  if (top.value === 'wild') s.drawnId = 'opening-color';
}
export function reduce(input: State, actor: string, action: Action, now = Date.now()): State {
  const result = applyAction(input, actor, action, now);
  // Side-game events may be merged without invalidating an in-flight UNO move.
  result.gameVersion = (input.gameVersion || 0) + (['slipper', 'photo_heartbeat'].includes(action.type) ? 0 : 1);
  return result;
}
function applyAction(input: State, actor: string, action: Action, now: number): State {
  const s = structuredClone(input);
  assert(s.phase !== 'closed', 'Bu masa kapatıldı.');
  let p = s.players.find(x => x.id === actor);
  if (action.type === 'join') {
    if (p) return s;
    assert(s.phase === 'lobby', 'Oyun başladı; yeni oyuncu alınmıyor.'); assert(s.players.length < 11, 'Masa dolu.');
    s.players.push(newPlayer(actor, action.name)); return s;
  }
  assert(p || s.hostId === actor, 'Bu masaya üye değilsin.');
  if (action.type === 'close') { assert(actor === s.hostId, 'Yalnızca masa yöneticisi kapatabilir.'); s.phase = 'closed'; s.characters = []; s.photoLeaseUntil = 0; return s; }
  if (action.type === 'photos') {
    assert(actor === s.hostId && s.phase === 'lobby', 'Fotoğraflar yalnızca lobide yönetilebilir.');
    assert(action.ids.length <= 22 && new Set(action.ids).size === action.ids.length && action.ids.every(id => /^[a-zA-Z0-9-]{1,64}$/.test(id)), 'Geçersiz karakter listesi.');
    assert(typeof action.epoch === 'string' && action.epoch.length <= 64, 'Geçersiz oturum.');
    s.characters = action.ids; s.photoEpoch = action.epoch; s.photoLeaseUntil = now + 15000;
    s.players.forEach(x => { if (!s.characters.includes(x.characterId || '')) x.characterId = null; }); return s;
  }
  if (action.type === 'photo_heartbeat') { assert(actor === s.hostId, 'Yetkisiz işlem.'); s.photoLeaseUntil = s.characters.length ? now + 15000 : 0; return s; }
  if (action.type === 'ready') { assert(p && s.phase === 'lobby', 'Hazırlık yalnızca lobide değişir.'); p.ready = action.ready; return s; }
  if (action.type === 'character') {
    assert(p && s.phase === 'lobby', 'Karakter yalnızca lobide değişir.');
    assert(action.id === null || (s.photoLeaseUntil > now && s.characters.includes(action.id)), 'Bu karakter artık kullanılamıyor.');
    assert(action.id === null || !s.players.some(x => x.id !== actor && x.characterId === action.id), 'Bu karakter az önce seçildi.');
    p.characterId = action.id; p.ready = false; return s;
  }
  if (action.type === 'start') { assert(actor === s.hostId && s.phase === 'lobby', 'Oyunu masa yöneticisi başlatır.'); start(s, now); return s; }
  if (action.type === 'rematch') {
    assert(actor === s.hostId && s.phase === 'finished', 'Rövanşı masa yöneticisi açar.');
    const matchFinished = !!s.options.targetScore && s.players.some(x => x.score >= s.options.targetScore);
    if (matchFinished) s.players.forEach(x => { x.score = 0; });
    if (!s.options.targetScore || matchFinished) s.slippers = emptySlippers();
    s.round++; s.phase = 'lobby'; s.players.forEach(x => { x.ready = false; x.hand = []; }); s.pending = null; return s;
  }
  assert(p && s.phase === 'playing', 'Şu an hamle yapılamıyor.');
  if (action.type === 'slipper') {
    assert(action.round === s.round, 'Bu terlik önceki ele ait.');
    assert(action.targetId !== actor && s.players.some(x => x.id === action.targetId), 'Başka bir masa oyuncusunu seç.');
    s.slippers ??= emptySlippers();
    const remaining = (s.slippers.nextAt[actor] || 0) - now;
    assert(remaining <= 0, `Yeni terlik için ${Math.ceil(remaining / 1000)} saniye bekle.`);
    s.slippers.nextAt[actor] = now + SLIPPER_COOLDOWN_MS;
    s.slippers.thrown[actor] = (s.slippers.thrown[actor] || 0) + 1;
    s.slippers.received[action.targetId] = (s.slippers.received[action.targetId] || 0) + 1;
    const previous = s.slippers.combos[action.targetId];
    const combo = previous && now - previous.lastAt <= SLIPPER_COMBO_MS ? previous.count + 1 : 1;
    s.slippers.combos[action.targetId] = { count: combo, lastAt: now };
    event(s, { type: 'slipper', actor, target: action.targetId, amount: combo, at: now });
    return s;
  }
  if (action.type === 'uno') { assert(p.hand.length === 1 && s.vulnerable === actor, 'Tek kart bildirimi beklenmiyor.'); s.vulnerable = null; event(s, { type: 'uno', actor }); return s; }
  if (action.type === 'catch') {
    assert(s.vulnerable && s.vulnerable !== actor, 'Şu an yakalanabilecek oyuncu yok.');
    const target = s.players.find(x => x.id === s.vulnerable)!; drawCards(s, target, 2); s.vulnerable = null;
    event(s, { type: 'catch', actor, target: target.id, amount: 2 }); return s;
  }
  assert(s.players[s.turn].id === actor, 'Şu an sıra sende değil.');
  if (action.type === 'resolve4') {
    assert(s.pending?.target === actor, 'Bekleyen +4 yok.'); const pending = s.pending; const attacker = s.players.find(x => x.id === pending.actor)!;
    s.vulnerable = null;
    if (action.challenge) s.challengeEvidence = { viewer: actor, hand: pending.evidence };
    if (action.challenge && pending.illegal) {
      drawCards(s, attacker, 4); event(s, { type: 'challenge-won', actor, target: attacker.id, amount: 4 });
    } else {
      const amount = action.challenge ? 6 : 4; drawCards(s, p, amount);
      event(s, { type: action.challenge ? 'challenge-lost' : 'penalty', actor: pending.actor, target: actor, amount }); advance(s);
    }
    s.pending = null; if (!attacker.hand.length) finish(s, attacker); return s;
  }
  assert(!s.pending, 'Önce +4 hamlesini kabul et veya itiraz et.');
  s.challengeEvidence = null;
  if (action.type === 'play' && s.drawnId === 'opening-color') {
    assert(action.cardId === 'opening-color' && action.color && COLORS.includes(action.color), 'Başlangıç rengini seç.');
    s.activeColor = action.color; s.drawnId = null; event(s, { type: 'color', actor, color: action.color }); return s;
  }
  assert(s.drawnId !== 'opening-color', 'Önce başlangıç rengini seç.');
  if (action.type === 'draw') {
    assert(!s.drawnId, 'Bu tur zaten kart çektin.'); s.vulnerable = null;
    const before = p.hand.length; drawCards(s, p, 1); const card = p.hand.at(-1);
    event(s, { type: 'draw', actor, amount: p.hand.length - before });
    if (p.hand.length > before && card && matches(card, s.discard.at(-1)!, s.activeColor)) s.drawnId = card.id;
    else advance(s); return s;
  }
  if (action.type === 'pass') { assert(s.drawnId, 'Pas geçmek için önce kart çek.'); advance(s); return s; }
  assert(action.type === 'play', 'Geçersiz hamle.');
  const card = p.hand.find(x => x.id === action.cardId);
  assert(card && matches(card, s.discard.at(-1)!, s.activeColor), 'Bu kart oynanamıyor.');
  assert(!s.drawnId || s.drawnId === card.id, 'Kart çektikten sonra yalnızca çektiğin kartı oynayabilirsin.');
  if (card.color === 'wild') assert(action.color && COLORS.includes(action.color), 'Bir renk seçmelisin.');
  const evidence = [...p.hand]; const illegal = card.value === 'draw4' && p.hand.some(x => x.color === s.activeColor);
  s.vulnerable = null; p.hand = p.hand.filter(x => x.id !== card.id); s.discard.push(card); s.activeColor = card.color === 'wild' ? action.color! : card.color;
  const target = s.players[next(s)]; event(s, { type: 'play', actor, target: target.id, card, color: s.activeColor });
  if (p.hand.length === 1) { if (action.uno) event(s, { type: 'uno', actor }); else s.vulnerable = actor; }
  if (card.value === 'reverse') { s.direction = s.direction === 1 ? -1 : 1; advance(s, s.players.length === 2 ? 2 : 1); }
  else if (card.value === 'skip') advance(s, 2);
  else if (card.value === 'draw2') { drawCards(s, target, 2); advance(s, 2); }
  else if (card.value === 'draw4') { s.pending = { actor, target: target.id, illegal, evidence }; advance(s); }
  else advance(s);
  if (!p.hand.length && !s.pending) finish(s, p);
  return s;
}
export function toView(s: State, userId: string, now = Date.now()): View {
  assert(s.hostId === userId || s.players.some(p => p.id === userId), 'Bu masaya üye değilsin.');
  const { deck, discard, players, pending, challengeEvidence, drawnId, ...rest } = s;
  const me = players.find(p => p.id === userId);
  const playable = me && s.phase === 'playing' && s.players[s.turn]?.id === userId && !pending
    ? me.hand.filter(c => (!drawnId || c.id === drawnId) && matches(c, discard.at(-1) || null, s.activeColor)).map(c => c.id) : [];
  return { ...rest, slippers: s.slippers || emptySlippers(), gameVersion: s.gameVersion || 0, serverTime: now, players: players.map(({ hand, ...p }) => ({ ...p, cardCount: hand.length })), me: me ? { ...me, playable } : null,
    topCard: discard.at(-1) || null, deckCount: deck.length, drawn: !!drawnId, openingColor: drawnId === 'opening-color',
    pending: pending ? { actor: pending.actor, target: pending.target } : null, challengeEvidence: challengeEvidence?.viewer === userId ? challengeEvidence.hand : null };
}
export function botAction(s: State): Action {
  const p = s.players[s.turn];
  if (s.pending) return { type: 'resolve4', challenge: secureRandom() < .22 };
  const color = COLORS.map(c => ({ c, n: p.hand.filter(x => x.color === c).length })).sort((a,b) => b.n-a.n)[0].c;
  if (s.drawnId === 'opening-color') return { type: 'play', cardId: 'opening-color', color };
  const possible = p.hand.filter(c => (!s.drawnId || c.id === s.drawnId) && matches(c, s.discard.at(-1)!, s.activeColor));
  const card = possible.find(c => c.color !== 'wild') || possible.find(c => c.value !== 'draw4') || possible[0];
  return card ? { type: 'play', cardId: card.id, color, uno: true } : { type: s.drawnId ? 'pass' : 'draw' };
}
