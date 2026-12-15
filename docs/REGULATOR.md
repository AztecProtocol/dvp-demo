### Regulator
The regulator is all powerful. Over a set of aztec smart contracts it has complete admin powers. These include
1) Full visibility of the details of a transaction (parties, values, etc)
2) The ability to freeze token balances of users
3) The ability to forcefully transfer token balances of a user (force transfer)
4) The ability to forcefully redeem a token for another on behalf of a user (force redeem)


### Achieving this in aztec
#### Full visibility
1) Every token contract holds the regulator's public key
2) The circuit forces users who send transactions to encrypt the details of the transaction to the counterparty and to the regulator
3) The regulator can use their key to decrypt the details and store them in an off-chain database

#### Force transfer
1) The user and the regulator share a secret, and either of them can nullify the user's balance notes with it (see Building the note in GOVERNANCE.md). The user proves their half at registration, and the regulator publishes theirs after deployment.
2) The contract encrypts every balance note to the regulator as well as to its owner, so the regulator's wallet holds each user's notes and knows which are spent.
3) The regulator calls `force_transfer(from, to, amount)`. It spends the notes of `from` and credits `to`. It needs nothing from `from`, and works whether or not `from` is frozen. In the CCB contract the call also takes the token id, before the amount.
4) The regulator calls `force_cancel(maker, taker, amount, lock)` in the money contract. It Cancels a Pending Note of any Maker, and the amount returns to the Maker's balance. It works whether or not the Maker is Frozen. A Frozen Maker cannot Cancel for themself.
5) The regulator calls `force_release_repayment(to, amount, lock)` in the money contract. It releases a deposit under any lock to `to`, and needs nothing from the contract the lock names. It emits the same "claimed" nullifier as `release_repayment`, so a deposit is released once, by either function. It also recovers a deposit that no holder can claim: one of the wrong amount, one under a wrong lock, and one for a CCB that was never minted or that its holder burnt directly.

6) The regulator calls `force_redeem(holder, to, id, amount, lock)` in the CCB contract. It ends a hold under any lock and gives the CCB to `to`, and needs nothing from the custodian that the lock names. It works whether or not the holder is Frozen. A CCB on hold is in no balance, so `force_transfer` does not reach it (see PHASE_2.md). The regulator holds each Hold Note, and reads the lock from it. This function is not the force redeem of the section below.
7) The Regulator of the Lending contract calls `force_close(pledger, lender, ccb, token_id)` in the Lending contract. It removes the Loan Note of one loan, and it does not move the CCB. `force_redeem` moves the CCB and does not remove the Loan Note, because the CCB contract knows nothing of the loans of the Lending contract. So a pledge through the Lending contract needs the two calls, in either order. The Lending contract sends its Regulator each Loan Note. In the demo that Regulator is the Lending Authority, which is a different actor from the regulator of the CCB contract and has no power in the CCB contract or in the money contract. So the two regulators act together to end a loan by force.
8) The regulator of the CCB contract decides which contracts can take custody of a CCB. It calls `approve_custodian(custodian)` and `revoke_custodian(custodian)` in the CCB contract. Only an approved custodian can put a CCB on hold. A revocation stops new holds. It does not end the holds that the custodian made, and the custodian can still redeem them. The regulator ends those with `force_redeem`. The regulator receives the Hold Note and a `Held` event for each hold, which name the holder, the custodian, the token id and the amount. They do not say why the CCB is on hold. In the demo the only custodian is the Lending contract, and the contracts do not tell the regulator the Lender or the terms of a loan. The regulator can still find the Lender from the lock (see Notes in PHASE_2.md).

Known limitations:
- One call spends at most 8 notes, and fails when those do not cover the amount. The regulator calls again to take more.
- A force transfer and the user's own spend nullify the same notes, so they race. The regulator should freeze the user first.

#### Force redeem
No function does a force redeem. `force_redeem` of the CCB contract has a similar name and a different purpose: it ends a hold (see power 6 of Force transfer). Force redeem is a sequence of the powers above, for a CCB whose holder is Frozen (here, the FIDC) after the Debtor has deposited the repayment:
1) The regulator calls `force_transfer` in the CCB contract, to move the holder's CCB to the regulator.
2) The regulator Settles the maturity, as any holder does. It burns the CCB and receives the repayment.
3) The regulator calls `transfer_private_to_private` in the money contract, to send the repayment to the holder.

Known limitations:
- The regulator must be a Registrant in both contracts. It receives the CCB and the money, and the contracts check registration on every credit. It registers like any party. It calls `request_registration`, then `register` for itself. It needs no `remember_registration_id`, because its own notes hold the ids.
- The sequence is not atomic. The three steps are three transactions, and the CCB is with the regulator between them.
- The Settle still checks the maturity date, and the Debtor must have deposited the repayment.

#### Freeze (current design: private set)
1) Upon registration, a regulator provides a user with a freeze note ("I am not frozen"), held in a private set.
2) A spend takes one note from the set. The set is not a PrivateMutable, because the Regulator must be able to nullify the note, and a PrivateMutable cannot be left with no note and then be given a new one, as freeze and unfreeze do. The note's nullifier uses no key, and the contract sends each note to the Regulator, so the Regulator can nullify it. On each spend a user must consume/nullify their freeze note and create a new one. A plain read is not enough, because a note stays in the note hash tree after it is nullified. Only nullifying it proves it is still current. The user also encrypts the replacement note to the regulator, so the regulator always knows the latest note.
3) A regulator can freeze a user's wallet by nullifying their latest freeze note without creating a new note.
4) A successful freeze also gives the regulator a private receipt that names the user.
5) The regulator unfreezes a user by consuming that receipt and creating a new freeze note for them. This on-chain note, encrypted to the user, is how the regulator informs them. A second unfreeze finds no receipt and fails, so a user never holds two freeze notes.

Freeze is per contract. A user Frozen in the money contract is not Frozen in the CCB contract. A holder Frozen only in the money contract can still claim a repayment, because the claim checks the holder's freeze only in the CCB burn. So the regulator freezes a user in the two contracts.

A freeze stops only the spends from the user's balance. It does not stop money that left the balance before the freeze. `release` and `release_repayment` have no freeze check, and the caller of `release_repayment` selects the recipient. A user who deposited under a lock that names their own account can thus still pay a different party after the freeze. So the freeze procedure in the money contract has three steps:
1) The regulator freezes the user.
2) The regulator calls `force_cancel` for each Pending Note of which the user is the Maker.
3) The regulator calls `force_release_repayment` for each deposit of the user that must not be released. The regulator knows each one from its `Deposit` event.

Step 3 is a decision for each deposit. A repayment under the lock of the real Settlement contract can only go to the holder of the CCB, so the regulator can leave it.

A commitment (`set_allowance`) is also money that left the balance before the freeze, and `draw_down` checks no freeze of the party that made it. So a Frozen Lender still pays advances, and a Frozen FIDC still pays for CCBs. The regulator receives each allowance note, and returns what is left of a commitment to its maker with `force_cancel_allowance(maker, taker, remaining, lock)`.

The freeze procedure in the CCB contract has two steps:
1) The regulator freezes the user.
2) The regulator calls `force_redeem` for each Hold Note of the user that its custodian must not redeem. The regulator knows each one from its `Held` event. For a hold of the Lending contract, the Regulator of the Lending contract then calls `force_close` for the Loan Note of that pledge, which it knows from the Loan Note that it received. `redeem` has no freeze check on an account, so without this step a pledger that is Frozen in the CCB contract can still redeem, and its lender can still take the CCB after the maturity date.

Known limitation: the regulator's freeze and the user's own spend nullify the same note, so they race. If the user's transaction lands first, the regulator's freeze fails and must be retried against the new note. Each user can also only have one spend in flight per freeze note.

#### Asset and contract freezes
The account freeze above stops one sender in one token contract. Two wider scopes sit beside it, and a movement needs every applicable scope to be active. Reopening one scope leaves the others in force.

| Scope | Stops | Call |
| --- | --- | --- |
| Account | One user's outgoing movements in one token contract. The user can still receive. | `freeze`, `unfreeze` |
| Asset | Every holder's movements of one CCB token id: transfers, a force transfer, and the burn that redeems it at maturity. Other CCBs move and are redeemed. | `freeze_asset`, `unfreeze_asset` (CCB only) |
| Contract | Every movement of value through one token contract: transfers, mint, burn, set-aside, allowances, drawdown, releases, repayment deposits, cancels and the regulator's forced movements. | `freeze_contract`, `unfreeze_contract` |

The money contract has one currency, so its contract freeze is also its asset freeze. `withdraw_approval`, authorisation cancellation, registration and the freeze calls themselves stay available during a contract freeze.

1) Each freeze or unfreeze emits a marker, a nullifier derived from the scope, the token id for an asset, and a sequence number. Odd sequence numbers freeze and even ones reopen. The regulator proves the previous marker exists, so a scope cannot be frozen twice or reopened while active.
2) A movement proves, against its anchor block, that the latest marker of each applicable scope is a reopening or that there is none. It makes no public call, and no freeze state is public storage.
3) A movement sets its expiry to 10 minutes after its anchor block (`MOVEMENT_LIFETIME`, 600 seconds). The protocol does not include an expired transaction.
4) A movement proved before a freeze stays valid, so it can still be included after the freeze until it expires. A freeze of a contract or of an asset is therefore certain to bind every movement 10 minutes after the freeze is included, and not before. A movement proved after the freeze fails in the wallet.

- A holder only reads this state, so holders of the same CCB do not contend with each other or with the regulator.
- A freeze or unfreeze does not invalidate the outstanding proofs of other movements.
- A movement that is not included within 10 minutes of its anchor block expires. The wallet proves again.
- The expiry is a public field of the transaction. It shows that the transaction is 10 minutes from its anchor block, which every movement in these contracts has in common. It carries no party, token id or amount.
- Anyone can compute the markers of a contract freeze and recognise it. Only a party who knows a CCB's token id can recognise that CCB's markers.
- An asset or contract freeze also binds the regulator's forced movements. The regulator reopens the scope to move value.
- The account freeze has no such delay, because it nullifies the note that the user's movement must spend.

#### Freeze (future design: race-free)
Not implemented in this version. It removes the race at the cost of a bounded delay before a freeze takes effect.

1) Upon registration, the user and the regulator share a freeze secret. The user starts at epoch k = 0.
2) To freeze, the regulator emits the nullifier F_k = hash(secret, k, "freeze").
3) To unfreeze, the regulator emits the nullifier U_k = hash(secret, k, "unfreeze"). The user moves to epoch k + 1. The regulator informs the user of their new epoch via an on-chain note encrypted to the user.
4) On each spend the user proves, against the transaction's anchor block, that U_{k-1} exists (if k > 0) and that F_k does not exist. The contract then sets the transaction's expiration to the anchor block's timestamp plus a window D.

Properties:
- The user never writes freeze state, so there is no race and concurrent spends work.
- A user cannot lie about k. A lower epoch has its F present, and a higher epoch lacks its U.
- Freezes and unfreezes are ordinary nullifiers from a private transaction, so observers learn nothing.
- A freeze only binds transactions anchored after it, so a user can still land spends for up to D afterwards. The regulator can force transfer during this window. D is still to be chosen. A shorter D tightens the freeze but makes transactions expire sooner and stand out from the 24 hour default.
- Aztec.nr provides both proofs: `assert_nullifier_existed_by` and `assert_nullifier_did_not_exist_by` in `history/nullifier.nr`.
