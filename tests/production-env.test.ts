import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const run = (url: string, key: string) => spawnSync(process.execPath, ['scripts/check-production-env.mjs'], {
  env: { ...process.env, VITE_SUPABASE_URL: url, VITE_SUPABASE_PUBLISHABLE_KEY: key }, encoding: 'utf8',
});
test('release preflight rejects missing configuration and server secrets', () => {
  assert.notEqual(run('', '').status, 0);
  assert.notEqual(run('https://test-project.supabase.co', 'sb_secret_test').status, 0);
  assert.notEqual(run('http://test-project.supabase.co', 'sb_publishable_test').status, 0);
  assert.equal(run('https://test-project.supabase.co', 'sb_publishable_test').status, 0);
});
