# Decisions

The questions were written on 2026-12-02, after the review of the handoff package and the TLA+ models.
The product owner answered them on the same day. This file is now the record. Each item has the
question, the decision, and what was done.

**Sources.** `HANDOFF.md` is the page. It was written from a design prototype and a protocol diagram, which
are not in this repository. `contracts/` and `docs/` in the
repository root are the contracts and their documents. `spec/` has the models.

**Still open.** Item 24 of part D, which is about the live demo. Parts A to C have nothing open. The rebuild of the page is done (decisions 19 to 21). The product owner reviewed
the result on 2026-12-02 and accepted it. That includes the rename in the contracts (item 2), the
diagram that stays as it is (item 10), and the visibility of the new "Nullifiers" row (item 4).

---

## A. The page and the contracts disagree

### 1. Which funding flow does the page show?

- The page shows the forward flow. The FIDC calls `set_allowance` one time for `C` = 100,000, and each
  loan calls `draw_down` for `P`. The Settlement contract recomputes `P` and checks the loan against the criteria.
- The contracts do not have this. The FIDC calls `set_aside` for each loan, which makes a Pending Note
  of `P`. The Settlement contract calls `release`, which releases the note in full. No contract checks the price
  formula (`docs/PHASE_1.md`, Price).

**Decision.** Keep the forward flow on the page. Before the demo starts, `set_allowance` has already run.

**Done.**

- `HANDOFF.md` section 0 says that the page starts after Phase 0, that `set_allowance` is not a step of
  the demo, and that the page marks the forward flow as planned (a mark on `draw_down`, and one line in
  the header).
- The page model already starts with the commitment in the allowance.
- The contracts are not changed for this. The forward flow is still a stretch goal in `docs/PHASE_1.md`.

**Changed on 2026-12-06.** The forward flow is built, and the page has no "planned" mark (decision 21).

### 2. The names of the functions

**Decision.** `deposit` becomes `make_repayment`, and `release_deposit` becomes `release_repayment`.

**Done.**

| Old name on the page | Name now |
|---|---|
| `Escrow.settle` | `Settlement.settle_origination` |
| `Stablecoin.deposit_for_bearer` | `Stablecoin.make_repayment` |
| `Stablecoin.release_to_bearer` | `Stablecoin.release_repayment` |

- I renamed the functions in the contracts, so that the contracts stay the source of truth for names.
  They are now `Stablecoin.make_repayment(amount, lock)` and
  `Stablecoin.release_repayment(to, amount, terms_hash)`. The Settlement contract, the tests,
  `contracts/UPSTREAM.md`, `docs/PHASE_2.md` and `docs/RISKS.md` use the new names. All 181 contract tests
  pass.
- `HANDOFF.md` and the two models use the new names. The actions are `MakeRepayment` and
  `DirectReleaseRepayment`.
- Not renamed: the events `Deposit` and `DepositReleased`, the utility `is_deposited`, the file
  `deposit.nr`, the names of the tests, and the word "deposit" in the text of the documents. The decision
  gave two function names only.
- Not changed: the prototype and the diagram. The rebuild uses the names of
  `HANDOFF.md`.

**Confirmed on 2026-12-02.** The rename applies to the contracts.

### 3. Which rounding does the price `P` use?

**Decision.** As recommended. The `reduce` function uses integer centavos (`P` = 1,009,174, which is
10,091.74 rounded down), and the page shows two decimals for `P` and for the amounts that come from it.

**Done.** `HANDOFF.md` sections 2, 4, 6.2 and 11. The page model, its Python mirror and the refinement
(`MCPage.cfg`) use centavos. `DvPFlowReais.cfg` keeps the old numbers as a second set of constants.

### 4. The "burnt" nullifier

**Decision.** There is no "burnt" nullifier. The nullifier that the claim emits prevents a second claim.

**Done.**

- `HANDOFF.md` now says that `burn_private` emits no named nullifier, and that the holder's CCB balance
  goes to zero. `release_repayment` emits the `claimed` nullifier in the Stablecoin contract. The
  Stablecoin state box gets a "Nullifiers" row for it.
- The page model has `claimed` in the place of `burnt`. In the refinement, `claimed` on the page comes
  from the "claimed" nullifier of the protocol model, not from the burn.
- The new "Nullifiers" row is visible to the FIDC only (`HANDOFF.md` section 8). This follows the rule
  that the Debtor sees nothing of the claim. The product owner accepted this on 2026-12-02.

### 5. The maturity date is not on the page

**Decision.** As recommended. "The maturity date has passed" is in the guard of A5, and the page shows it.

**Done.**

- `HANDOFF.md` has a boolean `matured` in the page state, a new action A4b (`Mature`), and `matured` in
  the guard of A5. On the page, the first selection of the Phase 2 button is the moment at which the
  date passes, so no new button is necessary.
- The page model has `matured`, the action `Mature`, the rule `NoEarlyClaim`, and three new mutants. The
  model permits a repayment before or after the date, as the contracts do.

### 6. Cancel of the commitment

**Decision.** As recommended. A Cancel returns the allowance to the FIDC's balance, and the page permits
it only before the Settle. The prototype did not do this, and the rebuild corrects it.

**Done.** `HANDOFF.md` section 6.1 (A0) has the Cancel as decided. The models already had
this behaviour.

### 7. Privacy claims in section 8 of `HANDOFF.md`

Two statements are stronger than the contracts give. The SCD and each past holder can find the repayment
and the claim. The Debtor can find the claim transaction and learn its time, and learns the holder's
address if the holder pays the fee in public.

**Decision.** Leave it.

**Done.** Section 8 is not changed. Section 12 of `HANDOFF.md` (Known gaps) has one sentence that points
to this item, so that a reader does not take section 8 as a statement about the contracts.

### 8. Other differences (no decision, for the rebuild)

| `HANDOFF.md` | Contracts |
|---|---|
| `approve_mint(scd, loan_terms, amount, deal_hash)` | `approve_mint(money, repayment_amount, maturity, salt, recipient, settlement, deal_hash)`. The Debtor is the caller. |
| `approved_nullifier = H(scd, token_id, amount, settlement_addr, deal_hash)` | `H(token_id, recipient, settlement, deal_hash)`. There is no separate amount. The number of units is the repayment amount, which the token id binds. |
| `token_id = H(loan_terms)` | `H(debtor, money, repayment_amount, maturity, salt)`. |
| Step 4 only after step 3 | `make_repayment` works at any time, also before the Settle, and from any party that knows the lock and the amount. |
| No withdrawal by the Debtor | The Debtor can call `withdraw_approval` before the Settle. After that the mint fails. |
| The diagram says that the allowance note is "Cancellable by any party" | Only the Maker can `cancel` a Pending Note, and the Regulator can `force_cancel` it. The Taker cannot (test `cancel_by_the_taker_fails`). The models let only the FIDC cancel the commitment. |
| `mint_approved(debtor, scd, loan_terms, amount, deal_hash)` (diagram) | `mint_approved(loan, recipient, deal_hash)`. The Debtor is in `loan`. |
| "CCB Authority", "Stablecoin Authority" | "Regulator". Each of the two contracts has its own Regulator. |
| No Regulator actions | `freeze`, `unfreeze`, `force_transfer`, `force_cancel`, `force_release_repayment`. The protocol model has them. |

---

## B. Findings of the models

The models are in `spec/`. `spec/README.md` (Findings) has the detail and the name of the witness for
each one. A finding about the contracts is a behaviour of the model that I compared with the Noir code.
It is not a test on a network.

### 9. A Frozen party can still pay a different party

- `Stablecoin.release_repayment(to, amount, terms_hash)` has no freeze check, and its caller selects
  `to`. `Stablecoin.release` has no freeze check also.
- A party deposits under a lock that names itself as the releaser. The Regulator freezes it. The party
  then releases the deposit to a party of its choice.

**Decision.** As recommended. Build the forced release for the Regulator, and add it to the freeze
procedure.

**Done.**

- `Stablecoin.force_release_repayment(to, amount, lock)`, for the Regulator only. It checks the marker,
  emits the same "claimed" nullifier as `release_repayment`, credits `to`, and sends the Regulator a
  `DepositReleased` event. An earlier draft called it `force_release_deposit`. The name follows decision 2.
- 8 new tests in `contracts/tests/src/stablecoin/deposit.nr`. One of them tests this finding. It shows
  that a Frozen depositor cannot release its deposit after the forced release.
- `docs/REGULATOR.md` has the function and the freeze procedure in the money contract. The procedure
  has three steps: freeze, `force_cancel` each Pending Note, and `force_release_repayment` each deposit
  that must not be released.
- Risks 1 and 12 of `docs/RISKS.md` are closed.
- The protocol model has the action, three mutants and two witnesses for it.
- The hazard is not removed. It stays possible until the Regulator does the third step of the procedure.

### 10. Forward flow: the criteria must name the CCB contract

In the forward flow, the lock of the commitment holds only the hash of the criteria. If the criteria do
not name the CCB contract, the SCD can call the Settlement contract with a contract of its own, draw `P` from the
commitment, and give the FIDC a token of that contract.

**Decision.** As recommended. Add the CCB contract address to the criteria hash, in `docs/PHASE_1.md`
and in the diagram.

**Done.** `docs/PHASE_1.md` (Stretch goals).

**Not done.** The diagram. Its file was read-only, and it was
the only file of the package with that mode, so it was not changed. The
label to change is `criteria_hash = hash(discount_rate, ...other_rates)`, and the new text is
`criteria_hash = hash(ccb_addr, discount_rate, ...other_rates)`. The product owner accepted on
2026-12-02 that the file stays as it is.

### 11. A holder can burn its CCB outside the Settlement contract

**Decision.** As recommended. Accept, and write it down.

**Done.** One note in `docs/PHASE_2.md` (Notes). The Regulator can recover the Debtor's deposit with
`force_release_repayment`.

### 12. A correct deposit can be lost (extends risk 1 of `docs/RISKS.md`)

**Decision.** As recommended.

**Done.** Risk 1 of `docs/RISKS.md` has the two new cases: the CCB is never minted, and the holder burnt the CCB
directly. `force_release_repayment` recovers them, and risk 1 is closed.

### 13. Two approvals of one loan

**Decision.** As recommended. Accept, and write it down.

**Done.** Two notes in `docs/PHASE_1.md` (What protects each party). A Debtor must not approve one loan
two times, and the FIDC's client must check the address of the CCB contract.

### 14. The rules that are true by construction

**Decision.** As recommended. Keep `NoSCDHoldsAtRest` and `DebtorNeverLearnsHolder`, with the comments
that say why they are true. Neither is a proof of privacy.

**Done.** No change.

---

## C. The repository

### 15. Commit the package?

**Decision.** As recommended. Commit on `front-end`.

**Done.** Two commits on `front-end`, because decisions 2 and 9 also changed the contracts:

1. The contracts and `docs/`, with the rename and `force_release_repayment`.
2. The package `dvp-flows-overview/` and `.gitignore`.

### 16. The TLC jar

**Decision.** As recommended. `spec/tools/tla2tools.jar` stays out of git. `check.sh` says where to
download it.

### 17. Next work

- Step 5, the rebuild of the page as a React component, is not started. `HANDOFF.md` now has all the
  decisions that change what the page shows.
- The diagram is the forward flow, and it is the origin of the three old names. Only
  its text labels were read. Its arrows were not compared with the page.
- Section 9 of `HANDOFF.md` (the names of the proving circuits) is not checked against Aztec v6.0.0.
- `docs/RISKS.md` has two other recommendations to change the contracts, which were not part of these
  decisions. They are an expiry for the approval, and `force_withdraw_approval` (risks 2 and 11).
- The models have limits, which `spec/README.md` lists (Assumptions). In the models, a balance is one
  number (no notes, no races), each CCB is whole, and no scenario has the Regulator and the mistakes of
  a party together.

### 18. The name of the contract that settles a deal

**Decision (2026-12-03).** The contract is the Settlement contract. Its name was `Escrow`.

**Done.**

- The Noir contract is `Settlement`, in the package `settlement` (`contracts/settlement/`). The
  parameter and the event field `escrow` of `CCB.approve_mint` are now `settlement`. The tests are in
  `contracts/tests/src/settlement/`, and five test names have the new name.
- `docs/`, `contracts/UPSTREAM.md`, `HANDOFF.md`, the two TLA+ models, the mutants, the
  witnesses and the React page use the new name.
- Not changed: the names of escrow-kit and of its flows ("Non-custodial Escrow", "Custodial Escrow"),
  and the prototype and the diagram.

### 19. The React page

**Decision (2026-12-02).** Build a demo of the DvP steps. The automatic checks must measure the page
against the TLA+ model of the flows. Good fidelity, no overlapping boxes and graphs that are easy to
read are important measures of quality.

The product owner also decided these points:

- The page is a standalone React application in `app/`. A different React application can
  import its root component. The stack is Vite, React, TypeScript, npm and Vitest.
- The page is the full page of `HANDOFF.md` sections 2 to 10. It is static, with no network call, no
  Aztec SDK and no wallet.
- The page has no button for Cancel or SetAllowance. The page logic keeps the two actions.
- The layout and the colour roles are those of `HANDOFF.md` section 3, and the colours, sizes and
  spacing are those of the prototype. There is no new visual design.
- The page is for a desktop screen of 1280 pixels and wider. Each control is a real button that works
  with the keyboard.
- Where `HANDOFF.md` has no text or no value, the prototype is the source.

**Done.**

- `app/src/domain` is the page logic. The tests in `app/acceptance/` compare it with the TLA+ page
  model, for all 9 states and all 7 actions (`page-model.json`, which `spec/export_page_model.py` makes).
  They also check the table of `HANDOFF.md` section 6.2, the visibility table and the amount format.
- `bash app/acceptance/check.sh` runs the type check, those tests, the tests of the application and the
  production build.
- A script measured overlap, arrow geometry and horizontal scroll in Chromium for
  144 configurations of the page. The script is not in this repository.
- Two privacy defects were corrected on 2026-12-03: the heading of the Now bar and the label of the FIDC
  box showed information to a viewer that must not see it (`HANDOFF.md` section 8).

### 20. Responsive diagram layout

**Decision (2026-12-03).** Use a compact, sticky top bar and let both diagrams scale to the
available space. The Business and On-chain lanes share the available height in a 1:2 ratio.
The diagrams retain a minimum scale of 65% and 85%, respectively. The page can scroll in
shorter windows.

**Done.**

- The first row of the top bar contains the title, phase controls, route toggle, log button, and
  restart button. The second row contains the step, phase, navigation buttons, and both step summaries.
- The CCB and Stablecoin state boxes sit beside their contracts. The On-chain viewer controls sit
  below the diagram.
- The log drawer overlays the page, so opening it preserves the diagram sizes and leaves Next step
  and Back accessible on the left.
- The Chromium layout check covered clipping, overlaps, arrow geometry, and scrolling.

### 21. The forward flow is built, and `HANDOFF.md` follows the React page

**Decision (2026-12-06).** `HANDOFF.md` says that the forward flow is built. `HANDOFF.md` and the React
page now agree.

**Done.**

- The contracts have the forward flow: `Stablecoin.set_allowance`, `Stablecoin.draw_down` and
  `Settlement.settle_forward(terms, remaining, nonce)`. `HANDOFF.md` section 0 says this. The page has
  no "planned" mark on `draw_down`, in the lane, in the log and in the circuit list.
- Step 2 on the page is `Settlement.settle_forward`, in the standalone page and in the live demo.
  `settle_origination` stays in the contracts for the flow with one Pending Note for each loan. The page
  logic and the TLA+ models keep the action name `SettleOrigination`.
- The live demo uses the log drawer of `HANDOFF.md` section 10, with the hash, the block, the fee and
  the proving time of each receipt. Its status row has the style of the top bar. After step 3, "Next
  step" is disabled and "Start Phase 2" advances to the maturity date, as in the standalone page.
  `HANDOFF.md` section 13 describes the live demo.
- The phase buttons show the current phase and a finished phase. The "Show full route" switch shows its
  state. The log drawer starts below the first row of the top bar. The log and the CCB state box show
  the same token id.
- Three points of `HANDOFF.md` now follow the page as it was refined on 2026-12-03, and the page did not
  change: the page does not show the maturity date (section 5.1), a highlighted box has a lighter border
  and no white outline (section 7), and the heading of a nested step is "Nested in …" (section 8). The
  tests of the page already required the first one.

**Not changed.** The prototype and the diagram, the TLA+ models, and `docs/PHASE_0.md` and
`docs/PHASE_1.md` apart from one note in each that the stretch goal is built.

---

## D. The collateral phase

### 22. A new Phase 2: the FIDC pledges the CCB for an advance

**Decision (2026-12-13).** The product owner asked for a new phase between the origination and the
repayment. In it the FIDC pledges its CCB to a new Lending contract and receives BRLx, less than the face
value of the CCB. Later it redeems the CCB and pays slightly more. The product owner accepted these
points on the same day.

- The new phase is Phase 2, "Collateralisation". The repayment at maturity, which was Phase 2, is now
  Phase 3. The page has ten steps and no longer six.
- A sixth actor, the Lender, pays the advances. It commits its money one time in Phase 0, as the FIDC
  does. The FIDC deals only with the Lending contract.
- The FIDC pledges the whole CCB. There is no partial pledge.
- The advance `A` is 80% of the face value: 8,800.00 for the CCB of 11,000. The redemption `R` is the
  advance and a fee of 1% of the advance: 8,888.00. The fee does not depend on time, so the clock does
  not move in Phase 2. Decision 25 replaced the fee by interest for each day, and decision 26 went
  back to a fee, a fixed amount that the commitment of the Lender names.
- The Lender commits 40,000, which covers the four loans of the live demo. The FIDC opens with 1,000 of
  free BRLx next to its commitment of 100,000, so that it can pay the fee.
- The FIDC can redeem before the maturity date of the CCB. After the maturity date the Lender can take
  the CCB, and it then collects the repayment as the holder. The contracts have this path and the tests
  cover it. The page does not show it, as it does not show the Cancel.
- The Lending contract sends nothing to a Regulator, as the Settlement contract sends nothing. Each
  authority sees the calls of a pledge and of a redeem in its own contract. Decision 25 changes this. The
  Lending contract has a Regulator, which gets each Loan Note.
- The contract tests that existed before this phase must still pass.
  The CCB contract and the Stablecoin contract get new functions and lose none. The flow with one
  Pending Note for each loan stays.

**The business lane (2026-12-13).** The product owner saw the page and decided that the pledge and the
redeem are between the FIDC and the Lender in the Business Flow lane. The first version drew the two
actions and the movement of the CCB between the FIDC and the CCB Registry. Now the four steps of Phase 2
have arrows between the FIDC and the Lender only, and the CCB Registry has no arrow in Phase 2.

**Assumed, and not asked.** The standalone page gets the new phase, because it is the same application
as the live demo. The labels are "Lender", "Lending contract", "Phase 2 · Collateralisation" and
"Phase 3 · Repayment at maturity".

### 23. How the pledge works, and what was rejected

These choices follow the design method of the Aztec v6 skill (the state graph, the delivery graph, and
the sections on freezes, deadlines and notes that another party must spend). The product owner did not
decide them one by one. The reason for each is given.

**Where the pledged CCB is.** The CCB leaves the balance of the FIDC and becomes one Pledge Note in the
CCB contract. The note has a lock, which is the hash of the contract that called `pledge` and of the
hash of the terms. Only that contract can release the note. The note is delivered to the FIDC, to the
Lender and to the Regulator of the CCB contract. It is the same pattern as the Pending Note of the
Stablecoin contract.

| Rejected | Why |
|---|---|
| The CCB moves to the balance of the Lender. | A wallet can spend only its own notes. The FIDC could not take the CCB back in its own transaction, so the redeem would need an action of the Lender. |
| An escrow account with a shared key holds the CCB. | The two parties must exchange a secret, and the escrow account must be registered in the CCB contract as one more holder. |
| A marker with no note, as for the repayment of the Debtor. | The marker is a hash of public inputs of the deal. The Debtor and the SCD know the loan terms, so they could compute the marker and see that the CCB is pledged. A note has a secret that they do not have. |

**Who pays the advance.** The Lender calls `Stablecoin.set_allowance` in Phase 0, with the FIDC as the
taker and a lock that names the Lending contract and the lending criteria. `Lending.pledge` draws the
advance with `draw_down`. The Stablecoin contract does not change for this. A pool of BRLx that the
Lending contract holds was rejected, because a contract cannot spend private notes, and the Stablecoin contract
has no public balances.

**What the Lender's commitment is for.** The criteria in the lock are the CCB contract, the money
contract, the face value of the CCB, and the two rates of the Lending contract. The taker is the FIDC. So
the Lender pays an advance for each CCB of that face value that the FIDC pledges, until the commitment is
used. The Lender does not select the Debtor or the maturity date, as the FIDC does not select them in
the forward flow. This is a limit of the demo. A real Lender decides on the credit of each Debtor. To
select each CCB, the Lender would sign one lock for each pledge, and it would then have an action in
Phase 2. The product owner has not decided this.

**The terms.** The Lending contract stores nothing. It computes the advance and the redemption from the
face value of the CCB, and the lock of the Pledge Note binds the Lender, the loan, the advance and the
redemption. A change to one value finds no Pledge Note. Decisions 25 and 26 change this. The Lending
contract stores a Loan Note, and the lock binds the advance and the fee.

**Who can receive a released CCB.** `release_pledge` gives the CCB to the pledger or to the Lender that
the note names, and to nobody else. `release_repayment` of the Stablecoin contract lets its caller name
any recipient. The new function does not copy that.

**The time limit.** A pledge is possible only before the maturity date. The transaction of a pledge
expires one second before that date, so no later block can include it. The Lender can take the CCB only
after the maturity date. The check uses the time
of the block that the transaction is anchored to, which is in the past, so the claim is never early.
The redeem has no time limit of its own. It works until the Lender takes the CCB. The redeem and the
claim spend the same Pledge Note, so exactly one of them succeeds. A redeem that is late because of the
network is therefore not lost. On the page the maturity date passes only after the redeem.

**What the Lender learns.** At the pledge the CCB contract sends the Lender the five values of the loan
terms, with the Debtor's address. The Lender needs them to collect the repayment if the FIDC does not
redeem, and after a default the FIDC has no reason to send them. The Debtor and the SCD learn nothing
of the pledge: not that it exists, not the Lender, and not the redeem.

**The highlight of a state box on the page.** Before this phase a state box was highlighted for each
viewer that sees some of its contents. With that rule the Debtor and the SCD, who see the `token_id` and
their own money row, got a highlight of the two state boxes at the pledge and at the redeem. The page thus
told them that something changed. The rule is now that a state box is highlighted only for a viewer that sees
a value of that box that the step changed (`HANDOFF.md`, section 8). The rule also changes three older
cases: the SCD gets no highlight at the repayment and at the claim, and the Debtor gets no highlight of
the CCB state box at the claim.

**Freezes and the Regulator.**

- `pledge` fails for a Frozen pledger, for a frozen asset or contract, and for a Lender that is not
  registered. The two releases check the asset and the contract freeze only, as `release` does.
- A pledged CCB is not in a balance, so `force_transfer` does not reach it. The Regulator of the CCB
  contract gets `force_release_pledge`, which gives a pledged CCB to any registered address. The freeze
  procedure of `docs/REGULATOR.md` gets this step.
- A FIDC that is Frozen in the Stablecoin contract cannot pay the redemption. The Lender then takes the
  CCB after the maturity date, unless the Regulator acts first. This is accepted and documented.

### 24. Open: two places where the live demo does not follow the Aztec v6 guidance

The design review of item 23 found two points in the runner that were there before this phase. The
Lender follows the existing behaviour, so that the demo stays consistent. The product owner has not
decided them.

- **Handshakes.** `runner/fund` makes each sender call `non_interactive_handshake` of the handshake
  registry for each of its recipients. That call publishes that a handshake was made with the
  recipient. The guidance forbids it and gives the interactive handshake as the method, which needs a
  change in each actor service. Phase 2 adds the pairs of the Lender and of the FIDC with the same
  call.
- **Publication of a contract with only private functions.** The runner publishes the class and the
  instance of the Settlement contract. The guidance says not to publish such a contract. The Lending
  contract was published in the same way. Since decision 25 it has a public constructor, so it must be
  published, and this point is about the Settlement contract only.

### 25. The Lending contract keeps a record of each loan, and the fee grows with time

**Decision (2026-12-14).** The product owner asked that the Lending contract keeps state that tracks each
loan. Four additions were offered: terms for each loan, a fee that grows with time, a partial repayment,
and an approval of each loan by the Lender. The product owner chose the record and the fee that grows
with time. The other three are not built.

Decision 26 changes two parts of this decision. A fixed fee replaces the interest for each day,
so each sentence below about the interest, the days, the opening date and the clock describes what was
built first and is no longer in the code. The Regulator of the Lending contract is no longer the CCB
Authority. The Loan Note, its path through the state graph, the Pledge Note and `force_close` stay.

**The Loan Note.** `Lending.pledge` makes one private Loan Note for each loan, in the storage of the
Lending contract. `redeem` and `claim_collateral` spend it, and they read the advance and the opening
date from it. The note is never changed. The amount that the pledger owes is computed from the note and
from the time of the transaction.

| Value in the note | What it is |
|---|---|
| lender | The Lender that paid the advance. |
| CCB contract, token id | The collateral. The token id is the hash of the loan terms of the CCB. |
| principal | The advance that was paid. |
| opened at | The time that the interest starts. |
| secret | A random value. The nullifier of the note comes from it. |

The owner of the note is the pledger. The facts of the CCB itself (the Debtor, the money contract, the
face value, the maturity date) are not copied into the note. The token id binds them, and the caller of
each function gives them as the loan terms. A note can carry eight values, and this split keeps it at
six.

**The path through the state graph of the Aztec v6 skill.** The contract must prove the principal, the
opening date and the Lender at the redeem and at the claim, so the record is contract state. It is not
public. A party ends it, so it is mutable. A closed group sees it: the pledger, the Lender and the
Regulator. Two members of the group can end it, the pledger with a redeem and the Lender with a claim,
and never at the same time with a different result, because the two spend the same note. The leaf is a
note whose nullifier comes from a secret in the note, with a check of the caller on each path. It is the
same leaf as the Pledge Note of decision 23. The amount owed is a derived value. The graph says to
compute it from an unchanged note and the time limits of the transaction, and not to store it.

| Rejected | Why |
|---|---|
| Public totals of the loans (number, principal owed). | Each pledge and each redeem would show to everyone, with its amount. |
| A note that is replaced each day with the new amount owed. | Nobody would send those transactions, and the amount is computed from the time without them. |
| The Loan Note replaces the Pledge Note. | The Lending contract cannot hold a CCB: a contract has no key to spend a private note. The CCB contract must keep the record that takes the CCB out of each balance, and it is the contract that applies the freeze rules to it. |
| Each fact of the CCB in the Loan Note. | The note would have ten values. A private message carries a note of eight. |

**The Pledge Note stays, with a smaller role.** It is the lock of the collateral and nothing more. Its
lock is the hash of the Lending contract and of the pledge hash. The pledge hash is now the hash of the
money contract, the principal, the rate of the interest and the maturity date. The redemption amount
left it, because that amount is not known at the pledge. The opening date is not in it, because the
pledger signs the pledge hash before the anchor block of the transaction is known.

**The interest.** It replaces the fee of 1%.

- The interest is 0.05% of the principal for each day, and a day that has started counts in full. It is
  simple interest, with no interest on interest. The amount is rounded down to a centavo. The rate is
  a constant of the Lending contract and a part of the lending criteria, so the Lender's commitment is
  for this rate.
- The page keeps its numbers. The FIDC redeems after 20 days: 20 days at 0.05% is 1% of 8,800.00, which
  is 88.00, and the FIDC pays 8,888.00.
- The interest runs until the redeem. It does not stop at the maturity date. The Lender that takes the
  CCB after the maturity date gets no interest. It gets the CCB.

**How a private function measures the days.** A private function does not know the time of the block that
includes it. It knows the time of its anchor block, which is in the past, and it can set a last time for
its inclusion. The contract uses the two so that an error is never against the Lender.

- At the pledge the opening date is the time of the anchor block. The block that includes the pledge is
  not before it. So the interest starts a little early. An old anchor costs only the FIDC, which chose
  it.
- At the redeem the FIDC names the number of days that it pays. The contract limits the transaction to
  10 minutes after the anchor block, and it checks that the days that are paid end at or after that
  limit. So the interest covers the time up to the block that includes the redeem. The limit of 10
  minutes is the one that each movement of BRLx already has, so a redeem publishes no new value.
- The FIDC names the days, and not a time, so that the amount of the payment is known before the
  transaction is proved. The FIDC signs that amount in its authorization of the transfer.
- The cost of this to the FIDC is at most one day of interest, because the day that starts within 10 minutes
  counts.

| Rejected | Why |
|---|---|
| The interest up to the anchor block of the redeem. | The FIDC chooses the anchor block, and it can be 24 hours old. The FIDC would pay less than it owes. |
| A public call that reads the time of the block. | It shows that the transaction is a redeem, and it adds a public part to a private transaction. |
| The opening date is the last time of the pledge transaction. | The interest would start late, against the Lender. |
| Interest for each second. | The amount would change with each block, and the FIDC could not sign it before the transaction. |

**The Regulator of the Lending contract.** The contract gets a Regulator at deployment. It is the first
public state of the contract, so the contract now has a constructor.

- Each Loan Note is delivered to the pledger, to the Lender and to the Regulator, with a delivery that
  the contract proves. In the demo the Regulator is the CCB Authority, which also gets the Pledge Note.
- `force_close` lets the Regulator remove a Loan Note. It does not move the CCB.
  `CCB.force_release_pledge` moves the CCB and does not remove the Loan Note. The Regulator uses the two
  together. Each order works, and no state is left that the Regulators cannot repair. One function that
  does both was rejected, because after a `force_release_pledge` it would fail, and the Loan Note would stay
  for all time.
- A CCB that is pledged again after a `force_release_pledge`, with the old Loan Note still there, has two
  Loan Notes. The FIDC chooses the note that a redeem spends. The older note has more interest, so the
  choice cannot be against the Lender.

**What the models say.** The protocol model got a clock, the Loan Note and the two time limits. The rule
`LenderProtected` now says that the interest that the Lender receives covers the real time of the loan,
from the block that included the pledge to the block that includes the redeem. Three errors that were
put into the model on purpose break it: a redeem with no time limit, a redeem that does not check the
days, and an opening date at the last time of the pledge. A witness shows the cost that stays with the
FIDC: it can pay for more days than passed.

**On the page.** The On-chain lane has a third state panel, "Lender Loan Terms" (first named "Lending contract state"). It shows the loan
record in four rows: the loan ("Lender to FIDC"), the principal, the days that the loan is open, and the
amount owed now. The FIDC, the Lender and the CCB Authority see it, and the Debtor and the SCD read
"encrypted". The panel is in the top right corner, above the Stablecoin panel, because the Lending
contract has no room beside it. The page model has no clock. Step 6 runs no action, and the page shows
it as "20 days later": the record goes from 0 days and 8,800.00 owed to 20 days and 8,888.00 owed. A
fourth line in a party box and a line in the box of the Lending contract were rejected, because a party box is
about what that party holds, and the box of the contract has no room for four values.

**In the live demo.** The product has the loan days (20), and the product contract checks that the free
money of the FIDC covers the interest of those days. Step 5 sends no transaction. The FIDC moves the clock
of the local network to the middle of day 20 of the loan, which it counts from the opening date in its
Loan Note. At step 6 the FIDC asks the contract for the days that it must pay, with a margin of 5 minutes
for the anchor block, signs the transfer of the amount owed, and redeems. The Lender and the CCB
Authority find the Loan Note in their own wallets, and `runner/validate-views.mjs` checks this against
the visibility table of the page. A user who waits more than 12 hours at step 6 pays one day more than
the page shows.

**Assumed, and not asked.** The rate (0.05% for each day), the 20 days of the page, the simple interest,
and that the Regulator of the Lending contract is the CCB Authority.

### 26. A fixed fee, and a Lending Authority of its own

**Decision (2026-12-14).** The product owner asked for three things: a simpler price of the loan ("a fixed
amount paid at the end", with no time and no percentage), a Regulator of the Lending contract that is
its own actor and not the CCB Authority, and what it takes to remove the pledge from the CCB contract.
The first two are built. The third is a question, and its answer is at the end of this decision.

**The fee.** The FIDC pays the advance and a fee to get the CCB back. The fee is an amount of money. It
is not a percentage of the advance, and it does not change with time.

- The commitment of the Lender names the fee. The criteria of the commitment are the hash of the CCB
  contract, the money contract, the face value, the share that is advanced, and the fee.
- The FIDC names the fee at the pledge. The Lending contract computes the criteria with that fee. A
  different fee gives different criteria, so the draw finds no commitment and the pledge fails. The
  FIDC cannot choose a lower fee than the Lender committed for.
- The Loan Note records the fee next to the principal. It no longer has an opening date. The pledge
  hash, which the pledger signs and which the lock of the Pledge Note binds, is the hash of the money
  contract, the principal, the fee and the maturity date.
- `redeem` takes no days. It pays the principal and the fee of the Loan Note to the Lender. The amount
  is the same one minute after the pledge and one year after it. The redeem has no time limit of its
  own, and it still works after the maturity date, until the Lender takes the CCB (decision 23).
- The Lender that takes the CCB after the maturity date gets no fee. It gets the CCB.

| Rejected | Why |
|---|---|
| The fee is a constant in the Lending contract. | Each Lender would have the same fee, and a new fee would need a new contract. The fee is a term of the deal, so the party that gives the money sets it. |
| The fee is a share of the advance. | The product owner asked for an amount with no percentage. |
| The pledger names the fee, and nothing binds it. | The FIDC would name zero. |
| The fee is an argument of `redeem`, checked against the pledge hash. | The Loan Note already has the principal. With the fee there too, the caller of `redeem` gives no amount that the contract must check. |

**What was removed.** The interest for each day, the days that the FIDC named at the redeem, the opening
date in the Loan Note, the limit of 10 minutes on a redeem, and the two utility functions that computed
the days and the amount owed. The protocol model lost its clock and the four errors about time that
were put into it on purpose. The product lost its loan days. Step 5 of the live demo no longer moves
the clock of the network.

**The Lending Authority.** It is a seventh actor, with its own account, its own service in the live demo
and its own "Viewable by" button on the page.

- It is the Regulator of the Lending contract. Each Loan Note is delivered to it, and it can remove a
  Loan Note with `force_close`.
- It has no power in the CCB contract or in the money contract. It does not receive the Pledge Note, a
  CCB event, a BRLx note or a BRLx event. It receives no call of the Lending contract, because that
  contract delivers its Loan Note and nothing else.
- So on the page the Lending Authority sees the four rows of the loan record and nothing else. The CCB
  Authority no longer sees the loan record. It still sees that the CCB is pledged, and to which Lender,
  from the Pledge Note.
- To end a loan by force, two authorities act: the CCB Authority moves the CCB with
  `force_release_pledge`, and the Lending Authority removes the record with `force_close`. Each order
  works. Before this decision one actor did both. The protocol model has a new rule for this: only the
  Lending Authority closes a loan without a redeem or a claim. An error that lets the Regulator of the
  CCB contract close a loan breaks it.

**The numbers of the page stay.** The fee is 88.00, the advance is 8,800.00, and the redemption is
8,888.00. The loan record shows the loan, the principal, the fee and the amount owed. It opens at
step 5 and closes at step 7, and step 6 changes nothing in it.

**Assumed, and not asked.** The fee of 88.00. That the commitment of the Lender sets the fee, and not a
constant of the contract. That the Lending Authority sees the loan record only, and no call. That the
Lending Authority is registered on the CCB contract and on the money contract in the live demo, as the
other six actors are, although it holds neither asset.

**Decided in decision 27: the pledge in the CCB contract.** The text below is the record of the question
as it was open. The product owner does not want the CCB contract to know about
the pledge. This is not built. It is possible, and it is a new design of Phase 2, about as large as
the work of decisions 22 and 23.

- What replaces the Pledge Note: an escrow account for each loan, with keys that the FIDC and the Lender
  share. The FIDC moves the CCB to it with the normal private transfer. Only the Lending contract can
  move it out, to the FIDC at a redeem or to the Lender after the maturity date.
- The CCB contract loses `pledge`, `release_pledge`, `force_release_pledge`, the Pledge Note and two
  events. Its Regulator uses the normal forced transfer.
- The CCB contract admits registered holders only. So each escrow account must be registered, with a
  transaction of the CCB Authority for each loan, or the rule of registration must change.
- The Lending contract gets the logic that the CCB contract has now: it derives the address of the
  escrow, checks the secret, gives the keys to the Lender, and binds the terms.
- The wallets of the FIDC and of the Lender must register each escrow account and read with it. This is
  not tested on Aztec v6 with the notes of this CCB contract, so a trial comes first.
- A smaller change keeps the lock in the CCB contract and makes it general: a "hold" with no Lender, no
  terms and no pledge events. The CCB contract then knows that a CCB is held, and not why.

### 27. The CCB contract has a hold, and it does not know about the pledge

**Decision (2026-12-14).** The product owner chose the smaller change of decision 26, and chose the names
`redeem` and `force_redeem`. The CCB contract no longer has a pledge. It has a hold, which says "these
units are held for contract X, and only X can end the hold". This replaces the parts of decision 23
about the Pledge Note.

**What the CCB contract has now.**

| Before | Now |
|---|---|
| `pledge(from, lender, loan, terms_hash, nonce)` | `hold(from, id, amount, terms_hash, counterparty, nonce)` |
| `release_pledge(pledger, lender, to, id, amount, terms_hash)` | `redeem(holder, to, id, amount, terms_hash)` |
| `force_release_pledge(pledger, lender, to, id, amount, lock)` | `force_redeem(holder, to, id, amount, lock)` |
| A Pledge Note with the lender, the token id, the amount, a secret and the lock | A Hold Note with the token id, the amount, a secret and the lock |
| `Pledged` (the lender and the five loan values), to the lender and to the Regulator | `Held` (the holder, the custodian, the token id, the amount and the lock), to the Regulator |
| `PledgeReleased`, to the Regulator | `HoldRedeemed`, to the Regulator |
| Any address can call `pledge`, and is then its own releaser | Only an approved custodian can call `hold` |
| The CCB contract checks that a release goes to the pledger or to the lender | The custodian names the address, and the CCB contract checks only that it is a Registrant |

The lock is as it was: the hash of the caller and of a terms hash that the CCB contract cannot interpret.

**Custodians.** The first idea was to register the Lending contract as a holder, so that it takes custody
in a balance. That does not work. A registration id comes from the nullifier key of the account, and a
balance note is spent with that key. A contract has no wallet that keeps a key, so the key of the Lending
contract would be shared by each FIDC and each Lender. Each of them could then read the collateral of
each loan, each redeem would spend the one freeze note of the Lending contract, and a freeze would stop
all the loans at once.

So the Regulator of the CCB contract approves a custodian by its address (`approve_custodian`). A
custodian needs no key and never has a balance. The approval is a chain of nullifiers, as the freeze of a
contract or of a CCB is: each odd marker approves and each even marker revokes. `hold` proves the last
marker at its anchor block and expires 600 seconds after it, so a revocation is certain to bind every
hold 600 seconds after it is included. A revoked custodian can still redeem the holds that it made. The
code that the freeze markers and the custodian markers share is in `compliance::switch`.

**What moved to the Lending contract.**

- The Lender. The Hold Note does not name it. The Loan Note does, as before.
- The rule "the CCB goes to the pledger or to the Lender". `Lending.redeem` gives the CCB to its caller,
  which must have the open Loan Note. `Lending.claim_collateral` gives it to its caller, which must be
  the Lender that the Loan Note names.
- The `Pledged` event. The Lending contract sends it to the Lender only, so no Authority learns more
  than before.

**What the CCB Authority sees.** Before: the pledge, the Lender and the five loan values. Now: that the
CCB of the FIDC is on hold for the Lending contract, with the token id and the amount. It learns the
Lender only when the Lender takes the CCB. It still knows the five loan values from `MintApproved`.

**The lock names the Lender.** The Pledge Note named the lender, and a release selected the note by it.
The Hold Note does not. A check of the TLA model's author against the Noir code found the gap this left: a
Loan Note that stays after `force_redeem` (risk 22) could end a later hold of the same pledger on the
same CCB, also when that hold secured the advance of a second Lender. The pledger could then redeem with
a payment to the first Lender, and the second Lender kept a Loan Note with no collateral. So the pledge
hash, which the Lending contract gives to `hold` as the terms hash, now includes the Lender. The CCB
contract still cannot interpret it. Two contract tests cover the case.

The cost: The CCB Authority knows each Registrant, and it knows or can guess the other values of the hash. So it can test each Registrant against the lock and find the Lender. The contracts do not tell it the Lender.
Before this decision the CCB contract told it the Lender in an event. A random value in the hash would
prevent the test. The pledger signs the hash before the transaction, so the pledger must choose the
value, and the Loan Note needs a field for it. This is not done.

**The counterparty of a hold.** The wallet of the Lender needs the Hold Note to end the hold, and only
the CCB contract can deliver its own notes. So `hold` takes a `counterparty`, which is sent the note.
`hold` checks that the counterparty is registered, so a pledge to a Lender that cannot receive the CCB
fails at the pledge, as before. The check is inside the proof. The note and the event do not name the
counterparty, so the CCB Authority does not learn it.

| Rejected | Why |
|---|---|
| An escrow account for each loan, with keys that the FIDC and the Lender share. | It takes all the custody code out of the CCB contract. But the CCB Authority must register an escrow for each loan, the two parties must keep one more secret for each loan, and it is not tested on Aztec v6 with the notes of this CCB contract. |
| One Lending contract with keys, registered as a holder. | See Custodians above. |
| A hold that any address can make. | A contract that is not reviewed could then take custody of CCBs and let parties that are not registered trade claims on them. |
| An approval that cannot be revoked. | It is one nullifier and less code. But the Regulator could then stop a custodian only by a freeze of the whole contract. |
| A check in `redeem` that the custodian is still approved. | A revocation would lock the collateral of each open loan until the Regulator ends each hold. |

**Two names to read with care.** `redeem` of the CCB contract ends a hold. It is not the repayment of
the CCB by the Debtor, and on a default the Lender's claim also goes through it. `force_redeem` of the
CCB contract ends a hold by force. `REGULATOR.md` uses "force redeem" for a different thing: the sequence
with which the Regulator claims the repayment for a Frozen holder.

**New risks.** Risks 23 and 24 of `docs/RISKS.md`: an approved custodian decides who receives a CCB that
it holds, and a holder cannot end a hold without the custodian.
