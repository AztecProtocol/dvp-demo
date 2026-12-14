### Collateralisation

#### Step 1
1) The FIDC holds a CCB and wants money before the maturity date. It pledges the CCB as collateral and receives an advance, which is less than the face value of the CCB.
2) Later, the FIDC redeems the CCB. It pays the redemption, which is the advance and a fixed fee, and the CCB returns to its balance.
3) If the FIDC does not redeem before the maturity date, the Lender can take the CCB. The Lender then collects the repayment as the holder (see PHASE_3.md).

The demo shows 1 and 2. The contracts have 3, and the tests cover it.

#### Constraint
- The Debtor and the SCD must learn nothing of the pledge: not that it exists, not who the Lender is, and not the redeem.
- The FIDC must be able to redeem in its own transaction, with no action of the Lender. The Lender must be able to take the CCB in its own transaction, with no action of the FIDC.
- A pledge and its advance happen together or not at all. So do a redemption and the return of the CCB.

#### Settlement mechanics (a Pledge Note in the CCB contract, a Loan Note in the Lending contract)
A wallet can spend only its own notes. If the CCB moved to the Lender's balance, the FIDC could not take it back in its own transaction. So the pledged CCB is in no balance. It is one Pledge Note in the CCB contract, under a lock, as a Pending Note is in the money contract.

1) Once, before any loan, the Lender commits liquidity. It calls `set_allowance` in the money contract with the FIDC as the taker, under a lock that names the Lending contract and the lending criteria (see Terms below). The money leaves the Lender's balance. This is the same commitment that the FIDC makes for the SCD in the forward flow (see PHASE_0.md).
2) The FIDC pledges with `pledge` on the Lending contract, and names the fee of the loan (see Terms below). In one transaction the Lending contract:
    - checks that the maturity date has not passed, and limits the transaction to before that date (see Time limits below);
    - has the CCB contract (`pledge`) move the whole CCB from the FIDC's balance to a Pledge Note that names the Lender, under an authwit from the FIDC;
    - has the money contract (`draw_down`) pay the advance to the FIDC out of the Lender's commitment;
    - makes a Loan Note, which records the Lender, the CCB, the advance and the fee.
3) The FIDC redeems with `redeem` on the Lending contract. In one transaction the Lending contract:
    - spends the Loan Note of the FIDC. The redemption is the advance and the fee in the note;
    - has the money contract move the redemption from the FIDC to the Lender (`transfer_private_to_private`), under an authwit from the FIDC;
    - has the CCB contract (`release_pledge`) spend the Pledge Note and credit the CCB to the FIDC.
4) After the maturity date, the Lender can take the CCB with `claim_collateral` on the Lending contract. The Lending contract spends the Loan Note. The CCB contract spends the Pledge Note and credits the CCB to the Lender.
5) The redeem and the claim spend the same Loan Note and the same Pledge Note, so exactly one of them succeeds.

The Lending contract holds no CCB and no money. It coordinates the two token contracts, as the Settlement contract does, and it keeps the record of each loan.

Loan record:
A Loan Note is the record of one loan. It is in the Lending contract, in the notes of the pledger.

| Field | Meaning |
| --- | --- |
| Owner | The pledger |
| `lender` | The Lender's address |
| `ccb`, `token_id` | The CCB contract and the pledged CCB |
| `principal` | The advance that the Lender paid |
| `fee` | The fee that the pledger pays with the advance at the redeem |
| `secret` | A random value. The nullifier of the note comes from it |

The other facts of the loan (the Debtor, the money contract, the face value, the maturity and the salt) are behind `token_id`, and the caller passes them in the terms. `loan_of` reads the open loan of a pledger on one CCB.

The pledge sends the Loan Note to the pledger, to the Lender and to the Regulator of the Lending contract, which is the Lending Authority. Each of them can read the loan, and nobody else can.

The Pledge Note stays in the CCB contract. A contract has no nullifier key, so the Lending contract cannot own a CCB in a balance. The CCB contract must also apply its own rules to a pledged CCB: the registration of the Lender, the freezes and the powers of its Regulator. So the Pledge Note is the lock on the collateral, and the Loan Note is the record of the debt.

Terms:
`PledgeTerms` is what the FIDC passes to `pledge` and `redeem`, and the Lender to `claim_collateral`. The pledger is not in it, because the pledger is whoever calls `pledge`.

| Field | Meaning |
| --- | --- |
| `loan` | A `LoanTerms`: the Debtor's address, the money contract's address, the repayment amount, the maturity and the salt (see Terms in PHASE_1.md) |
| `ccb` | The CCB contract's address |
| `lender` | The Lender's address |

The amounts are not in the terms. The Lending contract computes the advance from `loan.repayment_amount`, which is the face value of the CCB. The fee is an argument of `pledge`:

| Amount | Rule | For a CCB of 11,000.00 |
| --- | --- | --- |
| Advance | 80% of the face value (`ADVANCE_PERCENT`) | 8,800.00 |
| Fee | A fixed amount of money, which the Lender's commitment names | 88.00 in the demo |
| Redemption | The advance and the fee | 8,888.00 |

The fee is not a percentage, and it does not change with time. The FIDC pays the same redemption one minute after the pledge and one year after it.

The Lender sets the fee, and the FIDC cannot lower it. The Lender's commitment is under a lock that holds the lending criteria, and the criteria name the fee. `pledge` computes the criteria with the fee that the FIDC names. A pledge with another fee has other criteria, so it finds no commitment and pays no advance.

Two hashes bind these values:
- The lending criteria are the hash of the CCB contract, the money contract, the face value, the advance rate and the fee. The lock of the Lender's commitment holds them. A pledge of a CCB from another CCB contract, of another face value, or with another fee, finds no commitment.
- The pledge hash is the hash of the money contract, the advance, the fee and the maturity. The lock of the Pledge Note holds it, with the address of the Lending contract. The note itself holds the Lender, the token id and the amount. A release with one changed value finds no Pledge Note.

Notes:
- Only the contract that the lock names can release a Pledge Note. The CCB contract does not trust the Lending contract and knows nothing about it. A pledger can also call `pledge` in the CCB contract directly. The lock then names the pledger's own account, and the pledger can release the CCB to itself or to the lender it named.
- `release_pledge` gives the CCB to the pledger or to the lender that the note names, and to nobody else. `release_repayment` of the money contract lets its caller name any recipient. `release_pledge` does not copy that.
- The Lender does not select the loan. Its commitment pays an advance for each CCB of the face value in the criteria that the FIDC pledges, until the commitment is used. The Lender does not see the Debtor or the maturity date first. This is a limit of the demo (see risk 18 in RISKS.md).
- At the pledge, the CCB contract sends the Lender the Pledge Note and a `Pledged` event with the five values of the loan terms, so the Lender learns the Debtor's address. The Lender needs the terms to collect the repayment if the FIDC does not redeem.
- The Debtor and the SCD receive nothing. They know the loan terms, so a marker computed from the terms would show them the pledge. A Pledge Note has a secret that they do not have.
- The Lending contract has its own Regulator, which is set when the contract is deployed. In the demo it is the Lending Authority, an actor of its own. It is not the Regulator of the CCB contract or of the money contract, and it has no power in those contracts. It receives each Loan Note, and no call of the Lending contract. Each Regulator also sees the calls in its own contract: the Regulator of the CCB contract receives the Pledge Note, `Pledged` and `PledgeReleased`, and the Regulator of the money contract receives the allowance notes and the two transfers.
- The nullifier of a Loan Note comes from the secret in the note, and from no key. So the pledger (in a redeem), the Lender (in a claim) and the Regulator (in a forced close) can each spend it, and exactly one of them does. The Debtor and the SCD do not have the secret, so they cannot compute the nullifier and cannot see the loan end.
- `pledge` fails for a Frozen pledger, for a frozen asset or contract, and for a lender that is not registered. The two releases check the asset freeze and the contract freeze only, as `release` does in the money contract. So a pledger that is Frozen in the CCB contract after its pledge can still redeem.
- A FIDC that is Frozen in the money contract cannot pay the redemption. The Lender then takes the CCB after the maturity date, unless the Regulator acts first (see risk 19 in RISKS.md).
- A pledged CCB is in no balance, so `force_transfer` does not reach it. The Regulator of the CCB contract can release a Pledge Note under any lock to any Registrant, with `force_release_pledge` (see Force transfer in REGULATOR.md). That release leaves the Loan Note. The Regulator of the Lending contract removes it with `force_close`, which does not move the CCB. The two calls are independent, and the two Regulators make them in either order.
- The FIDC pays the fee of each of the two transactions through a fee payment contract that does not show its address, as it does for the claim at maturity (see Notes in PHASE_3.md).

#### Time limits
- A pledge is possible only before the maturity date. The time of the anchor block is in the past, so it cannot prove "before". The Lending contract therefore sets the expiry of the transaction to one second before the maturity date (`context.set_expiration_timestamp`), and no block at or after that date can include it.
- The Lender can take the CCB only at or after the maturity date. The check uses the time of the anchor block, as the maturity check of the Settlement contract does (see Maturity check in PHASE_3.md). The claim can have to wait for the next block, but it is never early.
- The redeem has no last date. It works until the Lender takes the CCB. A redeem that is late because of the network is therefore not lost. A redeem after the maturity date pays the same fee.
- The Lending contract reads no time at a redeem, because the redemption does not depend on time.
- While the CCB is pledged, nobody can claim the Debtor's repayment, because the claim burns the CCB from a balance. The repayment waits in the money contract.

#### Changes needed
1) The CCB contract has a Pledge Note with `pledge` and `release_pledge`. The Regulator has a forced release (`force_release_pledge`). Nothing that the CCB contract had before changes.
2) A new Lending contract has `pledge`, `redeem` and `claim_collateral`, a Loan Note for each open loan, and `force_close` for its Regulator.
3) The money contract does not change. The advance uses `set_allowance` and `draw_down` of the forward flow.

#### Not covered
- A choice of the loan by the Lender, and a price of the loan that grows with time (interest). The fee is one amount for each commitment.
- A repayment in parts. A redeem pays the whole advance and the fee.
- A pledge of a part of a CCB. `pledge` moves all the units of the CCB.
- A sale of the pledged CCB by the Lender before the maturity date, and a margin call.
