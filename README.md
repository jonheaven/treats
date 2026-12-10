# ÐogeTreats

A fungible token standard for Dogecoin whose messages are `OP_RETURN` outputs (`"p":"dt"`). One transaction deploys, mints, transfers or burns. No two-step transfer, no locked balance.

This repository holds what was missing: a **written spec of what the indexer actually does**, a small **reference ledger**, and **test vectors**, so the standard can be compared with DRC-20 and implemented by someone else.

> **Status.** Describes the dogex indexer's behaviour. No other implementation is known. The vectors are derived by hand from the code and have not been replayed against mainnet blocks.

## Read this first

| | |
|---|---|
| [spec.md](spec.md) | The rules: recognition, wire format, pairing, the four operations, asset identity, sharp edges |
| [docs/COMPARISON-DRC20.md](docs/COMPARISON-DRC20.md) | Treats against DRC-20, and what an `OP_RETURN` send for DRC-20 would take |
| [vectors/conformance.json](vectors/conformance.json) | 24 parse vectors and 15 ledger scenarios |
| [reference/treats.mjs](reference/treats.mjs) | A BigInt reference ledger (no dependencies) |

```text
vout 0  OP_RETURN  {"p":"dt","op":"t","t":"WOW","a":"500","i":"6142100:12"}
vout 1  recipient address, at least 0.01 DOGE
vin[0]  the sender, whose balance is debited
```

## Run the tests

```powershell
npm test
```

Needs Node 18 or later. No install step.

## Relationship to other standards

- **DRC-20** (inscription tokens): a separate ledger. See the comparison.
- **Universal DRC-20** (`p:"drc-20"` in an `OP_RETURN`): an early experiment, superseded by Treats.
- **Ðunes**: the UTXO-native standard; Treats is the lighter, collidable-ticker lane.

## License

MIT.
