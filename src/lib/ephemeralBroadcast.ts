import type { RealtimeChannel } from '@supabase/supabase-js';

type Channel = Pick<RealtimeChannel, 'state' | 'send'>;

// The SDK falls back to HTTP when disconnected. Photo packets must use a live socket only.
export async function sendEphemeral(channel: Channel | null, connected: boolean, payload: unknown) {
  if (!connected || channel?.state !== 'joined') return;
  await channel.send({ type: 'broadcast', event: 'media', payload });
}
