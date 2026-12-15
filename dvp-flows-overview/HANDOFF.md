# Handoff for the "Overview of the DvP Flows" page

This is an interactive design prototype. It explains how one CCB loan moves through a
Delivery-versus-Payment (DvP) forward flow on the Aztec Network, and how the fund that buys the loan
uses it as collateral before the maturity date. The page shows the same loan in two lanes at the same
time. The Business Flow lane shows what people do off-chain. The On-chain Flow lane
shows the private function calls, the notes, the nullifiers and the contract state. Each click moves the
two lanes forward together.

This document is the specification of that page. Use it for two tasks:

1. Rebuild or extend the page (sections 2 to 10).
2. Write TLA+ models and checks of the flows (section 11, and the models in `spec/`).

This file is the source of truth for behaviour. The React application in `app/` implements it.

---

## 0. Package contents

| Path | What it is |
|---|---|
| `HANDOFF.md` | This document. |
| `spec/README.md` | How to run the checks, what each model and rule means, the assumptions, and the findings. |
| `spec/DvPFlow.tla` and `DvPFlow*.cfg` | The page model. It is the state machine of sections 5 and 6 with the rules of section 11. TLC checks it. |
| `spec/DvPProtocol.tla`, `spec/MCProtocol.tla` and `MC*.cfg` | The protocol model. It is the flow as the contracts in `contracts/` do it, with adversaries, mistakes, more than one loan and the Regulator. It also proves that the page model is a correct summary of the forward flow. |
| `spec/check.sh`, `spec/witnesses.txt`, `spec/mutants.txt` | `./check.sh all` runs TLC on all the models. It needs Java and `spec/tools/tla2tools.jar`. Git ignores the jar. |
| `spec/check_model.py` | A Python mirror of the page model, which needs no TLC. |
| `DECISIONS.md` | The decisions of the product owner (2026-12-02) and what was done for each one. Read it before a rebuild. |

**Names.** This document uses the function names of the contracts in `contracts/`. The design
prototype and the original diagram, which are not in this repository, used three older names.

| Older name | Name now |
|---|---|
| `Escrow.settle` | `Settlement.settle_forward` |
| `Stablecoin.deposit_for_bearer` | `Stablecoin.make_repayment` |
| `Stablecoin.release_to_bearer` | `Stablecoin.release_repayment` |

**The Settlement contract.** The contract that coordinates the trade is the Settlement contract
(`contracts/settlement/`). Its name was `Escrow` before 2026-12-03, and the prototype and the diagram
used that name.

**The forward flow is built.** The Stablecoin contract has `set_allowance` and `draw_down`, and the
Settlement contract has `settle_forward(terms, remaining, nonce)`, which recomputes the price, checks the
criteria and calls `draw_down` (`DECISIONS.md`, decisions 1 and 21). The page shows this flow, and the
live demo (section 13) executes it. The contracts also keep the flow with one Pending Note for each loan
(`set_aside`, `release` and `Settlement.settle_origination`). The page does not show that flow.

- The page starts after Phase 0. The FIDC has already called `set_allowance` for `C`, so
  `set_allowance` is not a step of the demo, and the first state has the commitment in the allowance.
- The page has no "planned" mark. `draw_down` (arrow `f4`, the log entry and the circuit list) shows as
  the other calls do.
- The TLA+ models and the page logic keep the action name `SettleOrigination` for the Settle. On the page
  the call is `settle_forward`.

**The three phases.** Phase 1 is the origination (steps 1 to 3). Phase 2 is the collateralisation
(steps 4 to 7): the FIDC pledges the CCB to the Lending contract for an advance, and redeems it later.
Phase 3 is the repayment at maturity (steps 8 to 10). Before 2026-12-13 the page had two phases and six
steps, and the repayment was Phase 2 (`DECISIONS.md`, decisions 22 and 23). The prototype and the
diagram had no Phase 2 of this kind.

**The hold.** Before 2026-12-14 the CCB contract had a pledge (`pledge`, `release_pledge` and a Pledge Note
that named the Lender). It now has a hold (`hold`, `redeem` and a Hold Note), and it does not know about
the pledge (`DECISIONS.md`, decision 27). The business action is still a pledge: the FIDC calls
`Lending.pledge` and `Lending.redeem`, and the state `Pledged` keeps its name.

---

## 1. Domain in one page

| Term | Meaning |
|---|---|
| CCB | Cédula de Crédito Bancário, the loan instrument. On chain it is a private MultiToken note with `token_id = H(loan_terms)`. |
| Debtor | The borrower. It signs the loan, receives the money, and repays at maturity. It never learns which FIDC holds its CCB. |
| SCD | The originator and the lender of record. It executes the trade and earns `P − L`. |
| FIDC | The receivables fund that buys the CCB. It commits liquidity in Phase 0, receives the CCB, pledges it for an advance in Phase 2, and collects the repayment at maturity. |
| Lender | The party that pays the advance. It commits liquidity in Phase 0, as the FIDC does. It learns the loan terms and the Debtor's address when the CCB is pledged. It takes the CCB only if the FIDC does not redeem it before the maturity date, and the page does not show that case. |
| CCB Registry | The name that the business side uses for "the ledger". On chain it is the set of contracts in this table. |
| CCB Authority (Regulator of the CCB contract) | It can decrypt the notes and the events of the CCB contract. It does no action in these steps. It is only a viewer (section 8). |
| Stablecoin Authority (Regulator of the Stablecoin contract) | It can decrypt the notes and the events of the Stablecoin contract. It does no action in these steps. It is only a viewer (section 8). |
| CCB contract | The MultiToken contract that holds the private CCB notes and the Hold Notes. Its functions are `approve_mint`, `mint_approved`, `transfer_private_to_private` and `burn_private`, and for Phase 2 `hold` and `redeem`. It does not know about the pledge. A hold says only that a CCB is held for a custodian, and only a contract that the CCB Authority approved can be a custodian (`DECISIONS.md`, decision 27). |
| Settlement contract | The contract that coordinates the trade. `settle_forward` and `settle_maturity` each run their nested private calls as one atomic transaction. |
| Lending contract | The contract that coordinates the pledge and the redeem (`contracts/lending/`). `pledge` and `redeem` each run their nested private calls as one atomic transaction. It is the custodian of each CCB that is on hold, and the CCB Authority approved it for that. It keeps one Loan Note for each open loan, and it sends that note to its Regulator, the Lending Authority. It sends the loan terms to the Lender at the pledge. |
| Loan Note | The record of one loan, in the Lending contract: the Lender, the CCB, the principal (`A`) and the fee. `pledge` makes it, and `redeem` or the Lender's claim removes it. The FIDC, the Lender and the Lending Authority have the note (`DECISIONS.md`, decisions 25 and 26). |
| Lending Authority | The Regulator of the Lending contract. It is an actor of its own, and not the CCB Authority or the Stablecoin Authority. It receives each Loan Note, and it can remove one. |
| Stablecoin contract | The token contract that holds the private BRLx notes, the FIDC's allowance (the forward flow commitment) and the repayment that waits for the bearer. Its functions are `transfer_private_to_private`, `make_repayment` and `release_repayment`, and for the forward flow `set_allowance`, `cancel` and `draw_down`. The contracts and `docs/` call it the "money contract". |
| BRLx | The BRL stablecoin. The page shows it as `R$`. |
| Forward flow commitment, or allowance `C` | In Phase 0, the FIDC locks up to `C` BRLx in a note for the SCD, under the lock `H(settlement_addr, criteria_hash)`. The SCD can draw from it only through the Settlement contract, for loans that meet the criteria, at the price `P`. The criteria must name the CCB contract, so that `criteria_hash` binds its address (`DECISIONS.md`, item 10). |
| Lender's commitment `LC` | In Phase 0, the Lender locks up to `LC` BRLx in a note for the FIDC, under the lock `H(lending_addr, criteria_hash)`. The FIDC can draw from it only through the Lending contract, for the advance `A` on a CCB that it pledges in the same transaction. |
| Hold Note | The CCB on hold. `hold` takes the whole CCB out of the FIDC's balance and makes one note in the CCB contract, under the lock `H(lending_addr, pledge_hash)`. The note has the token id, the amount, a secret and the lock. It does not name the Lender. Only the Lending contract, which is the custodian, can redeem it, to the FIDC (the redeem) or to the Lender (after the maturity date). The FIDC, the Lender and the CCB Authority have the note. |
| Advance `A`, redemption `R` | The FIDC receives `A` for the pledged CCB and pays `R` to get it back. `A` is less than the face value `F`. `R` is `A` and a fixed fee. The fee is an amount of money: it is not a percentage, and it does not change with time. |
| Nullifier | A public marker that a private note or approval was consumed. It prevents a second mint and a second claim. The CCB contract has `approved` and `minted`. The Stablecoin contract has the repayment marker and `claimed`. There is no "burnt" nullifier. The burn sets the CCB balance to zero, and `claimed` prevents a second claim. |

---

## 2. Constants (current values)

The page calculates all its amounts from these constants. Keep them as parameters. The state holds each
amount as an integer in centavos, the smallest unit of money, so no step rounds a balance.

| Name | Value | Notes |
|---|---|---|
| `L` | 10,000 | The loan amount paid to the Debtor. |
| `F` (= `R`) | 11,000 | The amount repaid at maturity, in one payment. |
| `i` | 9% a year | The discount rate in the commitment criteria. |
| `du` | 252 | The business days to maturity. |
| `P` | `F / (1+i)^(du/252)` = 10,091.74 (1,009,174 centavos) | The purchase price that the FIDC pays, rounded down to the centavo (`docs/PHASE_1.md`, Price). The Settlement contract recomputes and checks it. |
| `C` | 100,000 | The FIDC's commitment (allowance) at the start. |
| `D0` | 2,000 | The Debtor's BRLx balance at the start. |
| `S0` | 15,000 | The SCD's BRLx balance at the start. It must cover the loan amount `L`, because the SCD pays the Debtor before the FIDC's price arrives. |
| `F0` | 1,000 | The FIDC's free BRLx balance at the start. The rest of its money is in the allowance. `F0 + A` must cover `R`, so that the FIDC can pay the fee of the redemption. |
| `A` | 80% of `F` = 8,800 | The advance that the FIDC receives for the pledged CCB. The Lending contract recomputes it. |
| Fee of a loan | 88 | A fixed amount. The Lender's commitment names it, and the Loan Note records it (`DECISIONS.md`, decision 26). |
| `R` | `A` and the fee = 8,800 + 88 = 8,888 | The redemption that the FIDC pays to the Lender to get the CCB back. The Lending contract reads the two amounts from the Loan Note. It is the same on each day. |
| `LC` | 40,000 | The Lender's commitment at the start. |
| Lender free balance at the start | 0 | Its money is in its commitment. |

Display rule. `P` and each amount that comes from it show two decimals. Those amounts are the SCD's
balance and the allowance after the Settle, and their changes. The other amounts are whole reais and can
show no decimals.

---

## 3. Page layout

The Business and On-chain lanes share the available height below the top bar in a 1:2 ratio.
Each diagram scales to its lane with a minimum scale of 65% for Business and 85% for On-chain.
Shorter browser windows can scroll so the diagrams stay readable.

From top to bottom:

1. The sticky top bar has two rows.
   - The first row has the title, the three phase buttons, the "Show full route" switch, the on-chain
     log button, and "Start again". The phase button of the current phase is dark, a finished phase is
     green, and "Start Phase 2" or "Start Phase 3" has a dashed border. The switch has a track and a
     knob that show its state.
   - The second row shows "Step n / 10", the phase, "Next step" and "Back", and the Business and On-chain
     summaries. The On-chain summary reflects the selected viewers.
2. The Business Flow lane has the "Off-chain" tag. Debtor, SCD, FIDC, and Lender sit above the CCB
   Registry. The Lender box is on screen in Phase 2 only. The other boxes do not move when it appears.
   In Phase 2 each arrow is between the FIDC and the Lender, and the CCB Registry has no arrow. Action buttons appear on the current arrow. The colored outcome labels in steps 3, 5, 7
   and 10 show the CCB and money transfers.
3. The On-chain Flow lane has two rows of boxes and three state panels.
   - The Lender party box, the Lending contract box, the "Lender Loan Terms" panel, the Lender rows
     of the two other state panels and the "Lender" and "Lending Authority" viewer buttons are on
     screen in Phase 2 only. A viewer that has no button keeps its selection: it is still selected
     or not selected when its button is on screen again. "Outsider" clears it as it clears each
     other viewer.
   - Party boxes (Debtor, SCD, FIDC, Lender) show a BRLx note and CCB ownership. The CCB line shows the
     shortened `token_id` for the holder and a dash for the other parties, subject to the selected
     viewers. While the CCB is pledged, the CCB line of the FIDC reads "on hold".
   - The CCB, Settlement, Lending, and Stablecoin contracts sit below the party boxes. Two state panels
     sit beside the CCB and Stablecoin contracts, with an arrow pointing from each contract to its
     panel. The Lending contract has no room beside it. Its state panel is in the top right corner,
     to the right of the Lender and above the Stablecoin panel, and it has no arrow.
   - "CCB contract state" shows the token ID, party ownership, the hold, and nullifiers. "Stablecoin
     contract state" shows balances, pending amounts, and nullifiers. It has no row for the repayment
     that is held for the bearer (`held`): the page keeps that amount in its state and does not show
     it.
   - "Lender Loan Terms" shows the loan record, which is one Loan Note. It is the state panel of the
     Lending contract. It has four rows: "Loan"
     ("Lender to FIDC"), "Principal" (`A`), "Fee" (the fixed fee) and "Owed" (`R`, the principal and
     the fee). The note holds the principal and the fee, and it is never changed. Each row shows a
     dash while no loan is open.
   - The footer contains "On-chain Flow", the "Aztec Network" tag, and the "Viewable by" controls.

Both lanes have a faint grid across their full width. The execution log opens in an overlay drawer
on the right, preserving the diagram sizes. The drawer starts below the first row of the top bar, so
the log button and "Start again" stay in view. The proving modal opens after each step action.

---

## 4. Actors, arrows and the "current step" rule

- The page draws in full colour, with labels and buttons, only the arrows of the current step. Those are
  the next action that the user can click, or the arrows that an atomic step lit, immediately after
  that step.
- "Show full route" is on at the start. When it is on, the page draws the other arrows of the current
  phase as thin grey outlines with no labels. When it is off, the page draws no other arrow.
- The step button in the Business lane has a hover state (it lifts and becomes teal). A click on a step
  button in the two lanes, or on "Next step", does the same action.
- The arrows show no step numbers. The Now bar and the log show them.
- In the On-chain lane, the arrow of the next action (steps 1, 2, 4, 6, 8 and 9) shows only the step
  button, with the full call name (`CCB.approve_mint`). The arrows of steps 3, 5, 7 and 10 show their
  labels.
- The arrows of two phases are never on the page together.

The code uses these arrow keys. Keep the ids the same, because the visibility table and the highlight
table refer to them.

| Lane | Key | From | To | Kind | Label when lit |
|---|---|---|---|---|---|
| Business | `dToS` | Debtor | SCD | action | Signed loan formalization |
| Business | `sToR` | SCD | Registry | action | Executed |
| Business | `rToS` | Registry | SCD | CCB | CCB minted |
| Business | `sToF` | SCD | FIDC | CCB | CCB assigned |
| Business | `fToS` | FIDC | SCD | money | Purchase price · R$ 10,091.74 |
| Business | `sToD` | SCD | Debtor | money | Loan disbursed · R$ 10,000 |
| Business | `fToLp` | FIDC | Lender | action | Pledged as collateral |
| Business | `fPledge` | FIDC | Lender | CCB | CCB pledged |
| Business | `lToF` | Lender | FIDC | money | Advance · R$ 8,800 |
| Business | `fToLr` | FIDC | Lender | action | Redeemed |
| Business | `fToL` | FIDC | Lender | money | Advance and fee · R$ 8,888 |
| Business | `lToFc` | Lender | FIDC | CCB | CCB returned |
| Business | `dToR` | Debtor | Registry | money | Repaid · R$ 11,000 |
| Business | `fToR` | FIDC | Registry | action | Settled at maturity |
| Business | `fBurn` | FIDC | Registry | CCB | CCB burnt |
| Business | `rToF` | Registry | FIDC | money | Paid to FIDC · R$ 11,000 |
| On-chain | `f1` | Debtor | CCB | call | `approve_mint` |
| On-chain | `f2` | SCD | Settlement contract | call | `settle_forward` |
| On-chain | `f3` | Settlement contract | CCB | call | `mint_approved` |
| On-chain | `f4` | Settlement contract | Stablecoin | call | `draw_down` · R$ 10,091.74 · allowance to SCD |
| On-chain | `f5` | Settlement contract | Stablecoin | call | money transfer · R$ 10,000 · SCD to Debtor |
| On-chain | `f6` | Settlement contract | CCB | call | CCB transfer · SCD to FIDC |
| On-chain | `h1` | FIDC | Lending contract | call | `pledge` |
| On-chain | `h2` | Lending contract | CCB | call | `hold` · CCB on hold |
| On-chain | `h3` | Lending contract | Stablecoin | call | `draw_down` · R$ 8,800 · Lender's commitment to FIDC |
| On-chain | `h4` | FIDC | Lending contract | call | `redeem` |
| On-chain | `h5` | Lending contract | Stablecoin | call | money transfer · R$ 8,888 · FIDC to Lender |
| On-chain | `h6` | Lending contract | CCB | call | `redeem` · CCB to FIDC |
| On-chain | `g7` | Debtor | Stablecoin | call | `make_repayment` |
| On-chain | `g8` | FIDC | Settlement contract | call | `settle_maturity` |
| On-chain | `g9` | Settlement contract | CCB | call | `burn_private` |
| On-chain | `g10` | Settlement contract | Stablecoin | call | `release_repayment` |

The keys `f1` to `f6` are the arrows of Phase 1, `h1` to `h6` those of Phase 2, and `g7` to `g10` those
of Phase 3. The numbers in the keys `g7` to `g10` are not step numbers.

The code also has the ownership arrows `o3` to `o10` and the Phase 0 arrow `p0`. The On-chain lane does
not draw them, and this is intended.

---

## 5. State model

### 5.1 Domain state (what TLA+ models)

| Variable | Type | Start value | Meaning |
|---|---|---|---|
| `pc` | {Start, Signed, Settled, Pledged, Redeemed, Repaid, Closed} | Start | The position in the life of the loan. |
| `bal[p]` | a natural number for each `p` in {Debtor, SCD, FIDC, Lender} | D0, S0, F0, 0 | The free BRLx notes. |
| `allowance` | natural number | C | The commitment that the FIDC funded, locked for the SCD through the Settlement contract. The start value is `C` because `set_allowance` ran before the page starts. |
| `credit` | natural number | LC | The commitment that the Lender funded, locked for the FIDC through the Lending contract. The start value is `LC` because the Lender's `set_allowance` ran before the page starts. |
| `held` | natural number | 0 | The repayment that the Stablecoin contract holds for the bearer of the CCB. |
| `ccb` | {None, FIDC, Pledged, Burnt} | None | The holder of the CCB at the end of each transaction. The SCD holds it only inside `settle_forward`. `Pledged` means that the CCB is in a Hold Note and nobody holds it. |
| `nullifiers` | a subset of {approved, minted, repayMarker, claimed} | {} | The public nullifiers emitted up to now. `approved` and `minted` are in the CCB contract. `repayMarker` and `claimed` are in the Stablecoin contract. |
| `cancelled` | boolean | FALSE | The FIDC cancelled what was left of the commitment. |
| `matured` | boolean | FALSE | The maturity date of the loan has passed. |
| `knows[p]` | a set of facts for each party | see the model | Optional. Who decrypted what, for the privacy rules. The fact `pledge` is that the CCB was pledged. |

The page shows the state in these places:

| On the page | In the state |
|---|---|
| "Balance" column of Debtor, SCD, FIDC and Lender | `bal` |
| "Pending" column of the FIDC | `allowance`, or 0 if `cancelled` |
| "Pending" column of the Lender | `credit` |
| No row (the "Held for bearer" row was removed) | `held` |
| CCB state rows | `ccb`, and the nullifiers `approved` and `minted`. The "On hold" row reads "FIDC, for Lending" while `ccb = Pledged`, and a dash in the other states. |
| "Nullifiers" row of the Stablecoin state | `claimed`. The page does not show the repayment marker. |
| Nowhere | `matured`. The page does not show the maturity date (`DECISIONS.md`, decision 21). The selection of Phase 3 is the sign that the date has passed. |

### 5.2 UI state (not part of the protocol)

| Variable | Meaning |
|---|---|
| `step` | The step counter. |
| `phase` | The phase that is selected (1, 2 or 3). |
| `hist` | The stack of snapshots for "Back". |
| `lit` | The arrow keys that the last action lit. |
| `failed` | The last transaction reverted. |
| `route` | The "Show full route" switch. |
| `view` | The "Viewable by" selection. |
| `logOpen` | The log drawer is open. |
| `open` | The log entry that is expanded. |
| `prove` | The progress of the proving modal. |
| `log`, `seq` | The log entries and their counter. |

---

## 6. The steps

The user does six actions. Steps 3, 5, 7 and 10 are not separate clicks. They are the atomic results of
actions 2, 4, 6 and 9. The step numbers are the numbers that the UI shows.

| UI step | Phase | Business action (arrow) | On-chain call (arrow) | Caller and prover | Transaction |
|---|---|---|---|---|---|
| 1 | 1 | The Debtor signs the loan formalization for the SCD (`dToS`) | `CCB.approve_mint(scd, loan_terms, amount, deal_hash)` (`f1`) | Debtor | its own transaction |
| 2 | 1 | The SCD executes at the Registry (`sToR`) | `Settlement.settle_forward(terms, remaining, nonce)` (`f2`) | SCD | opens transaction T1 |
| 3 (atomic, result of 2) | 1 | CCB minted (`rToS`), CCB assigned (`sToF`), purchase price `P` (`fToS`), loan disbursed `L` (`sToD`) | (a) `Stablecoin.transfer_private_to_private` from SCD to Debtor (`f5`), (b) `CCB.mint_approved` (`f3`), (c) `Stablecoin.draw_down` (`f4`), (d) `CCB.transfer_private_to_private` from SCD to FIDC (`f6`) | Settlement contract, nested in `settle_forward` | inside T1, all or nothing |
| none | none | The user must select the Phase 2 button before the page offers step 4. No time passes | none | none | no transaction |
| 4 | 2 | The FIDC pledges the CCB as collateral to the Lender (`fToLp`) | `Lending.pledge(terms, fee, remaining, nonce)` (`h1`) | FIDC as holder | opens transaction T2 |
| 5 (atomic, result of 4) | 2 | CCB pledged (`fPledge`), advance `A` (`lToF`) | (a) `CCB.hold` (`h2`), (b) `Stablecoin.draw_down` (`h3`) | Lending contract, nested in `pledge` | inside T2, all or nothing |
| 6 | 2 | The FIDC redeems the CCB from the Lender (`fToLr`) | `Lending.redeem(terms, nonce)` (`h4`) | FIDC as pledger | opens transaction T3 |
| 7 (atomic, result of 6) | 2 | Advance and fee `R` paid to the Lender (`fToL`), CCB returned (`lToFc`) | (a) `Stablecoin.transfer_private_to_private` from FIDC to Lender (`h5`), (b) `CCB.redeem` (`h6`) | Lending contract, nested in `redeem` | inside T3, all or nothing |
| none | none | The user must select the Phase 3 button before the page offers step 8. Its first selection is also the moment at which the maturity date passes (A4b) | none | time, not a party | no transaction |
| 8 | 3 | The Debtor repays R$ 11,000 at maturity to the Registry (`dToR`) | `Stablecoin.make_repayment(F, lock)` (`g7`) | Debtor | its own transaction, which cannot be cancelled |
| 9 | 3 | The FIDC settles at maturity at the Registry (`fToR`) | `Settlement.settle_maturity(terms, nonce)` (`g8`) | FIDC as holder | opens transaction T4 |
| 10 (atomic, result of 9) | 3 | CCB burnt (`fBurn`), R$ 11,000 paid to the FIDC (`rToF`) | (a) `CCB.burn_private` (`g9`), (b) `Stablecoin.release_repayment` (`g10`) | Settlement contract, nested in `settle_maturity` | inside T4 |

### 6.1 Guards and effects (use these for the TLA+ actions)

**A1, ApproveMint** (step 1)

- Guard: `pc = Start`.
- The call computes `token_id := H(loan_terms)` and emits
  `approved_nullifier := H(scd, token_id, amount, settlement_addr, deal_hash)`. It mints nothing.
- Effect: `nullifiers += {approved}`, `pc := Signed`. The contract encrypts the terms to the SCD and to
  the CCB Authority.

**A2, SettleOrigination** (steps 2 and 3, atomic)

- Guard: `pc = Signed`, `approved ∈ nullifiers`, `minted ∉ nullifiers`.
- `settle_forward` reads the terms (`debtor_addr`, `fidc_addr`, `loan_terms`, `CCB_addr`,
  `money_addr`) and computes the deal hash of the Debtor. It recomputes `P`, checks the tenor of the
  loan, and builds the criteria hash from the CCB contract, the money contract, `L` and `F`. Its nested
  calls check these conditions:
  - `mint_approved` recomputes `token_id` and `approved_nullifier`, proves that the nullifier is in the
    tree, emits the `minted` nullifier, and credits the CCB to the SCD.
  - `draw_down` checks that the lock of the allowance is `H(settlement_addr, criteria_hash)`, that the loan
    meets the criteria, and that `P` is the recomputed price. It needs `allowance ≥ P` and a commitment
    that is not cancelled.
  - The money transfer needs the SCD's notes to cover `L`.
  - The CCB transfer needs the SCD to own `token_id`.
- Effect on success, all in one step: `allowance −= P`, `bal[SCD] += P − L`, `bal[Debtor] += L`,
  `ccb := FIDC`, `nullifiers += {minted}`, `pc := Settled`.
- On failure, the full transaction reverts. An example is a cancelled commitment, which makes
  `draw_down` fail. No variable changes, and `pc` stays `Signed`. The Debtor's approval stays valid, and
  the SCD can try again after the FIDC sets a new allowance. The UI shows a red banner and strikes
  through the reverted log entries.

**A3, Pledge** (steps 4 and 5, atomic)

- Guard: `pc = Settled`, `ccb = FIDC`, `¬matured`, `credit ≥ A`. The UI also needs the Phase 2 button
  to be selected.
- `Lending.pledge` reads the terms (`loan_terms`, `CCB_addr`, `lender_addr`) and the fee. It computes
  `A` from the face value of the CCB and builds the pledge hash from the money contract, `A`, the fee,
  the maturity date and the Lender. It makes the transaction expire before the maturity date. It makes the Loan
  Note, with `A` and the fee. The FIDC names the fee, and the Lender's commitment decides it. The
  criteria of the commitment name the fee, so a pledge with a different fee draws no advance. Its
  nested calls check these conditions:
  - `CCB.hold` needs its caller, the Lending contract, to be a custodian that the CCB Authority
    approved. It needs the caller of `Lending.pledge` to own the whole CCB of `token_id`, and the Lender
    to be registered. It takes the CCB out of that balance and makes the Hold Note under the lock
    `H(lending_addr, pledge_hash)`. The note does not name the Lender. The CCB contract sends the note
    to the FIDC, to the Lender and to the CCB Authority. It does not have the loan terms of the
    pledge: the Lending contract sends them to the Lender.
  - `draw_down` checks that the lock of the Lender's commitment is `H(lending_addr, criteria_hash)`,
    where the criteria name the CCB contract, the money contract and the face value. It needs
    `credit ≥ A`.
- Effect on success, all in one step: `ccb := Pledged`, `credit −= A`, `bal[FIDC] += A`,
  `pc := Pledged`. The Lender learns the loan terms, the FIDC's identity and that the FIDC held the
  CCB.
- On failure, the full transaction reverts and no variable changes.

**A3b, Redeem** (steps 6 and 7, atomic)

- Guard: `pc = Pledged`, `ccb = Pledged`, `bal[FIDC] ≥ R`. The page model also has `¬matured`, because
  on the page the maturity date passes after the Redeem. The contracts do not stop a Redeem after the
  maturity date. A Redeem works until the Lender takes the CCB (`DECISIONS.md`, decision 23).
- `Lending.redeem` removes the Loan Note of the caller. `R` is the principal and the fee of the note.
  The amount does not change with time. The nested calls check these conditions:
  - The money transfer needs the FIDC's notes to cover `R`.
  - `CCB.redeem` finds the Hold Note only under the lock `H(lending_addr, pledge_hash)`, and gives
    the CCB to the address that the Lending contract names, which must be registered. `Lending.redeem`
    names its caller, which must be the pledger: it must have the open Loan Note.
- Effect: `bal[FIDC] −= R`, `bal[Lender] += R`, `ccb := FIDC`, `pc := Redeemed`.
- The Lender needs no action in Phase 2. It set its commitment in Phase 0.

**A3c, the Lender takes the CCB** (the contracts have it, and the page and the page model do not)

- `Lending.claim_collateral` works only after the maturity date and only for the Lender that the
  Loan Note names. `CCB.redeem` then gives the CCB to the Lender, which collects the repayment
  with `settle_maturity` as the holder. The protocol model has this case.

**A4b, Mature** (the maturity date passes; this is time, not a call of a party)

- Guard: `pc ∈ {Redeemed, Repaid}`, `¬matured`.
- Effect: `matured := TRUE`. No other variable changes, and there is no transaction and no log entry.
- On the page, the first selection of the Phase 3 button does this action. So on the page it comes
  before step 8. The contracts also permit a repayment before the maturity date (the money waits), and
  the model permits the two orders. The contracts also permit the date to pass while the CCB is
  pledged. The page model does not, because the page does not show that case.

**A4, MakeRepayment** (step 8)

- Guard: `pc = Redeemed`, `bal[Debtor] ≥ F`. The UI also needs the Phase 3 button to be selected.
- The Debtor's client computes `repayment_hash := H(ccb_addr, token_id, repayment_amount)` and
  `lock := H(settlement_addr, repayment_hash)`. The call emits the marker nullifier `H(F ‖ lock)`.
- Effect: `bal[Debtor] −= F`, `held += F`, `nullifiers += {repayMarker}`, `pc := Repaid`.

**A5, SettleMaturity** (steps 9 and 10, atomic)

- Guard: `pc = Repaid`, `matured`, `ccb = FIDC`, `repayMarker ∈ nullifiers`, `claimed ∉ nullifiers`,
  `held ≥ F`. `settle_maturity` fails before the maturity date, and its caller must be the holder.
- `burn_private` consumes the holder's CCB notes, so the holder's CCB balance goes to zero. It emits no
  named nullifier. There is no "burnt" nullifier.
- `release_repayment` rebuilds the lock from `msg.sender` and `repayment_hash`, proves that the marker
  exists, emits the `claimed` nullifier in the Stablecoin contract, and credits `F` to the holder. The
  `claimed` nullifier prevents a second claim.
- Effect: `ccb := Burnt`, `nullifiers += {claimed}`, `held −= F`, `bal[FIDC] += F`, `pc := Closed`.

**A0, Phase 0 commitment management** (the logic exists, and the page has no button for it now)

- The first `set_allowance` is not an action of the page, because it ran before the page starts.
- `Cancel`. Guard: `pc ∈ {Start, Signed}`, `¬cancelled`. Effect: `bal[FIDC] += allowance`,
  `allowance := 0`, `cancelled := TRUE`. The Lender's commitment has no Cancel on the page or in the
  page model. The Stablecoin contract has it (`cancel_allowance`).
- `SetAllowance` sets a new commitment after a Cancel. Guard: `cancelled`, `pc ∈ {Start, Signed}`,
  `bal[FIDC] ≥ C`. Effect: `bal[FIDC] −= C`, `allowance := C`, `cancelled := FALSE`.

### 6.2 Expected values after each step (for tests)

| After step | Debtor balance | SCD balance | FIDC balance | Lender balance | FIDC pending (allowance) | Lender pending (commitment) | Held for bearer | CCB holder | Nullifiers |
|---|---|---|---|---|---|---|---|---|---|
| start | 2,000 | 15,000 | 1,000 | 0 | 100,000 | 40,000 | 0 | none | none |
| 1 | 2,000 | 15,000 | 1,000 | 0 | 100,000 | 40,000 | 0 | none | approved |
| 2 and 3 | 12,000 | 15,091.74 | 1,000 | 0 | 89,908.26 | 40,000 | 0 | FIDC | approved, minted |
| 4 and 5 | 12,000 | 15,091.74 | 9,800 | 0 | 89,908.26 | 31,200 | 0 | none (on hold: "FIDC, for Lending") | approved, minted |
| 6 and 7 | 12,000 | 15,091.74 | 912 | 8,888 | 89,908.26 | 31,200 | 0 | FIDC | approved, minted |
| 8 | 1,000 | 15,091.74 | 912 | 8,888 | 89,908.26 | 31,200 | 11,000 | FIDC | approved, minted, and the repayment marker (which the UI does not show) |
| 9 and 10 | 1,000 | 15,091.74 | 11,912 | 8,888 | 89,908.26 | 31,200 | 0 | none (the burn set the balance to 0) | approved, minted, the repayment marker, claimed |

In each row, `Debtor + SCD + FIDC + Lender + allowance + commitment + held = 158,000`.

The pledge and the redeem emit no named nullifier. They spend and make notes, as a transfer does.

`matured` is FALSE in the rows "start" to "6 and 7". It is TRUE in the row "9 and 10". On the page it
is TRUE from the first selection of Phase 3, so it is also TRUE in the row "8".

### 6.3 Navigation rules of the UI

- Phase gating. After step 3 the flow stops and "Next step" is disabled. The Phase 2 button then reads
  "Start Phase 2 · …". When the user selects it, the page shows step 4. Until the user does step 4, the
  Phase 1 button shows the result of Phase 1 again. After step 7 the flow stops in the same way, with
  "Start Phase 3 · …", step 8 and the result of Phase 2.
- Step 5 shows the result of the pledge. "Next step" at step 5 shows step 6, the Redeem. It does no
  action, and it changes no state.
- "Back" restores the previous full snapshot from `hist`. The snapshot includes the phase selection and
  the failures.
- "Start again" resets everything except the log drawer setting and the route setting.

---

## 7. Highlighting rules

- A party box, a contract box or a state box gets a lighter border when the next action touches it, or
  when the arrows that were lit last touch it. The border is `#8d89d6` in the On-chain lane and `#6b82aa`
  in the Business lane. There is no outline and no glow (`DECISIONS.md`, decision 21).
- A contract state box compares each value with the value of the previous step:
  - a value that increased or is new is green with ▲, and a value that decreased or was removed is red
    with ▼;
  - a Stablecoin cell shows the new value and, on a second line, the change (`▲ +10,000`,
    `▼ −10,091.74`);
  - a highlight shows only on the step that caused it.
- The loan record opens at step 5 with the principal R$ 8,800, the fee R$ 88 and R$ 8,888 owed, and each
  of its four rows is green with ▲. Step 6 changes nothing in it, and the Lending panel is not
  highlighted. At step 7 the loan is closed, and each row shows a dash, red with ▼.

---

## 8. Visibility ("Viewable by")

The buttons are Outsider, Debtor, SCD, FIDC, Lender, CCB Authority, Stablecoin Authority and Lending
Authority.

- The user can select the four parties and the three authorities together. The page then shows all that
  one or more of the selected viewers can see.
- Outsider deselects all the other buttons. If the user deselects the last other button, the page goes
  back to Outsider.
- The four parties and the three authorities are selected at the start. Together they see everything.
- The CCB Authority sees the calls and the state of the CCB contract. The Stablecoin Authority sees the
  calls and the state of the Stablecoin contract. Each contract delivers its notes and its events to
  its own Regulator only. The Settlement contract delivers nothing to a Regulator.
- The Lending Authority is the Regulator of the Lending contract. That contract delivers its Loan Note
  to it, and not its calls. So the Lending Authority sees the loan record and nothing else: no CCB
  value, no BRLx value and no call. No authority sees `settle_forward`, `settle_maturity`,
  `Lending.pledge` or `Lending.redeem`. The CCB Authority does not see the loan record.
- A hidden value shows as a dashed `encrypted` placeholder. A hidden call is not drawn in the On-chain
  lane. The viewer sees no arrow, no label and no placeholder for it, because on Aztec a party outside
  a private call cannot tell which function was called. The boxes of a step are highlighted only for a
  viewer that sees at least one call of that step. In the Now bar a hidden call is left out of the list
  of calls, and a viewer that sees none of them reads "No call visible to the selected viewer" under the
  heading "On-chain", without the caller. A state box is highlighted only for a viewer that sees a value of
  that box that the step changed. So the pledge and the redeem highlight no state box for the Debtor or
  the SCD. In the log drawer a hidden transaction shows as `encrypted transaction`, with its hash
  only.
- The selection applies to the On-chain lane, the on-chain line of the Now bar and the log drawer. It
  does not apply to the Business lane.
- The heading of the on-chain line of the Now bar names the nested call at steps 3, 5, 7 and 10 ("Nested
  in `settle_forward`"). A viewer that cannot see `f2` at step 3, `h1` at step 5, `h4` at step 7, or `g8`
  at step 10, reads "On-chain" only.
- The FIDC party box has the label "Party · holder" only while the FIDC holds the CCB and the viewer can
  see the FIDC holder row. In all other cases its label is "Party".

| Item | Visible to |
|---|---|
| `approve_mint` (`f1`, log 1) | Debtor, SCD, CCB Authority |
| `settle_forward` (`f2`, log 2) | SCD |
| `mint_approved` (`f3`) | SCD, CCB Authority |
| `draw_down` (`f4`) | SCD, FIDC, Stablecoin Authority |
| money transfer from SCD to Debtor (`f5`) | SCD, Debtor, Stablecoin Authority |
| CCB transfer from SCD to FIDC (`f6`) | SCD, FIDC, CCB Authority |
| `Lending.pledge` (`h1`) | FIDC |
| `CCB.hold` (`h2`) | FIDC, Lender, CCB Authority |
| `draw_down` of the advance (`h3`) | FIDC, Lender, Stablecoin Authority |
| `Lending.redeem` (`h4`) | FIDC |
| money transfer from FIDC to Lender (`h5`) | FIDC, Lender, Stablecoin Authority |
| `CCB.redeem` (`h6`) | FIDC, Lender, CCB Authority |
| `make_repayment` (`g7`) | Debtor, Stablecoin Authority |
| `settle_maturity` (`g8`) | FIDC |
| `burn_private` (`g9`) | FIDC, CCB Authority |
| `release_repayment` (`g10`) | FIDC, Stablecoin Authority |
| CCB state: `token_id`, nullifiers | Debtor, SCD, FIDC, Lender, CCB Authority |
| CCB state: holder rows, and the CCB line of a party box | that party, CCB Authority |
| CCB state: the "On hold" row, and the words "on hold" in the FIDC party box | FIDC, Lender, CCB Authority |
| Lending state: the four rows of the loan record | FIDC, Lender, Lending Authority |
| Stablecoin state: party rows, and the BRLx line of a party box | that party, Stablecoin Authority |
| Stablecoin state: Held for bearer (not on the page; the runner still uses this rule) | Debtor, FIDC, Stablecoin Authority |
| Stablecoin state: Nullifiers (`claimed`) | FIDC, Stablecoin Authority |
| Outsider | only that transactions exist |

The page must keep two privacy properties.

- The Debtor never sees which party holds its CCB. So the Debtor sees no FIDC identity, no `f6`, no
  `g8`, `g9` or `g10`, and no FIDC rows.
- The Debtor and the SCD never see that the CCB was pledged. So they see none of `h1` to `h6`, no
  "On hold" row, no loan record, no Lender rows, and no highlight of a box at steps 4 to 7. A FIDC holder row that the SCD could see does not exist. The SCD
  sees its own holder row only.

The Lender sees `h2` and `h6` because it has the Hold Note. It reads the note at the pledge, and it
sees the nullifier of the note at the redeem. The CCB Authority sees `h2` and `h6` because the CCB
contract sends it the Hold Note and the events `Held` (the holder, the custodian, the `token_id`, the
amount and the lock) and `HoldRedeemed`. So it reads that the CCB of the FIDC is on hold for the Lending
contract. It does not read the Lender or the loan terms from the hold: the Hold Note and `Held` name
neither, and the Lending contract sends the loan terms to the Lender only. The lock is a hash that
includes the Lender, so the CCB Authority can find the Lender if it tests each Registrant against the
lock. The CCB Authority has the
five loan values from `approve_mint` (A1). The Lender and the Lending Authority see the loan record
because the Lending contract delivers the Loan Note to the pledger, to the Lender and to its Regulator. The table gives the Lender the `token_id` at each step.
In the live demo the Lender has it only from the pledge.

`runner/validate-views.mjs` compares this table with the notes and the events that the PXE of each of
the seven actors holds after a loan of the live demo (`runner/README.md`).

---

## 9. Proving circuits modal

The modal opens after each action. Each circuit goes from "queued" to "proving…" to "proven ✓", in
approximately 0.3 seconds for each circuit. The user closes the modal with "Continue" or "✕". The prover
is the PXE of the caller, on the client side.

| Action | Prover | App circuits | Kernel circuits | Network |
|---|---|---|---|---|
| 1 | Debtor | `CCB::approve_mint` | one row, "×3" | rollup |
| 2 (with 3) | SCD | `Settlement::settle_forward`, `Stablecoin::transfer_private_to_private`, `CCB::mint_approved`, `Stablecoin::draw_down`, `CCB::transfer_private_to_private` | one row, "×7" | rollup |
| 4 (with 5) | FIDC | `Lending::pledge`, `CCB::hold`, `Stablecoin::draw_down` | one row, "×5" | rollup |
| 6 (with 7) | FIDC | `Lending::redeem`, `Stablecoin::transfer_private_to_private`, `CCB::redeem` | one row, "×5" | rollup |
| 8 | Debtor | `Stablecoin::make_repayment` | one row, "×3" | rollup |
| 9 (with 10) | FIDC | `Settlement::settle_maturity`, `CCB::burn_private`, `Stablecoin::release_repayment` | one row, "×5" | rollup |

The private kernel circuits share one row, "Private kernel circuits", with their count: init, one
inner for each nested call, reset and tail. The kernel sequence is a simplified picture of the private kernel of Aztec. Compare the names with the
Aztec version that you build for.

---

## 10. Log drawer

- The newest entry is first. Each entry has a header with a chevron, the step and the transaction, a
  status chip, the call, and a business summary in one line.
- The chevron opens the details: the caller, the transaction hash, the checks, the notes consumed and
  created, the nullifiers emitted, the encrypted logs, and a note.
- The calls nested in `settle_forward`, `Lending.pledge`, `Lending.redeem` or `settle_maturity` are
  indented below their parent, in the
  order of execution (a, b, c, d), below the heading "Nested calls · one atomic transaction". Each one
  has its own chevron.
- The status is "Committed · block #…" or "Transaction reverted".
- The token id in the log is the token id of the CCB state box.

---

## 11. TLA+ models

There are two models. `spec/README.md` has the details of the two.

- The page model (`spec/DvPFlow.tla`) has the domain state of section 5.1 and the actions of section
  6.1. Each atomic transaction (A2, A3, A3b, A5) is one TLA+ action. A revert is a stuttering step,
  which changes no state. The model has 11 reachable states. It is the specification of the `reduce` function of the
  page.
- The protocol model (`spec/DvPProtocol.tla`) has the functions of the contracts, which each party can
  call at any time with any arguments. It has its own rules (see `spec/README.md`).

The page model has these rules:

| Name | Statement |
|---|---|
| `TypeOK` | Each variable stays in its declared domain, and no balance is below 0. |
| `Conservation` | `bal[Debtor] + bal[SCD] + bal[FIDC] + bal[Lender] + allowance + credit + held = D0 + S0 + C + F0 + LC`. |
| `MintNeedsApproval` | `minted ∈ nullifiers ⇒ approved ∈ nullifiers`. |
| `AtomicSettle` | `minted ∈ nullifiers ⇔ pc` is `Settled` or a later stage, and in those states `ccb ∈ {FIDC, Pledged, Burnt}` and `allowance = C − P`. |
| `AtomicPledge` | `ccb = Pledged ⇔ pc = Pledged`. `credit = LC − A` from `Pledged` on, and `LC` before. In `Pledged`, `bal[FIDC] = F0 + A`. |
| `LenderSecured` | `bal[Lender] + credit ≥ LC` when the CCB is not pledged. From `Redeemed` on, `bal[Lender] + credit = LC + (R − A)`. The Lender is short of money only while the CCB is locked for it. |
| `PledgedCannotBeClaimed` | `ccb = Pledged ⇒ SettleMaturity is not enabled`. |
| `NoCCBBeforeSettle` | `pc ∈ {Start, Signed} ⇒ ccb = None`. |
| `NoSCDHoldsAtRest` | Between actions, `ccb ≠ SCD`. The SCD holds the CCB only inside `settle_forward`. The type of `ccb` has no `SCD` value, so this rule is true by construction. |
| `NoDoubleClaim` | `claimed ∈ nullifiers ⇔ ccb = Burnt`, and `held = 0` in `Closed`. |
| `NoEarlyClaim` | `pc = Closed ⇒ matured`, and `matured ⇒ pc ∈ {Redeemed, Repaid, Closed}`. The second part is a limit of the page: on the page the maturity date passes only after the Redeem. |
| `RepayBeforeRelease` | `(bal[FIDC] > F0 + A ∧ ¬cancelled) ⇒ repayMarker ∈ nullifiers ∧ claimed ∈ nullifiers`, and the same in `Closed`. The FIDC has more free money than its opening balance and the advance for two reasons only. It cancelled the commitment, or the Settlement contract released the repayment to it. An earlier version of this rule had no `¬cancelled`, and that version is false after a Cancel. |
| `DepositIrrevocable` | When `repayMarker ∈ nullifiers`, `held + bal[FIDC] ≥ F`. `DepositStays` is the same rule for all later states. |
| `CancelOnlyBeforeSettle` | `cancelled ⇒ pc ∈ {Start, Signed}`. This is a limit of the page, not of the protocol (see `DECISIONS.md`, decision 6). |
| `SettleNeedsCommitment` | `cancelled ⇒ SettleOrigination is not enabled`. |
| `DebtorNeverLearnsHolder` | `knows[Debtor] ∩ {fidcIdentity, ccbHolder} = {}`. |
| `PledgeIsPrivate` | `pledge ∉ knows[Debtor] ∪ knows[SCD]`. |
| `ExpectedValues` | The table of section 6.2, for all values of the constants. |
| `NullifiersMonotone` | No step removes a nullifier. |
| `EventuallyClosed` | `<>(pc = Closed)`. Without a Cancel, weak fairness is sufficient (`HappySpec`). With a Cancel, `SettleOrigination` needs strong fairness and `SetAllowance` must be fair (`FairSpec`). `Pledge` and `Redeem` are fair. The maturity date must also pass, so `Mature` is fair. |

TLC checks all these rules with the amounts of section 2 in centavos (`L=1000000, F=1100000, P=1009174,
C=10000000, D0=200000, S0=1500000, F0=100000, A=880000, R=888800, LC=4000000`). It checks them again with
a second set of constants in whole reais (`P=10092`, the price that the design prototype showed). `spec/mutants.txt` has an error for each rule,
and TLC finds each error with that rule. `python3 spec/check_model.py` is a mirror of the same state
machine for a reader who does not have TLC.

The protocol model includes these cases that the page does not show:

- more than one loan against one commitment, which can use up the allowance;
- a second funder;
- a CCB that is sold again before maturity, so that the holder at `settle_maturity` is not the first
  FIDC;
- a pledge that the FIDC does not redeem, so that the Lender takes the CCB after the maturity date and
  collects the repayment, and a redeem after the maturity date;
- the powers of the Regulator: freeze, force transfer, `force_release_repayment` and
  `force_redeem` of the CCB contract.

It does not include an expiry of the commitment, or a late or partial repayment. Nothing on-chain can
make the Debtor deposit, and a deposit is all of `F` or nothing.

---

## 12. Rebuilding the page

Keep the arrow keys (section 4), the action list (section 6), the visibility table (section 8) and the
circuit lists (section 9) as data. Do not write them into the markup.

Recommended structure for the rebuild:

1. A pure `reduce(state, action)` that implements section 6.1 exactly. It must agree with the TLA+ page
   model.
2. A `view(state, prevState, viewer)` that calculates the labels, the highlights (section 7) and the
   masking (section 8).
3. Presentational components: NowBar, Lane (Business and On-chain), Box, Arrow, StateTable, LogDrawer,
   ProveModal.
4. Tests: the table in section 6.2, the revert path, the claim before the maturity date (it must fail),
   the claim while the CCB is pledged (it must fail), "Back" and the phase gating at the two
   boundaries, and each viewer combination in section 8.

### Known gaps, and decisions to confirm with the product owner

- The logic has the Cancel of the FIDC's commitment, but the page has no button for it.
- The contracts let the Lender take a pledged CCB after the maturity date, and they have a Cancel of the
  Lender's commitment. The page and the page model have neither.
- The visibility table does not change from step to step. So it gives the Lender the `token_id` before
  the pledge, and the FIDC the `token_id` before the Settle. The live demo shows each only from the step
  at which the party learns it.
- The page shows the allowance as the pending balance of the FIDC, not of the SCD. The author of the
  page chose this.
- The model has the repayment marker nullifier, and the page does not show it. The page shows the
  `claimed` nullifier.
- The "Nullifiers" row of the Stablecoin state is visible to the FIDC only (section 8). This follows the
  rule that the Debtor sees nothing of `g8`, `g9` and `g10`. The product owner accepted this choice on
  2026-12-02.
- The circuit names in section 9 are examples. The live demo shows the circuits that ran (section 13).
- "Viewable by" does not filter the Business lane.
- Section 8 states the privacy of the page as the product owner wants to show it. The contracts give
  less in two cases (`DECISIONS.md`, item 7). The SCD and each past holder can find the repayment and the
  claim, and the Debtor can find the time of the claim.
- `DECISIONS.md`, item 8, lists the other differences from the contracts: the arguments of
  `approve_mint`, the inputs of the hashes, and the names "CCB Authority", "Stablecoin Authority" and
  "Regulator".

---

## 13. Live demo

`runner/README.md` says how to start the live demo. It is the same page, with the state of each step
read from the actors of a local Aztec network. These points are different from sections 3 to 10:

- The title names the loan ("Loan 1/4"). "Start again" is "Replay loan", and it goes back to step 1 of
  the loan without a new transaction.
- A status row below the first row of the top bar shows the state of the network or of the action in
  progress, "View proof details", the receipt of the step ("Confirmed in block N", when the four parties and the three authorities are all selected),
  the loan selector and "Start next loan".
- "Next step" at steps 1, 2, 4, 6, 8 and 9 asks the signer of the step to prove and send the
  transaction. "Next step" at step 5 starts no transaction and does not move the clock. After steps
  3 and 7 "Next step" is disabled, as in section 6.3. "Start Phase 2" starts no
  transaction and does not move the clock. "Start Phase 3" advances the clock of the network to the
  maturity date.
- The proving dialog opens when the action starts, not after it. It has three areas. "1 · Prepare" has
  one item, "Prepare and build inputs", with its time. "2 · Proving" has one row for each private
  function ("App circuit") and each kernel circuit that ran, in the order of execution, with its time,
  and a last row for the ClientIVC proof. Consecutive executions of the same app circuit share one row,
  with their count ("×4") and their total time. The private kernel circuits share one row, "Private
  kernel circuits", with their count and their total time. "3 · Network" has three rows: "Submitted to the node",
  "Accepted into a block" (the transaction is in a proposed block) and "Added to a checkpoint" (the
  block is in a checkpoint). The second and third rows show the time from the submission. "Continue" is
  below the three areas. Only the prover of the step sees the rows and the times of
  areas 1 and 2. A step that was already confirmed opens its saved result. A viewer that
  cannot see the transaction of a confirmed step gets no dialog for it.
- The log drawer is the drawer of section 10. Its entries follow the steps that are confirmed. The
  transaction hash, the block, the fee and the proving time are those of the receipt. The live demo
  does not show the values that the standalone page invents (nullifiers, hashes of locks). A viewer that cannot see a
  transaction reads "encrypted transaction", with no hash.
- The amounts are those of the deployed product (`runner/product.json`), and the balances continue from
  one loan to the next. The product has the fee of a loan, and `R` is the advance and that fee. The
  Lender is a sixth actor service. It commits its money in `runner/fund` and
  signs no step of a loan. The Lending Authority is a seventh actor service. It is the Regulator of the
  deployed Lending contract, and it signs no step of a loan.
