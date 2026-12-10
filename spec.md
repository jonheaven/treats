# ÐogeTreats v1 specification

**Status:** describes what the **dogex** indexer does today (`src/indexer/updater/treats.rs`, `treats_identity.rs`). It is not a proposal. Where dogex and the earlier launch draft in `dogenals/spec` differ, this document follows dogex and lists the difference in [§9](#9-sharp-edges-and-differences-from-the-draft).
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
3. Its **sender** can be resolved ([§3](#3-sender-and-recipient)). If not, the whole transaction is ignored.

Then every output is visited in ascending index order. An output is a candidate only if:

- it is an `OP_RETURN` whose **whole script is at most 83 bytes** (Dogecoin Core's default relay limit: `OP_RETURN`, a push prefix, and up to 80 data bytes when sent as one push); and
- its **payload**, the concatenation of every data push after the `OP_RETURN` (opcodes that are not pushes are skipped), is not empty.

The payload must parse as in [§4](#4-wire-format). Anything else is silently ignored, and an ignored output does not affect the others.

---

## 3. Sender and recipient

**Sender.** The address that owns the output spent by `vin[0]`, proven by that spend. An indexer MUST derive it from the spent output's script (or from an equivalent check that the owner authorised this transaction). It MUST NOT infer it from data pushed in the scriptSig: a scriptSig can contain anyone's public key without their signature.

**Recipient pairing.** `d`, `m` and `t` are bound to the first output **after** the `OP_RETURN` that is not itself an `OP_RETURN`. Then:

| Rule | |
|---|---|
| `T-PAIR-1` | If there is no such output, the operation is void. |
| `T-PAIR-2` | If that output holds less than **1 000 000 koinu (0.01 DOGE)**, the operation is void. The search does **not** continue to a later output. |
| `T-PAIR-3` | If that output is not P2PKH or P2SH (no address), the operation is void. |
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
- `l`, if present, parses and is ≤ `x`. **If it does not, it is treated as absent (no limit).** See [§9.1](#91-an-invalid-l-removes-the-mint-limit).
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

Order: block height ascending, transaction index ascending, output index ascending. A later operation sees the effect of an earlier one, including inside one transaction. Reorgs are handled by undoing a block's records.

---

## 8. Conformance

Run `npm test`. An implementation conforms if it produces the expected state for every vector in `vectors/conformance.json`. The vectors encode the behaviour in [§9](#9-sharp-edges-and-differences-from-the-draft); an implementation that fixes one of those edges will differ from them on purpose and should say so.

---

## 9. Sharp edges and differences from the draft

These come from reading dogex against the draft in `dogenals/spec/protocols/treats/spec.md`.

### 9.1 An invalid `l` removes the mint limit

The draft says `l` MUST NOT exceed `x`. dogex treats an `l` that is missing, zero, malformed or larger than `x` as **absent**, so the token has no per-mint limit (vectors `P-003`, `P-004`, `SC-014`). A deployer who mistypes `l` gets an unlimited per-mint cap, not an error. **Recommended fix for v1.1:** reject the deploy when `l` is present and invalid.

### 9.2 A malformed `i` is dropped, not rejected

`i` that is not `digits:digits` is ignored and the operation then needs a same-transaction deploy to resolve (`P-013`, `P-014`).

### 9.3 Pairing is looser than the draft's wording

The draft says an operation binds to the output that "immediately follows". dogex binds to the first non-`OP_RETURN` output after it, and consecutive operations share that output (`SC-004`, `SC-005`). An under-dust output voids the operation without looking further (`SC-003`).

### 9.4 Only P2PKH and P2SH recipients

Any other script type has no address, so an operation paired to one is void (`SC-013`). The draft does not say this.

### 9.5 Ticker is trimmed

White space around the ticker is accepted and removed. The draft says only "1–8 alphanumeric".

### 9.6 `dec` accepts leading zeros

Unlike every other numeric field (`P-008`).

### 9.7 Balances are keyed by hash, not by address type

A P2PKH and a P2SH output with the same 20-byte hash would share a balance. Finding such a pair would be a hash collision, so this is theoretical.

---

## 10. Sources

- dogex: `src/indexer/updater/treats.rs`, `src/treats_identity.rs`, `src/indexer/protocol_activation.rs`, `src/dogetag.rs` (payload extraction), `src/indexer/tx_context.rs` (address mapping).
- Draft: `dogenals/spec/protocols/treats/{README,spec,IDENTITY,limitations}.md`.
- Dogecoin Core relay limit: `MAX_OP_RETURN_RELAY = 83` script bytes (relay policy, not consensus).
