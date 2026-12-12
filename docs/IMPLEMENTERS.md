# Implementing ÐogeTreats

For indexer operators. The rules are in [spec.md](../spec.md); this is the order to build them in and the places that go wrong. Reference code is [`reference/treats.mjs`](../reference/treats.mjs) (about 250 lines, no dependencies). The only other implementation is dogex (Rust), which runs this repository's vectors against its real indexer.

## 1. Build order

1. **Read each transaction's `OP_RETURN` outputs in output order.** Keep only scripts of at most 83 bytes. The payload is every data push after `OP_RETURN` joined together.
2. **Parse strictly** ([spec §4](../spec.md#4-wire-format)). Check the canonical form (`T-CANON`) on the raw bytes **before** any JSON library sees them: printable ASCII, no backslash, no white space outside strings, string values only, no duplicate key. Then exact key sets per op, no leading zeros, `p` is `"dt"`. Extract the payload with `T-SCRIPT` (complete data pushes only). Run `vectors/conformance.json` → `parse` and `scripts` against your parser first.
3. **Prove the sender, but only when you need it.** Do this after you have a valid operation, not for every transaction. [spec §3](../spec.md#3-sender-and-recipient), rules `T-SENDER-1..3`. This is the step that matters most. See §2 below.
0. **Settle locks first** ([spec §5.6](../spec.md#56-lock-settlement)): for every transaction, before anything else, look up each input's outpoint in your lock table. A hit moves the locked amount to the first P2PKH output of at least 0.01 DOGE, or back to the owner. This needs no sender.
4. **Pair the recipient** (`T-PAIR-1..4`): first later output whose script does not start with `0x6a` (an oversized or malformed `OP_RETURN` is still skipped), at least 0.01 DOGE, exactly the 25-byte P2PKH script.
5. **Apply the four operations** in output order, reading state that includes everything earlier in the same transaction *and the same block* ([spec §5–§7](../spec.md#5-operations)).
6. **Store** per token: ÐA, ticker, max, limit, decimals, window end, mint start, mint end, minted, burned, deployer. Per (ÐA, hash160): a balance, deleted at zero. Per locked outpoint: ÐA, owner, amount.
7. **Roll back** a block by undoing its records.

## 2. The sender is the part that can be wrong

Do not take the sender from a public key you find in the scriptSig. Anyone can put anyone's key there.

What to implement:

- `vin[0].scriptSig` has exactly two pushes (`<signature> <public key>`), nothing else, no witness. Key is 33 or 65 bytes.
- The signature's last byte is `0x01`.
- If you have the previous output: it must be exactly `76 a9 14 <hash160(key)> 88 ac`. (The node has already checked the signature.)
- If you do not: verify the ECDSA signature against the transaction's legacy sighash for input 0, with `76 a9 14 <hash160(key)> 88 ac` as the script code.

Both routes give the same answer for any confirmed transaction, so indexers with and without a transaction store agree. dogex's version is `proven_p2pkh_sender_hash160` in `src/indexer/tx_context.rs`, with the spoofing cases as tests.

Vectors `SN-001` to `SN-015` test the prevout route byte for byte (`provenSender` in the reference): extra pushes, `OP_0`, non-push opcodes, truncated pushes, wrong key sizes, every non-`0x01` type byte, and spent outputs that are not exactly the key's P2PKH. Vectors `SC-016`, `SC-017` and `SC-018` describe the three attacks (a signature by a different key, a script that needs no signature, a signature type that does not cover the outputs). An implementation that credits or debits in any of them is wrong.

## 3. The other place that goes wrong: same-block state

Mint limits are checked against `minted`. If you read `minted` from storage while a block's writes are still buffered, two mints in the same block each see the old total and both succeed, so supply passes `x`. Keep this block's token state in memory and read it first. Vectors `SC-020`, `SC-021` (two mints, same transaction or same block) and `SC-022` (a transfer of a balance minted earlier in the block) catch it.

A deploy and a mint in one transaction need the same thing (`SC-007`).

## 4. Testing against the vectors

`parse[]` cases are bytes in, expected fields out. `scenarios[]` are abstract transactions: a sender name, outputs as `{data}`, `{addr}` (P2PKH), `{p2sh}` or `{other}`, and an expected set of balances. Transactions with the same `height` are one block. To run them on a real indexer you build real signed transactions for the named senders; dogex's `ledger_matches_the_shared_vectors` test and the builders in `tx_context.rs::test_support` are a working example. Entries with `"sender": null` describe a transaction whose sender must **not** be accepted; `attempt` says how to build it.

## 5. Proving two indexers agree

`stateDigest` in the reference gives one SHA-256 over every token and non-zero balance. Compute it after the last transaction of a block and publish `(height, digest)`. If two indexers give the same digest at the same height, they hold the same ledger. Publish one every 10,000 blocks, and one for any block someone asks about.

## 6. API shape

Nothing here is required by the standard, but wallets and markets can treat any indexer the same way if the routes match. dogex serves, under `/api/doginals/treats/`: `tokens`, `tokens/{id}`, `balance/{address}`, `balance/{address}/{tick}`, `holders/{tick}`, `tokens/{tick}/activity`, `tokens/{tick}/mints`, `stats`, `activity`. Return amounts as decimal strings.

## 7. Before you call it live

- Every vector passes.
- Your digest at a block you can check by hand matches dogex's.
- You index from block **6,496,000** (mainnet activation).
- You have re-indexed the Treats lane if you indexed it with a build before the hardening.

Questions or disagreements about a rule belong in an issue on this repository, with a transaction id if there is one.
