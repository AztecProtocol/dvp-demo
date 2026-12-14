### Repayment at maturity

#### Step 1
1) The Debtor triggers a repayment of its CCB. The repayment amount is fixed at origination and is paid in full (no partial repayments).
2) The money contract holds the funds until the eventual CCB holder comes forward to claim them.
3) The holder claims by supplying the CCB and burning it.

#### Constraint
The Debtor cannot know who holds the CCB. The Debtor never learns the FIDC's identity, and the CCB may have changed hands again since. So the Debtor cannot set the repayment aside for a named recipient, and cannot send the holder a message.

#### Settlement mechanics (repayment held by the money contract)
Neither escrow-kit flow fits as built. A Pending Note names one recipient, who must receive the note to spend it. A Custodial Escrow names every party in its Terms and sends each one its key. Both need the Debtor to know the holder.

So this phase is custodial, with the money contract as the holder. The repayment leaves the Debtor's balance, the money contract holds it for the bearer of the CCB, and credits it to whoever burns the CCB. No separate settlement instance holds a balance, so nothing new has to be registered with the Regulator.

1) The Debtor deposits the repayment R with the money contract (`make_repayment`) under a lock, with no recipient named. R leaves the Debtor's balance. The money contract records the deposit as a marker that anyone who knows the lock can find. The marker is a nullifier derived from the lock and R, so observers learn nothing from it.
2) The lock binds the Settlement contract and the CCB being repaid (contract, token id, amount). The holder already knows all of these, so they can compute the lock and find the marker (`is_deposited`) without hearing from the Debtor.
3) The holder Settles with `settle_maturity` on the Settlement. In one transaction the Settlement contract:
    - checks that the maturity date has passed (see Maturity check below);
    - burns the holder's CCB;
    - has the money contract (`release_repayment`) check the marker exists, emit a "claimed" nullifier derived from the marker, and credit the repayment to the holder.
4) The "claimed" nullifier stops a second release. A deposit pays out R once and never again, and the money contract enforces this itself. Burning the whole CCB proves the claimant is the holder.
5) In this version one holder hands in the whole CCB and receives all of R, and the Settlement contract checks the maturity date (see Maturity check below). A CCB that has been split between holders cannot be claimed until one of them holds all of its units again.

Terms:
`MaturityTerms` is what the holder passes to the Settle. The holder is not in it, because the Taker is whoever calls the Settle.

| Field | Meaning |
| --- | --- |
| `loan` | A `LoanTerms`: the Debtor's address, the money contract's address, the repayment amount, the maturity and the salt (see Terms in PHASE_1.md) |
| `ccb` | The CCB contract's address |
| `ccb_amount` | How many units of the CCB the holder hands in. One unit repays one unit of money (see The token id of a CCB in PHASE_1.md). In this version it is all of them, so it equals `loan.repayment_amount` |

The Settlement contract recomputes the token id from `loan`, so the repayment R is the `repayment_amount` the CCB was created with, and the holder cannot change it.

Notes:
- The Debtor cannot Cancel the repayment. Once deposited it can only go to holders of the CCB.
- Nothing in the claim is sent to the Debtor, but the Debtor can find the claim. The Debtor knows the lock and the amount, so the Debtor can compute the "claimed" nullifier, find the claim transaction, and learn its time.
- The fee payer of a transaction is public. So the holder must pay the fee of the claim through a fee payment contract that does not show the holder's address. Otherwise the Debtor reads the holder's address from the claim transaction.
- The Settlement contract here holds nothing and only coordinates the burn and the credit.
- The money contract does not trust the Settlement contract, and knows nothing about it or the CCB. Only the contract the lock names can release a deposit, and only once, as with a Pending Note's lock. If a depositor names some other contract in the lock, only that contract can release such a deposit, and holders never see that deposit as a repayment, because they look for the marker under the real Settlement contract's lock.
- The holders trust the Settlement contract to release only to whoever burns the whole CCB.
- The lock does not bind the money contract, but the token id does. The Settlement contract releases the deposit only from `loan.money`, so a holder cannot claim from any other money contract, and a deposit in any other money contract is not a repayment.
- The Regulator can release a deposit under any lock to any Registrant, at any time, with `force_release_repayment` (see Force transfer in REGULATOR.md). Force redeem is the other power over a deposit, at or after maturity (see Force redeem in REGULATOR.md).
- The holder cannot claim a deposit of the wrong amount, or under a wrong lock, because the holder looks for the marker under the real lock and amount. The depositor cannot take it back either. Only the Regulator can recover it, with `force_release_repayment`.
- Anyone who knows the lock and the amount can make the deposit, because the lock names no depositor. The deposit then exists, and the Debtor's own deposit fails, because the marker is already there. The money still goes to the holder.
- A holder can burn its CCB without the Settlement contract, because `burn_private` in the CCB contract needs only the holder's authorisation. The holder then receives no repayment, and no holder can claim the Debtor's deposit for that CCB. A holder's client must not offer a direct burn. Only the Regulator can recover such a deposit, with `force_release_repayment`.
- The CCB burn stops a second claim through the Settlement. The money contract's "claimed" nullifier is a second defence, for a release by any other path.
- The deposit checks that the Debtor is registered and not Frozen. The release checks only that the recipient is registered. The CCB burn in the same Settle checks the holder's freeze. Both steps send the Regulator an event (see GOVERNANCE.md and REGULATOR.md).

#### Maturity check
The Settlement contract's Settle fails before the maturity date.
- The maturity is held in the token id as a timestamp in seconds (`u64`).
- The Settlement contract compares it with the timestamp of the block the transaction is anchored to (`context.get_anchor_block_header().timestamp()`). That block is in the past, so the check can make a claim wait for the next block but never lets one through early.

The Settlement contract checks only the holder's claim. The Debtor can deposit early, and the money waits. Blocking an early deposit would mean routing the deposit through the Settlement contract, since the money contract cannot see the maturity inside the lock.

#### Changes needed
1) The money contract has a deposit for the bearer (`make_repayment`) and a matching release (`release_repayment`), which can be called once per deposit. The Regulator has a forced release (`force_release_repayment`).
2) The Settlement contract has a Settle (`settle_maturity`) that checks the maturity date, burns the holder's CCB and releases the repayment to them.

#### Stretch goals
- Part holders (fractionalisation). A holder of part of a CCB burns that part and is paid the same number of units of money, since one unit of CCB repays one unit of money. There is no division, so no rounding, and the token id does not change. It needs:
    - the Settlement contract's Settle to accept fewer units than the whole CCB, and to pay the holder one for one;
    - the money contract's release to take two amounts, the total R to find the Debtor's marker and the share to credit;
    - a replacement for the "claimed" nullifier, which allows only one release per deposit.

  The last is the open problem. The mint fixes the number of units as the repayment amount, and each unit is burnt when it is paid, so the payouts cannot add up to more than R. But then the burn is the only thing that prevents over-claiming, and the money contract cannot see it. The money contract, the Settlement contract and the CCB contract become tightly coupled.
    - The money contract would be only as safe as the Settlement contract that calls its release, and the Settlement contract only as safe as the CCB contract's mint (one mint per token id, for exactly the repayment amount).
    - The depositor chooses the Settlement contract that the lock names, so a deposit under a lock naming any other contract could be released without a burn, and more than once.
    - Fixing the trusted Settlement contract in the money contract is not the answer, because it couples the two more tightly still.
    - To explore: a way for the money contract to bound the shares released against a deposit itself, without a public counter and without a note that some party has to own.
- Notify holders of the repayment. In Phase 1 the Debtor embeds a secret in the CCB, and at repayment the Debtor emits an encrypted event that the holders of the CCB can find and read with that secret.
    - Today a holder learns of the repayment only by recomputing the marker and looking for it.
    - The Debtor still must not learn who the holders are, so the Debtor cannot address the event to them. The secret has to pass to each new holder with the CCB.
    - To explore: where the secret lives (in the loan terms behind the token id, or in the CCB note), how it reaches a new holder on transfer, and that former holders keep it.

Not covered by any of these: a late or missing repayment (nothing on-chain can make the Debtor deposit), and a partial repayment by the Debtor.
