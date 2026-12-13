import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const { makeCircle, isValidCircle } = await import('../src/draw.js');
const { verifyInitData, hmac, toHex } = await import('../src/auth.js');
const { buildConfig } = await import('../src/participants.js');

const example = JSON.parse(readFileSync(new URL('../participants.example.json', import.meta.url), 'utf8'));

const SEVEN = ['viktor', 'yana', 'valeriia', 'violetta', 'artem', 'dmytro', 'bohdan'];
const EXCLUSIONS = [['yana', 'dmytro'], ['yana', 'violetta'], ['yana', 'viktor'], ['violetta', 'artem']];

test('every drawn circle respects all rules', () => {
  const seen = new Set();
  for (let run = 0; run < 3000; run++) {
    const circle = makeCircle(SEVEN, EXCLUSIONS);
    assert.ok(isValidCircle(circle, SEVEN, EXCLUSIONS));
    for (const [giver, receiver] of Object.entries(circle)) {
      assert.notEqual(giver, receiver, 'nobody gifts themselves');
      assert.notEqual(circle[receiver], giver, 'no mutual pairs');
      for (const [a, b] of EXCLUSIONS) {
        assert.ok(!(giver === a && receiver === b) && !(giver === b && receiver === a), `${giver} → ${receiver} is excluded`);
      }
    }
    seen.add(JSON.stringify(circle));
  }
  // 96 valid circles exist; 3000 draws should hit most of them (randomness check)
  assert.ok(seen.size > 80, `only ${seen.size} different circles`);
});

test('isValidCircle rejects broken circles', () => {
  const two = { viktor: 'valeriia', valeriia: 'viktor', yana: 'artem', artem: 'bohdan', bohdan: 'dmytro', dmytro: 'violetta', violetta: 'yana' };
  assert.equal(isValidCircle(two, SEVEN, []), false, 'two separate loops');
  const excluded = { viktor: 'yana', yana: 'artem', artem: 'bohdan', bohdan: 'dmytro', dmytro: 'violetta', violetta: 'valeriia', valeriia: 'viktor' };
  assert.equal(isValidCircle(excluded, SEVEN, EXCLUSIONS), false, 'viktor → yana is excluded');
});

test('impossible exclusions fail loudly', () => {
  assert.throws(() => makeCircle(['a', 'b', 'c'], [['a', 'b']], Math.random, 500));
});

test('participants config is validated', () => {
  const cfg = buildConfig(example);
  assert.equal(cfg.byUsername.get('olena_username').id, 'olena');
  assert.throws(() => buildConfig({ ...example, adminId: 'nobody' }));
  assert.throws(() => buildConfig({ ...example, exclusions: [['olena', 'ghost']] }));
});

const TOKEN = '123456:TEST-token';

async function sign(fields) {
  const params = new URLSearchParams(fields);
  const dcs = [...params.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join('\n');
  const secret = await hmac(new TextEncoder().encode('WebAppData'), TOKEN);
  params.set('hash', toHex(await hmac(secret, dcs)));
  return params.toString();
}

test('initData: valid signature is accepted', async () => {
  const initData = await sign({ auth_date: String(Math.floor(Date.now() / 1000)), query_id: 'x', user: JSON.stringify({ id: 42, username: 'Yana_X' }) });
  const user = await verifyInitData(initData, TOKEN);
  assert.equal(user.id, 42);
});

test('initData: tampered, foreign or old data is rejected', async () => {
  const now = Math.floor(Date.now() / 1000);
  const good = await sign({ auth_date: String(now), user: JSON.stringify({ id: 42, username: 'yana' }) });
  const tampered = good.replace('42', '43');
  assert.equal(await verifyInitData(tampered, TOKEN), null);
  assert.equal(await verifyInitData(good, '999:other-token'), null);
  const old = await sign({ auth_date: String(now - 3 * 24 * 3600), user: JSON.stringify({ id: 42 }) });
  assert.equal(await verifyInitData(old, TOKEN), null);
  assert.equal(await verifyInitData('', TOKEN), null);
});
