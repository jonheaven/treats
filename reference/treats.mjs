// Reference ledger for ÐogeTreats v1 (p:"dt"), written from the dogex implementation
// (src/indexer/updater/treats.rs and treats_identity.rs). It models what an indexer does with one
// transaction, with the chain parts (addresses, sender, block position) supplied by the caller.
//
// It follows dogex where dogex and the older draft spec differ. Those places are listed in spec.md §9.

import { createHash } from 'node:crypto';

export const ACTIVATION_HEIGHT_MAINNET = 6_494_000;
export const MAX_SCRIPT_LEN = 83; // Dogecoin Core's default OP_RETURN relay limit, in script bytes
export const DUST_FLOOR_KOINU = 1_000_000; // 0.01 DOGE

const U128_MAX = (1n << 128n) - 1n;
const U32_MAX = 0xffff_ffff;

// Rust's str::trim() removes Unicode White_Space, which is not the same set as JS's String.trim()
// (JS also strips U+FEFF). Use the Rust set.
const RUST_WS_CODES = new Set([
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680, 0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
  ...Array.from({ length: 11 }, (_, i) => 0x2000 + i)
]);
function rustTrim(s) {
  const chars = [...s];
  let lo = 0;
  let hi = chars.length;
  while (lo < hi && RUST_WS_CODES.has(chars[lo].codePointAt(0))) lo++;
  while (hi > lo && RUST_WS_CODES.has(chars[hi - 1].codePointAt(0))) hi--;
  return chars.slice(lo, hi).join('');
}

const FORBIDDEN_KEYS = new Set([
  'deploy', 'mint', 'transfer', 'burn', 'tick', 'max', 'lim', 'amt', 'treat', 'dt', 'dogetreats', 'brc-20', 'drc-20'
]);
const ALLOWED_KEYS = {
  d: ['p', 'op', 't', 'x', 'l', 'pm', 'dw', 'dec'],
  m: ['p', 'op', 't', 'a', 'i'],
  t: ['p', 'op', 't', 'a', 'i'],
  b: ['p', 'op', 't', 'a', 'i']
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

/** dogex accepts leading zeros here ("05" is 5), unlike the other numeric fields. */
function parseDecimals(v) {
  if (typeof v !== 'string' || !/^[0-9]+$/.test(v)) return null;
  const n = BigInt(v);
  return n > 18n ? null : Number(n);
}

/** Ticker: trimmed, 1–8 ASCII letters or digits. Returns [lowercase key, display]. */
export function normalizeTicker(raw) {
  const t = rustTrim(raw);
  if (t.length < 1 || t.length > 8 || !/^[A-Za-z0-9]+$/.test(t)) return null;
  return [t.toLowerCase(), t];
}

/** `block:tx`, digits only, no leading zeros. */
export function validateAssetId(raw) {
  const s = rustTrim(raw);
  const m = /^([0-9]+):([0-9]+)$/.exec(s);
  if (!m) return null;
  if ((m[1].length > 1 && m[1].startsWith('0')) || (m[2].length > 1 && m[2].startsWith('0'))) return null;
  return s;
}

/** Parse one OP_RETURN payload. Returns an operation object or null. Amounts are BigInt. */
export function parseOp(payload) {
  let v;
  try {
    v = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(payload));
  } catch {
    return null;
  }
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return null;
  const keys = Object.keys(v);
  if (keys.some((k) => FORBIDDEN_KEYS.has(k))) return null;
  if (v.p !== 'dt') return null;
  if (typeof v.op !== 'string') return null;
  const allowed = ALLOWED_KEYS[v.op];
  if (!allowed || keys.some((k) => !allowed.includes(k))) return null;
  if (typeof v.t !== 'string') return null;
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
    let dec = 0;
    if (has('dec')) {
      dec = parseDecimals(v.dec);
      if (dec === null) return null;
    }
    return { op: 'd', tick, display, max, lim, pm, dw, dec };
  }

  const amt = parsePositive(v.a);
  if (amt === null) return null;
  // An `i` that is present but not `digits:digits` is treated as absent.
  const assetId = has('i') && typeof v.i === 'string' ? validateAssetId(v.i) : null;
  return { op: v.op, tick, amt, assetId };
}

/** The Treats script length of a payload sent as one push: OP_RETURN + push prefix + data. */
export const scriptLen = (payloadLen) => 1 + (payloadLen <= 75 ? 1 : 2) + payloadLen;

/**
 * A tx here is { height, txIndex, txid, sender, outputs }.
 *   sender   the P2PKH owner of vin[0], PROVEN by the spend with a SIGHASH_ALL signature; null
 *            when it is not proven (P2SH spender, a pubkey pushed beside a script that needs no
 *            signature, a signature by another key, SIGHASH_NONE/SINGLE/ANYONECANPAY, ...)
 *   outputs  { data: Uint8Array | string } an OP_RETURN with one push
 *            { addr: string, value: number } a P2PKH output
 *            { p2sh: string, value: number } a P2SH output (never a recipient)
 *            { other: true, value: number }  any other script (never a recipient)
 */
export function newState(activation = ACTIVATION_HEIGHT_MAINNET) {
  return { activation, tokens: new Map(), balances: new Map(), activity: [] };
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

/** The first non-OP_RETURN output after `vout`. Null if none, or if it is under the dust floor. */
function paired(tx, vout) {
  for (let i = vout + 1; i < tx.outputs.length; i++) {
    const o = tx.outputs[i];
    if ('data' in o) continue;
    if (o.value < DUST_FLOOR_KOINU) return null;
    return o.addr ?? null; // only P2PKH outputs carry `addr`; P2SH and other scripts pair to nothing
  }
  return null;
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
  if (tx.height < s.activation || tx.sender == null || tx.outputs.length === 0) return;
  const inTx = new Map();
  let sawDeploy = false;

  tx.outputs.forEach((out, vout) => {
    if (!('data' in out)) return;
    const payload = typeof out.data === 'string' ? new TextEncoder().encode(out.data) : out.data;
    if (scriptLen(payload.length) > MAX_SCRIPT_LEN) return;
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
      if (tok.windowEnd !== null && tx.height <= tok.windowEnd && tx.sender !== tok.deployer) return;
      if (tok.lim !== null && op.amt > tok.lim) return;
      if (op.amt > tok.max - tok.minted) return;
      tok.minted += op.amt;
      credit(s, id, to, op.amt);
      s.activity.push({ op: 'mint', id, from: tx.sender, to, amount: op.amt });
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
      windowEnd: t.windowEnd, minted: String(t.minted), burned: String(t.burned), deployer: t.deployer
    }));
  const balances = Object.fromEntries([...s.balances.entries()].sort().map(([k, v]) => [k, String(v)]));
  return { tokens, balances };
}

/**
 * A digest two indexers can compare. SHA-256 (hex) of these lines joined by "\n", sorted:
 *   T <asset id> <ticker lower-case> <max> <minted> <burned>      one per token
 *   B <asset id> <address hash160, lower-case hex> <balance>      one per non-zero balance
 * Amounts are decimal integers. Compute it after the last transaction of a block.
 */
export function stateDigest(s) {
  const lines = [];
  for (const t of s.tokens.values()) lines.push(`T ${t.id} ${t.tick} ${t.max} ${t.minted} ${t.burned}`);
  for (const [k, v] of s.balances) {
    const [asset, addr] = k.split('|');
    lines.push(`B ${asset} ${addr} ${v}`);
  }
  lines.sort();
  return createHash('sha256').update(lines.join('\n')).digest('hex');
}
