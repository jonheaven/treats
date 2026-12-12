# ÐogeTreats and DRC-20, side by side

> For choosing between Treats, DRC-20 and Ðunes, read [WHY-TREATS.md](WHY-TREATS.md). This page is the narrower question of an `OP_RETURN` send for DRC-20.

This exists to answer one question: **does adding an `OP_RETURN` send to DRC-20 make sense, given that ÐogeTreats already is an `OP_RETURN` token standard?**

DRC-20 facts come from <https://github.com/jonheaven/drc-20> (`spec.md`, `docs/SST.md`). Treats facts come from [`spec.md`](../spec.md) here. Where something is a guess it says so.

## 1. The two ledgers

| | **DRC-20** (classic) | **ÐogeTreats** (`p:"dt"`) |
|---|---|---|
| Message lives in | the scriptSig of a P2SH *reveal* (an inscription) | one `OP_RETURN` output |
| Moving tokens | **two steps**: inscribe a `transfer`, then move that inscription | **one transaction** |
| Who is debited | the holder of the inscription when it first moves | the P2PKH owner of `vin[0]`, proven by a `SIGHASH_ALL` signature |
| Who is credited | the address the inscription lands on | the first non-`OP_RETURN` output after the message (≥ 0.01 DOGE, P2PKH only) |
| Locked state | yes: `transferable` vs `available` | none; one number per address |
| Can a third party lock your balance? | **yes**: the inscriber picks the holder ([`SC-003`](https://github.com/jonheaven/drc-20/blob/main/vectors/conformance.json)) | no: a transfer debits only the signer |
| Ticker | exactly 4 UTF-8 bytes; first deploy wins; **unique** | 1–8 ASCII letters or digits; **not unique**; the asset is its ÐA `height:tx` |
| Amounts | decimal strings, up to 18 places | integer base units; `dec` is display only |
| Mint credits | the holder of the mint inscription | the paired output (not the sender) |
| Mint over the cap | cut to fit | refused whole |
| Room in a message | about 1.4 kB of body | 80 bytes: no metadata, no extensions |
| Where it is indexed | wonky-dogeord-based indexers, as far as I have read (and a dogex lane that is still being built) | dogex is the only implementation I read |
| Market | an established one (Doggy Market, and others) | I did not look |
| Cost to move | three transactions with the wallet bundling, two without | one |

## 2. What the proposed DRC-20 `send` actually is

The draft in `drc-20/docs/SST.md` (Option C) says: a normal payment carrying an `OP_RETURN` with `{tick, amt}`, sender = `vin[0]`, recipient = the next non-`OP_RETURN` output.

**That is a Treats transfer.** The pairing rule, the sender rule and the one-transaction shape are the same. The only difference is whose balances move: Treats moves Treats balances; the `send` would move the DRC-20 balances that already exist.

So the proposal is not a new idea. It is "give existing DRC-20 balances the same one-step move Treats already has."

## 3. What it would take

**Indexer change.** In wonky-dogeord every DRC-20 event comes from an *inscription movement* (`resolve_message` loops over `InscriptionOp`s). A send has no inscription, so it needs a **new path**: scan each transaction's outputs for the marker, work out the sender of `vin[0]`, then apply it in block order with the other events. The pieces exist: wonky stores every transaction when it runs with `index_transactions` and already reads a spent output's script from that table. I have not written or tested the patch, and I do not know which of the indexers people query run which version.

**Who has to adopt.** Every indexer whose balances a wallet or market reads. One that does not adopt **ignores** a send, so it is *behind*, not wrong: it still shows the sender holding the tokens. That is the exposure: a sender can spend the same balance through an unupgraded indexer's view. It is bounded (it affects only people who used `send`) and measurable (a published state digest tells you which indexers agree), but it is not zero, and it is the same class of risk the Bitcoin SST discussion is about.

**Sender rule.** Prove the sender by the spend (P2PKH owner of `vin[0]`, `SIGHASH_ALL`), never take it from a public key sitting in the scriptSig. Treats and the DRC-20 `send` use the same rule; see [spec.md §3](../spec.md#3-sender-and-recipient).

**Marker.** The DRC-20 `send` is now proposed as `{"p":"drc-20","op":"send",…}`, not a separate marker, so the two are told apart by `p` (`dt` against `drc-20`).

## 4. The options

| | What | Needs indexers to change? | Fixes the one-step UX | Fixes third-party locking | Risk |
|---|---|---|---|---|---|
| **A** | Wallet bundles inscribe + send into one approval | no | yes, hides it | no | none for the ledger; three transactions, a retry path |
| **B** | DRC-20 `send` over `OP_RETURN` | yes, all that serve balances | yes, properly | not by itself (needs the lock rule too) | indexers disagree until all adopt |
| **C** | Stop issuing DRC-20. New fungibles use Treats or Dunes. Existing DRC-20 stays as it is | no | for new tokens | for new tokens | existing holders keep the friction |
| **D** | One-way migration of DRC-20 into Treats or Dunes | the new side must read DRC-20 state, and the old side must agree what was burned | yes | yes | needs a burn rule and issuer cooperation; the stack's current policy says no wrap program |

**These are not exclusive.** A is available now. C is the stack's stated policy. B and D are about the existing balances, and only matter if people want to keep using them.

## 5. Does the `send` make sense?

- **Technically, yes.** It is small, it is additive, and Treats shows the shape works on Dogecoin.
- **The cost is coordination, not code.** It only helps if the indexers behind the market and the wallets adopt it. If they will not, it just creates two views of a balance.
- **The bigger question is whether to put effort into DRC-20 at all.** If the answer is "new tokens go elsewhere", B is a rescue for existing holders, worth doing only if enough people hold DRC-20 they want to move often.
- **A first step costs nothing.** Ship A (done in `wow`), publish the spec, ask the indexer operators whether they would adopt a B. Their answer decides.

## 6. What I did not verify

- Which indexers run which code, and what they do about `OP_RETURN` today.
- How many Treats tokens exist, or whether a Treats market exists.
- Any mainnet transactions. The vectors are hand-derived from the code, not replayed from the chain.
