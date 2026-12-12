# Changelog

## 1.0.0, launch: greenfield at block 6,496,000

The first and only standard on chain. Everything below this entry was a draft that never reached mainnet.


- **Activation moved to block 6,496,000.** No `p:"dt"` payload was ever mined (checked on chain from 6,494,000), so this is a clean start with one ruleset.
- **Batch transfer** `n` (2–1000): one transaction pays the next `n` outputs `a` each. All or nothing. Dogecoin relays one `OP_RETURN` per transaction, so without it an airdrop is one transaction per person.
- **Mint schedule** `ms` / `me`: block offsets from the deploy; nobody mints outside them, the deployer included.
- **Lock** `k`: binds an amount to an output; spending that output settles it to the spending transaction's first P2PKH output of at least 0.01 DOGE (else back to the owner), before any operation and without a proven sender. Enables trustless partially signed sales (spec §8).
- Spec rewritten as one greenfield document; design decisions and rejected ideas in spec §10. `docs/WHY-TREATS.md`: Treats vs DRC-20 vs Ðunes. Digest gains `L` lines for open locks.
- Vectors `P-034`–`P-036`, `SC-026`–`SC-030`; every height in the vectors moved by +2,000. 95 tests.

## Drafts before launch

Numbered 1.0.0–1.1.1 while the spec was a draft. None was ever used on chain; they are kept for the reasoning behind each rule.

### Draft 4: clarifications (no rule change)

- Spec §2 defines the three terms the rules rely on, as dogex implements them: an `OP_RETURN` output (script starts with `0x6a`, any length), a P2PKH output (the exact 25-byte script) and a data push (opcode `0x00`–`0x4e`, complete; `OP_0` counts).
- `T-SENDER-1/2` spelled out: signature at least 2 bytes, type byte exactly `0x01` (`0x41` and every other value refused). `T-PAIR-5`: every `OP_RETURN` is skipped when pairing, including one that is not a candidate.
- Reference: `provenSender`, `p2pkhHash`, `scriptPushes`, `isOpReturn`. Vectors `SN-001` to `SN-015` (sender proof) and `SC-025` (oversized `OP_RETURN` skipped when pairing). 87 tests.
- `AGENTS.md` for AI tools, `docs/FOR-THEDOGINALSEXPLORER.md` for a second indexer.

### Draft 3: canonical wire form

- **`T-CANON`:** a payload must be canonical compact JSON: printable ASCII only, no backslash (no escapes), no white space outside strings, every value a string, no duplicate key. Closes a real split: a mint whose `i` was a lone surrogate escape was applied by the JavaScript reference and ignored by dogex.
- **`T-SCRIPT`:** after `OP_RETURN`, only complete data pushes (`0x00`–`0x4e`). Any other opcode or a truncated push makes the output not a candidate.
- Ticker and `i` are no longer trimmed. A present but malformed `i` rejects the operation. `dec` has no leading zero.
- New vectors: `P-027`–`P-033`, script vectors `S-001`–`S-010`, scenarios `SC-023`, `SC-024`. Updated: `P-008`, `P-013`, `P-014`, `P-020`.
- Fair-launch guidance (spec §9.0.1): set `l` for public mints; curve launches premine to the vault.
- Applies from the same activation height, 6,494,000: no `p:"dt"` payload was mined between activation and this release.

### Draft 2: hardening and restart

- **Activation moved to block 6,494,000** (mainnet). Nothing before that height is part of the ledger. The one token deployed under the earlier rules is abandoned; indexers must not carry any earlier Treats state forward.
- The default per-ticker proof-of-work setting for an earlier token is removed. Treats v1 has no proof-of-work.

- **Sender must be proven** by the spend: strict `<sig> <pubkey>` scriptSig, `SIGHASH_ALL`, and either the previous output is that key's P2PKH or the signature verifies (spec §3).
- A present, invalid `l` now rejects the deploy.
- Recipients must be P2PKH.
- Token totals are read from the block's pending state, so mints in one block or transaction cannot exceed `x`, and a same-transaction deploy-then-mint works.
- 26 parse vectors and 22 scenarios, run against both the reference ledger and the real dogex indexer.
- A Treats lane indexed by an earlier dogex build must be re-indexed from the activation height.

### Draft 1

- First written spec of ÐogeTreats as implemented in dogex, with a reference ledger and test vectors (24 parse, 15 scenarios, plus boundary tests).
- Documents the differences from the earlier draft (spec.md section 9), including that an invalid `l` removes the per-mint limit.
