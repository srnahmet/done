import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/client';
import { safePhoto, type Photo } from '../lib/photos';
import { sendEphemeral } from '../lib/ephemeralBroadcast';
import type { Action, View } from '../../supabase/functions/_shared/game';
type Packet = { type: 'photo' | 'alive' | 'clear'; epoch: string; photo?: Photo };
export function usePhotos(view: View | null, userId: string, local: boolean, dispatch: (action: Action) => Promise<void>) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const owned = useRef<Photo[]>([]); const channel = useRef<RealtimeChannel | null>(null);
  const dispatchRef = useRef(dispatch); dispatchRef.current = dispatch;
  const viewRef = useRef(view); viewRef.current = view;
  const lastAlive = useRef(0); const receivedEpoch = useRef('');
  const received = useRef(new Set<string>());
  const isHost = !!view && view.hostId === userId;
  const send = useCallback(async (packet: Packet) => { await sendEphemeral(channel.current, !!supabase?.realtime.isConnected(), packet); }, []);
  const clear = useCallback(() => { owned.current = []; received.current.clear(); setPhotos([]); lastAlive.current = 0; }, []);
  const replace = useCallback(async (next: Photo[]) => {
    const epoch = crypto.randomUUID();
    await dispatchRef.current({ type: 'photos', ids: next.map(p => p.id), epoch });
    owned.current = next; setPhotos(next); lastAlive.current = Date.now();
    await send({ type: 'clear', epoch });
    for (const photo of next) await send({ type: 'photo', epoch, photo });
    await send({ type: 'alive', epoch });
  }, [send]);
  useEffect(() => {
    if (!view || view.phase === 'closed') { clear(); return; }
    if (local) {
      const heartbeat = window.setInterval(() => {
        if (owned.current.length) void dispatchRef.current({ type:'photo_heartbeat' }).catch(clear);
      }, 4000);
      const leave = () => clear(); window.addEventListener('pagehide',leave);
      return () => { clearInterval(heartbeat);window.removeEventListener('pagehide',leave); };
    }
    if (!supabase) return;
    const client = supabase; let disposed = false;
    const photoChannel = client.channel(`done:${view.code}:photos`, { config: { private: true } });
    channel.current = photoChannel;
    photoChannel.on('broadcast', { event: 'media' }, ({ payload }: { payload: Packet }) => {
      if (isHost) return;
      const current = viewRef.current;
      // The topic's INSERT policy permits only the photo-owner host to send.
      if (!current || current.phase === 'closed' || payload.epoch !== current.photoEpoch) return;
      if (receivedEpoch.current !== payload.epoch) { receivedEpoch.current = payload.epoch; received.current.clear(); setPhotos([]); }
      if (payload.type === 'clear') { received.current.clear(); setPhotos([]); }
      else if (payload.type === 'alive') lastAlive.current = Date.now();
      else if (safePhoto(payload.photo) && current.characters.includes(payload.photo.id)) {
        const photo = payload.photo; received.current.add(photo.id); lastAlive.current = Date.now(); setPhotos(old => [...old.filter(p => p.id !== photo.id), photo]);
      }
    }).subscribe(status => { if (status === 'SUBSCRIBED' && !isHost) void request.send({ type:'broadcast', event:'request', payload:{} }); });
    const request = client.channel(`done:${view.code}:requests`, { config: { private: true } });
    request.on('broadcast', { event: 'request' }, async () => {
      if (!isHost || disposed) return;
      const current = viewRef.current!;
      for (const photo of owned.current) { if (disposed) return; await send({ type: 'photo', epoch: current.photoEpoch, photo }); }
      await send({ type: 'alive', epoch: current.photoEpoch });
    }).subscribe(status => { if (status === 'SUBSCRIBED' && !isHost) void request.send({ type:'broadcast', event:'request', payload:{} }); });
    let lastBeat = 0;
    const timer = window.setInterval(() => {
      const current = viewRef.current;
      const beatDue = Date.now() - lastBeat >= 4000;
      if (isHost && owned.current.length && current && beatDue) {
        lastBeat = Date.now();
        void dispatchRef.current({ type: 'photo_heartbeat' }).then(() => send({ type: 'alive', epoch: current.photoEpoch })).catch(() => clear());
      } else if (!isHost) {
        if (Date.now() - lastAlive.current > 15000) { received.current.clear(); setPhotos([]); }
        if (beatDue && current?.characters.some(id => !received.current.has(id))) { lastBeat = Date.now(); void request.send({ type: 'broadcast', event:'request', payload:{} }); }
      }
    }, 1000);
    const verify = () => { if (document.visibilityState === 'visible' && !isHost) { if (Date.now() - lastAlive.current > 15000) setPhotos([]); void request.send({ type: 'broadcast', event:'request', payload:{} }); } };
    const leave = () => { if (isHost) void send({ type: 'clear', epoch: viewRef.current?.photoEpoch || '' }); clear(); };
    document.addEventListener('visibilitychange', verify); window.addEventListener('pagehide', leave);
    return () => { disposed = true; clearInterval(timer); document.removeEventListener('visibilitychange', verify); window.removeEventListener('pagehide', leave); void client.removeChannel(photoChannel); void client.removeChannel(request); channel.current = null; clear(); };
  }, [view?.code, view?.phase === 'closed', userId, isHost, local, clear, send]);
  return { photos, replace, clear };
}
