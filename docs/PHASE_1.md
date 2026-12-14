### Credit origination and transfer

#### Step 1 (atomic)
1) The Debtor signs the loan proposal received from the SCD. This triggers the mint of the CCB to the SCD.
2) The FIDC sends the purchase price, P, to the SCD. P is not negotiated. A fixed formula sets it (see Price below).
3) The SCD disburses the loan, L, to the Debtor.
4) The SCD transfers the CCB to the FIDC.

The sale to an FIDC is optional in general, but this version always includes it.

#### Price
P is the repayment amount discounted back from maturity at a fixed rate:

P = F / (1 + i)^(du / 252)

- F is the face value of the CCB, which is the repayment amount fixed at origination.
- i is the discount rate, fixed at 9% a year.
- du is the number of Brazilian working days from origination to maturity. 252 is the number of working days in a year.
- P is rounded down to the smallest unit of money.

For example, F = 1,000 and du = 126 (half a year) give P = 1,000 / 1.09^0.5 = 957.82.

In this version the SCD computes P off-chain and puts it in the drawdown notice, and the FIDC recomputes it from the loan's terms before setting P aside. No contract checks the formula. The FIDC's lock and the Settle bind the amount P, not how it was arrived at. Counting working days needs the Brazilian holiday calendar, which also stays off-chain.

#### Settlement mechanics (three-way Non-custodial Escrow)
This uses the non-custodial flow of escrow-kit (`escrow-kit/non-cust-escrow`), extended to a third party. The Settlement contract never holds anything.

##### Roles
- The Debtor approves the mint of the new CCB on-chain. This is the Debtor's signature on the loan proposal. Any Registrant can be a Debtor.
- The FIDC is the Maker. Their Leg is the purchase price P, set aside as a Pending Note.
- The SCD is the Taker. Their Legs are the loan L to the Debtor and the CCB to the FIDC.

##### Who knows whom
- The Debtor must never learn who the FIDC is, here or later (see PHASE_3.md). The Debtor deals only with the SCD.
- The SCD knows both. Only the SCD sees the full Terms.
- At maturity, the Debtor can find the holder's claim transaction, and its fee payer is public (see Notes in PHASE_3.md).

##### Steps
1) The parties fix the deals off-chain (Phase 0). With the Debtor, the SCD agrees the CCB (repayment amount, maturity) for L. With the FIDC, the forward flow agreement and the price formula already fix P for the CCB, and the SCD notifies the FIDC of the drawdown.
2) The Debtor approves the mint by calling `approve_mint` on the CCB contract. Nothing is minted yet. The contract:
    - checks the Debtor is registered and not Frozen, as for a transfer;
    - computes the token id of the CCB (see below) with the caller as the Debtor;
    - emits an approval marker, a nullifier derived from the token id, the SCD as recipient, the Settlement contract, and the hash of the Debtor's deal ("L to the Debtor, in this money contract");
    - sends the loan terms, encrypted, to the SCD and to the Regulator.
3) The FIDC sets aside P as a Pending Note for the SCD (`set_aside` on the money contract), on receiving the drawdown notice.
4) The SCD Settles with `settle_origination` on the Settlement. In one transaction the Settlement contract:
    - calls the mint (`mint_approved`) on the CCB contract, which recomputes the approval marker, proves it exists, emits a nullifier for the token id so it cannot be minted twice, and mints the CCB to the SCD;
    - releases the FIDC's Pending Note (`release`), so P goes to the SCD;
    - transfers L from the SCD to the Debtor;
    - transfers the CCB from the SCD to the FIDC.

Steps 2 and 3 can happen in either order. Both must be mined before the SCD Settles.

##### The token id of a CCB
- The CCB contract is a multi-token contract, so each CCB has a token id. The token id is a hash of the Debtor's address, the money contract's address, the repayment amount, the maturity and a salt. The CCB contract computes it, and no caller passes it in.
- The Debtor's address comes from the caller of `approve_mint`, so nobody can approve a CCB in another party's name, and no registry of Debtors is needed.
- The token id binds the money contract, so a CCB says which money it is repaid in. The loan amount is paid in the same money contract.
- Each loan has its own token id, through its salt. One CCB contract serves every Debtor and every loan.
- One unit of CCB repays one unit of money. The mint always creates exactly as many units as the repayment amount, counted in the smallest unit of money, so nobody chooses the number of units or passes it in. A CCB repaying 1,000.00 is 100,000 units when money has two decimals. This also lets a CCB be split into any amounts with no rounding.
- A token id alone reveals nothing about the loan. The SCD gives the FIDC the five values behind it (the `LoanTerms`, see Terms below) in the drawdown notice, and the FIDC recomputes the hash to check the Debtor, the money contract, the repayment amount and the maturity before paying.

##### Terms
Two structures describe the deal. `LoanTerms` is in the CCB contract and `OriginationTerms` is in the Settlement.

`LoanTerms` holds the five values behind a token id. It is also used in a pledge (see PHASE_2.md) and at maturity (see PHASE_3.md).

| Field | Meaning |
| --- | --- |
| `debtor` | The Debtor's address |
| `money` | The money contract's address. The loan amount, the price and the repayment are all paid in it |
| `repayment_amount` | What the CCB repays in total: F in the price formula, R in Phase 3 |
| `maturity` | The maturity date, as a timestamp in seconds (`u64`) |
| `salt` | A random value that makes each loan's token id unique |

`OriginationTerms` is what the SCD passes to the Settle. Only the SCD sees all of it. The SCD is not in it, because the Taker is whoever calls the Settle.

| Field | Meaning |
| --- | --- |
| `loan` | A `LoanTerms` |
| `ccb` | The CCB contract's address |
| `loan_amount` | L, paid to the Debtor |
| `fidc` | The FIDC's address |
| `price` | P, paid by the FIDC |

There is no field for the number of CCB units, which is always `loan.repayment_amount`.

The SCD passes the `ccb` address in the Terms and the `money` address in `loan`. The Settlement contract does not know which contracts are the real ones, so the SCD's client must check both addresses before it Settles.

Nothing hashes the Terms as a whole. The Settlement contract derives the Debtor's deal hash and the FIDC's deal hash from them, so changing any value makes the mint or the release fail.

##### Cancelling before Settle
- The FIDC can Cancel (`cancel`), and P returns to the FIDC's balance.
- A Frozen FIDC cannot Cancel, because `cancel` needs a freeze note. Only the Regulator can return the money, with `force_cancel` (see Force transfer in REGULATOR.md).
- The Debtor can withdraw the approval (`withdraw_approval`) by emitting the token id's "minted" nullifier, after which the mint fails. No CCB exists before the Settle, so there is nothing to return or burn.
- A Frozen Debtor cannot withdraw the approval, because `withdraw_approval` needs a freeze note. The Regulator cannot withdraw it for the Debtor, and the SCD can still Settle.

##### What protects each party
- The approval marker protects the Debtor. It binds the Settlement contract and the hash of the Debtor's deal. The CCB contract mints only when that Settlement contract calls, and the Settlement contract presents that hash only when it also pays L to the Debtor in the same transaction.
- The lock of the FIDC's Pending Note protects the FIDC. It binds the Settlement contract and the Leg the FIDC receives, which is the CCB (contract, token id, amount) to the FIDC, as in the two-party Escrow.
- The FIDC's lock does not bind P. The amount of the Pending Note does, because the release must name the same amount. So an FIDC must not leave two Pending Notes of different amounts for the SCD under one lock, because the SCD can choose which one to Settle.
- The FIDC's lock binds the address of the CCB contract, and no contract checks that this is the real one. An FIDC that names a wrong CCB contract in its lock pays P for a token of that contract. So the FIDC's client must check the address of the CCB contract before it sets P aside, as the SCD's client does before it Settles.
- The approval marker binds L through the hash of the Debtor's deal, so two approvals of one loan with two loan amounts are two markers, and the SCD can choose which one to Settle with. A Debtor must not approve one loan two times. If the terms change, the Debtor must withdraw the first approval. A withdrawal stops the token id for all time, so the new approval needs a new salt.
- Neither the marker nor the lock says anything about the other party, so the Debtor's approval does not reveal the FIDC.

##### Why the SCD is the Taker
- The FIDC's Pending Note names the SCD as recipient, so the SCD's wallet holds it and can spend it in the Settle.
- The only authorisations the Settle needs are the SCD's own, for the two transfers out of its balance. No party's authorisation has to be checked inside another party's wallet.
- The SCD can pay L out of the P it receives in the same transaction.

### Changes needed to escrow-kit's non-custodial flow
This is what the contracts do now.
1) The Terms are `OriginationTerms` (see Terms above), holding the Debtor's deal (the loan terms and L) and the FIDC's deal (P and the CCB).
2) `settle_origination` calls the mint, releases one Pending Note, and makes two transfers, in that order.
3) The CCB contract has `approve_mint`, a mint (`mint_approved`) that requires the approval marker, and `withdraw_approval` for the Debtor.
4) The new functions apply the checks of GOVERNANCE.md and REGULATOR.md, each as follows:
    - `set_aside` checks that the Maker is registered and not Frozen and that the Taker is registered. It sends the Pending Note to the Regulator.
    - `release` has no freeze check. It checks that the Taker is registered, and sends the Regulator a `Transfer` event.
    - `cancel` checks that the Maker is registered and not Frozen. It sends the Regulator no event, only the Maker's new balance note.
    - `force_cancel` has no freeze check, by design, because only the Regulator calls it. It sends no event, only the Maker's new balance note.
    - `approve_mint` checks that the Debtor is registered and not Frozen. `mint_approved` checks that the recipient is registered, and sends the Regulator a `TransferSingle` event.
5) escrow-kit calls the token id `kind` (a field of its `Leg` type, and in its tests). In our copy `kind` is `token_id`.
6) The generic two-party `settle` of escrow-kit and the `standard` field of its `Leg` were not ported. The Settlement contract has one Settle for each flow.

### Alternatives considered for the Debtor's approval
- Issuing the CCB into a Pending Note for the SCD. It needs a CCB Pending Note and a Cancel that burns it.
- An off-chain signature checked by the CCB contract at Settle. It saves the Debtor's transaction, but needs a signing key at Registration and a new signed message format, and cannot check that the Debtor is not Frozen.

### Stretch goals
- Settle checks that no party is Frozen. In this version the CCB contract checks the Debtor when they approve and the money contract checks the FIDC when they set aside, because only a party can consume their own freeze note. A party frozen between that step and the Settle is still Settled. Neither freeze design in REGULATOR.md gives the Taker a way to prove another party is not frozen, since both rest on something only that party and the Regulator hold. The mechanism is an open problem.
- Forward flow, drawing P down from the liquidity commitment. This one is built. The money contract has `set_allowance` and `draw_down`, and the Settlement contract has `settle_forward`. The arrangement between the SCD and the FIDC is a forward flow (see PHASE_0.md). The FIDC commits liquidity once, and each origination draws down on what is left of it. In this version the SCD and the FIDC track the commitment and what is left of it off-chain, and the FIDC still sets P aside for each loan. The stretch goal puts the liquidity commitment on-chain as an allowance in the money contract, and lets it broker the deal, so that the SCD deals with the commitment and never with the FIDC. (Function names are proposals.)
    - Once, in Phase 0, the FIDC calls `set_allowance` on the money contract. It sets the whole commitment C aside for the SCD under a lock that binds the Settlement contract and the forward flow criteria: which loans qualify, the price formula, and any limit per loan. The lock cannot name a CCB, since the CCBs are not known yet.
    - The criteria must name the CCB contract, so that the hash of the criteria binds its address. The SCD passes the address of the CCB contract to the Settle. If the criteria do not bind it, the SCD can pass a contract of its own, draw P from the commitment, and give the FIDC a token of that contract. Today the FIDC's lock binds this address for each loan (see What protects each party).
    - The criteria themselves stay off-chain, in the forward flow agreement. The commitment holds only their hash, inside the lock, so the SCD already knows them and no contract stores them.
    - Per loan, the FIDC takes no step, and there is no drawdown notice. The SCD reads what is left of the commitment with `allowance_left`. This is a read in the SCD's own wallet, not a transaction.
    - In the Settle, the Settlement contract calls `draw_down` on the money contract in place of `release`. The Settlement contract checks that the loan meets the criteria and recomputes P from the price formula. P leaves the commitment for the SCD and the rest stays set aside. (A Pending Note today is released in full or not at all, so this is a new sort of release.)
    - One draw-down at a time. The commitment is a single note, and each draw-down spends it and creates a new one for what is left. Two Settles against the same commitment in the same block collide, and one fails and is retried. We accept this.
    - The money contract trusts the Settlement contract named in the lock to apply the criteria, as it trusts it for a lock today.
    - Checking the price formula in a contract needs either a fixed-point power function, or discount factors computed in advance and supplied as inputs, with du supplied or derived from a calendar the contract can trust.
    - The FIDC no longer sees each loan beforehand. It learns of a loan when the CCB arrives. The transfer of the CCB at the Settle sends it the five values behind the token id, encrypted.
    - The order of the Settle becomes: mint the CCB to the SCD, draw P down from the commitment, transfer L to the Debtor, transfer the CCB to the FIDC.
    - See `diagrams/dvp-flows-forward-flow.png`.
- The maturity check at repayment is done (see PHASE_3.md). It fixed the format of one value here: `maturity` in the token id is a timestamp in seconds (`u64`). Part holders, the stretch goal in PHASE_2.md, need no change at origination, because one unit of CCB already repays one unit of money.
