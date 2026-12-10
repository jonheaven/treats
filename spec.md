# ÐogeTreats v1 specification

**Status:** describes what the **dogex** indexer does (`src/indexer/updater/treats.rs`, `treats_identity.rs`, `tx_context.rs`) and is checked against the same test vectors that other indexers use. Where it differs from the earlier launch draft in `dogenals/spec`, [§9](#9-differences-from-the-earlier-draft-and-from-early-dogex-builds) lists the difference. **Hardening release:** the sender proof, the strict `l` rule, P2PKH-only recipients and same-block supply accounting below are rule changes from earlier dogex builds; a lane indexed by those builds must be re-indexed.
**Marker:** `"p":"dt"` · **Container:** `OP_RETURN` · **Mainnet activation:** block **6 142 069**
**Checked by:** [`vectors/conformance.json`](vectors/conformance.json) and [`reference/treats.mjs`](reference/treats.mjs) (`npm test`).

RFC 2119 words (MUST, SHOULD, MAY) are used as usual.

---

## 1. Model

ÐogeTreats is a fungible token standard whose messages live in Dogecoin `OP_RETURN` outputs. One transaction can deploy a token, mint it, move it or burn it. There is **no two-step transfer and no locked balance**: a balance is one integer per `(asset, address)`, and a transfer debits the address that signed the transaction and credits the address of a paired output, in the same transaction.

| Concept | Meaning |
|---|---|
| **Asset** | One deploy. Identified by its **ÐA**, `"{block height}:{index of the deploy tx in its block}"`, for example `6142100:12`. |
| **Ticker** | A display symbol, 1–8 ASCII letters or digits. **Not unique.** Two deploys may use the same ticker and are different assets. |
| **Amounts** | Whole numbers of base units (`u128`). `dec` is display scale only. |
| **Address** | The 20-byte hash of a P2PKH or P2SH output. A balance is keyed by `(ÐA, hash)`. |

The ledger is separate from DRC-20. A Treats balance and a DRC-20 balance never mix, even for the same ticker.

---

## 2. Recognition

A transaction is read only if **all** hold:

1. Block height ≥ the activation height (mainnet **6 142 069**; dogex lets an environment variable override it for tests).
2. It is not a coinbase and has at least one output.
3. Its **sender** is proven ([§3](#3-sender-and-recipient)). If not, the whole transaction is ignored.

Then every output is visited in ascending index order. An output is a candidate only if:

- it is an `OP_RETURN` whose **whole script is at most 83 bytes** (Dogecoin Core's default relay limit: `OP_RETURN`, a push prefix, and up to 80 data bytes when sent as one push); and
- its **payload**, the concatenation of every data push after the `OP_RETURN` (opcodes that are not pushes are skipped), is not empty.

The payload must parse as in [§4](#4-wire-format). Anything else is silently ignored, and an ignored output does not affect the others.

---

## 3. Sender and recipient

**Sender.** The P2PKH owner of the output spent by `vin[0]`, **proven by that spend**. All of these must hold, or the whole transaction is ignored:

| Rule | |
|---|---|
| `T-SENDER-1` | `vin[0].scriptSig` is exactly two data pushes, `<signature> <public key>`, with no other opcode and no witness. The key is 33 or 65 bytes. |
| `T-SENDER-2` | The signature's type byte is `0x01` (`SIGHASH_ALL`). The sender has then signed every output, including the `OP_RETURN`, so a relayer cannot change the amount or the recipient. `NONE`, `SINGLE` and `ANYONECANPAY` are refused. |
| `T-SENDER-3` | The key owns the spent output. An indexer that has the previous output MUST check it is exactly `OP_DUP OP_HASH160 <hash160(key)> OP_EQUALVERIFY OP_CHECKSIG` (the node has already verified the signature). An indexer that does not MUST verify the ECDSA signature against the transaction's legacy sighash, with that P2PKH script as the script code. Both give the same answer for any confirmed transaction. |

The sender is `hash160(key)`. It MUST NOT be inferred from a public key that merely appears in the scriptSig: anyone can copy a key into a script that needs no signature, and an indexer that believed it would let them spend someone else's balance. A P2SH spender (multisig, Doginals-style scripts) is not supported in v1.

**Recipient pairing.** `d`, `m` and `t` are bound to the first output **after** the `OP_RETURN` that is not itself an `OP_RETURN`. Then:

| Rule | |
|---|---|
| `T-PAIR-1` | If there is no such output, the operation is void. |
| `T-PAIR-2` | If that output holds less than **1 000 000 koinu (0.01 DOGE)**, the operation is void. The search does **not** continue to a later output. |
| `T-PAIR-3` | If that output is not **P2PKH**, the operation is void. (A P2SH recipient could never spend what it received, because senders must be P2PKH, so it is refused rather than allowed to burn tokens.) |
| `T-PAIR-4` | Pairing is per `OP_RETURN`. Two `OP_RETURN`s in a row both pair to the same following output. |

`b` (burn) needs no recipient.

---

## 4. Wire format

Compact JSON in one `OP_RETURN`. The payload must be valid UTF-8 JSON and an object. If a key appears twice, the last value wins.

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

**Ticker (`t`).** Trimmed of Unicode white space (the Rust `str::trim` set; a byte-order mark is *not* white space), then 1–8 ASCII letters or digits. Compared lower-cased; the original case is kept for display.

**Positive integers (`x`, `l`, `pm`, `a`).** A JSON **string** of ASCII digits, no sign, no leading zero, value from 1 to 2¹²⁸−1. A JSON number is not accepted.

**`dw`.** The same grammar, but at most 2³²−1.

**`dec`.** A string of ASCII digits with value 0–18. Leading zeros are accepted here (`"05"` is 5).

**`i`.** `digits:digits`, no leading zeros, after the same trim as the ticker. If `i` is present but not of that form it is **treated as absent**; the operation is not rejected for it.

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

- With a valid `i`: it matches if the asset was deployed **earlier in this same transaction** with that ÐA and the same ticker, or if an asset with that ÐA exists and its ticker is the operation's ticker.
- Without `i` (or with an invalid one): it matches only an asset deployed **earlier in this same transaction** with that ticker.

So a mint or transfer outside the deploy transaction MUST carry `i`.

---

## 7. State and order

Per asset: ÐA, ticker, max, limit (or none), decimals, window end (or none), minted, burned, deploy height, deploy txid, deployer. Per `(ÐA, address hash)`: an integer balance; zero balances are removed.

Order: block height ascending, transaction index ascending, output index ascending. A later operation sees the effect of an earlier one, **including inside one block and inside one transaction**: balances *and* the token's `minted` / `burned` totals. (An earlier build read token totals from before the block, so two mints in the same block each saw the full remaining supply and could mint past `x`; vectors `SC-020` and `SC-021` pin the correct behaviour.) Reorgs are handled by undoing a block's records.

---

## 8. Conformance

Run `npm test`. An implementation conforms if it produces the expected state for every vector in `vectors/conformance.json`. The vectors include the hardening cases in [§9.1](#91-hardening-rule-changes): an implementation that does not reject them is not conformant.

---

## 9. Differences from the earlier draft and from early dogex builds

### 9.1 Hardening (rule changes)

| Change | Why |
|---|---|
| Sender must be **proven** ([§3](#3-sender-and-recipient)) | Early builds took the sender from a public key pushed in the scriptSig, with no signature check. Spending a script that needs no signature while pushing someone else's key would have been believed (vectors `SC-016`, `SC-017`). |
| `SIGHASH_ALL` required | A signature that does not cover the outputs lets a relayer rewrite the operation (`SC-018`). |
| A present, invalid `l` rejects the deploy | It used to become "no limit" (`P-003`, `P-004`, `P-025`, `SC-014`). |
| Recipients must be P2PKH | A P2SH recipient could not spend its balance (`SC-019`). |
| Token totals are read from this block's pending state | Two mints in one block or transaction could exceed `x` (`SC-020`, `SC-021`); a same-transaction deploy-then-mint did not work (`SC-007`). |

### 9.2 Behaviour the draft did not describe

- A malformed `i` is dropped, not rejected; the operation then needs a same-transaction deploy to resolve (`P-013`, `P-014`).
- Pairing binds to the first non-`OP_RETURN` output after the operation, not "the output that immediately follows"; consecutive operations share it (`SC-004`, `SC-005`); an under-dust output voids the operation without looking further (`SC-003`).
- A non-P2PKH recipient voids the operation (`SC-013`, `SC-019`).
- White space around the ticker is trimmed (`P-020`); `dec` accepts leading zeros (`P-008`).
- Balances are keyed by hash160 alone. P2PKH is the only type that can hold or send a balance, so there is nothing to collide with.

## 10. Sources

- dogex: `src/indexer/updater/treats.rs` (it runs this repo's `vectors/conformance.json` against the real indexer), `src/treats_identity.rs`, `src/indexer/protocol_activation.rs`, `src/dogetag.rs` (payload extraction), `src/indexer/tx_context.rs` (`proven_p2pkh_sender_hash160`).
- Draft: `dogenals/spec/protocols/treats/{README,spec,IDENTITY,limitations}.md`.
- Dogecoin Core relay limit: `MAX_OP_RETURN_RELAY = 83` script bytes (relay policy, not consensus).
