# Before saying "Treats is ready to trade"

Written for the people deciding. Each line is something that has been checked, or something still to do. Nothing below has been run on mainnet.

## Done (and how it was checked)

- [x] **Sender spoofing closed in dogex.** Spoof tests in `tx_context.rs` (a pubkey pushed beside a script that needs no signature, a signature by another key, a signature that does not cover the outputs). `cargo test` on those.
- [x] **Supply cap holds inside a block and a transaction.** Vectors `SC-020`/`SC-021`, run on the real dogex indexer. With the fix switched off, two mints of 100 against a maximum of 100 both credited; with it on, one does.
- [x] **Invalid mint limit rejected; P2SH recipients refused.** Vectors `P-003`, `P-004`, `P-025`, `SC-019`.
- [x] **One set of vectors, two implementations.** 26 parse cases and 22 scenarios pass in the JavaScript reference and in dogex.
- [x] **Wow builds compatible transactions.** Signs `SIGHASH_ALL`, spends the sender first, refuses a P2SH recipient (`treatsSend.test.ts`).
- [x] **DXD is unaffected.** It authorises with its own signature check and shares the same pending-balance overlay.

## To do before announcing trading

- [ ] **dogex ships v1**: activation 6,496,000, batch `n`, mint schedule `ms`/`me`, locks `k` with settlement on every input (spec §5.3, §5.5, §5.6). Run `SC-026` to `SC-030` against the real indexer.
- [ ] **Wow builds the v1 transactions**: a batch send, a deploy with `ms`/`me`, a lock, and the sale layout in spec §8 (seller signs input and payment `SIGHASH_SINGLE|ANYONECANPAY`). Wow must never spend a locked output as plain DOGE.
- [ ] **Deploy the hardened dogex build to production first, and only then make this repository public.** The spec states the sender rule precisely; until the production indexer follows it, that is a description of what to avoid, written for anyone who reads it.
- [ ] **Re-index the Treats lane** on the production dogex with the hardened build. State written by earlier builds may include same-block supply that should not exist. Compare the new digest with the old state first, and look at any token whose `minted` changes.
- [ ] **One real mainnet transfer.** From Wow, send a small amount of a real Treats token to a second address you control. Check dogex, and any other indexer you have, show the same balances.
- [ ] **One real mainnet mint and deploy** on a throwaway ticker, to see the same-transaction deploy-then-mint path on chain.
- [ ] **A DXD swap with a Treats asset**, end to end, on a small amount. I have not run one.
- [ ] **doginals.lol:** confirm its Treats pages read dogex and show the re-indexed balances; confirm any send or trade button builds `SIGHASH_ALL` transactions with a P2PKH recipient. I did not review doginals.lol's Treats code.
- [ ] **Publish the digest** for a recent block and ask the Doginals Explorer and Dogesoft to compare theirs once they have an implementation ([IMPLEMENTERS.md](IMPLEMENTERS.md)).
- [ ] **Keep the public account of the fix short.** The changelog says the sender is now proven by the spend. It does not need a story about the old behaviour.

## What "ready" can honestly mean today

The standard is specified, the main hole is closed, and two implementations agree on the earlier draft test cases; batch, schedule and lock cases run in the reference only until dogex ships them. It has not been exercised by a real user on mainnet since the hardening. Say that.
