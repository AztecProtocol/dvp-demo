# Vendored from aztec-standards

- Repository: https://github.com/AztecProtocol/aztec-standards
- Commit: `ed402d82fd81339d8b2442c2f14ec6213316ed5d` (`ed402d8`, "chore: upgrade Aztec dependencies to v6.0.0 (#62)")
- Aztec version: v6.0.0 (aztec-nr tag `v6.0.0`)
- Licence: MIT, see `LICENSE` (copied from the upstream repository root)

| Directory | Package | Contract | Upstream path | Upstream contract |
| --- | --- | --- | --- | --- |
| `stablecoin` | `stablecoin` | `Stablecoin` | `src/token_contract` | `Token` |
| `ccb` | `ccb` | `CCB` | `src/multitoken_contract` | `MultiToken` |

`compliance`, `settlement`, `lending`, `demo_product` and `tests` are not vendored. They are written for this
project.

## Differences from upstream

Only the two `main.nr` files come from upstream.

Not vendored: each package's `src/test.nr` and `src/test/` (the upstream tests and the two test authorization
contracts), `arc403_interface`, `generic_proxy`, and each package's `README.md`.

Replaced: upstream's balance notes. `CCB` no longer has `src/types.nr` and `src/types/`, and `Stablecoin` no longer
depends on the framework's `uint_note` and `balance_set`. Both contracts hold balances in the `BalanceNote` and
`BalanceSet` of `compliance/src/balance.nr`, which started from upstream's `types/balance.nr`. The Regulator can
nullify a `BalanceNote`, which force transfer needs. `Stablecoin` uses token id 0.

The escrow-kit fork of these contracts adds Pending Notes (`set_aside`, `release`, `cancel`). `Stablecoin` has them
now, with the changes listed below. `CCB` has no Pending Notes. The generic two-party `settle` of escrow-kit and the
`standard` field of its `Leg` are not ported, and its `kind` is `token_id` here.

### Removed from both `main.nr`

Everything that moves a balance without checking a freeze note:

- Public balances: `public_balances`, `transfer_public_to_public`, `transfer_public_to_private`,
  `transfer_private_to_public`, `mint_to_public`, `burn_public`, `balance_of_public`, and their internal helpers.
- Commitments (partial notes): `initialize_transfer_commitment`, `transfer_private_to_commitment`,
  `transfer_public_to_commitment`, `mint_to_commitment`, and in `Stablecoin` also
  `transfer_private_to_public_with_commitment`.
- The ARC-403 hook: `auth_contract`, `get_auth_contract`, `_call_auth_private`, `_call_auth_public`. The checks it
  would make are now in the body of each function.
- `Stablecoin` only: `constructor_with_initial_supply`, which minted to a public balance.
- `CCB` only: the minter. `CCB` has no `minter` storage, no `get_minter` and no `mint_to_private`, and its
  `constructor_with_minter` is now `constructor(name, symbol, regulator)`. A CCB comes into being only through
  `approve_mint` and `mint_approved`.

`Stablecoin` keeps no public `total_supply`, unlike upstream. A mint or a burn makes no public call and publishes no amount. The Regulator is sent every mint and burn, and computes the supply from them.

Also removed from both `main.nr`: the section banners, every `//` comment, and the doc comments on the storage struct
and on functions that are not part of the contract's interface (`#[internal]`, `#[only_self]` and
`#[contract_library_method]`). The doc comments on external functions and on the events stay.

### Changed in `Stablecoin`

- `PRIVATE_ADDRESS_MAGIC_VALUE` is removed with the public `Transfer` event of a mint and a burn, which was its only use.
- `_mint_to_private` and `_burn_private` are folded into `mint_to_private` and `burn_private`.

### Added to both `main.nr`

- Storage: `freeze_status`. The Regulator's address (replacing `auth_contract`, set by the constructor) and keys
  are at fixed slots that `compliance/src/regulation.nr` defines, outside the storage struct.
- `publish_regulator_keys`, which the Regulator calls once after deployment.
- `request_registration`, which an account calls to prove its registration id.
- A `RegistrationNote` for the Regulator per Registrant, which `register` creates. It records the Registrant's
  registration id, at a fixed slot that `compliance/src/registration.nr` defines, outside the storage struct.
- `register(registrant, registration_id)`, `freeze(registrant)` and `unfreeze(registrant)`, which
  only the Regulator can call. Their bodies are in `compliance/src/regulation.nr`.
- `force_transfer(from, to, amount)`, with the token id before the amount in `CCB`, which only
  the Regulator can call.
- A custom sync handler, `compliance::shared_secret::sync_remembering_account`, set on the `#[aztec]` attribute.
- `get_regulator`, and the utility functions `get_registration_id`, `remember_registration_id` and `is_frozen`.
- `transfer_private_to_private` and, in `Stablecoin`, `mint_to_private` keep upstream's
  arguments. They load the registration id of `to` from the wallet that runs the call, and fail unless `to` is
  registered. The Regulator's wallet has the id in a `RegistrationNote`. Any other wallet must have saved it with
  `remember_registration_id`.
- `transfer_private_to_private` and `burn_private` fail unless `from` holds a freeze note, and replace it.
- Every balance note is delivered to the Regulator as well as to its owner.
- The balance helpers (`_decrease_private_balance`, `_increase_private_balance`, `_subtract_balance`) and
  `recurse_subtract_balance_internal` carry the Regulator's address, which a new note needs. `BalanceSet::sub`
  creates the change note itself, so `_subtract_balance` and `recurse_subtract_balance_internal` return nothing.
- `transfer_private_to_private`, `mint_to_private` (`Stablecoin`), `burn_private` and `force_transfer` send the
  Regulator a private event with the parties and the amount: `Transfer` in `Stablecoin`, `TransferSingle` in `CCB`.
  Both events and their fields are now `pub`, so that the tests can build them.

### Added to `Stablecoin` only

The escrow-kit Pending Notes, and a deposit for the bearer of a CCB (see `docs/PHASE_1.md` and `docs/PHASE_3.md`).

- Storage: `pending_notes`. Its note and its lock are in `pending_note.nr`. The deposit marker and the "claimed"
  nullifier are in `deposit.nr`.
- `set_aside(taker, amount, lock)`, `release(maker, taker, amount, terms_hash)`, `cancel(taker, amount, lock)`.
  The contract the lock names calls `release`, which has no freeze check and sends the Regulator a
  `Transfer` event. The Maker calls `cancel`, which needs the Maker not Frozen.
- `force_cancel(maker, taker, amount, lock)`, which only the Regulator can call. It returns the amount to `maker`
  whether or not `maker` is Frozen.
- `make_repayment(amount, lock)` and `release_repayment(to, amount, terms_hash)`. A deposit is a nullifier that
  depends only on the lock and the amount. `release_repayment` proves it was mined in an earlier block and emits a
  "claimed" nullifier, so a deposit is released once. The depositor cannot take a deposit back.
- `force_release_repayment(to, amount, lock)`, which only the Regulator can call. It releases a deposit under any
  lock, and emits the same "claimed" nullifier.
- The utility functions `pending_amount`, `is_deposited` and `lock_for`.
- The private events `Deposit` and `DepositReleased`, sent to the Regulator. `release` also sends `Transfer`.

### Added to `CCB` only

The Debtor's approval of a mint (see `docs/PHASE_1.md`).

- `approve_mint(money, repayment_amount, maturity, salt, recipient, settlement, deal_hash)`, which the Debtor calls. It emits an
  approval marker and sends `MintApproved` to the recipient and to the Regulator.
- `mint_approved(loan, recipient, deal_hash)`, which the Settlement contract calls. It proves the marker, emits the token id's
  "minted" nullifier and mints `loan.repayment_amount` units.
- `withdraw_approval(money, repayment_amount, maturity, salt)`, which the Debtor calls. It emits the "minted" nullifier, so
  the mint fails afterwards. It sends `ApprovalWithdrawn` to the Regulator.
- `LoanTerms` and the token id, the approval marker and the "minted" nullifier, in `loan_terms.nr`. The utility
  function `token_id_of`.
- The private events `MintApproved` and `ApprovalWithdrawn`.

A hold on a CCB, which a lending contract uses to take a CCB as collateral (see decision 27 of
`dvp-flows-overview/DECISIONS.md`). `CCB` has no code about lending. Nothing that was in `CCB` before is changed.

- Storage: `holds`. Its note and its lock are in `hold_note.nr`. A Hold Note holds the token id, the amount and the
  lock. Its nullifier uses no key, as the Pending Note of `Stablecoin` does.
- `approve_custodian(custodian)` and `revoke_custodian(custodian)`, which only the Regulator can call, and the
  utility function `is_custodian`. A custodian is an address that can put tokens on hold. It needs no key and no
  registration, so a contract can be one. The approval is a chain of nullifiers, in `compliance/src/custody.nr`.
- `hold(from, id, amount, terms_hash, counterparty, nonce)`, which moves units from the balance of `from` to a Hold
  Note. The caller is the custodian, and the Regulator must have approved it. The lock is computed from the caller
  and `terms_hash`. It needs `from` not Frozen and `counterparty` registered, and it moves under an authwit when
  the caller is not `from`. It sends the Hold Note to `from`, to `counterparty` and to the Regulator, and a `Held`
  event to the Regulator.
- `redeem(holder, to, id, amount, terms_hash)`, which the custodian that the lock names calls. The custodian names
  `to`, which must be registered. It has no freeze check on an account, as `release` of `Stablecoin` has none. It
  sends `HoldRedeemed` to the Regulator.
- `force_redeem(holder, to, id, amount, lock)`, which only the Regulator can call. `force_transfer` does not reach
  units on hold, because they are in no balance.
- The utility functions `held_amount` and `hold_lock_for`.
- The private events `Held` and `HoldRedeemed`.

### Added to `compliance`

- `switch.nr`: a switch that is kept as a chain of nullifiers, which a private function can prove at its anchor
  block. The freeze of a contract or of an asset (`freeze_policy.nr`) and the approval of a custodian
  (`custody.nr`) both use it.

### Changed in the freeze note

`freeze_status` is a private set, not a `PrivateMutable`. A spend takes one note from it and creates the next. The
note's nullifier uses no key, and the contract sends each note to the Regulator, so the Regulator can nullify a note
it did not create. A `PrivateMutable` cannot be left with no note and then be given a new one, which is what freeze
and unfreeze do.

## Comparing against upstream

With a checkout of the commit above at `$UPSTREAM`, run from this directory:

```bash
diff -r $UPSTREAM/src/token_contract/src stablecoin/src
diff -r $UPSTREAM/src/multitoken_contract/src ccb/src
```

The output is the two `main.nr` files, the missing tests and the missing `types`.
