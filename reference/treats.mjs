// Reference ledger for ÐogeTreats v1.2 (p:"dt"), written from the dogex implementation
// (src/indexer/updater/treats.rs and treats_identity.rs). It models what an indexer does with one
// transaction, with the chain parts (addresses, sender, block position) supplied by the caller.
//
// It follows dogex where dogex and the older draft spec differ. Those places are listed in spec.md §9.

import { createHash } from 'node:crypto';

export const ACTIVATION_HEIGHT_MAINNET = 6_496_000; // v1.2; replaced 6,494,000, below which no p:"dt" payload was ever mined
export const MAX_BATCH = 1000; // most recipients one batch transfer (`n`) may pay
export const MAX_SCRIPT_LEN = 83; // Dogecoin Core's default OP_RETURN relay limit, in script bytes
export const DUST_FLOOR_KOINU = 1_000_000; // 0.01 DOGE

const U128_MAX = (1n << 128n) - 1n;
const U32_MAX = 0xffff_ffff;

const FORBIDDEN_KEYS = new Set([
  'deploy', 'mint', 'transfer', 'burn', 'tick', 'max', 'lim', 'amt', 'treat', 'dt', 'dogetreats', 'brc-20', 'drc-20'
]);
const ALLOWED_KEYS = {
  d: ['p', 'op', 't', 'x', 'l', 'pm', 'dw', 'ms', 'me', 'dec'],
  m: ['p', 'op', 't', 'a', 'i'],
  t: ['p', 'op', 't', 'a', 'i', 'n'],
  b: ['p', 'op', 't', 'a', 'i'],
  k: ['p', 'op', 't', 'a', 'i']
};

/** A positive integer with no sign, no leading zero, at most u128. A JSON string only. */
export function parsePositive(v) {
  if (typeof v !== 'string' || !/^[0-9]+$/.test(v)) return null;
  if (v.length > 1 && v.startsWith('0')) return null;
  const n = BigInt(v);
  return n === 0n || n > U128_MAX ? null : n;
}

function parseU32Positive(v) {
  if (typeof v !== 'string' || !/^[0-9]+$/.test(v)) return null;
  if (v.length > 1 && v.startsWith('0')) return null;
  const n = BigInt(v);
  return n === 0n || n > BigInt(U32_MAX) ? null : Number(n);
}

/** `dec`: "0" to "18", no leading zero (v1.1). */
function parseDecimals(v) {
  if (typeof v !== 'string' || !/^(1[0-8]|[0-9])$/.test(v)) return null;
  return Number(v);
}

/** Ticker: exactly 1–8 ASCII letters or digits, no trimming. Returns [lowercase key, display]. */
export function normalizeTicker(raw) {
  if (raw.length < 1 || raw.length > 8 || !/^[A-Za-z0-9]+$/.test(raw)) return null;
  return [raw.toLowerCase(), raw];
}

/** `block:tx`, digits only, no leading zeros, no trimming. */
export function validateAssetId(raw) {
  const m = /^([0-9]+):([0-9]+)$/.exec(raw);
  if (!m) return null;
  if ((m[1].length > 1 && m[1].startsWith('0')) || (m[2].length > 1 && m[2].startsWith('0'))) return null;
  return raw;
}

/**
 * T-CANON (v1.1): the payload is a flat object of string pairs in canonical compact form:
 *   {"k":"v","k":"v",...}
 * Every byte is printable ASCII 0x20-0x7E; no backslash (so no escapes); no white space outside
 * strings; every value is a string; no key appears twice. Returns a plain object or null.
 * This grammar is what JSON.stringify emits for such an object, and it can be parsed identically
 * in any language without a JSON library, so no two indexers can disagree on escapes, surrogates,
 * duplicate keys, number forms or Unicode white space.
 */
const CANON_RE = /^\{"[^"\\]*":"[^"\\]*"(?:,"[^"\\]*":"[^"\\]*")*\}$/;
export function parseCanonical(payload) {
  for (const b of payload) if (b < 0x20 || b > 0x7e) return null;
  const text = String.fromCharCode(...payload);
  if (!CANON_RE.test(text)) return null;
  const obj = Object.create(null);
  for (const m of text.matchAll(/"([^"\\]*)":"([^"\\]*)"/g)) {
    if (Object.prototype.hasOwnProperty.call(obj, m[1])) return null;
    obj[m[1]] = m[2];
  }
  return obj;
}

/**
 * T-SCRIPT (v1.1): the payload of an OP_RETURN script. The script must start with OP_RETURN and
 * then hold only data pushes (opcodes 0x00-0x4e) that decode completely. Any other opcode, or a
 * push that runs past the end of the script, makes the output not a candidate. Returns the
 * concatenated push data, or null.
 */
export function payloadFromScript(script) {
  if (!isOpReturn(script)) return null;
  const pushes = scriptPushes(script, 1);
  if (pushes === null) return null;
  const out = pushes.flatMap((p) => [...p]);
  return out.length ? Uint8Array.from(out) : null;
}

/**
 * Data pushes of a script from byte `start`: opcodes 0x00-0x4e only (OP_0 is an empty push;
 * PUSHDATA1/2/4 are allowed even where a shorter encoding exists). Any other opcode, or a push or
 * length prefix that runs past the end, returns null. Used for T-SCRIPT and T-SENDER-1.
 */
export function scriptPushes(script, start = 0) {
  const pushes = [];
  let i = start;
  while (i < script.length) {
    const op = script[i++];
    let n;
    if (op <= 0x4b) n = op;
    else if (op === 0x4c) { if (i + 1 > script.length) return null; n = script[i]; i += 1; }
    else if (op === 0x4d) { if (i + 2 > script.length) return null; n = script[i] | (script[i + 1] << 8); i += 2; }
    else if (op === 0x4e) { if (i + 4 > script.length) return null; n = (script[i] | (script[i + 1] << 8) | (script[i + 2] << 16)) + script[i + 3] * 0x1000000; i += 4; }
    else return null;
    if (i + n > script.length) return null;
    pushes.push(script.subarray(i, i + n));
    i += n;
  }
  return pushes;
}

/** An OP_RETURN output: any script whose first byte is 0x6a, whatever its length or contents. */
export const isOpReturn = (script) => script.length > 0 && script[0] === 0x6a;

const toHex = (b) => Buffer.from(b).toString('hex');
export const hash160 = (b) => createHash('ripemd160').update(createHash('sha256').update(b).digest()).digest();

/** The 20-byte hash (hex) of a P2PKH script: exactly 76 a9 14 <20 bytes> 88 ac (25 bytes). Else null. */
export function p2pkhHash(script) {
  if (script.length !== 25 || script[0] !== 0x76 || script[1] !== 0xa9 || script[2] !== 0x14 || script[23] !== 0x88 || script[24] !== 0xac) return null;
  return toHex(script.subarray(3, 23));
}

/**
 * T-SENDER, for an indexer that has the previous output (spec §3): the sender hash160 (hex), or
 * null. scriptSig is exactly two data pushes <sig> <key>; the key is 33 or 65 bytes; the signature
 * is at least 2 bytes and ends in 0x01 (SIGHASH_ALL); the spent output is exactly the P2PKH script
 * of hash160(key). The node has already verified the signature on this path. An indexer without
 * the previous output verifies the ECDSA signature instead (not modelled here).
 */
export function provenSender(scriptSig, prevoutScript) {
  const sigScript = typeof scriptSig === 'string' ? hexToBytes(scriptSig) : scriptSig;
  const prev = typeof prevoutScript === 'string' ? hexToBytes(prevoutScript) : prevoutScript;
  const pushes = scriptPushes(sigScript, 0);
  if (pushes === null || pushes.length !== 2) return null;
  const [sig, key] = pushes;
  if ((key.length !== 33 && key.length !== 65) || sig.length < 2 || sig[sig.length - 1] !== 0x01) return null;
  const h = toHex(hash160(key));
  return p2pkhHash(prev) === h ? h : null;
}

/** Parse one OP_RETURN payload. Returns an operation object or null. Amounts are BigInt. */
export function parseOp(payload) {
  const v = parseCanonical(payload);
  if (v === null) return null;
  const keys = Object.keys(v);
  if (keys.some((k) => FORBIDDEN_KEYS.has(k))) return null;
  if (v.p !== 'dt') return null;
  const allowed = ALLOWED_KEYS[v.op];
  if (!allowed || keys.some((k) => !allowed.includes(k))) return null;
  const tk = normalizeTicker(v.t);
  if (!tk) return null;
  const [tick, display] = tk;
  const has = (k) => Object.prototype.hasOwnProperty.call(v, k);

  if (v.op === 'd') {
    const max = parsePositive(v.x);
    if (max === null) return null;
    // A present `l` must be a valid positive integer no larger than `x`, or the deploy is rejected.
    let lim = null;
    if (has('l')) {
      lim = parsePositive(v.l);
      if (lim === null || lim > max) return null;
    }
    let pm = null;
    if (has('pm')) {
      pm = parsePositive(v.pm);
      if (pm === null || pm > max) return null;
    }
    let dw = null;
    if (has('dw')) {
      dw = parseU32Positive(v.dw);
      if (dw === null) return null;
    }
    // v1.2 mint schedule: offsets in blocks from the deploy height. Mints count only at
    // deploy + ms <= height <= deploy + me. me < ms makes the deploy invalid.
    let ms = null;
    if (has('ms')) {
      ms = parseU32Positive(v.ms);
      if (ms === null) return null;
    }
    let me = null;
    if (has('me')) {
      me = parseU32Positive(v.me);
      if (me === null || (ms !== null && me < ms)) return null;
    }
    let dec = 0;
    if (has('dec')) {
      dec = parseDecimals(v.dec);
      if (dec === null) return null;
    }
    return { op: 'd', tick, display, max, lim, pm, dw, ms, me, dec };
  }

  const amt = parsePositive(v.a);
  if (amt === null) return null;
  // v1.1: an `i` that is present but not `digits:digits` rejects the operation.
  let assetId = null;
  if (has('i')) {
    assetId = validateAssetId(v.i);
    if (assetId === null) return null;
  }
  // v1.2 batch transfer: `n` (2 to MAX_BATCH) recipients, each paid `a`.
  let n = null;
  if (has('n')) {
    n = parseU32Positive(v.n);
    if (n === null || n < 2 || n > MAX_BATCH) return null;
  }
  return n === null ? { op: v.op, tick, amt, assetId } : { op: v.op, tick, amt, assetId, n };
}

/** The Treats script length of a payload sent as one push: OP_RETURN + push prefix + data. */
export const hexToBytes = (h) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16));

export const scriptLen = (payloadLen) => 1 + (payloadLen <= 75 ? 1 : 2) + payloadLen;

/**
 * A tx here is { height, txIndex, txid, sender, outputs }.
 *   sender   the P2PKH owner of vin[0], PROVEN by the spend with a SIGHASH_ALL signature; null
 *            when it is not proven (P2SH spender, a pubkey pushed beside a script that needs no
 *            signature, a signature by another key, SIGHASH_NONE/SINGLE/ANYONECANPAY, ...)
 *   outputs  { data: Uint8Array | string } an OP_RETURN with one push
 *            { script: hex string }          a raw OP_RETURN script (T-SCRIPT applies)
 *            { addr: string, value: number } a P2PKH output
 *            { p2sh: string, value: number } a P2SH output (never a recipient)
 *            { other: true, value: number }  any other script (never a recipient)
 *   inputs   optional [{ txid, vout }]: the outpoints the tx spends, all of them, in order (v1.2 locks)
 */
export function newState(activation = ACTIVATION_HEIGHT_MAINNET) {
  return { activation, tokens: new Map(), balances: new Map(), locks: new Map(), activity: [] };
}

const bkey = (assetId, addr) => `${assetId}|${addr}`;
const bal = (s, assetId, addr) => s.balances.get(bkey(assetId, addr)) ?? 0n;
function credit(s, assetId, addr, n) {
  s.balances.set(bkey(assetId, addr), bal(s, assetId, addr) + n);
}
function debit(s, assetId, addr, n) {
  const next = bal(s, assetId, addr) - n;
  if (next === 0n) s.balances.delete(bkey(assetId, addr));
  else s.balances.set(bkey(assetId, addr), next);
}

const isData = (o) => 'data' in o || 'script' in o;
const recipientOf = (o) => (o.value < DUST_FLOOR_KOINU ? null : o.addr ?? null); // P2PKH and >= dust, else null

/** The first non-OP_RETURN output after `vout`. Null if none, or if it is under the dust floor. */
function paired(tx, vout) {
  return pairedAt(tx, vout)?.addr ?? null;
}

/** Like paired(), with the output index: { addr, index } or null. */
function pairedAt(tx, vout) {
  for (let i = vout + 1; i < tx.outputs.length; i++) {
    const o = tx.outputs[i];
    if (isData(o)) continue;
    const addr = recipientOf(o); // only P2PKH outputs carry `addr`; P2SH and other scripts pair to nothing
    return addr === null ? null : { addr, index: i };
  }
  return null;
}

/** The next `n` non-OP_RETURN outputs after `vout` (v1.2 batch). Null unless all n exist and are recipients. */
function pairedMany(tx, vout, n) {
  const out = [];
  for (let i = vout + 1; i < tx.outputs.length && out.length < n; i++) {
    const o = tx.outputs[i];
    if (isData(o)) continue;
    const addr = recipientOf(o);
    if (addr === null) return null;
    out.push(addr);
  }
  return out.length === n ? out : null;
}

/**
 * v1.2 lock settlement (spec §5.6). Runs for every transaction at or above activation, before its
 * operations and whether or not its sender is proven. Each spent outpoint that holds a lock moves
 * its tokens to the tx's first P2PKH output of at least 0.01 DOGE, or back to the lock's owner if
 * there is none. Inputs are settled in input order.
 */
function settleLocks(s, tx) {
  if (s.locks.size === 0) return;
  const firstRecipient = tx.outputs.map((o) => (isData(o) ? null : recipientOf(o))).find((a) => a !== null) ?? null;
  for (const inp of tx.inputs ?? []) {
    const k = `${inp.txid}:${inp.vout}`;
    const lock = s.locks.get(k);
    if (!lock) continue;
    s.locks.delete(k);
    const to = firstRecipient ?? lock.owner;
    credit(s, lock.id, to, lock.amount);
    s.activity.push({ op: 'unlock', id: lock.id, from: lock.owner, to, amount: lock.amount, outpoint: k });
  }
}

function resolveAsset(s, op, inTx) {
  if (op.assetId !== null) {
    if (inTx.get(op.tick) === op.assetId) return op.assetId;
    const t = s.tokens.get(op.assetId);
    return t && t.tick === op.tick ? op.assetId : null;
  }
  return inTx.get(op.tick) ?? null;
}

export function applyTx(s, tx) {
  if (tx.height < s.activation) return;
  settleLocks(s, tx);
  if (tx.sender == null || tx.outputs.length === 0) return;
  const inTx = new Map();
  let sawDeploy = false;

  tx.outputs.forEach((out, vout) => {
    if (!('data' in out) && !('script' in out)) return;
    let payload;
    if ('script' in out) {
      const script = typeof out.script === 'string' ? hexToBytes(out.script) : out.script;
      if (script.length > MAX_SCRIPT_LEN) return;
      payload = payloadFromScript(script);
      if (payload === null) return;
    } else {
      payload = typeof out.data === 'string' ? new TextEncoder().encode(out.data) : out.data;
      if (scriptLen(payload.length) > MAX_SCRIPT_LEN) return;
    }
    const op = parseOp(payload);
    if (!op) return;

    if (op.op === 'd') {
      if (sawDeploy) return;
      const to = paired(tx, vout);
      if (to === null) return;
      const id = `${tx.height}:${tx.txIndex}`;
      if (s.tokens.has(id)) return;
      const pm = op.pm ?? 0n;
      s.tokens.set(id, {
        id, tick: op.tick, display: op.display, max: op.max, lim: op.lim, decimals: op.dec,
        windowEnd: op.dw === null ? null : Math.min(tx.height + op.dw, U32_MAX),
        mintStart: op.ms === null ? null : Math.min(tx.height + op.ms, U32_MAX),
        mintEnd: op.me === null ? null : Math.min(tx.height + op.me, U32_MAX),
        minted: pm, burned: 0n, deployHeight: tx.height, deployTxid: tx.txid, deployer: tx.sender
      });
      if (pm > 0n) credit(s, id, to, pm);
      s.activity.push({ op: 'deploy', id, from: tx.sender, to, amount: pm });
      sawDeploy = true;
      inTx.set(op.tick, id);
      return;
    }

    const id = resolveAsset(s, op, inTx);
    if (id === null) return;
    const tok = s.tokens.get(id);
    if (!tok) return;

    if (op.op === 'm') {
      const to = paired(tx, vout);
      if (to === null) return;
      if (tok.mintStart !== null && tx.height < tok.mintStart) return;
      if (tok.mintEnd !== null && tx.height > tok.mintEnd) return;
      if (tok.windowEnd !== null && tx.height <= tok.windowEnd && tx.sender !== tok.deployer) return;
      if (tok.lim !== null && op.amt > tok.lim) return;
      if (op.amt > tok.max - tok.minted) return;
      tok.minted += op.amt;
      credit(s, id, to, op.amt);
      s.activity.push({ op: 'mint', id, from: tx.sender, to, amount: op.amt });
    } else if (op.op === 't' && op.n !== undefined) {
      const tos = pairedMany(tx, vout, op.n);
      if (tos === null || tos.includes(tx.sender)) return;
      const total = op.amt * BigInt(op.n);
      if (total > U128_MAX || bal(s, id, tx.sender) < total) return;
      debit(s, id, tx.sender, total);
      for (const to of tos) credit(s, id, to, op.amt);
      s.activity.push({ op: 'transfer', id, from: tx.sender, to: tos, amount: total });
    } else if (op.op === 'k') {
      const at = pairedAt(tx, vout);
      if (at === null) return;
      if (bal(s, id, tx.sender) < op.amt) return;
      debit(s, id, tx.sender, op.amt);
      const outpoint = `${tx.txid}:${at.index}`;
      s.locks.set(outpoint, { id, owner: at.addr, amount: op.amt });
      s.activity.push({ op: 'lock', id, from: tx.sender, to: at.addr, amount: op.amt, outpoint });
    } else if (op.op === 't') {
      const to = paired(tx, vout);
      if (to === null || to === tx.sender) return;
      if (bal(s, id, tx.sender) < op.amt) return;
      debit(s, id, tx.sender, op.amt);
      credit(s, id, to, op.amt);
      s.activity.push({ op: 'transfer', id, from: tx.sender, to, amount: op.amt });
    } else if (op.op === 'b') {
      if (bal(s, id, tx.sender) < op.amt) return;
      debit(s, id, tx.sender, op.amt);
      tok.burned += op.amt;
      s.activity.push({ op: 'burn', id, from: tx.sender, to: tx.sender, amount: op.amt });
    }
  });
}

/** Stable, comparable dump of the whole state (BigInts as strings, sorted). */
export function stateDump(s) {
  const tokens = [...s.tokens.values()]
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((t) => ({
      id: t.id, tick: t.tick, max: String(t.max), lim: t.lim === null ? null : String(t.lim), decimals: t.decimals,
      windowEnd: t.windowEnd, mintStart: t.mintStart, mintEnd: t.mintEnd,
      minted: String(t.minted), burned: String(t.burned), deployer: t.deployer
    }));
  const balances = Object.fromEntries([...s.balances.entries()].sort().map(([k, v]) => [k, String(v)]));
  const locks = Object.fromEntries(
    [...s.locks.entries()].sort().map(([k, l]) => [k, { id: l.id, owner: l.owner, amount: String(l.amount) }])
  );
  return { tokens, balances, locks };
}

/**
 * A digest two indexers can compare. SHA-256 (hex) of these lines joined by "\n", sorted:
 *   T <asset id> <ticker lower-case> <max> <minted> <burned>      one per token
 *   B <asset id> <address hash160, lower-case hex> <balance>      one per non-zero balance
 *   L <txid>:<vout> <asset id> <owner hash160> <amount>           one per open lock (v1.2)
 * Amounts are decimal integers. Compute it after the last transaction of a block.
 */
export function stateDigest(s) {
  const lines = [];
  for (const t of s.tokens.values()) lines.push(`T ${t.id} ${t.tick} ${t.max} ${t.minted} ${t.burned}`);
  for (const [k, v] of s.balances) {
    const [asset, addr] = k.split('|');
    lines.push(`B ${asset} ${addr} ${v}`);
  }
  for (const [k, l] of s.locks) lines.push(`L ${k} ${l.id} ${l.owner} ${l.amount}`);
  lines.sort();
  return createHash('sha256').update(lines.join('\n')).digest('hex');
}
