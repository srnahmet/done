import test from 'node:test';
import assert from 'node:assert/strict';
import { createRefreshQueue } from '../src/lib/refreshQueue';

test('events received during a request trigger a second fresh snapshot', async () => {
  let release!: () => void; let calls = 0;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const queue = createRefreshQueue(async () => { calls++; if (calls === 1) await gate; });
  const first = queue.refresh();
  await Promise.all(Array.from({length:10}, () => queue.refresh()));
  assert.equal(calls,1);release();await first;
  assert.equal(calls,2);
});
test('leaving a room cancels queued work', async () => {
  let release!: () => void; let calls = 0;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const queue = createRefreshQueue(async () => { calls++; await gate; });
  const first = queue.refresh();await queue.refresh();queue.dispose();release();await first;await queue.refresh();
  assert.equal(calls,1);
});
