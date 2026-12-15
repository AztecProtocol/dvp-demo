# TLA+ models of the DvP flow

This directory has two models and the tools that check them.

| Model | File | What it is |
|---|---|---|
| Page model | `DvPFlow.tla` | One loan, in the fixed order of steps that the page shows. 11 reachable states. It is the specification of the `reduce` function of the page (`../HANDOFF.md`, sections 5, 6 and 11). |
| Protocol model | `DvPProtocol.tla` | The functions of the contracts in `../../contracts/`. Each party can call each function at any time, with any arguments. A call succeeds only if the markers, locks and notes that the contracts check are there. |

The page model has one path, so most of its rules are true because of how it is written. The protocol
model has no fixed path, so its rules are results of the checks in the contracts. `MCProtocol.tla`
connects the two models. It shows that the protocol model, with one loan in the order of the page, makes
only steps that the page model permits (`PageRefinement`).

## Run the checks

```bash
./check.sh all         # all four parts
./check.sh page        # page model: rules, liveness, Python mirror (seconds)
./check.sh protocol    # protocol model: fourteen scenarios
./check.sh witnesses   # states that must be reachable
./check.sh mutants     # errors that the rules must find

./check.sh mutants '^p-'              # only the lines of mutants.txt that match
./check.sh witnesses 'MCRegulator'    # the same for witnesses.txt
```

`check.sh` needs Java and `tools/tla2tools.jar`. Git ignores the jar. Download it from
<https://github.com/tlaplus/tlaplus/releases>, or set `TLA_JAR` to a copy that you have. The checks were
run with TLC 2026.11.19 (tag v1.8.0) and OpenJDK 21. Set `TLC_WORKERS` to use fewer processor cores.
`./check.sh all` has 186 checks: 5 of the page model, 14 scenarios, 41 witnesses and 126 mutants. With
`TLC_WORKERS=8`, on a machine that did other work at the same time, the parts took approximately 20,
2,100, 260 and 440 seconds. `MCRegulator.cfg` is the largest scenario (7,681,890 states), and it took 29
of the 47 minutes. `MCLendingRegulator.cfg` has 329,066 states. The model has no clock.

The page model uses the amounts of `../HANDOFF.md` section 2 in centavos (`DvPFlow.cfg`), and a second
set of constants in whole reais (`DvPFlowReais.cfg`). The protocol scenarios use small whole numbers
(`L = 10000`, `P = 10092`, `F = 11000`). Only their order matters there. `MCPage.cfg` uses the centavos
of the page, because it compares the two models.

`python3 check_model.py` is a mirror of the page model that needs no TLC. Use it as a reference for the
`reduce` function of the page. TLC is the authority. If `check_model.py` and `DvPFlow.tla` disagree,
`DvPFlow.tla` is correct.

`python3 export_page_model.py` prints the reachable states and the transitions of the page model as JSON.
`../../app/acceptance/page-model.json` is a copy of that output, and the tests of the React page compare
its `reduce` function with it.

The model files have almost no comments. This file and `../HANDOFF.md` (section 11) say what each action,
variable and rule means.

## What each part proves

1. **Rules hold.** In each scenario, TLC visits each reachable state and finds no state or step that
   breaks a rule.
2. **Witnesses are reached.** A rule that holds on an empty model proves nothing. Each line of
   `witnesses.txt` is a state that TLC must reach. These states show that the flow completes, and that
   each hazard in the list is real in the model.
3. **Mutants are found.** A rule is useful only if it can fail. Each line of `mutants.txt` puts one error
   into a copy of a model, for example "the approval is not bound to the settlement contract". TLC must find the error
   with the rule that the line names. Each rule has a minimum of one mutant, with one exception that
   the rule table gives.

## Format of the data files

Each line of `witnesses.txt` has 5 fields, with `|` between them:

| Field | Content |
|---|---|
| 1 | The rule that must fail. |
| 2 | The module. |
| 3 | The configuration. |
| 4 | Overrides, with `;` between them. An override replaces one constant (`Name = value` or `Name <- Definition`) or the specification (`SPECIFICATION Name`). |
| 5 | What the trace shows. |

Each line of `mutants.txt` has 7 fields:

| Field | Content |
|---|---|
| 1 | The name of the mutant. Page mutants start with `p-`, and protocol mutants start with `m-`. |
| 2 | The file to change. |
| 3 | A `sed -E` expression that puts the error in. It cannot contain `|`. |
| 4 | The module. |
| 5 | The configuration. |
| 6 | The rule that must fail, or `SURVIVES`. |
| 7 | Overrides, as for a witness. |

`check.sh` stops with an error if a line has a different number of fields, or if the `sed` expression
changes nothing.

In `DvPProtocol.tla`, each line that is one check of a contract ends with a tag in a comment, for example
`\* bind:deal`. Seven lines of `DvPFlow.tla` have such a comment also. Most mutants select a line by its
tag, so do not remove or change a tag without a change to `mutants.txt`.

## Actions of the protocol model

| Action | Contract function | Notes |
|---|---|---|
| `ApproveMint` | `CCB.approve_mint` | The caller is the Debtor. The token id binds the caller, so no other party can approve this loan. |
| `WithdrawApproval` | `CCB.withdraw_approval` | It emits the "minted" nullifier. It does not check that an approval exists. |
| `DirectMint` | `CCB.mint_approved`, not through the Settlement contract | The caller is a party, or a contract that is not the Settlement. Nothing is paid to the Debtor. `HasApproval` is the check of `mint_approved`. |
| `TransferCCB` | `CCB.transfer_private_to_private` | The call needs an authwit of the holder, which only the holder has. |
| `BurnCCB` | `CCB.burn_private`, not through the Settlement contract | The holder can burn its CCB at any time. It receives nothing. |
| `SetAside`, `Cancel` | `Stablecoin.set_aside`, `Stablecoin.cancel` | The caller is the Maker. |
| `DirectRelease` | `Stablecoin.release`, not through the Settlement contract | The lock is H(caller, terms hash), so the caller must be the releaser. There is no freeze check. |
| `SetAllowance`, `CancelAllowance` | `set_allowance` and the Cancel of the commitment (proposal) | Only the FIDC calls them. |
| `MakeRepayment` | `Stablecoin.make_repayment` | Each party that knows the lock and the amount can call it. |
| `DirectReleaseRepayment` | `Stablecoin.release_repayment`, not through the Settlement contract | The caller must be the releaser, and it selects the recipient. There is no freeze check. |
| `TransferMoney` | `Stablecoin.transfer_private_to_private` | The call needs an authwit of the sender of the money. |
| `SettleOrigination` | `Settlement.settle_origination` | Its parameters are the caller (`taker`) and the fields of the Terms. Its four nested calls happen, or none: `mint_approved`, `release` or `draw_down`, the money transfer to the Debtor, and the CCB transfer to the FIDC. |
| `SettleMaturity` | `Settlement.settle_maturity` | Its two nested calls happen, or none: `burn_private` and `release_repayment`. |
| `LendPledge` | `Lending.pledge` | Its two nested calls happen, or none: `CCB.hold` and `draw_down` of the advance from the Lender's commitment. The Lending contract is the custodian of the hold, so the call fails unless the Regulator approved the Lending contract as a custodian. The caller passes the address of the CCB contract. The taker of the commitment is the FIDC. It also makes the Loan Note, with the Lender and the fee that the caller names. The Lender's commitment is for one fee, so a pledge with a different fee draws no advance. |
| `DirectHold` | `CCB.hold`, not through the Lending contract | The holder sends the transaction, and names a custodian that the Regulator approved. The custodian is a party: the holder's own account, or a custodian contract that this party controls. No advance is paid, and there is no Loan Note. |
| `LendRedeem` | `Lending.redeem` | Its two nested calls happen, or none: the money transfer of the advance and the fee of the Loan Note to the Lender that the Loan Note names, and `CCB.redeem` to the caller. The caller must be the holder of the Hold Note and the pledger of the Loan Note. It spends the Loan Note. It has no last date, and the amount does not change with time. It does not need the approval of the custodian. |
| `LendClaim` | `Lending.claim_collateral` | The Lender that the Loan Note names takes the CCB with `CCB.redeem`, after the maturity date. It spends the Loan Note. The CCB contract does not know the Lender, so the Loan Note is the only check of the caller. It does not need the approval of the custodian. |
| `DirectRedeem` | `CCB.redeem`, not through the Lending contract | The lock is H(caller, terms hash), so the caller must be the custodian of the hold. The custodian selects the recipient. The CCB contract checks only that the recipient is registered. There is no account freeze check, and no check that the custodian is still approved. |
| `CancelCredit` | `Stablecoin.cancel_allowance` by the Lender | The model has no second commitment of the Lender. |
| `FreezeMoney`, `UnfreezeMoney`, `FreezeCCB`, `UnfreezeCCB` | `freeze` and `unfreeze` of each contract | Regulator only. |
| `ForceCancel` | `Stablecoin.force_cancel` | The Regulator returns a Pending Note to its Maker. |
| `ForceReleaseRepayment` | `Stablecoin.force_release_repayment` | The Regulator releases a deposit under any lock to any Registrant. It emits the same "claimed" nullifier as `release_repayment`. |
| `ForceTransferMoney`, `ForceTransferCCB` | `force_transfer` of each contract | Regulator only. The CCB moves whole. A CCB on hold is not in a balance, so `ForceTransferCCB` does not reach it. |
| `ApproveCustodian`, `RevokeCustodian` | `CCB.approve_custodian`, `CCB.revoke_custodian` | Regulator only. A revocation stops new holds of the custodian. It does not end the holds that the custodian made, and it can be followed by a new approval. |
| `ForceEndHold` | `CCB.force_redeem` | The Regulator ends a hold under any lock, and gives the CCB to any Registrant. This is not the "Force redeem" of `REGULATOR.md`, which is a sequence of powers for the CCB of a Frozen holder (the witness `W_NoForceRedeem`). |
| `ForceClose` | `Lending.force_close` | The Lending Authority removes a Loan Note. The CCB does not move. The Lending Authority is the Regulator of the Lending contract. It is a caller of its own, and not the Regulator of the two other contracts. |
| `Mature` | none | The maturity date of a loan passes. |

`HappyNext` is the happy path: each party does what was agreed, once, and nothing else.

The business action is still a pledge: the function is `Lending.pledge`, and the page has a Pledge step.
Only the CCB contract's side is a hold. So the names `LendPledge`, `PledgerProtected` and `redeemed` stay,
and the record of the CCB contract is `hold`.

## Constants and variables of the protocol model

| Constant | Meaning |
|---|---|
| `Loans` | The loans. Each one is one token id. |
| `L`, `F`, `P` | The agreed loan amount, the repayment amount of each CCB, and the agreed price. |
| `Amounts` | The amounts that a caller can put in the Terms or in a note. |
| `Funds` | The balance of each party at the start. |
| `Funding` | `"PendingNote"` or `"Allowance"`. |
| `Commitment` | The allowance at the start (`"Allowance"` only). |
| `CriteriaBindCcb` | TRUE if the criteria of the forward flow name the CCB contract. |
| `Approvals`, `SetAsides`, `Deposits` | The approval markers that the Debtor can emit, the Pending Notes that a party can make, and the deposits that a party can make. |
| `Withdrawals` | The loans whose approval the Debtor can withdraw. |
| `Callers` | The parties that can call the Settlement contract or a contract. |
| `CcbAddrs` | The CCB contract addresses that a caller can pass. |
| `Buyers` | The parties that can receive a CCB by a transfer. |
| `Freezable` | The parties that the Regulator can freeze. |
| `RegulatorActs` | TRUE if the Regulator uses its powers. |
| `TransferAmounts` | The amounts of the plain and the forced money transfers. |
| `PublicFeePayer` | TRUE if a holder pays the fee of its claim in public. |
| `Lenders` | `{"Lender"}` in a scenario with the collateral phase, and `{}` in the others. The Lender is a party only in the first case, so the other scenarios have the states that they had before the collateral phase. |
| `A` | The advance for a pledged CCB. |
| `Fee` | The fixed fee of a loan, which the Lender's commitment is for. A redeem pays `R`, which is `A + Fee`. |
| `FeeChoices` | The fees that a pledger can name at a pledge. The scenarios of the page and of the live demo have one choice, `Fee`. |
| `LenderCommitment` | The commitment of the Lender at the start. |
| `Custodians` | The custodians of the CCB contract that the Regulator approved before the start. |
| `Approvable` | The addresses whose approval as a custodian the Regulator can give and revoke. |
| `RedeemTo` | The parties that a custodian that is not the Lending contract can give a CCB to. |

| Variable | Meaning |
|---|---|
| `bal`, `pending`, `allowance`, `allowanceLive`, `deposits`, `claimed`, `frozenInMoney` | The Stablecoin contract: the balances, the live Pending Notes of each type, what is left of the commitment, if the commitment note exists, the deposit markers, the "claimed" nullifiers (as the markers that they come from), and the parties that are Frozen. |
| `approvals`, `mintedNul`, `holder`, `frozenInCcb`, `custodians` | The CCB contract: the approval markers, the "minted" nullifiers (as loans), the holder of each whole CCB, the parties that are Frozen, and the approved custodians. The holder is `"OnHold"` while the CCB is in a Hold Note. |
| `hold`, `credit` | The Hold Note of each loan (the holder and the custodian), and what is left of the Lender's commitment. The Hold Note does not name a lender. |
| `redeemed`, `seized` | History of each pledge through the Lending contract: the loans whose CCB a pledger redeemed, and the loans whose CCB the Lender took. `PageRefinement` and the scenario of the live demo read `redeemed`. |
| `matured` | The loans whose maturity date has passed. |
| `loanRec` | The Loan Note of each loan in the Lending contract: if it is open, the pledger, the lender and the fee. It is the only record of the lender. A redeem and a claim read the lender from it. |
| `mints`, `mintedTo`, `ccbTo`, `viaSettlement` | History of each mint: how many times, to which party, which party had the CCB when the transaction ended, and how many mints the real Settlement contract made. |
| `released`, `drawn` | History of the price: how many times each Pending Note was released (not cancelled), and how much was drawn from the allowance for each loan. |
| `payouts`, `paidTo`, `forced`, `lastHolder`, `leak` | History of each repayment: how many times a deposit was released, to which party, which deposits the Regulator released, the holder whose CCB was burnt, and the claimants whose address the Debtor has seen. |
| `caller` | The party that sent the last transaction. |

No action reads a history variable. Only the rules read them.

## Scenarios of the protocol model

A TLC configuration cannot contain a record, so `MCProtocol.tla` defines the sets of approvals, Pending
Notes and deposits, and each `.cfg` file selects them.

| Configuration | Loans | Funding | Who can do what |
|---|---|---|---|
| `MCHappy.cfg` | 2 | Pending Note | Each party does what was agreed, once. Also checks that all the loans close (`EventuallyAllClosed`). |
| `MCHappyFwd.cfg` | 2 | Allowance | The same in the forward flow. |
| `MCFourRuns.cfg` | 4 | Allowance | The live demo: four loans, one after the other, with the funding of `runner/product.json`. Each loan is pledged, redeemed and repaid. The Lending contract is an approved custodian from the start. Checks the balances after each step (`DemoBalances`) and that all the loans close. |
| `MCPage.cfg` | 1 | Allowance | The order of the page, with Cancel, SetAllowance, the pledge, the redeem and the maturity date. The Lending contract is an approved custodian from the start. Checks `PageRefinement`. |
| `MCAdversary.cfg` | 1 | Pending Note | The Debtor and the FIDC are honest. Each party can call the Settlement contract and each contract with any Terms, and with a CCB contract of its own (`"Fake"`). A fourth Registrant, `Other`, can set money aside for itself, make the repayment, buy a CCB, and make and release a note and a deposit under its own lock. A lock can name a recipient of the CCB that is not its Maker. The Debtor can withdraw an approval. A holder can transfer or burn its CCB. |
| `MCLoanAbovePrice.cfg` | 1 | Pending Note | `MCAdversary` with a loan amount above the price. The SCD pays the difference (test `the_scd_can_pay_a_loan_above_the_price_from_its_own_balance`). |
| `MCTwoLoans.cfg` | 2 | Pending Note | `MCAdversary` with two loans and a smaller set of moves. `Other` has no lock of its own, and no lock names a different recipient. With the full set, TLC did not complete in 7 minutes. |
| `MCAdversaryFwd.cfg` | 2 | Allowance | The forward flow, with a commitment that covers one loan only. |
| `MCMistakesDebtor.cfg` | 1 | Pending Note | The Debtor also makes mistakes. It names a different settlement, approves one loan two times, or deposits wrongly. All the rules hold except `DebtorProtected`, which is not in this configuration. |
| `MCMistakesFidc.cfg` | 1 | Pending Note | The FIDC also makes mistakes. It leaves a second note under one lock, names the SCD in a lock, or names a different CCB contract in a lock. All the rules hold, also `DebtorProtected`. |
| `MCLending.cfg` | 1 | Allowance | The collateral phase. The forward flow of `MCAdversaryFwd` with one loan, a Lender whose commitment covers one advance, and each call of the collateral phase by each party at any time. The approved custodians are the Lending contract and `Other`, and they do not change. A holder can put its CCB on hold with `Other`, and `Other` can then give the CCB to the FIDC, to itself or to the Lender. The Lender can cancel its commitment and take a CCB after the maturity date. The pledger names a fee of 0 or of 88 at a pledge, and the Lender's commitment is for 88. |
| `MCLendingRegulator.cfg` | 1 | Allowance | `MCLending` without the withdrawal of an approval. At the start the Lending contract is the only approved custodian. The Regulator can revoke and approve the Lending contract and `Other` as custodians at any time, freeze and unfreeze the FIDC and the Lender in each contract, and use `force_redeem` of the CCB contract and its other powers. `Other` can give a CCB that it holds to the FIDC or to the Lender. The Lending Authority can use `force_close`. |
| `MCRegulator.cfg` | 1 | Pending Note | Honest notes and deposits, each party can call with any Terms, and the Regulator can freeze and unfreeze the Debtor, the SCD and the FIDC in each contract, `force_cancel`, `force_release_repayment`, and `force_transfer` money and the CCB. |
| `MCRegulatorDeposit.cfg` | 1 | Pending Note | The FIDC also makes a deposit and a Pending Note under its own lock, the Debtor can deposit a wrong amount, and the Regulator can freeze the FIDC and use the same powers. |

`Funding = "PendingNote"` is the contracts as built. They use `set_aside` and `release`, with one Pending
Note for each loan. `Funding = "Allowance"` is the forward flow, a stretch goal in `docs/PHASE_1.md`. It
uses `set_allowance` once and `draw_down` for each loan. The page shows the forward flow, and the
contracts have the two flows. The scenarios of the collateral phase use the forward flow.

## Rules of the protocol model

State rules (`INVARIANT`):

| Rule | Statement | Source |
|---|---|---|
| `Conservation` | The balances, the Pending Notes, the allowance, the Lender's commitment and the unclaimed deposits add up to the total at the start. | `BRIEF.md` (no step mints or burns money) |
| `MintOnce` | A CCB is minted at most once. | `PHASE_1.md`, step 4 |
| `MintNeedsApproval` | A CCB exists only if its Debtor approved the mint. | `PHASE_1.md`, step 2 |
| `FidcProtected` | A Pending Note under the lock of the Settlement contract and the real CCB contract is released only in a transaction that gives the FIDC that the lock names the CCB of the loan that the lock names. That FIDC is the Maker. A draw-down is for the price `P` and gives the FIDC the CCB. | `PHASE_1.md`, What protects each party |
| `PaysOncePerCCB` | A Maker pays at most once for a CCB. | follows from `MintOnce` |
| `RepaymentToBurner` | A repayment under the lock of the Settlement contract and the real CCB contract goes only to the party that held the whole CCB and burnt it, unless the Regulator released it. | `PHASE_2.md`, step 3 |
| `PayoutOnce` | A deposit pays out once, by a release or by a forced release. | `PHASE_2.md`, step 4 |
| `NoEarlyClaim` | A claim through the Settlement contract waits for the maturity date. A forced release by the Regulator does not. | `PHASE_2.md`, Maturity check |
| `BurnNeedsHolder` | A burnt CCB was minted, and its holder burnt it. | |
| `HoldConsistent` | A CCB is on hold exactly while it has a Hold Note. | `../DECISIONS.md`, decisions 23 and 27 |
| `RevocationDoesNotStopARedeem` | A custodian whose approval is revoked can still end each hold that it made. For the Lending contract: the pledger can redeem when it can pay, and the Lender can take the CCB after the maturity date. Checked where the Regulator acts. | `../DECISIONS.md`, decision 27 |
| `DebtorNeverLearnsHolder` | The Debtor never sees the address of a claimant. It is true by construction when `PublicFeePayer = FALSE`, because the model has no other leak. It records the condition. It is not a proof of privacy, and it has no mutant. | `PHASE_2.md`, Notes |

Step rules (`PROPERTY`):

| Rule | Statement | Source |
|---|---|---|
| `DebtorProtected` | A CCB is minted only to the recipient that the Debtor approved, through the Settlement contract, in a transaction that increases the Debtor's balance by the amount it approved. | `PHASE_1.md`, What protects each party |
| `Monotone` | Nullifiers and time only grow. A CCB that exists stays minted, and a burnt CCB stays burnt. | |
| `NoTheft` | Money leaves a balance only in a transaction that its owner sent, or the Regulator. | |
| `NoCcbTheft` | A CCB leaves its holder only in a transaction that the holder sent, or the Regulator. | |
| `StuckDepositStaysStuck` | A deposit that no party can claim stays unclaimed, unless the Regulator releases it. So a witness of `W_NoStuckDeposit` is money that only the Regulator can recover. | `REGULATOR.md`, Force transfer |
| `FrozenHoldingsDoNotDecrease` | A Frozen party's balance does not go down and its CCB does not leave it, unless the Regulator sent the transaction. This is not "a Frozen party moves no money" (finding 4). | `REGULATOR.md`, Freeze |
| `FrozenMakerCannotCancel` | A Frozen Maker cannot take a Pending Note back. | `PHASE_1.md`, Cancelling before Settle |
| `FrozenScdCannotSettle` | A Frozen SCD cannot Settle an origination. | test `a_frozen_scd_cannot_settle` |
| `FrozenDebtorCannotApprove` | A Frozen Debtor can neither approve a mint nor withdraw an approval. | `PHASE_1.md`, Cancelling before Settle |
| `HoldNeedsApprovedCustodian` | A CCB goes on hold only for a custodian that the Regulator approved and has not revoked. So a revocation stops new holds, and a holder that is not an approved custodian cannot put its own CCB on hold. | `../DECISIONS.md`, decision 27 |
| `OnlyTheRegulatorChangesCustodians` | Only the Regulator approves a custodian or revokes an approval. Checked where the Regulator acts. | `../DECISIONS.md`, decision 27 |
| `HoldEndsByCustodian` | Only the custodian of a Hold Note ends the hold, or the Regulator. | `../DECISIONS.md`, decision 27 |
| `LendingReleasesToPledgerOrLender` | A CCB whose custodian is the Lending contract goes to the pledger or to the lender of its Loan Note, unless the Regulator ended the hold. This is a rule of the Lending contract. The CCB contract no longer has it, and it is false for another custodian (`W_HoldEndsWithHolderOrLender`). | `../DECISIONS.md`, decisions 23 and 27 |
| `PledgerProtected` | A CCB that was pledged through the Lending contract comes back only to the pledger, in a transaction of the pledger. The Lender that the Loan Note names takes it only in its own transaction and only after the maturity date. | `../DECISIONS.md`, decision 23 |
| `LenderProtected` | A hold of the Lending contract ends only in a transaction that gives the CCB to the Lender of the open Loan Note, or that pays this Lender the advance and the fee that it committed its money for, unless the Regulator ended the hold. | `../DECISIONS.md`, decisions 22 and 26 |
| `LoanMatchesHold` | A hold whose custodian is the Lending contract has a Loan Note, and a Loan Note has such a hold. The pledger of the note is the holder of the Hold Note, its lender is the Lender, and its fee is the fee of the Lender's commitment. Checked where no authority acts. | `../DECISIONS.md`, decisions 25, 26 and 27 |
| `PartiesKeepTheRecord` | Where the authorities act: no step of a party that is not the Regulator or the Lending Authority makes the Loan Note differ from the hold. | `../DECISIONS.md`, decision 25 |
| `OnlyTheLendingAuthorityClosesALoanAlone` | If a Loan Note goes while its CCB stays where it is, the Lending Authority removed it. The Regulator of the CCB contract has no power in the Lending contract. | `../DECISIONS.md`, decision 26 |
| `AdvanceNeedsPledge` | The Lender's commitment goes down only when the Lender cancels it, or by one advance to the FIDC, in a transaction that puts a CCB of the FIDC on hold for the Lending contract before the maturity date, and makes a Loan Note that names the Lender. | `../DECISIONS.md`, decision 23 |
| `EventuallyAllClosed` | On the happy path, each loan is repaid and its CCB is burnt. | |
| `PageRefinement` | Each step of the protocol model, in the order of the page, is a step of the page model. | |

## How the model represents a hash

A hash is a record. Two hashes are equal only if all their inputs are equal, as for a hash function
without collisions.

| In the contracts | In the model |
|---|---|
| token id = H(debtor, money, repayment amount, maturity, salt) | a loan (`"A"`, `"B"`) |
| approval marker = H(token id, recipient, settlement, H(money, loan amount, debtor)) | `[loan, recipient, settlement, amount]` |
| Pending Note with lock = H(releaser, H(ccb, token id, units, fidc)) | `[maker, taker, amount, releaser, ccb, loan, fidc]` |
| deposit marker = H(H(releaser, H(ccb, token id, units)), amount) | `[releaser, ccb, loan, amount]` |
| Hold Note of a holder, with the token id, the amount and lock = H(custodian, terms hash) | `hold[loan] = [holder, custodian]` |
| the approval of a custodian (a chain of markers: each odd one approves, each even one revokes) | `custodian \in custodians` |
| the Lender's commitment, with the taker FIDC and lock = H(Lending contract, H(ccb, money, the rates)) | `credit`, the check `credit:taker`, and `CriteriaBindCcb` |

- `"Settlement contract"` is the address of the Settlement contract. A marker or a lock that names a party in that
  position is "another settlement contract".
- `ccb` is the address of a CCB contract, which the caller of the Settlement contract passes in the Terms. `"CCB"` is
  the real contract. `"Fake"` is any other contract. Each call to it succeeds and changes nothing real.
- `units` is the number of units of the CCB. It is always the repayment amount, which the token id
  binds, so the model has no field for it.
- A custodian is the Lending contract or a party. A hold that names a party as its custodian is a hold of
  that party's own account, or of another custodian contract that does what the party says.

## Assumptions

The model does not include these, so a pass says nothing about them:

- **Cryptography.** Hashes do not collide, a proof cannot be forged, and encryption hides what it must.
- **Authwits.** A party gives an authwit only for a transaction that it sends itself. So a transfer, a
  burn or a hold "from" a party is always sent by that party. `NoTheft` and `NoCcbTheft` depend on this.
- **Notes.** A balance is one number. The model has no note selection, no limit of 8 notes for each
  call, and no race between two transactions that nullify the same note (a spend and a freeze, a spend
  and a force transfer, two draw-downs against one commitment).
- **The CCB is whole.** One party holds all the units of a CCB. The contracts permit a split, and a
  holder of a part cannot claim (`PHASE_2.md`, step 5). `CCB.hold` can take a part of the units of a
  holder. In the model a hold takes the whole CCB.
- **One money contract.** The token id binds the money contract, so a loan in a different money contract
  is a different loan. Nobody mints or burns money (`mint_to_private`, `burn_private` of `Stablecoin`).
- **Registration.** Each party is registered, and each wallet knows the registration ids that it needs.
- **Time.** A marker is usable in the step after the one that made it. The contracts require an earlier
  block (`assert_settled`). The maturity date is one event for each loan. A revocation of a custodian
  stops a hold in the next step. In the contracts a hold that was proved before the revocation can still
  be included, until it expires 600 seconds after its anchor block.
- **Freeze.** A party is Frozen or it is not. The model does not include an unfreeze of a party that is
  not Frozen, which leaves two freeze notes.
- **Privacy.** The only fact about privacy in the protocol model is `leak`. It records a claimant that
  pays the fee of its claim in public. The model does not include who can decrypt which log. `knows` in the page model is a
  table that is written by hand, and the refinement copies it. So `DebtorNeverLearnsHolder` is a check
  of that table only, in the two models. The events are not in the model. The CCB contract now sends
  its Regulator `Held` (the holder, the custodian, the token id, the amount and the lock) and
  `HoldRedeemed` (the holder, the recipient, the token id, the amount and the lock). They do not name
  the terms of the loan, and the Regulator learns the Lender only if the Lender takes the CCB. The
  Lending contract sends `Pledged` to the Lender only. The page model has no Regulator in `knows`, so
  none of its rules changes.
- **The forward flow.** `set_allowance`, `draw_down` and the Cancel of a commitment are a proposal.
  There is no contract code to compare them with. The model assumes that the Settlement contract recomputes `P`,
  that a draw-down fails when the commitment is too small, that only the FIDC can cancel the commitment,
  and (with `CriteriaBindCcb = TRUE`) that the criteria name the CCB contract.
- **The collateral phase.** The actions of the collateral phase were written from the design in
  `../DECISIONS.md` (decision 23), before the Noir code. The hold, the custodians and the checks that
  moved to the Lending contract were then written from the Noir code of decision 27
  (`contracts/lending`, the hold functions of `contracts/ccb`, and `contracts/compliance/src/custody.nr`).
  The tests of that code (`contracts/tests/src/lending`, `contracts/tests/src/ccb/hold.nr` and
  `contracts/tests/src/ccb/custodian.nr`) have a test for each guard that the model has. No second
  reviewer compared this part of the model with the code. One Hold Note for each
  loan holds the whole CCB. The pledge hash and the advance rate are not in the model. The Lending contract computes `A`,
  and the model assumes that. The Lender has one commitment, for the FIDC, and cannot set a second one.
- **Custodians.** A custodian is the Lending contract or a party. The model has no code for a custodian
  contract that is not the Lending contract. Such a contract does what the party that controls it says,
  which is the worst case. The counterparty of a hold is not in the model, because it is only sent the
  Hold Note. The registration of the counterparty and of the recipient is not in the model.
- **The loan record and the fee.** The Loan Note was written from decision 25 of `../DECISIONS.md`, and
  the fixed fee and the Lending Authority from decision 26, before the Noir code. The model has no clock:
  the fee does not change with time, and the maturity date is its own event. The model has one Loan Note
  for each loan. The contract makes a second one for a CCB that is pledged again after the Regulator
  ended its hold, and the model then keeps the new one. The model has one Regulator for the CCB contract and
  the money contract, and the Lending Authority as a third caller.
- **One Lender.** The model has one Lender, so it cannot show this case, which comes from the Noir code
  and not from TLC. The Hold Note does not name the Lender. A Loan Note that stays after `force_redeem`
  of the CCB contract (risk 22 of `docs/RISKS.md`) must not end a later hold of the same pledger on the
  same CCB that is for the advance of a second Lender. The first version of the hold permitted this,
  because its lock did not name the Lender. The lock of a hold of the Lending contract is now the hash of
  the Lending contract, the money contract, the principal, the fee, the maturity date and the Lender, so
  the Loan Note of one Lender finds no Hold Note of another. Two contract tests cover this
  (`contracts/tests/src/lending/regulator.nr`). No scenario of the model has two Lenders.
- **The order of the page.** `PageRefinement` uses the order of steps of the page (`PageNext`). The
  protocol permits more: a deposit before the Settle, a Cancel of the commitment after it, a
  maturity date before the Settle, a repayment without a pledge, a maturity date while the CCB is
  pledged, and a second pledge. The
  witness `PageRefinement` with `SPECIFICATION Spec` shows that.
- **Size.** The general scenarios have one or two loans. MCFourRuns checks four sequential loans at the exact demo funding and a small set of amounts. TLC proves nothing about
  larger sets. No scenario has the Regulator and the mistakes together. A history counter of released
  notes stops at 2 (`IncrementUpToTwo`), so that the state space is finite.

## Mutants that survive

For four mutants TLC finds no error, and `mutants.txt` expects that. In most cases the check that the
mutant removes is a second defence, and a different check does the work. The table gives the reason for
each.

| Mutant | Why no rule fails |
|---|---|
| `p-settle-ignores-cancel-flag`, `m-cancelled-allowance-not-checked` | A Cancel sets the allowance to 0, so the check "the allowance covers `P`" already stops the Settle. |
| `p-pledge-ignores-commitment` | On the page the Lender's commitment always covers the advance. `m-credit-not-checked` shows that the check is necessary in the protocol. |
| `m-settlement-claim-twice` | The burn of the CCB stops a second claim through the Settlement. The "claimed" nullifier is for a release by a different path (`PHASE_2.md`, Notes). `m-direct-claim-twice` shows that it is necessary there. |

Three mutants of the collateral phase survived before decision 27, and a rule fails for each now:

- `m-claim-without-a-loan-note` is now `m-ccb-taken-by-another-party`. A claim checks the lender in one
  place only, the Loan Note, because the Hold Note does not name a lender. Without that check
  `PledgerProtected` fails.
- `m-redeem-of-a-direct-pledge` is now `m-redeem-of-a-direct-hold`. It lets the Lending contract end a
  hold of another custodian. `HoldEndsByCustodian` fails in `MCLendingRegulator.cfg`, where a Loan Note
  stays after the Regulator ended its hold, and the holder then puts the CCB on hold with another
  custodian. `m-claim-of-a-direct-hold` is the same for a claim.
- `m-redeem-without-a-loan-note` still survives in `MCLending.cfg`, because a redeem checks the pledger
  two times: the Hold Note is stored under the caller, and the Loan Note is stored under the caller. It
  now runs in `MCLendingRegulator.cfg`. There the Lending Authority closes the loan, the FIDC then
  redeems with no payment to the Lender, and `LenderProtected` fails. This change does not come from
  decision 27.

## Findings

The differences between `../HANDOFF.md` and the contracts, and the decision for each one, are in
`../DECISIONS.md`. This section has only what the models show. The product owner decided on each
finding on 2026-12-02, and each finding below ends with what was done. A finding about the contracts is a
behaviour of the model that I compared with the Noir code. It is not a test on a network.

**About the page**

1. **The page model is a correct summary of the forward flow, in the order of the page.**
   `PageRefinement` holds for the money, the allowance, the held amount, the CCB and the nullifiers.
2. **An earlier version of `RepayBeforeRelease` was false.** `bal[FIDC] > 0 ⇒ repaid ∧ burnt` fails after
   a Cancel, which returns the commitment to the FIDC's balance. The rule now has `¬cancelled`.

**Hazards that the documents list.** `witnesses.txt` reaches each of these:

3. A party Frozen after its own step is still Settled (`docs/RISKS.md`, risk 2). A Debtor that names a different
   settlement gets a CCB and no money (risk 4). A holder Frozen only in the money contract still claims
   (risk 13). A different party can make the repayment (risk 15). The SCD takes the larger of two Pending
   Notes under one lock (risk 16). No party can claim a deposit of the wrong amount (risk 1; the Regulator can now recover it). A holder that pays its
   fee in public shows its address to the Debtor (risk 10).

**Hazards that the documents do not list**

4. **A Frozen party can still pay a different party.** `Stablecoin.release_repayment` and
   `Stablecoin.release` have no freeze check, and `release_repayment` lets its caller select the recipient.
   A party deposits under a lock that names itself as the releaser. The Regulator then freezes it. The
   party releases the deposit to a party of its choice. The same works with a Pending Note under the
   party's own lock (`W_FrozenMovesNoMoney`).
   **Done.** `Stablecoin` now has `force_release_repayment` for the Regulator. The freeze procedure in
   `REGULATOR.md` has three steps: freeze, `force_cancel` each Pending Note, and
   `force_release_repayment` each deposit. The hazard stays reachable in the model when the Regulator does not do the third step.
   `W_NoForcedReturn` shows the procedure, and `PayoutOnce` shows that the party cannot release the
   deposit after it.
5. **Forward flow: the criteria must name the CCB contract.** The caller of the Settlement contract passes the address
   of the CCB contract. In the contracts as built, the FIDC's lock binds that address
   (`fidc_deal_hash`). In the forward flow, the lock holds only the hash of the criteria, and the diagram
   gives `criteria_hash = hash(discount_rate, ...)`. If the criteria do not name the CCB contract, the SCD
   can call the Settlement contract with a contract of its own, draw `P` from the commitment, and give the FIDC a
   token of that contract (`FidcProtected` with `CriteriaBindCcb = FALSE`, one step).
   **Done.** `PHASE_1.md` (Stretch goals) now says that the criteria must name the CCB contract. The
   diagram file is read-only, so its label is not changed (`../DECISIONS.md`, item 10).
6. **A holder can burn its CCB outside the Settlement.** `CCB.burn_private` is an external function that needs only an
   authwit of the holder. A holder that calls it directly receives no repayment, and no party can then claim the Debtor's deposit
   for that CCB (`W_BurnNeedsRepayment`, `W_NoStuckDeposit`). Only
   the holder can do this, and it harms the holder and the Debtor's money.
   **Done.** The product owner accepted this, and the Notes of `PHASE_2.md` have it. The Regulator can recover the deposit
   with `force_release_repayment` (`W_StuckDepositNeverRecovered`).
7. **A correct deposit is lost when the CCB is never minted.** Risk 1 is about a wrong deposit. A deposit
   with the correct lock and amount is also lost if the Debtor withdrew the approval, because nobody can
   burn a CCB that does not exist.
   **Done.** Risk 1 of `docs/RISKS.md` has this case. The Regulator can recover the deposit.
8. **Two approvals of one loan.** A Debtor that approves the same loan two times, with two loan amounts,
   is paid the smaller amount, because the SCD selects the approval. This is the mirror of risk 16.
   **Done.** The product owner accepted this, and `PHASE_1.md` (What protects each party) has it.
9. **An FIDC that names a wrong CCB contract in its lock loses the price.** It receives a token of that
   contract. So the FIDC's client must check the CCB contract address, as `docs/RISKS.md` says for the SCD's
   client (risk 5).
   **Done.** The product owner accepted this, and `PHASE_1.md` (What protects each party) has it.

**Other results**

10. **A mistake harms only the party that made it.** With the Debtor's mistakes, `FidcProtected` and all
    the other rules hold. With the FIDC's mistakes, `DebtorProtected` and all the other rules hold.
11. **The forward flow can leave an approved loan without a Settle.** When the commitment does not cover
    `P`, the Debtor's approval stays and no party can Settle (`W_AllowanceNeverShort`). The Debtor can
    withdraw the approval, and the FIDC can set a new commitment.

**The collateral phase** (`../DECISIONS.md`, decisions 22 to 24)

12. **An FIDC that does not redeem loses the CCB, and the redeem has no time limit.** After the maturity
    date the Lender can take a pledged CCB and claim the repayment as the holder
    (`W_LenderNeverTakesCcb`, `W_LenderNeverCollects`). Until the Lender does that, the FIDC can still
    redeem (`W_RedeemOnlyBeforeMaturity`). The two calls spend the same Hold Note and the same Loan
    Note, so one of them succeeds.
13. **An FIDC that is Frozen in the money contract cannot redeem.** The Lender then takes the CCB after
    the maturity date, unless the Regulator acts (`W_FrozenFidcKeepsCollateral`). `../DECISIONS.md`
    (decision 23) accepts this for the demo. The product owner has not confirmed it.
14. **A CCB on hold is outside the account freeze and outside `force_transfer`.** `redeem` of the CCB
    contract has no account freeze check, as `release` has none, so a CCB on hold leaves a holder that
    was Frozen after the hold (`W_FrozenHolderKeepsHold`). This is the class of finding 4. The
    Regulator's power for it is `force_redeem` of the CCB contract (`W_RegulatorNeverEndsAHold`), which
    is a step of the freeze procedure. Since decision 27 a holder can no longer do this alone: it cannot
    put its own CCB on hold, unless the Regulator approved it as a custodian
    (`HoldNeedsApprovedCustodian`, and the mutant `m-hold-without-an-approved-custodian`).
15. **The criteria of the Lender's commitment must name the CCB contract.** This is finding 5 for the
    Lender. If they do not, the FIDC calls the Lending contract with a contract of its own, draws the
    advance, and pledges nothing (`W_AdvanceNeedsRealCcb` with `CriteriaBindCcb = FALSE`, and the mutant
    `m-credit-not-bound-to-ccb-contract`).
    The criteria do not name a Debtor or a maturity date. So the Lender pays an advance for each CCB of
    the right face value that the FIDC pledges, and the Lender does not select the loan
    (`../DECISIONS.md`, decision 23). The models have one face value and do not show this limit.
16. **The page shows one of the orders that the protocol permits.** In the protocol the FIDC can hold the
    CCB to maturity without a pledge, and can pledge it more than one time. `PageRefinement` holds for
    the order of the page.

**The hold and the custodians** (`../DECISIONS.md`, decision 27). These three findings are new, and the
product owner has not decided on them.

17. **The approval of a custodian is a trust decision of the Regulator.** The CCB contract no longer
    checks who receives a CCB when a hold ends. A custodian that is not the Lending contract gives the
    CCB of a holder to itself or to another party (`W_HoldEndsWithHolderOrLender`), also when the holder
    is Frozen (`W_FrozenHolderKeepsHold`). The rule "the CCB goes to the pledger or to the Lender" is now in the Lending contract
    only (`LendingReleasesToPledgerOrLender`). An error in the recipient that the Lending contract names
    is no longer stopped by the CCB contract (the mutants `m-redeem-sends-the-ccb-to-another-party` and
    `m-claim-sends-the-ccb-to-another-party`). Two things still protect a holder. A custodian cannot take
    a CCB that its holder did not give it (`NoCcbTheft`, and the mutant `m-hold-without-authwit`). No
    address is a custodian without the Regulator (`HoldNeedsApprovedCustodian`,
    `OnlyTheRegulatorChangesCustodians`). This is risk 23 of `docs/RISKS.md`.
18. **A revocation stops new holds, and it does not end a hold.** After the Regulator revokes the Lending
    contract, a pledge fails (`HoldNeedsApprovedCustodian`). The CCBs that are pledged stay on hold
    (`W_NoHoldOfARevokedCustodian`). The pledger can still redeem and the Lender can still take the CCB
    (`RevocationDoesNotStopARedeem`, `W_RevokedCustodianCannotRedeem`). The same is true for a custodian
    that the Regulator no longer trusts: it can still give the CCBs that it holds to a party of its
    choice. So after a revocation the Regulator must end each open hold of that custodian with
    `force_redeem` of the CCB contract, if the custodian must not end it. An approval can be given again
    (`W_RevocationIsFinal`).
19. **The Loan Note is the only record of the Lender.** The Hold Note does not name a lender. A redeem
    pays the Lender of the Loan Note, and a claim checks its caller against the Loan Note only. Before
    decision 27 the CCB contract checked the lender a second time. The mutant that removes the check of
    the Loan Note in a claim survived then, and `PledgerProtected` fails for it now
    (`m-ccb-taken-by-another-party`). See also One Lender in Assumptions, for a case that the model
    cannot show and that the lock of the hold prevents.

## Review of the model

A second reviewer compared an earlier version of the protocol model with the Noir code, and found these
gaps. All are corrected in this version:

- The model had no direct burn, so a rule ("a burnt CCB was repaid") was true in the model and false
  for the contracts. Finding 6 comes from this.
- `release_repayment` always paid its caller. Finding 4 comes from this.
- `DebtorProtected` read a history variable, not the Debtor's balance. A model that paid a different
  party passed. The rule now reads the balance, and `m-debtor-payment-to-another` checks it.
- The address of the CCB contract was not in the locks. Findings 5 and 9 come from this.
- The direct calls (`DirectRelease`, `DirectReleaseRepayment`) could not run in the adversary scenarios.
  They can run now. `DirectMint` can run only after a mistake of the Debtor (`MCMistakesDebtor.cfg`).
- The transfers had no caller argument, so `NoTheft` and `NoCcbTheft` were true by construction for
  them. They now have a caller and an authwit check, and three mutants remove that check.
- The record of "the holder that burnt" was the claimant, not the real holder, so `RepaymentToBurner`
  could not fail when the holder check was removed. It is the real holder now.
