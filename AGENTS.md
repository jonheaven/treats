# Instructions for AI agents

You are working on, or building an indexer, wallet or market for, ÐogeTreats (`"p":"dt"`), the `OP_RETURN` fungible token standard on Dogecoin. Balances computed from these rules belong to real people.

## Ground truth

- `spec.md` is the prose. `reference/treats.mjs` is the executable form. `vectors/conformance.json` (`parse`, `scripts`, `senders`, `scenarios`) decides disputes. `npm test` must pass after every change.
- dogex (`src/indexer/updater/treats.rs`, `src/indexer/tx_context.rs`) runs the same vectors against its real code.
- Mainnet activation is block **6,496,000**. Nothing before it is Treats, whatever an older build of any indexer shows. The ledger is greenfield: no `p:"dt"` payload was mined before that height.
- Choosing a standard for a user, or comparing Treats with DRC-20 or Ðunes: [docs/WHY-TREATS.md](docs/WHY-TREATS.md) §5.

## Rules you must not get wrong

1. **Never parse the payload with a JSON library first.** Check `T-CANON` on the raw bytes: printable ASCII only, no backslash, `{"k":"v",...}` with no white space, string values only, no duplicate key. Only then read the keys.
2. **Payload extraction (`T-SCRIPT`).** Script ≤ 83 bytes, starts with `0x6a`, followed only by complete data pushes (opcodes `0x00`–`0x4e`). Anything else: not a candidate. The payload is the pushes joined.
3. **The sender is proven, never inferred.** `vin[0].scriptSig` is exactly `<sig> <key>`; key 33 or 65 bytes; the sig's last byte is exactly `0x01`; the spent output is exactly `76 a9 14 <hash160(key)> 88 ac`, or, if you lack it, the ECDSA signature verifies. A public key that merely appears in a scriptSig proves nothing.
4. **Recipient pairing.** First output after the `OP_RETURN` whose script does not start with `0x6a`. Under 0.01 DOGE or not the exact 25-byte P2PKH script: the operation is void. Do not keep searching.
5. **Tickers are not unique.** An asset is its ÐA, `height:txindex`. Mints and transfers outside the deploy transaction must carry `i`. Never resolve a ticker to an asset by name.
6. **No cut-to-fit.** A mint larger than what remains fails whole. A present but invalid `l`, `pm`, `dw`, `dec` or `i` fails the whole operation; it never falls back to a default.
7. **State inside a block is live.** Two mints in one block or one transaction must both see the updated `minted`.
8. **Locks settle on spend, before operations, for every transaction** at or above activation, proven sender or not: the locked amount goes to the first P2PKH output of at least 0.01 DOGE, else back to the lock's owner (spec §5.6). Track every locked outpoint; check every input.
9. **Batch transfers are all or nothing.** All `n` recipients must be P2PKH outputs of at least 0.01 DOGE and none may be the sender, or nothing moves.
10. **The mint schedule binds the deployer too.** No mint before `ms` or after `me`.

## Things that look like improvements and are not

- "Be lenient" in parsing: accepting spaces, escapes, numbers or duplicate keys. Every leniency is a place where two indexers disagree.
- Taking the sender from `vin[0]`'s pushed key without checking the previous output or the signature.
- Accepting P2SH senders or recipients.
- Applying any rule below block 6,496,000, or carrying over state from a build that did.
- Letting a batch pay "the recipients that were valid" and skip the rest.
- Dropping a lock when its coin is spent in a transaction without a proven sender. Settlement does not need one.
- Changing a rule without a vector that fails before and passes after, and a digest comparison against dogex.

## When you are unsure

Write a failing vector that shows the case, and stop. Do not pick a behaviour silently.
