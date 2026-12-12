# For Danny and thedoginalsexplorer

Hi Danny. This is the second standard we'd love to see on your explorer and on doginals.store: **ÐogeTreats**, a one-step fungible token for Dogecoin. Here's what it is in plain words, then a section for your agent.

## What it is

- A token message is a short `OP_RETURN` in an ordinary Dogecoin transaction: `{"p":"dt","op":"t","t":"WOW","a":"500","i":"6494031:12"}`.
- **One transaction does the whole thing.** Deploy, mint, transfer or burn. No inscribe-then-send, no locked balance, no stray transfer inscriptions.
- The sender is whoever signed input 0. The recipient is the next normal output. A transfer is one transaction and one fee.
- It's a **separate ledger** from DRC-20. Nothing about DRC-20 changes, and a Treats `WOW` and a DRC-20 `WOW` never mix.
- Tickers aren't unique. Every token is identified by where it was deployed (`block:tx`, called the ÐA), so nobody can snipe a name and markets show the ÐA next to the ticker. This replaces the "Universal DRC-20" `OP_RETURN` experiment from earlier.

## Why now is the cheapest moment

Treats activated at block **6,494,000**, about a day ago. Almost nothing has been mined under it yet. If you index it now, you index it once, with the hardened rules, and never have to reindex.

## Why it's safe to implement

The rules were written to leave no room for two indexers to disagree:

- **No JSON library involved.** The payload has one exact byte form (`{"k":"v",...}`, printable ASCII, no escapes, no spaces, strings only, no duplicate keys). It's what `JSON.stringify` produces, and anything else is ignored.
- **The sender is proven** from the signature or the spent output, never from a public key that merely appears. `SIGHASH_ALL` only, so nobody can rewrite the amount or the recipient in the mempool.
- **Strict everywhere.** A bad field fails the operation instead of falling back to a default. Mints never "cut to fit". Supply is checked against live in-block state.
- **83 test vectors** (parse, script, sender and ledger cases). The reference here runs all of them, and dogex runs the parse and ledger vectors against its real Rust indexer.

## For your agent

Point it at this repository and tell it to start with [AGENTS.md](../AGENTS.md), then [IMPLEMENTERS.md](IMPLEMENTERS.md).

1. **Order of work:** IMPLEMENTERS.md §1. Parse (`parse` and `scripts` vectors) → sender proof (`senders` vectors, `SN-001` to `SN-015`) → pairing → operations (`scenarios`).
2. **You already have most of the plumbing.** You read scriptSigs and spent outputs for Doginals. The sender proof is the prevout path: compare the spent output to `76 a9 14 <hash160(key)> 88 ac`.
3. **Use the definitions in spec §2.** An `OP_RETURN` output starts with `0x6a`, whatever its length. P2PKH is the exact 25-byte script. A data push is opcode `0x00`–`0x4e`, complete.
4. **Start at block 6,494,000.** If you see a `dt` token deployed earlier (one exists at 6,332,410 on an old dogex build), it isn't a Treats token.
5. **Prove agreement:** compute `stateDigest` (reference) after a block and compare it with dogex's at the same height. Serve it with the height and block hash.
6. **Suggested routes:** IMPLEMENTERS.md §6 lists the routes dogex serves. Matching them lets wallets treat both indexers the same.

Disagree with a rule? Open an issue here with a transaction, or a vector that shows the case.
