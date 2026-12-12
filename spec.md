# ÐogeTreats v1 specification

**Marker:** `"p":"dt"` · **Container:** one `OP_RETURN` output · **Mainnet activation:** block **6 496 000**
**Checked by:** [`vectors/conformance.json`](vectors/conformance.json) and [`reference/treats.mjs`](reference/treats.mjs) (`npm test`).
**Status:** greenfield. No `p:"dt"` payload has ever been mined (checked on chain from block 6,494,000, the earlier draft height, to the release of this text), so there is no history to carry and one ruleset from the activation height. dogex implements everything here except batch transfers, the mint schedule, locks and the 6,496,000 height (`n`, `ms`/`me`, `k`), which it must ship before it claims v1.

RFC 2119 words (MUST, SHOULD, MAY) are used as usual. Why Treats exists, and when to use DRC-20 or Ðunes instead: [docs/WHY-TREATS.md](docs/WHY-TREATS.md).

---

## 1. Model

ÐogeTreats is a fungible token standard whose messages live in Dogecoin `OP_RETURN` outputs. One ordinary transaction deploys, mints, moves, burns or locks tokens. A balance is one integer per `(asset, address)`. There is no inscription, no two-step transfer, and no balance bound to a coin unless the owner locks it on purpose (§5.5).

| Concept | Meaning |
|---|---|
| **Asset** | One deploy. Identified by its **ÐA**, `"{block height}:{index of the deploy tx in its block}"`, for example `6496031:12`. |
| **Ticker** | A display symbol, 1–8 ASCII letters or digits. **Not unique.** Two deploys may use the same ticker and are different assets. |
| **Amount** | A whole number of base units (`u128`). `dec` is display scale only. |
| **Address** | The 20-byte hash of a P2PKH output. A balance is keyed by `(ÐA, hash)`. |
| **Lock** | An amount of one asset bound to one unspent output (`txid:vout`) until that output is spent (§5.5). |

The ledger is separate from DRC-20 and from Ðunes. Balances never mix, even for the same ticker.

---

## 2. Recognition

A transaction is read if its block height is ≥ the activation height (mainnet **6 496 000**). Below it nothing counts. Then:

1. **Lock settlement** (§5.6) runs for every transaction, whether or not it carries a Treats operation or has a proven sender.
2. **Operations** are read only if the transaction is not a coinbase, has at least one output, and its **sender** is proven (§3). If the sender is not proven, no operation in it counts.

**Definitions used everywhere below.**

- An **`OP_RETURN` output** is any output whose script starts with `0x6a`, whatever its length or contents.
- A **P2PKH output** is exactly the 25-byte script `76 a9 14 <20-byte hash> 88 ac`.
- A **data push** is an opcode `0x00`–`0x4e` with all of its bytes present. `OP_0` is an empty push. `OP_PUSHDATA1/2/4` count even where a shorter encoding exists.
- A **recipient output** is a P2PKH output holding at least **1 000 000 koinu (0.01 DOGE)**, Dogecoin Core's default dust limit.

Every output is visited in ascending index order. An output is a **candidate** only if:

- it is an `OP_RETURN` whose whole script is **at most 83 bytes** (`MAX_OP_RETURN_RELAY` in Dogecoin Core: `OP_RETURN`, a push prefix and up to 80 data bytes);
- **`T-SCRIPT`:** after `0x6a` the script holds only data pushes, and every push decodes completely. Any other opcode (including `OP_1`–`OP_16` and `OP_1NEGATE`), or a push that runs past the end, makes the output not a candidate;
- its **payload**, the concatenation of the push data, is not empty.

The payload must parse as in §4. Anything else is ignored, and an ignored output does not affect the others.

**Relay facts that shape the design** (Dogecoin Core policy, not consensus): a standard transaction may carry only **one** `OP_RETURN` output (`multi-op-return` in `policy.cpp`) of at most 83 script bytes. So in practice a transaction carries one Treats operation of at most 80 bytes. Several `OP_RETURN`s in one transaction are still read in order (a miner may include them), but wallets MUST NOT rely on it. The batch transfer (§5.3) exists because of this limit.

---

## 3. Sender and recipients

**Sender.** The P2PKH owner of the output spent by `vin[0]`, **proven by that spend**. All of these must hold, or no operation in the transaction counts:

| Rule | |
|---|---|
| `T-SENDER-1` | `vin[0].scriptSig` is exactly two data pushes, `<signature> <public key>`, nothing else, no witness. The key is 33 or 65 bytes; the signature is at least 2 bytes. An extra `OP_0` is a third push and fails. |
| `T-SENDER-2` | The signature's last byte is exactly `0x01` (`SIGHASH_ALL`), so the sender signed every output, including the `OP_RETURN`. Nobody can change the amount or the recipient after signing. Every other type byte fails, including `0x41`, which legacy validation would treat like `ALL`. |
| `T-SENDER-3` | The key owns the spent output. An indexer that has the previous output MUST check it is exactly the P2PKH script of `hash160(key)` (the node already verified the signature). One that does not MUST verify the ECDSA signature against the legacy sighash of input 0 with that script as script code. Both give the same answer for any confirmed transaction. |

The sender is `hash160(key)`. It MUST NOT be taken from a public key that merely appears in a scriptSig: anyone can push someone else's key beside a script that needs no signature. Vectors `SN-001`–`SN-015` (`provenSender`) and `SC-016`–`SC-018`. P2SH senders (multisig) are not supported.

**Recipient pairing.** `d`, `m`, `t` and `k` bind to the first output **after** the `OP_RETURN` that is not an `OP_RETURN`:

| Rule | |
|---|---|
| `T-PAIR-1` | If there is no such output, the operation is void. |
| `T-PAIR-2` | If it is not a recipient output (P2PKH, ≥ 0.01 DOGE), the operation is void. The search does not continue to a later output. (A P2SH recipient could never spend what it received, since senders must be P2PKH.) |
| `T-PAIR-3` | Every `OP_RETURN` is skipped when looking for the recipient, including one that is not a candidate (`SC-025`). Two operations in a row pair to the same output. |
| `T-PAIR-4` | A batch transfer (`n`) binds to the next `n` non-`OP_RETURN` outputs. All `n` must be recipient outputs, or the whole operation is void (§5.3). |

`b` (burn) needs no recipient.

---

## 4. Wire format

**`T-CANON`.** The payload MUST match this grammar exactly, byte for byte:

```
payload = "{" pair *( "," pair ) "}"
pair    = DQUOTE str DQUOTE ":" DQUOTE str DQUOTE
str     = *( %x20-21 / %x23-5B / %x5D-7E )   ; printable ASCII except " and \
```

Printable ASCII only, no backslash anywhere (so no escapes and no surrogates), no white space outside strings, every value a string, and no key twice. This is exactly what `JSON.stringify` emits for a flat object of strings, and any language can parse it in a few lines without a JSON library. It removes every place where JSON libraries disagree.

| Key | Used by | Meaning |
|---|---|---|
| `p` | all | MUST be `"dt"` |
| `op` | all | `"d"` deploy · `"m"` mint · `"t"` transfer · `"b"` burn · `"k"` lock |
| `t` | all | ticker |
| `x` | `d` | maximum supply, base units |
| `l` | `d`, optional | per-mint limit |
| `pm` | `d`, optional | premine, credited to the paired recipient |
| `dw` | `d`, optional | deployer-only window, blocks after the deploy |
| `ms` | `d`, optional | mint start, blocks after the deploy |
| `me` | `d`, optional | mint end, blocks after the deploy |
| `dec` | `d`, optional | decimals `"0"`–`"18"`, default 0 |
| `a` | `m` `t` `b` `k` | amount, base units |
| `i` | `m` `t` `b` `k`, optional | ÐA of the asset |
| `n` | `t`, optional | number of recipients, `"2"`–`"1000"` |

**Allowed keys per op are exact:** `d` = `p op t x l pm dw ms me dec`; `m`, `b`, `k` = `p op t a i`; `t` = `p op t a i n`. Any other key makes the payload invalid. The keys `deploy mint transfer burn tick max lim amt treat dt dogetreats brc-20 drc-20` are forbidden outright, so a BRC-20 or DRC-20 message is never read as Treats.

**Ticker (`t`).** 1–8 ASCII letters or digits, not trimmed. Compared lower-cased; the original case is kept for display. A wallet or market MUST show the ÐA next to the ticker and MUST NOT resolve a ticker to an asset by name alone.

**Positive integers (`x`, `l`, `pm`, `a`).** ASCII digits, no sign, no leading zero, 1 to 2¹²⁸−1.

**Block offsets (`dw`, `ms`, `me`).** The same grammar, 1 to 2³²−1. `me` < `ms` makes the deploy invalid.

**`n`.** The same grammar, 2 to 1000.

**`i`.** `digits:digits`, no leading zeros. Present but malformed: the operation is invalid (it never falls back to "no `i`").

**Size.** The payload is at most 80 bytes. Typical sizes with a seven-digit ÐA: transfer 56, batch transfer 66, lock 56, deploy with limit and schedule 77. A deploy that uses every optional field may not fit; leave out the ones you do not need.

---

## 5. Operations

Checks run in output order. A failed operation changes nothing and does not stop later ones.

### 5.1 Deploy `d`

Valid if §4 holds (each present optional field parses; `l` ≤ `x`; `pm` ≤ `x`; `me` ≥ `ms`), it is the **first successful deploy in this transaction**, and the paired recipient exists.

Effect: a new asset with ÐA `"{height}:{tx index}"`. The deployer is the sender. `minted = pm`, credited to the paired recipient. The window end, mint start and mint end are stored as absolute heights, `min(height + offset, 2³²−1)`.

### 5.2 Mint `m`

Valid if the asset resolves (§6), the paired recipient exists, and:

- if the asset has a mint start, `height ≥ start`; if it has a mint end, `height ≤ end`. **Nobody mints outside the schedule, the deployer included** (`SC-027`);
- if the asset has a deployer window and `height ≤ window end`, the sender is the deployer;
- if the asset has a limit, `a ≤ limit`;
- `a ≤ max − minted`. **No cutting to fit:** a mint larger than what remains fails whole.

Effect: `minted += a`; the paired recipient is credited.

### 5.3 Transfer `t`

**Single** (no `n`): valid if the asset resolves, the paired recipient exists and is **not the sender**, and the sender's balance ≥ `a`. Effect: sender −`a`, recipient +`a`.

**Batch** (`n` present): the recipients are the next `n` non-`OP_RETURN` outputs after the operation. Valid if all `n` exist and are recipient outputs, **none is the sender**, `a × n` ≤ 2¹²⁸−1, and the sender's balance ≥ `a × n`. Effect: sender −`a × n`; each recipient output +`a` (an address listed twice receives twice). Any failure voids the whole batch; there is no partial payment (`SC-026`). One transaction pays up to 1000 people.

### 5.4 Burn `b`

Valid if the asset resolves and the sender's balance ≥ `a`. Effect: sender −`a`, `burned += a`. Circulating supply is `minted − burned`.

### 5.5 Lock `k`

Valid if the asset resolves, the paired recipient exists, and the sender's balance ≥ `a`. The recipient may be the sender. Effect: sender −`a`, and a **lock** of `a` is created on the paired output, keyed by its outpoint `txid:vout`, with the output's address as the lock's **owner**.

A lock is a balance bound to a coin, the way an inscription transfer or a Ðune is. It exists so tokens can be sold without trusting anyone (§8).

### 5.6 Lock settlement

For every transaction at or above activation, **before its operations**, in input order: each input that spends a locked outpoint ends that lock, and its amount is credited to the transaction's **first recipient output** (first P2PKH output of at least 0.01 DOGE, in output order). If the transaction has no recipient output, the amount goes back to the lock's owner. Two locked inputs in one transaction both settle to that same output. Spending an outpoint that holds no lock moves nothing (`SC-028`, `SC-029`).

Settlement does not need a proven sender: whoever can spend the coin moves the tokens, exactly as with Ðunes and inscriptions. Wallets MUST treat a locked output as holding tokens and MUST NOT spend it as plain DOGE: a payment that spends it sends the tokens to the payment's first recipient output.

---

## 6. Asset resolution

- With `i`: it matches an asset deployed earlier in this same transaction with that ÐA and ticker, or an existing asset with that ÐA whose ticker is the operation's ticker.
- Without `i`: it matches only an asset deployed earlier in this same transaction with that ticker.

So every operation outside the deploy transaction MUST carry `i`.

---

## 7. State and order

Per asset: ÐA, ticker, max, limit, decimals, window end, mint start, mint end, minted, burned, deploy height, deploy txid, deployer. Per `(ÐA, address)`: a balance, removed at zero. Per locked outpoint: ÐA, owner, amount.

Order: block height, then transaction index, then, inside a transaction, lock settlement in input order followed by operations in output order. Every step sees every earlier one, **inside one block and inside one transaction**: balances, locks, and a token's `minted` and `burned` (`SC-020`–`SC-022`; reading totals from before the block lets two mints in one block pass `x`). Reorgs undo a block's records.

---

## 8. Selling without a custodian

A Treats balance lives on an address, so a seller cannot hand a buyer a pre-signed transfer: a later transfer could empty the balance before the buyer's transaction confirms, and the buyer would pay for nothing. A lock fixes that, because spending the locked coin is what moves the tokens, and a coin can be spent only once.

1. **List.** The seller locks the amount to one of their own outputs (`k`, recipient = self).
2. **Sign the offer.** The seller signs **only** that locked input and **only** their payment output, with `SIGHASH_SINGLE | ANYONECANPAY`, input and payment at the same index. This is the same partially signed layout Ordinals and Doginals markets use.
3. **Buy.** The buyer completes the transaction: their funding input at `vin[0]`, their own recipient output at `vout[0]`, the seller's locked input and payment at index 1, change after.
4. **Settle.** The locked input settles to the first recipient output, the buyer's. The seller's signature guarantees the payment, and the spent coin guarantees the tokens. Both happen in one transaction or neither does.
5. **Cancel.** The seller spends the locked coin to themselves.

`T-SENDER-2` is unchanged: operations still need `SIGHASH_ALL`. A sale carries no operation, only a settlement. Vector `SC-028` runs this exact layout.

---

## 9. Conformance and agreement

Run `npm test`. An implementation conforms if it produces the expected result for every entry in `vectors/conformance.json`: `parse`, `scripts`, `senders` and `scenarios`.

Two indexers compare whole ledgers with `stateDigest` (reference): SHA-256 over the sorted lines `T <ÐA> <ticker> <max> <minted> <burned>`, `B <ÐA> <address> <balance>` and `L <txid>:<vout> <ÐA> <owner> <amount>`, computed after the last transaction of a block. An indexer SHOULD serve `{height, blockhash, digest}` so wallets can check that two indexers agree.

---

## 10. Design decisions

### 10.1 Taken

| Rule | Why |
|---|---|
| Identity is the ÐA, tickers collide | Nobody can squat or snipe a name; there is nothing to race for. |
| Sender proven by the spend, `SIGHASH_ALL` | The only safe way to know who is spending an address balance. A pushed key proves nothing. |
| `T-CANON`, `T-SCRIPT` | Every place where two parsers could disagree is closed by the grammar, not by trusting a library. |
| No cut-to-fit, strict optional fields | A mistyped field fails instead of turning into a default nobody meant. |
| P2PKH only, 0.01 DOGE recipient floor | Every recipient can spend what it receives, and the output is relayable. |
| Batch transfer (`n`) | Relay allows one `OP_RETURN` per transaction; without `n`, an airdrop to 500 people is 500 transactions. |
| Mint schedule (`ms`, `me`) | A fair launch can open after people have seen the deploy and close on time, instead of being minted out by a script in the deploy's own block. Runes have the same terms. |
| Lock (`k`) | Trustless sales (§8). Without it, every market needs a custodian or a vault signer. |
| Lock settles to the first recipient output, else back to the owner | One rule, no index arithmetic, and it is exactly what the market layout needs. Returning to the owner when there is no recipient means a lock is never burned by accident. |

### 10.2 Considered and left out

| Idea | Why not |
|---|---|
| Unique tickers | Brings back squatting and front-running, the problem the ÐA removes. |
| Mint price paid to the deployer | Easy to dress up a rug as a launch. Priced launches use a vault and a curve outside the protocol (§11). |
| Per-recipient amounts in a batch | Does not fit in 80 bytes. Equal amounts cover airdrops and payouts. |
| P2SH (multisig) senders | Proving a P2SH spender needs script evaluation every indexer must agree on. Not worth the risk in v1. |
| `approve` / allowances | Locks cover the real use (trading) without third-party spending rights. |
| Metadata (logo, site) | No room. Point to it from a Doginal or the market listing. |
| Cut-to-fit mints | Hides a failed mint as a partial success. |
| A second `OP_RETURN` per transaction | Not relayed by default. |

## 11. Fair launches (guidance, not a rule)

A deploy with no `l` lets the first minter take the whole supply in one transaction. A public mint SHOULD set `l`, and SHOULD set `ms` so the deploy is visible before minting opens. A bonding-curve launch SHOULD put the supply in `pm` to the curve's vault and SHOULD NOT also open a public mint. The vault and its signer are outside this protocol: Treats proves who owns what, not that a curve paid fairly.

## 12. Sources

- dogex: `src/indexer/updater/treats.rs` (runs this repository's vectors against the real indexer), `src/treats_identity.rs`, `src/indexer/tx_context.rs` (`proven_p2pkh_sender_hash160`).
- Dogecoin Core: `src/script/standard.h` (`MAX_OP_RETURN_RELAY = 83`), `src/policy/policy.cpp` (one `OP_RETURN` per standard transaction), `src/policy/policy.h` (dust limit).
- The hardening history (sender proof, strict `l`, P2PKH recipients, same-block supply, canonical form) is in [changelog.md](changelog.md).
