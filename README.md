# ÐogeTreats

A fungible token standard for Dogecoin whose messages are `OP_RETURN` outputs (`"p":"dt"`). One transaction deploys, mints, transfers or burns. No two-step transfer, no locked balance.

This repository holds what was missing: a **written spec of what the indexer actually does**, a small **reference ledger**, and **test vectors**, so the standard can be compared with DRC-20 and implemented by someone else.

> **Status.** Describes the dogex indexer. The same vectors run against the reference ledger here and against the real dogex code. No other implementation exists yet ([docs/IMPLEMENTERS.md](docs/IMPLEMENTERS.md) is for the first ones). The vectors have not been replayed against mainnet blocks.

## Read this first

| | |
|---|---|
| [spec.md](spec.md) | The rules: recognition, wire format, pairing, the four operations, asset identity, sharp edges |
| [docs/COMPARISON-DRC20.md](docs/COMPARISON-DRC20.md) | Treats against DRC-20, and what an `OP_RETURN` send for DRC-20 would take |
| [vectors/conformance.json](vectors/conformance.json) | 33 parse vectors, 10 script vectors, 15 sender-proof vectors and 25 ledger scenarios, including spoofing and supply-cap cases |
| [reference/treats.mjs](reference/treats.mjs) | A BigInt reference ledger and a comparable state digest (no dependencies) |
| [docs/IMPLEMENTERS.md](docs/IMPLEMENTERS.md) | How to build an indexer for it, and where it goes wrong |
| [docs/LAUNCH-CHECKLIST.md](docs/LAUNCH-CHECKLIST.md) | What is verified and what is not, before anyone says "ready to trade" |
| [AGENTS.md](AGENTS.md) | Rules an AI tool building on Treats must not get wrong |
| [docs/FOR-THEDOGINALSEXPLORER.md](docs/FOR-THEDOGINALSEXPLORER.md) | Plain-language note for another indexer operator |

```text
vout 0  OP_RETURN  {"p":"dt","op":"t","t":"WOW","a":"500","i":"6494031:12"}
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
- **Universal DRC-20** (`p:"drc-20"` JSON in an `OP_RETURN`, 2025): the experiment Treats grew from. Treats does **not** read or import it. Its operations were never specified, at least two JSON dialects are on chain (`max`/`lim` and `m`/`l`), and the site that defined it is gone, so any import would mean guessing its rules. Treats starts clean at block 6,494,000.
- **Ðunes**: the UTXO-native standard; Treats is the lighter, collidable-ticker lane.

## License

MIT.
