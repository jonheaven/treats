# For Danny and thedoginalsexplorer

Hi Danny. This is the second standard we'd love to see on your explorer and on doginals.store: **ÐogeTreats**, a fungible token that lives in a normal Dogecoin transaction. Here's what it is in plain words, then a section for your agent.

## What it is

- A token message is one short line in an `OP_RETURN`: `{"p":"dt","op":"t","t":"WOW","a":"500","i":"6496031:12"}`.
- **One transaction does the whole thing**: deploy, mint, transfer, burn. No inscribe-then-send, no transfer inscriptions sitting in wallets. A token send can ride along in the same transaction as a DOGE payment.
- **Pay up to 1,000 people in one transaction** (`"n":"1000"`). Dogecoin relays one `OP_RETURN` per transaction, so this is what makes airdrops and payouts cheap.
- **Fair launches built in**: a deploy can say when minting opens and closes (`ms`, `me`) and cap each mint (`l`). Nobody, not even the deployer, mints outside the schedule.
- **Trustless sales**: a seller locks an amount to one of their coins (`k`) and signs a listing the same way Doginals listings are signed. The buyer's transaction moves the DOGE and the tokens together or not at all. That's what your market would use.
- **Tickers aren't unique.** Every token is identified by where it was deployed (`block:tx`, the ÐA), so there is nothing to squat or snipe. Markets show the ÐA next to the ticker.
- It's a **separate ledger** from DRC-20 and Ðunes. Nothing about DRC-20 changes.

Why someone would pick it over DRC-20 or Ðunes, and when they shouldn't: [WHY-TREATS.md](WHY-TREATS.md).

## Why now: it's greenfield

Treats activates at block **6,496,000**. No Treats transaction has ever been mined (we checked the chain), so there's nothing to reindex and nothing to grandfather. It also does not import the 2025 "Universal DRC-20" `OP_RETURN` tokens: those never had written rules, and at least two different JSON shapes are on chain. If you index Treats now, you index it once.

## Why it's safe to implement

- **No JSON library involved.** The payload has one exact byte form (`{"k":"v",...}`, printable ASCII, no escapes, no spaces, strings only, no duplicate keys). It's what `JSON.stringify` produces; anything else is ignored.
- **The sender is proven** from the spent output or the signature, never from a public key that merely appears. `SIGHASH_ALL` only, so nobody can rewrite an amount or recipient.
- **Strict everywhere.** A bad field fails the operation instead of becoming a default. Mints never cut to fit. A batch pays everyone or no one. Supply is checked against live in-block state.
- **A bad message burns nothing.** It's ignored and the balance stays put.
- **About 90 test vectors** (parse, script, sender, ledger), run by the reference here. dogex runs them against its real Rust indexer and is adding the newest ones.

## For your agent

Point it at this repository and tell it to start with [AGENTS.md](../AGENTS.md), then [IMPLEMENTERS.md](IMPLEMENTERS.md).

1. **Order of work** (IMPLEMENTERS.md §1): lock settlement → parse (`parse`, `scripts`) → sender proof (`senders`, `SN-001`–`SN-015`) → pairing → operations (`scenarios`).
2. **Plumbing you already have:** you read scriptSigs and spent outputs for Doginals. The sender proof compares the spent output to `76 a9 14 <hash160(key)> 88 ac`.
3. **Locks need one table:** locked outpoint → (ÐA, owner, amount). For every transaction at or after activation, check its inputs against it before anything else (spec §5.6). No sender proof needed for that step.
4. **Definitions** are in spec §2: an `OP_RETURN` output starts with `0x6a`; P2PKH is the exact 25-byte script; a recipient output is P2PKH with at least 0.01 DOGE.
5. **Start at block 6,496,000.** Anything earlier is not Treats (old dogex builds show a test token at 6,332,410; ignore it).
6. **Prove agreement:** compute `stateDigest` (reference) after a block and compare it with dogex's at the same height. Serve it with the height and block hash.
7. **Suggested routes:** IMPLEMENTERS.md §6 lists what dogex serves. Matching them lets wallets treat both indexers the same.

Disagree with a rule? Open an issue with a transaction, or a vector that shows the case.
