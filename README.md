# DvP demo: a CCB loan on Aztec

This repository is a demonstration of Delivery-versus-Payment (DvP) for a Brazilian loan instrument, the
CCB (Cédula de Crédito Bancário), on the Aztec Network. A Debtor takes a loan from an originator (the
SCD), a receivables fund (the FIDC) buys the CCB, the fund pledges the CCB to a Lender for an advance
and redeems it, and the Debtor repays at maturity. The Debtor never learns which fund holds its CCB or
that the CCB was pledged, and a Regulator can see and act on everything.

**This is a demonstration. It is not audited, and it is not for production use.** The documents list the
known limits of the design. Read `docs/RISKS.md`
and `dvp-flows-overview/spec/README.md` (Findings and Assumptions) before you use an idea from this
repository.

## What is here

| Directory | Content |
|---|---|
| `contracts/` | The Noir contracts for Aztec v6.0.0: `ccb` (the CCB as a private multi-token), `stablecoin` (the money), `settlement` (the contract that settles the origination and the repayment in one transaction each), `lending` (the contract that pays an advance for a pledged CCB, keeps a record of each loan, and returns the CCB for the advance and a fixed fee), `compliance` (registration, freeze and the powers of the Regulator), and `tests`. |
| `docs/` | The design: the brief, the four phases of the flow (the preparation, the origination, the collateral and the repayment), governance, the Regulator, and the risks for review. |
| `dvp-flows-overview/` | The specification of the "Overview of the DvP Flows" page (`HANDOFF.md`), the record of the decisions (`DECISIONS.md`), and two TLA+ models of the flow in `spec/`. |
| `app/` | The "Overview of the DvP Flows" page as a React application. It shows one loan in a business lane and an on-chain lane, in ten steps and three phases. |
| `runner/` | The live demo: a local Aztec network with real proofs, one service for each of the seven actors, and the commands that deploy, prepare and fund. |

## Run the live demo

From the repository root, run `runner/start`. When the actors are ready, run `runner/deploy`, `runner/off-chain-prepare` and `runner/fund` in a second terminal. Open [the live demo](http://localhost:5173/). The actor services generate proofs locally. [Setup and funding](runner/README.md)

`runner/serve` is a second way to run it. It serves the built page with no dev server, does the three
setup commands by itself, and gives the page a "Reset demo" button.

## Run the standalone page

You need Node.js 22.12 or later, or Node.js 24. The tests ran with Node.js 24.

```bash
cd app
npm ci
npm run dev
```

Then open `http://localhost:5173`. This page is static. It makes no network call, and it does not connect
to an Aztec node.

Other commands, from `app/`:

| Command | What it does |
|---|---|
| `npm run build`, then `npm run preview` | Builds the production version and serves it on port 4173. |
| `npm test` | Runs the tests of the application. |
| `bash acceptance/check.sh` | Runs the type check, the tests that compare the page logic with the TLA+ page model, the tests of the application, and the build. |

## Run the contract tests

You need the Aztec toolchain, version 6.0.0.

```bash
cd contracts
aztec test --package dvp_test
```

## Run the model checks

You need Java and the TLC jar. `dvp-flows-overview/spec/README.md` says where to get the jar.

```bash
cd dvp-flows-overview/spec
./check.sh all
```

## What the page shows and what the contracts do

The page shows the forward flow, in which the fund commits money one time and each loan draws from that
commitment (`set_allowance`, `draw_down` and `Settlement.settle_forward`). The contracts have this flow,
and the live demo executes it. In Phase 2 the page shows the pledge and the redeem (`Lending.pledge` and
`Lending.redeem`), and the loan record with its fixed fee. The contracts also let the Lender take a
CCB that was not redeemed (`Lending.claim_collateral`) and let the Lending Authority close a loan
(`Lending.force_close`), which the page does not show. The contracts also keep the flow with one Pending Note for each loan
(`set_aside`, `release` and `Settlement.settle_origination`), which the page does not show.
`dvp-flows-overview/DECISIONS.md` has this decision and the others.

## Licence

This repository has the MIT licence (`LICENSE`).

`contracts/ccb` and `contracts/stablecoin` started as copies of the aztec-standards contracts, which have
the MIT licence (`contracts/LICENSE`). `contracts/UPSTREAM.md` lists what changed.
