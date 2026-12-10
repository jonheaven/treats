# Changelog

## 1.0.1, hardening and restart

- **Activation moved to block 6,494,000** (mainnet). Nothing before that height is part of the ledger. The one token deployed under the earlier rules is abandoned; indexers must not carry any earlier Treats state forward.
- The default per-ticker proof-of-work setting for an earlier token is removed. Treats v1 has no proof-of-work.

- **Sender must be proven** by the spend: strict `<sig> <pubkey>` scriptSig, `SIGHASH_ALL`, and either the previous output is that key's P2PKH or the signature verifies (spec §3).
- A present, invalid `l` now rejects the deploy.
- Recipients must be P2PKH.
- Token totals are read from the block's pending state, so mints in one block or transaction cannot exceed `x`, and a same-transaction deploy-then-mint works.
- 26 parse vectors and 22 scenarios, run against both the reference ledger and the real dogex indexer.
- A Treats lane indexed by an earlier dogex build must be re-indexed from the activation height.

## 1.0.0

- First written spec of ÐogeTreats as implemented in dogex, with a reference ledger and test vectors (24 parse, 15 scenarios, plus boundary tests).
- Documents the differences from the earlier draft (spec.md section 9), including that an invalid `l` removes the per-mint limit.
