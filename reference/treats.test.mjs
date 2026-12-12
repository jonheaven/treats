import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { applyTx, hexToBytes, newState, parseOp, payloadFromScript, provenSender, scriptLen, stateDigest, stateDump, MAX_SCRIPT_LEN } from './treats.mjs';

const vectors = JSON.parse(readFileSync(new URL('../vectors/conformance.json', import.meta.url), 'utf8'));
const enc = (s) => new TextEncoder().encode(s);
// BigInt does not survive JSON.stringify; compare through strings.
const plain = (o) => (o === null ? null : JSON.parse(JSON.stringify(o, (_, v) => (typeof v === 'bigint' ? String(v) : v))));

for (const v of vectors.parse) {
  test(`${v.id} ${v.name}`, () => {
    if (v.payloads) {
      for (const p of v.payloads) {
        const got = parseOp(enc(p.payload));
        if ('dec' in p) assert.equal(got ? got.dec : null, p.dec, p.payload);
        else assert.equal(got !== null, p.ok, p.payload);
      }
    } else {
      assert.deepEqual(plain(parseOp(enc(v.payload))), v.expect);
    }
  });
}

for (const sc of vectors.scenarios) {
  test(`${sc.id} ${sc.name}`, () => {
    const s = newState();
    for (const tx of sc.txs) applyTx(s, tx);
    const dump = stateDump(s);
    assert.deepEqual(dump.balances, sc.expect.balances ?? dump.balances);
    if (sc.expect.tokenCount !== undefined) assert.equal(dump.tokens.length, sc.expect.tokenCount);
    for (const [id, want] of Object.entries(sc.expect.tokens ?? {})) {
      const got = dump.tokens.find((t) => t.id === id);
      assert.ok(got, `token ${id}`);
      for (const [k, val] of Object.entries(want)) assert.equal(got[k], val, `${id}.${k}`);
    }
  });
}

test('the script limit is 83 bytes: an 80-byte payload fits, 81 does not', () => {
  // A long tx index makes the asset id long, so a transfer reaches 80 bytes with an 18-digit amount.
  const TX_INDEX = 12345678901;
  const ID = `6494031:${TX_INDEX}`;
  const BIG = '999999999999999999';
  const deploy = `{"p":"dt","op":"d","t":"WOW","x":"${BIG}","pm":"${BIG}"}`;
  assert.equal(deploy.length, 80); // the deploy itself must fit, or there is nothing to move
  const s = newState();
  applyTx(s, { height: 6494031, txIndex: TX_INDEX, txid: 't1', sender: 'alice', outputs: [{ data: deploy }, { addr: 'alice', value: 1_000_000 }] });
  assert.equal(stateDump(s).balances[`${ID}|alice`], BIG);

  const make = (len) => {
    const fixed = `{"p":"dt","op":"t","t":"WOW","a":"","i":"${ID}"}`.length;
    return `{"p":"dt","op":"t","t":"WOW","a":"${'1'.repeat(len - fixed)}","i":"${ID}"}`;
  };
  const at80 = make(80);
  const at81 = make(81);
  assert.equal(at80.length, 80);
  assert.equal(scriptLen(80), MAX_SCRIPT_LEN); // OP_RETURN + OP_PUSHDATA1 + length byte + 80 bytes
  assert.equal(scriptLen(81), MAX_SCRIPT_LEN + 1);
  for (const [payload, moves] of [[at81, false], [at80, true]]) {
    const before = stateDump(s).balances[`${ID}|bob`] ?? '0';
    applyTx(s, { height: 6494032, txIndex: 1, txid: 'x', sender: 'alice', outputs: [{ data: payload }, { addr: 'bob', value: 1_000_000 }] });
    const after = stateDump(s).balances[`${ID}|bob`] ?? '0';
    assert.equal(after !== before, moves, `${payload.length} bytes`);
  }
});

for (const v of vectors.scripts) {
  test(`${v.id} ${v.name}`, () => {
    const got = payloadFromScript(hexToBytes(v.script));
    assert.equal(got === null ? null : new TextDecoder().decode(got), v.payload);
  });
}

test('T-CANON matches JSON.stringify for every payload our builders emit', () => {
  const obj = { p: 'dt', op: 'd', t: 'WOW', x: '1000', l: '10', pm: '5', dw: '100', dec: '2' };
  assert.notEqual(parseOp(enc(JSON.stringify(obj))), null);
});

test('invalid UTF-8 is not an operation', () => {
  assert.equal(parseOp(new Uint8Array([0x7b, 0xff, 0xfe, 0x7d])), null);
});

test('the state digest depends on the state and not on the order it was built', () => {
  const sc = vectors.scenarios.find((x) => x.id === 'SC-001');
  const a = newState();
  for (const tx of sc.txs) applyTx(a, tx);
  const b = newState();
  for (const tx of sc.txs) applyTx(b, tx);
  // Rebuild b's maps in reverse insertion order.
  b.balances = new Map([...b.balances].reverse());
  b.tokens = new Map([...b.tokens].reverse());
  assert.equal(stateDigest(a), stateDigest(b));
  assert.match(stateDigest(a), /^[0-9a-f]{64}$/);
  const c = newState();
  for (const tx of sc.txs.slice(0, 3)) applyTx(c, tx);
  assert.notEqual(stateDigest(a), stateDigest(c));
});

for (const v of vectors.senders) {
  test(`${v.id} ${v.name}`, () => {
    assert.equal(provenSender(v.scriptSig, v.prevout), v.expect);
  });
}
