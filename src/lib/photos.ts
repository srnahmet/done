// Images never enter persistent storage, game state, logs, or database RPC payloads.
export type Photo = { id: string; data: string };
export async function preparePhoto(file: File): Promise<Photo> {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('JPG, PNG veya WebP fotoğraf seç.');
  if (file.size > 12 * 1024 * 1024) throw new Error('Fotoğraf en fazla 12 MB olabilir.');
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 320;
    const context = canvas.getContext('2d')!; const side = Math.min(bitmap.width, bitmap.height);
    context.drawImage(bitmap, (bitmap.width-side)/2, (bitmap.height-side)/2, side, side, 0, 0, 320, 320);
    return { id: crypto.randomUUID(), data: canvas.toDataURL('image/jpeg', .72) };
  } finally { bitmap.close(); }
}
export function safePhoto(value: unknown): value is Photo {
  if (!value || typeof value !== 'object') return false;
  const p = value as Photo;
  return typeof p.id === 'string' && /^[a-zA-Z0-9-]{1,64}$/.test(p.id) && typeof p.data === 'string' && p.data.length < 180000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.data);
}
