# Local DvP demo

Install Aztec 6.0.0 with its native prover and `aztec-anvil`, Node 24, npm and flock. From the repository root, start the sandbox, frontend and seven actors in one terminal.

```sh
runner/start
```

Restarting creates a fresh sandbox.

The first start builds the contracts and prepares the pinned private fee wrapper. After changing the contracts or toolchain, rebuild with `runner/demo.sh prepare`.

Aztec starts and stops one Anvil on an available local port. The Aztec 6.0.0 CLI starts Anvil automatically. Its local-network command uses the default proof settings. The demo calls the sandbox SDK with `realProofs: true` and uses the L1 endpoint it returns for Fee Juice deposits. To follow sandbox startup and node diagnostics, run `tail -f runner/.state/sandbox.log`. The start terminal shows actor readiness and proof activity. Each actor proves with up to 16 threads. Set `HARDWARE_CONCURRENCY` before `runner/start` to change it. Each setup command reports its current operation and elapsed time.

When the terminal prints "Actors ready", run these commands in a second terminal. Then open [the Vite app](http://localhost:5173/). To print it again from any terminal in the repository root, run `runner/start --url`. Ctrl-C in the first terminal stops the stack, including its L1. The launcher gives child processes 30 seconds to shut down before forcing any that are still running to exit.

```sh
runner/deploy
runner/off-chain-prepare
runner/fund
```

| Command | What it does |
|---|---|
| `deploy [product.json]` | Deploys the product, CCB, BRLx, Settlement and Lending contracts. The Regulator of the Lending contract is the Lending Authority. Each asset authority publishes its keys. Each of the seven accounts requests registration on both assets in one transaction, and each asset authority registers the seven accounts in two transactions. The CCB Authority then approves the Lending contract as a custodian of the CCB contract, in one transaction: without the approval the CCB contract refuses each pledge. |
| `off-chain-prepare` | Asks the Debtor, SCD, FIDC and Lender to deliver registration IDs to their counterparties. Each receiver checks the on-chain registration marker before saving the ID in its PXE. Running the command again restores the same values. |
| `fund` | Mints the opening BRLx balances in one transaction, commits the FIDC allowance and the Lender's lending commitment, and funds each signer's private Fee Juice credit. The Debtor, SCD and FIDC then establish the message handshakes with their loan counterparties, so the first loan does not prove them. Running it again uses the original funding receipts, including after the actors spend their balances. |

The setup commands run the actors in parallel where the transactions are independent, and each prints its total time. In the rehearsal of 2026-12-15 `deploy` took about 125 seconds (18 transactions, of which one approves the Lending contract as a custodian) and `fund` about 80 seconds, on a machine that was also running other jobs. Five limits set the size and the order of the batches. A transaction can publish one contract class, so each contract has its own deployment transaction. An account transaction takes five calls and the fee payment is one of them, so a batch has four calls at most. When one authority proves two transactions on the same block, the node rejects the second, so an authority sends its batches one after the other. The L1 Fee Juice deposits share one treasury account, so they run one at a time. A commitment expires 10 minutes of chain time after its anchor block, and each block of the sandbox moves the chain time forward by about one minute. The fee credits mine many blocks, so `fund` includes the two commitments before it starts the fee credits.

The Debtor, SCD, FIDC, Lender, CCB Authority, Stablecoin Authority and Lending Authority each run a service with its own API, wallet, PXE and transaction journal. Each signer proves transactions in its service. The Lender signs no step of a loan: it commits its money once, in `fund`, and the FIDC draws on that commitment. All seven processes run under the same local OS user. The Stablecoin Authority administers BRLx and holds its minting permission. The Lending Authority is the Regulator of the Lending contract. It signs no step of a loan: its PXE receives the Loan Note of each loan, and nothing of the CCB or of BRLx.

## Funding for four loans

| Actor | Opening BRLx | Fee Juice deposited in the rehearsal, base units |
|---|---:|---:|
| Debtor | 4,000.00 | 4,265,041,380,000,000,000 |
| SCD | 15,000.00 | 571,524,060,000,000,000 |
| FIDC | 101,000.00 | 1,714,572,180,000,000,000 |
| Lender | 40,000.00 | none |

The Fee Juice column is from the rehearsal of 2026-12-13. A deposit follows the fee ceiling of the node at the time of the deposit, so the three values are not in proportion to the transactions of each signer. The Lender signs no step of a loan, and its one setup transaction is sponsored, as each setup transaction is.

The FIDC commits 100,000.00 for the SCD and keeps 1,000.00 free, which pays the fee of each redemption (88.00). The Lender commits its full opening balance for the FIDC. Each pledge pays the FIDC an advance of 8,800.00 BRLx out of the Lender's commitment. The fee of a loan is a fixed amount, which the product has (`loan_fee`, 88.00) and which the Lender's commitment names, so each redeem pays the Lender 8,888.00 BRLx on each day. Each loan pays the Debtor 10,000.00 BRLx out of BRLx the SCD held before the Settle, so the SCD opens with more than one loan amount. The FIDC buys the CCB for 10,091.74 BRLx and collects 11,000.00 BRLx at maturity. The product contract holds the public demo parameters. The Vite app reads product terms through the Debtor API. Each signer records its private balance with its receipt. The page applies the confirmed steps to the product terms to display the loan history. The deployment file uses integer centavos. [Default deployment values](product.json)

The private fee wrapper holds the native Fee Juice reserve. On a new sandbox, `fund` calculates each signer's deposit using the node's gas limits, current fee ceiling and number of transactions per loan. It allows for one extra run. The Debtor signs two transactions for each loan, the SCD one and the FIDC three.

## What the actors send each other

During deployment, counterparties exchange the public account information their PXEs need to recognize local wallets. Each registrant sends its asset-specific registration ID to the authority that will approve it.

The preparation script requests six deliveries. The sending service passes the ID directly to the receiving service.

| Sender | Receiver | Information | Use |
|---|---|---|---|
| Debtor | SCD | Debtor's BRLx registration ID | SCD pays the principal to the Debtor. |
| SCD | FIDC | SCD's BRLx registration ID | FIDC grants SCD the forward allowance. |
| FIDC | SCD | FIDC's CCB registration ID | SCD transfers the CCB to FIDC. |
| FIDC | Lender | FIDC's BRLx registration ID | Lender commits its money for the FIDC. |
| Lender | FIDC | Lender's CCB registration ID | FIDC pledges the CCB to the Lender. |
| Lender | FIDC | Lender's BRLx registration ID | FIDC pays the redemption to the Lender. |

During a loan, the Debtor sends the SCD the loan number and approval transaction hash. The SCD reads the terms from its private `MintApproved` event. After origination, the SCD sends the FIDC the loan number, Debtor address, maturity and salt. The FIDC calculates the token ID and checks that it holds the CCB before saving the terms for the pledge, the redeem and the claim. The Lender receives nothing from another service during a loan. Its PXE finds the Hold Note, the `Pledged` event and the Loan Note that the pledge transaction sends it. The PXE of the CCB Authority finds the Hold Note and the `Held` event, which do not name the Lender. The PXE of the Lending Authority finds the Loan Note, because it is the Regulator of the Lending contract.

## Clock and cursor

The clock is the time recorded in a sandbox block. After step 3 and after step 7, Next step is disabled. Start Phase 2 sends no transaction. In Phase 2 the FIDC pledges the CCB (step 4) and redeems it (step 6), each in one transaction, before the due date: the pledge transaction expires at the due date. Next step at step 5 shows the Redeem. It sends no transaction and does not move the clock. At step 4 the FIDC passes the fee of the product to `pledge`. At step 6 the FIDC reads the principal and the fee from its Loan Note (`loan_of`), signs the transfer of their sum, and calls `redeem`. Start Phase 3 makes the FIDC advance the sandbox to the loan's due date and waits for its PXE to see a block at or after maturity. Settlement checks the block timestamp when the FIDC claims repayment. A movement of BRLx or of a CCB expires 10 minutes after its anchor block, and an idle sandbox produces no blocks. Each actor therefore asks the sandbox for a new block before it prepares a transaction.

The browser remembers the selected loan and step in session storage for the current deployment. Back changes the screen. Next over a completed step reads the saved result. The first visit to a transaction step opens the proof dialog and asks its signer to prove it. The dialog has three areas: one item for preparing and building the inputs, a proving area, and a network area, with Continue below them. In the signer and Authority views the proving area has one timed row per private function or private kernel circuit execution, and a last row for the ClientIVC proof. Consecutive executions of the same private function share one row, with their count and total time. The private kernel circuits share one row, with their count and total time. The network area shows when the transaction was submitted to the node, accepted into a block and added to a checkpoint, with the time from submission for the last two. Revisiting the step opens its saved result. A viewer who cannot see a confirmed transaction gets no dialog for it. "Show on-chain log" opens the log drawer, which lists each confirmed transaction with its nested calls, hash, block, fee and proving time. Viewers who cannot see a transaction read "encrypted transaction" there. Step 2 is `Settlement.settle_forward`, which draws the price from the FIDC's allowance. After the claim, "Start next loan" opens a new loan against the remaining balances.

## Check the views against the PXEs

After a loan has run to step 10, compare the "Viewable by" rules of the page with what each actor holds.

```sh
node runner/validate-views.mjs 1
```

The argument is the loan number. The command asks each of the seven actors for the notes and the private events that its PXE holds for the CCB, BRLx and Lending contracts, and for the steps that it signed. For each viewer and each item of the visibility table, it prints whether the page shows the item and whether the PXE of that actor holds a record of it. The exit code is 1 if the page shows a viewer an item that its PXE does not hold.

## Browser rehearsal

With the app dependencies and Playwright Chromium installed, run the four loans unattended.

```sh
node app/tools/actor-rehearsal.mjs
```

The rehearsal checks each proof receipt, closing balances and cached navigation across refreshes. In the four-loan run of 2026-12-15 it found 24 distinct business receipts, six for each loan. In each loan the FIDC paid the fixed fee of 88.00, and the Lending Authority received the Loan Note.

## State

Wallets, bridge secrets, signed transaction bytes and SQLite journals are under the ignored `runner/.state/` directory, in one folder for each sandbox. Each actor keeps its own journal. Running `deploy`, `off-chain-prepare` or `fund` again on the same sandbox reuses the recorded receipts. Starting `runner/start` again creates a fresh sandbox, so the earlier loans are not available.

## Serve the page without the dev server, with a reset

`runner/serve` builds the page once, serves it with the live API on `http://127.0.0.1:8090/`, and owns the whole stack. It starts a new chain and the seven actors, then runs deploy, off-chain-prepare and fund. The page shows the current phase until the demo is ready, which takes about three minutes.

`runner/reset`, or the "Reset demo" button on the page, stops the chain and the actors, deletes the actor wallets, and repeats the same start. Compiled contracts and the proving keys are kept. The command prints each phase and exits 0 when the demo is ready and 1 when a phase failed; the detail is in `runner/.state/serve.log`.

Set `DVP_PORT` to change the port. Set `DVP_PUBLIC_HOST` to the host name of an HTTPS proxy in front of it, so that the API accepts requests from that page. Set `DVP_REBUILD_PAGE=1` to rebuild the page on start. Stop it with Ctrl-C or SIGINT. It cannot run at the same time as `runner/start`.
