export type SeatPoint = { x: number; y: number };

/** Distances weighted by seat dimensions keep a crowded ellipse readable at its narrow ends. */
export function tableSeats(count: number, width: number, height: number, seatWidth: number, seatHeight: number, selfIndex = -1): SeatPoint[] {
  if (count < 1) return [];
  const rx = Math.max(0, width / 2 - seatWidth / 2 - 16);
  const ry = Math.max(0, height / 2 - seatHeight / 2 - 25);
  const start = selfIndex >= 0 ? Math.PI / 2 : -Math.PI / 2;
  const samples = Array.from({ length: 721 }, (_, i) => {
    const angle = start + i / 720 * Math.PI * 2;
    return { x: width / 2 + rx * Math.cos(angle), y: height / 2 + ry * Math.sin(angle) };
  });
  const lengths = [0];
  for (let i = 1; i < samples.length; i++) lengths.push(lengths[i - 1] + Math.max(Math.abs(samples[i].x - samples[i - 1].x) / seatWidth, Math.abs(samples[i].y - samples[i - 1].y) / seatHeight));
  const perimeter = lengths.at(-1)!;
  return Array.from({ length: count }, (_, i) => {
    const distance = ((i - Math.max(0, selfIndex) + count) % count) / count * perimeter;
    const index = lengths.findIndex(length => length >= distance);
    if (index < 1) return samples[0];
    const fraction = (distance - lengths[index - 1]) / (lengths[index] - lengths[index - 1]);
    return { x: samples[index - 1].x + (samples[index].x - samples[index - 1].x) * fraction,
      y: samples[index - 1].y + (samples[index].y - samples[index - 1].y) * fraction };
  });
}

export function tableLayout(count: number, width: number, selfIndex = -1) {
  const narrow = width < 520;
  const crowded = count > 8;
  const seatWidth = narrow ? 92 : width < 760 ? 112 : 144;
  const seatHeight = narrow ? 112 : 142;
  let height = narrow ? (crowded ? 760 : 620) : crowded ? 720 : 610;
  let seats = tableSeats(count, width, height, seatWidth, seatHeight, selfIndex);
  // A tall phone table grows to fit all portraits instead of shrinking names into unreadable text.
  const overlaps = () => seats.some((seat, i) => seats.some((other, j) => j > i &&
    Math.abs(seat.x - other.x) < seatWidth + 4 && Math.abs(seat.y - other.y) < seatHeight + 4));
  while (overlaps() && height < 1600) {
    height += 20;
    seats = tableSeats(count, width, height, seatWidth, seatHeight, selfIndex);
  }
  return { narrow, crowded, seatWidth, seatHeight, height, seats };
}
