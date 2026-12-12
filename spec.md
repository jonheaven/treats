# ÐogeTreats v1.1 specification

**Status:** describes what the **dogex** indexer does (`src/indexer/updater/treats.rs`, `treats_identity.rs`, `tx_context.rs`) and is checked against the same test vectors that other indexers use. Where it differs from the earlier launch draft, [§9](#9-differences-from-the-earlier-draft-and-from-early-dogex-builds) lists the difference. **Hardening release:** the sender proof, the strict `l` rule, P2PKH-only recipients and same-block supply accounting below are rule changes from earlier dogex builds; a lane indexed by those builds must be re-indexed. **v1.1** adds the canonical wire form (`T-CANON`), clean scripts (`T-SCRIPT`), no ticker trimming and a strict `i` ([§9.0](#90-v11-canonical-wire-form)). No `p:"dt"` payload had been mined between the activation height and the v1.1 release, so v1.1 applies from the same activation height and there is one ledger.
**Marker:** `"p":"dt"` · **Container:** `OP_RETURN` · **Mainnet activation:** block **6 494 000**
**Checked by:** [`vectors/conformance.json`](vectors/conformance.json) and [`reference/treats.mjs`](reference/treats.mjs) (`npm test`).

RFC 2119 words (MUST, SHOULD, MAY) are used as usual.

---

## 1. Model

ÐogeTreats is a fungible token standard whose messages live in Dogecoin `OP_RETURN` outputs. One transaction can deploy a token, mint it, move it or burn it. There is **no two-step transfer and no locked balance**: a balance is one integer per `(asset, address)`, and a transfer debits the address that signed the transaction and credits the address of a paired output, in the same transaction.

| Concept | Meaning |
|---|---|
| **Asset** | One deploy. Identified by its **ÐA**, `"{block height}:{index of the deploy tx in its block}"`, for example `6494031:12`. |
| **Ticker** | A display symbol, 1–8 ASCII letters or digits. **Not unique.** Two deploys may use the same ticker and are different assets. |
| **Amounts** | Whole numbers of base units (`u128`). `dec` is display scale only. |
| **Address** | The 20-byte hash of a P2PKH or P2SH output. A balance is keyed by `(ÐA, hash)`. |

The ledger is separate from DRC-20. A Treats balance and a DRC-20 balance never mix, even for the same ticker.

---

## 2. Recognition

A transaction is read only if **all** hold:

1. Block height ≥ the activation height (mainnet **6 494 000**; dogex lets an environment variable override it for tests).
2. It is not a coinbase and has at least one output.
3. Its **sender** is proven ([§3](#3-sender-and-recipient)). If not, the whole transaction is ignored.

An **`OP_RETURN` output** is any output whose script starts with the byte `0x6a`, whatever its length or contents. A **P2PKH output** is exactly the 25-byte script `76 a9 14 <20-byte hash> 88 ac`. A **data push** is an opcode from `0x00` to `0x4e` with all of its bytes present: `OP_0` is an empty push, and `OP_PUSHDATA1/2/4` count even where a shorter encoding exists. These three definitions are used everywhere below.

Then every output is visited in ascending index order. An output is a candidate only if:

- it is an `OP_RETURN` whose **whole script is at most 83 bytes** (Dogecoin Core's default relay limit: `OP_RETURN`, a push prefix, and up to 80 data bytes when sent as one push);
- **`T-SCRIPT`:** after the `OP_RETURN` byte (`0x6a`) the script holds **only data pushes**, opcodes `0x00`–`0x4e` (direct pushes, `OP_PUSHDATA1/2/4`; `OP_0` pushes nothing), and every push decodes completely. Any other opcode, including `OP_1`–`OP_16` and `OP_1NEGATE`, or a push or length prefix that runs past the end of the script, makes the output **not a candidate**. (Earlier text said non-push opcodes were skipped; libraries disagree on what counts as a push and on what to do with a truncated push, so v1.1 refuses both.) and
- its **payload**, the concatenation of the push data in order, is not empty.

The payload must parse as in [§4](#4-wire-format). Anything else is silently ignored, and an ignored output does not affect the others.

---

## 3. Sender and recipient

**Sender.** The P2PKH owner of the output spent by `vin[0]`, **proven by that spend**. All of these must hold, or the whole transaction is ignored:

| Rule | |
|---|---|
| `T-SENDER-1` | `vin[0].scriptSig` is exactly two data pushes, `<signature> <public key>`, with no other opcode and no witness. The key is 33 or 65 bytes; the signature is at least 2 bytes. An extra `OP_0` is a third push, so the input is refused. |
| `T-SENDER-2` | The signature's type byte (its last byte) is exactly `0x01` (`SIGHASH_ALL`). The sender has then signed every output, including the `OP_RETURN`, so a relayer cannot change the amount or the recipient. `NONE`, `SINGLE` and `ANYONECANPAY` are refused, and so is every other byte, including values such as `0x41` that legacy validation would treat like `ALL`. |
| `T-SENDER-3` | The key owns the spent output. An indexer that has the previous output MUST check it is exactly `OP_DUP OP_HASH160 <hash160(key)> OP_EQUALVERIFY OP_CHECKSIG` (the node has already verified the signature). An indexer that does not MUST verify the ECDSA signature against the transaction's legacy sighash, with that P2PKH script as the script code. Both give the same answer for any confirmed transaction. |

Vectors `SN-001` to `SN-015` (`provenSender` in the reference) cover the path with the previous output. The sender is `hash160(key)`. It MUST NOT be inferred from a public key that merely appears in the scriptSig: anyone can copy a key into a script that needs no signature, and an indexer that believed it would let them spend someone else's balance. A P2SH spender (multisig, Doginals-style scripts) is not supported in v1.

**Recipient pairing.** `d`, `m` and `t` are bound to the first output **after** the `OP_RETURN` that is not itself an `OP_RETURN`. Then:

| Rule | |
|---|---|
| `T-PAIR-1` | If there is no such output, the operation is void. |
| `T-PAIR-2` | If that output holds less than **1 000 000 koinu (0.01 DOGE)**, the operation is void. The search does **not** continue to a later output. |
| `T-PAIR-3` | If that output is not **P2PKH** (the exact 25-byte script above), the operation is void. (A P2SH recipient could never spend what it received, because senders must be P2PKH, so it is refused rather than allowed to burn tokens.) |
| `T-PAIR-4` | Pairing is per `OP_RETURN`. Two `OP_RETURN`s in a row both pair to the same following output. |
| `T-PAIR-5` | Every `OP_RETURN` output is skipped when looking for the recipient, including one that is not a candidate (over 83 bytes, or not made of data pushes) (`SC-025`). |

`b` (burn) needs no recipient.

---

## 4. Wire format

**`T-CANON` (canonical compact form).** The payload MUST match this grammar exactly, byte for byte:

```
payload = "{" pair *( "," pair ) "}"
pair    = DQUOTE str DQUOTE ":" DQUOTE str DQUOTE
str     = *( %x20-21 / %x23-5B / %x5D-7E )   ; printable ASCII except " and \
```

So: every byte is printable ASCII (`0x20`–`0x7E`); there is **no backslash anywhere** (no escapes, so no `\u` forms and no surrogates); **no white space outside strings**; every value is a **string** (no numbers, `null`, arrays or objects); and **no key appears twice** (a duplicate key makes the payload invalid). This is exactly what `JSON.stringify` emits for a flat object of strings, so wallets need do nothing special, and any language can parse it with a few lines and no JSON library. It closes every place where JSON libraries disagree: lone surrogates (JavaScript accepts `"\ud800"`, serde rejects it), duplicate keys, number forms, a byte-order mark and Unicode white space.

| Key | Used by | Meaning |
|---|---|---|
| `p` | all | MUST be the string `"dt"` |
| `op` | all | `"d"` deploy · `"m"` mint · `"t"` transfer · `"b"` burn |
| `t` | all | ticker (string) |
| `x` | `d` | maximum supply, base units |
| `l` | `d`, optional | per-mint limit |
| `pm` | `d`, optional | premine, credited to the paired recipient |
| `dw` | `d`, optional | deployer-only mint window, in blocks |
| `dec` | `d`, optional | decimals 0–18, default 0 |
| `a` | `m` `t` `b` | amount, base units |
| `i` | `m` `t` `b`, optional | ÐA of the asset |

**Allowed keys per op are exact:** `d` = `p op t x l pm dw dec`; `m`, `t`, `b` = `p op t a i`. Any other key makes the whole payload invalid. The keys `deploy mint transfer burn tick max lim amt treat dt dogetreats brc-20 drc-20` are explicitly forbidden (so a BRC-20 or DRC-20 message is never read as Treats).

**Ticker (`t`).** Exactly 1–8 ASCII letters or digits, **not trimmed** (a space makes it invalid). Compared lower-cased; the original case is kept for display. Tickers are not unique: a wallet or market MUST show the ÐA next to the ticker and MUST NOT resolve a ticker to an asset by name alone.

**Positive integers (`x`, `l`, `pm`, `a`).** A JSON **string** of ASCII digits, no sign, no leading zero, value from 1 to 2¹²⁸−1. A JSON number is not accepted.

**`dw`.** The same grammar, but at most 2³²−1.

**`dec`.** `"0"` to `"18"`, no leading zero (`"05"` is invalid, and so is the deploy).

**`i`.** `digits:digits`, no leading zeros, not trimmed. If `i` is present but not of that form, **the operation is invalid** (v1.0 treated it as absent, which let a mistyped id silently fall back to a same-transaction deploy).

**Size.** Typical sizes: transfer about 39 bytes, deploy with premine about 66. There is no room for fields beyond these.

---

## 5. Operations

All checks happen in the order the outputs appear. A failed operation changes nothing and does not stop later ones.

### 5.1 Deploy `d`

Valid if, in addition to [§4](#4-wire-format):

- `x` parses; `pm`, if present, parses and is ≤ `x`; `dw` and `dec`, if present, parse. (Any of these failing makes the deploy invalid.)
- `l`, if present, parses and is ≤ `x`. **If it is present and does not, the deploy is invalid.** (An earlier build treated a bad `l` as "no limit", so a mistyped deploy got an unlimited per-mint cap.)
- It is the **first successful deploy in this transaction**. A later `d` in the same transaction is ignored.
- The paired recipient exists ([§3](#3-sender-and-recipient)).

Effect: a new asset with ÐA `"{height}:{tx index}"`. The deployer is the sender. `minted = pm` (zero if absent), and `pm` is credited to the paired recipient. A window end is stored as `min(height + dw, 2³²−1)`.

### 5.2 Mint `m`

Valid if the asset resolves ([§6](#6-asset-resolution)), the paired recipient exists, and:

- if the asset has a window and `height ≤ window end`, the sender is the deployer;
- if the asset has a limit, `a ≤ limit`;
- `a ≤ max − minted`. **There is no cutting to fit:** a mint larger than what remains fails whole.

Effect: `minted += a`; the **paired recipient** is credited. The sender is not credited.

### 5.3 Transfer `t`

Valid if the asset resolves, the paired recipient exists, the recipient is **not the sender**, and the sender's balance ≥ `a`.

Effect: sender −`a`, recipient +`a`, atomically.

### 5.4 Burn `b`

Valid if the asset resolves and the sender's balance ≥ `a`. Effect: sender −`a`, `burned += a`. `minted` is unchanged; circulating supply is `minted − burned`.

---

## 6. Asset resolution

- With `i`: it matches if the asset was deployed **earlier in this same transaction** with that ÐA and the same ticker, or if an asset with that ÐA exists and its ticker is the operation's ticker.
- Without `i`: it matches only an asset deployed **earlier in this same transaction** with that ticker.

So a mint or transfer outside the deploy transaction MUST carry `i`.

---

## 7. State and order

Per asset: ÐA, ticker, max, limit (or none), decimals, window end (or none), minted, burned, deploy height, deploy txid, deployer. Per `(ÐA, address hash)`: an integer balance; zero balances are removed.

Order: block height ascending, transaction index ascending, output index ascending. A later operation sees the effect of an earlier one, **including inside one block and inside one transaction**: balances *and* the token's `minted` / `burned` totals. (An earlier build read token totals from before the block, so two mints in the same block each saw the full remaining supply and could mint past `x`; vectors `SC-020` and `SC-021` pin the correct behaviour.) Reorgs are handled by undoing a block's records.

---

## 8. Conformance

Run `npm test`. An implementation conforms if it produces the expected state for every vector in `vectors/conformance.json`, the expected payload (or none) for every entry in its `scripts` list, and the expected sender (or none) for every entry in its `senders` list. Two indexers compare whole ledgers with `stateDigest` in the reference: SHA-256 over sorted `T` and `B` lines, computed after the last transaction of a block. An indexer SHOULD serve it with the height and block hash, so wallets can check that two indexers agree. The vectors include the hardening cases in [§9.1](#91-hardening-rule-changes): an implementation that does not reject them is not conformant.

---

## 9. Differences from the earlier draft and from early dogex builds

### 9.0 v1.1 canonical wire form

| Change | Why |
|---|---|
| `T-CANON`: canonical compact JSON, ASCII only, no escapes, strings only, no duplicate keys | JSON libraries disagree on lone surrogates, duplicate keys and white space. A deploy plus a mint whose `i` was `"\ud800"` was a mint in the JavaScript reference and nothing in dogex (`P-027`–`P-033`, `SC-023`). |
| `T-SCRIPT`: only data pushes after `OP_RETURN`, all complete | What is a "push" (`OP_1`–`OP_16`?) and what a truncated push means differed by library (`S-001`–`S-010`, `SC-024`). |
| Ticker and `i` are not trimmed | The trim set differed between Rust and JavaScript (U+FEFF, U+0085). With ASCII-only payloads trimming bought nothing (`P-020`). |
| A present, malformed `i` rejects the operation | It used to be dropped (`P-013`, `P-014`). |
| `dec` has no leading zero | One spelling per value (`P-008`). |

### 9.0.1 Guidance for fair launches (not a rule)

A deploy with no `l` lets the first minter take the whole supply in one transaction. A public fair mint SHOULD set `l`. A bonding-curve launch SHOULD put the supply in `pm` to the curve's vault and SHOULD NOT also open a public mint. The vault and its signer are outside this protocol: Treats proves who owns what, not that a curve paid fairly.

### 9.1 Hardening (rule changes)

| Change | Why |
|---|---|
| Sender must be **proven** ([§3](#3-sender-and-recipient)) | Early builds took the sender from a public key pushed in the scriptSig, with no signature check. Spending a script that needs no signature while pushing someone else's key would have been believed (vectors `SC-016`, `SC-017`). |
| `SIGHASH_ALL` required | A signature that does not cover the outputs lets a relayer rewrite the operation (`SC-018`). |
| A present, invalid `l` rejects the deploy | It used to become "no limit" (`P-003`, `P-004`, `P-025`, `SC-014`). |
| Recipients must be P2PKH | A P2SH recipient could not spend its balance (`SC-019`). |
| Token totals are read from this block's pending state | Two mints in one block or transaction could exceed `x` (`SC-020`, `SC-021`); a same-transaction deploy-then-mint did not work (`SC-007`). |

### 9.2 Behaviour the draft did not describe

- Pairing binds to the first non-`OP_RETURN` output after the operation, not "the output that immediately follows"; consecutive operations share it (`SC-004`, `SC-005`); an under-dust output voids the operation without looking further (`SC-003`).
- A non-P2PKH recipient voids the operation (`SC-013`, `SC-019`).
- Balances are keyed by hash160 alone. P2PKH is the only type that can hold or send a balance, so there is nothing to collide with.

## 10. Sources

- dogex: `src/indexer/updater/treats.rs` (it runs this repo's `vectors/conformance.json` against the real indexer), `src/treats_identity.rs`, `src/indexer/protocol_activation.rs`, `src/dogetag.rs` (payload extraction), `src/indexer/tx_context.rs` (`proven_p2pkh_sender_hash160`).
- The earlier launch draft (private notes), which this document supersedes.
- Dogecoin Core relay limit: `MAX_OP_RETURN_RELAY = 83` script bytes (relay policy, not consensus).
