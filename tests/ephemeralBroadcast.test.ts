import test from 'node:test';
import assert from 'node:assert/strict';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { sendEphemeral } from '../src/lib/ephemeralBroadcast';

test('photo packets cannot trigger HTTP fallback while socket or channel is disconnected', async () => {
  let calls = 0;
  const channel = { state: 'joined', send: async () => { calls++; return 'ok'; } } as Pick<RealtimeChannel, 'state' | 'send'>;
  await sendEphemeral(channel, false, { photo: 'test-only' });
  channel.state = 'joining'; await sendEphemeral(channel, true, { photo: 'test-only' });
  await sendEphemeral(null, true, { photo: 'test-only' });
  assert.equal(calls, 0);
  channel.state = 'joined'; await sendEphemeral(channel, true, { photo: 'test-only' });
  assert.equal(calls, 1);
});
