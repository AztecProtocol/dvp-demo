pub mod deposit;
pub mod pending_note;

use aztec::macros::{aztec, AztecConfig};

#[aztec(AztecConfig::new().custom_sync_state(compliance::shared_secret::sync_remembering_account))]
pub contract Stablecoin {
    use aztec::{
        authwit::auth::compute_authwit_nullifier,
        macros::{
            events::event,
            functions::{authorize_once, external, initializer, internal, only_self, view},
            storage::storage,
        },
        messages::delivery::MessageDelivery,
        oracle::nullifiers::check_nullifier_exists,
        protocol::{address::AztecAddress, traits::FromField},
        state_vars::{Owned, PublicImmutable, StateVariable},
    };
    use compliance::{
        balance::BalanceSet,
        freeze::{FreezeStatus, FrozenAccounts},
        freeze_policy,
        nullifiers::assert_settled,
        registration,
        regulation::{self, RegulatorKeys},
    };
    use compressed_string::FieldCompressedString;
    use crate::{
        deposit::{compute_claimed_nullifier, compute_deposit_marker},
        pending_note::{compute_lock, PendingNotes},
    };

    global INITIAL_TRANSFER_CALL_MAX_NOTES: u32 = 2;
    global RECURSIVE_TRANSFER_CALL_MAX_NOTES: u32 = 8;
    // Arbitrary
    global FORCE_TRANSFER_MAX_NOTES: u32 = 8;
    global TOKEN_ID: Field = 0;

    /// @notice A movement of tokens. Sent privately to the Regulator on every transfer, mint and burn, with the zero
    ///         address standing for "nobody" in a mint or a burn. Also emitted publicly, with the amount only, when
    ///         the total supply changes.
    #[event]
    pub struct Transfer {
        pub from: AztecAddress,
        pub to: AztecAddress,
        pub amount: u128,
    }

    /// @notice An amount that a depositor took out of their balance and put under a lock. Sent privately to the
    ///         Regulator.
    #[event]
    pub struct Deposit {
        pub from: AztecAddress,
        pub amount: u128,
        pub lock: Field,
    }

    /// @notice A deposit that was released to `to`. Sent privately to the Regulator.
    #[event]
    pub struct DepositReleased {
        pub to: AztecAddress,
        pub amount: u128,
        pub lock: Field,
    }

    #[storage]
    struct Storage<Context> {
        name: PublicImmutable<FieldCompressedString, Context>,
        symbol: PublicImmutable<FieldCompressedString, Context>,
        decimals: PublicImmutable<u8, Context>,
        private_balances: Owned<BalanceSet<Context>, Context>,
        minter: PublicImmutable<AztecAddress, Context>,
        freeze_status: Owned<FreezeStatus<Context>, Context>,
        pending_notes: Owned<PendingNotes<Context>, Context>,
        allowances: Owned<PendingNotes<Context>, Context>,
        frozen_accounts: FrozenAccounts<Context>,
    }

    /// @notice Initializes the token with a minter
    /// @param name The name of the token
    /// @param symbol The symbol of the token
    /// @param decimals The number of decimals of the token
    /// @param minter The address of the minter
    /// @param regulator The address of the Regulator
    #[external("public")]
    #[initializer]
    fn constructor_with_minter(
        name: str<31>,
        symbol: str<31>,
        decimals: u8,
        minter: AztecAddress,
        regulator: AztecAddress,
    ) {
        self.storage.name.initialize(FieldCompressedString::from_string(name));
        self.storage.symbol.initialize(FieldCompressedString::from_string(symbol));
        self.storage.decimals.initialize(decimals);
        regulation::address(self.context).initialize(regulator);

        self.storage.minter.initialize(minter);
    }

    /// @notice Publishes the public key of the Regulator's nullifier key for this contract. Only the Regulator can
    ///         call this, and only once.
    /// @dev The key depends on this contract's address, so it cannot be given at deployment. Every other private
    ///      function fails until the block after this one, because the contract nullifies notes with a secret
    ///      derived from this key.
    #[external("private")]
    fn publish_regulator_keys() {
        let keys = regulation::derive_keys(self.context);
        self.enqueue_self.set_regulator_keys_internal(keys);
    }

    #[external("public")]
    #[only_self]
    fn set_regulator_keys_internal(keys: RegulatorKeys) {
        regulation::keys(self.context).initialize(keys);
    }

    /// @notice Asks to be registered. The caller is the account that wants to register.
    /// @dev Proves the caller's registration id, which only the caller's wallet can do, so that the Regulator can
    ///      register nobody under an id that is not theirs. The Regulator then calls `register`.
    #[external("private")]
    fn request_registration() {
        registration::request_registration(self.context, self.msg_sender());
    }

    /// @notice Registers an account, which can then hold and transfer tokens. Only the Regulator can call this.
    /// @dev The account first calls `request_registration`, and sends the Regulator its address and its registration
    ///      id (see `get_registration_id`) off-chain. Fails unless it has requested registration under that id.
    ///      Creates the account's Registration marker and its first freeze note, and sends the freeze note to the
    ///      account and to the Regulator. Also creates a note for the Regulator that records the registration id.
    ///      Fails for an account that is already registered.
    /// @param registrant The account to register
    /// @param registration_id The registration id of `registrant`
    #[external("private")]
    fn register(registrant: AztecAddress, registration_id: Field) {
        regulation::register(self.storage.freeze_status.at(registrant), registration_id);
    }

    /// @notice Freezes a Registrant, who can then neither transfer nor burn. Only the Regulator can call this.
    /// @dev Nullifies the Registrant's freeze note. It races with the Registrant's own spends, which replace that
    ///      note. When a spend lands first this fails and the Regulator must send it again (see REGULATOR.md).
    /// @param registrant The Registrant to freeze
    #[external("private")]
    fn freeze(registrant: AztecAddress) {
        regulation::freeze(self.storage.freeze_status.at(registrant), self.storage.frozen_accounts);
    }

    /// @notice Unfreezes a Registrant. Only the Regulator can call this.
    /// @dev Consumes the regulator's receipt for this freeze before restoring the Registrant's spend permission.
    /// @param registrant The Registrant to unfreeze
    #[external("private")]
    fn unfreeze(registrant: AztecAddress) {
        regulation::unfreeze(self.storage.freeze_status.at(registrant), self.storage.frozen_accounts);
    }

    #[external("private")]
    fn freeze_contract() {
        freeze_policy::transition(self.context, Option::none(), true);
    }

    #[external("private")]
    fn unfreeze_contract() {
        freeze_policy::transition(self.context, Option::none(), false);
    }

    #[external("utility")]
    unconstrained fn is_contract_frozen() -> bool {
        freeze_policy::is_frozen(Option::none())
    }

    #[internal("private")]
    fn _check_freeze_policy() {
        freeze_policy::assert_active_and_limit_lifetime(self.context, Option::none());
    }

    /// @notice Transfer tokens from private balance to another private balance
    /// @dev Spends notes, emits a new note with any remaining change, and sends a note to the recipient.
    ///      Fails unless `from` is registered and not Frozen and `to` is registered, and unless this wallet knows
    ///      the registration id of `to` (see `remember_registration_id`). Sends the Regulator the
    ///      parties and the amount.
    /// @param from The address of the sender
    /// @param to The address of the recipient
    /// @param amount The amount of tokens to transfer
    /// @param _nonce The nonce used for authwitness
    #[authorize_once("from", "_nonce")]
    #[external("private")]
    fn transfer_private_to_private(
        from: AztecAddress,
        to: AztecAddress,
        amount: u128,
        _nonce: Field,
    ) {
        self.internal._check_freeze_policy();
        let regulator = regulation::keys(self.context).read().address;
        self.storage.freeze_status.at(from).spend_and_renew(regulator);

        self.internal._decrease_private_balance(from, amount, regulator);

        self.internal._increase_private_balance(to, amount, regulator);

        self.internal._report_to_regulator(from, to, amount, regulator);
    }

    /// @notice Moves tokens from any Registrant's private balance to another's. Only the Regulator can call this.
    /// @dev Needs nothing from `from`, and works whether or not `from` is Frozen. It leaves their freeze note alone.
    ///      Fails unless `to` is registered. One call spends at most 8 of the notes of `from`, largest first, and
    ///      fails when those do not cover `amount`. To take more, call again.
    ///      It races with the spends of `from`, which nullify the same notes, so freeze `from` first.
    /// @param from The Registrant to take the tokens from
    /// @param to The address of the recipient
    /// @param amount The amount of tokens to transfer
    #[external("private")]
    fn force_transfer(from: AztecAddress, to: AztecAddress, amount: u128) {
        self.internal._check_freeze_policy();
        let regulator = regulation::assert_caller_is_regulator(self.context);

        let missing = self.storage.private_balances.at(from).sub(
            TOKEN_ID,
            amount,
            FORCE_TRANSFER_MAX_NOTES,
            regulator,
        );
        assert(missing == 0, "Balance too low");

        self.internal._increase_private_balance(to, amount, regulator);

        self.internal._report_to_regulator(from, to, amount, regulator);
    }

    /// @notice Sets `amount` aside for `taker` as a Pending Note. It leaves the caller's private balance and is not
    ///         yet the Taker's.
    /// @dev The caller is the Maker. Fails unless the Maker is registered and not Frozen, and unless `taker` is
    ///      registered. This wallet must know the registration id of `taker` (see `remember_registration_id`).
    ///      Spends notes, returns any change to the Maker and creates a Pending Note. Sends the Pending Note to the
    ///      Maker, the Taker and the Regulator.
    /// @param taker The only possible recipient of the amount
    /// @param amount The amount of tokens to set aside
    /// @param lock Who may release the Pending Note and under which Terms, as a hash this contract cannot interpret
    #[external("private")]
    fn set_aside(taker: AztecAddress, amount: u128, lock: Field) {
        self.internal._check_freeze_policy();
        let maker = self.msg_sender();
        let regulator = regulation::keys(self.context).read().address;
        self.storage.freeze_status.at(maker).spend_and_renew(regulator);
        let _ = registration::assert_registered(self.context, regulator, taker);

        self.internal._decrease_private_balance(maker, amount, regulator);

        let pending_note = self.storage.pending_notes.at(maker).add(taker, amount, lock);
        pending_note.deliver(MessageDelivery::onchain_constrained());
        pending_note.deliver_to(taker, MessageDelivery::onchain_constrained());
        pending_note.deliver_to(regulator, MessageDelivery::onchain_constrained());
    }

    /// Commit liquidity once. Allowance notes use their own storage slot so a
    /// pending-note release cannot consume one.
    #[external("private")]
    fn set_allowance(taker: AztecAddress, amount: u128, lock: Field) {
        self.internal._check_freeze_policy();
        assert(amount > 0, "Empty allowance");
        let maker = self.msg_sender();
        let regulator = regulation::keys(self.context).read().address;
        self.storage.freeze_status.at(maker).spend_and_renew(regulator);
        let _ = registration::assert_registered(self.context, regulator, taker);
        self.internal._decrease_private_balance(maker, amount, regulator);
        self.internal._write_allowance(maker, taker, amount, lock, regulator);
    }

    #[internal("private")]
    fn _write_allowance(maker: AztecAddress, taker: AztecAddress, amount: u128, lock: Field, regulator: AztecAddress) {
        let note = self.storage.allowances.at(maker).add(taker, amount, lock);
        note.deliver(MessageDelivery::onchain_constrained());
        note.deliver_to(taker, MessageDelivery::onchain_constrained());
        note.deliver_to(regulator, MessageDelivery::onchain_constrained());
    }

    #[external("private")]
    fn draw_down(maker: AztecAddress, taker: AztecAddress, remaining: u128, price: u128, criteria: Field) {
        self.internal._check_freeze_policy();
        assert(price > 0 & price <= remaining, "Insufficient allowance");
        let lock = compute_lock(self.msg_sender(), criteria);
        let regulator = regulation::keys(self.context).read().address;
        self.storage.allowances.at(maker).spend(taker, remaining, lock);
        if remaining > price {
            self.internal._write_allowance(maker, taker, remaining - price, lock, regulator);
        }
        self.internal._increase_private_balance(taker, price, regulator);
        self.internal._report_to_regulator(maker, taker, price, regulator);
    }

    #[external("utility")]
    unconstrained fn allowance_left(maker: AztecAddress, taker: AztecAddress, lock: Field) -> u128 {
        self.storage.allowances.at(maker).amount_under_lock(taker, lock)
    }

    #[external("private")]
    fn cancel_allowance(taker: AztecAddress, remaining: u128, lock: Field) {
        self.internal._check_freeze_policy();
        let maker = self.msg_sender();
        let regulator = regulation::keys(self.context).read().address;
        self.storage.freeze_status.at(maker).spend_and_renew(regulator);
        self.storage.allowances.at(maker).spend(taker, remaining, lock);
        self.internal._increase_private_balance(maker, remaining, regulator);
    }

    #[external("private")]
    fn force_cancel_allowance(maker: AztecAddress, taker: AztecAddress, remaining: u128, lock: Field) {
        self.internal._check_freeze_policy();
        let regulator = regulation::assert_caller_is_regulator(self.context);
        self.storage.allowances.at(maker).spend(taker, remaining, lock);
        self.internal._increase_private_balance(maker, remaining, regulator);
    }

    /// @notice Releases a Pending Note to its Taker. The amount `maker` set aside joins the private balance of
    ///         `taker`.
    /// @dev Succeeds only when the caller and `terms_hash` together give the lock the Maker set aside under. A
    ///      different caller, or the right caller with different Terms, finds no Pending Note. There is no other
    ///      check on the caller, and no account freeze check. Fails unless `taker` is registered. Sends the Regulator the
    ///      parties and the amount.
    /// @param maker The address that set the amount aside
    /// @param taker The address the amount was set aside for
    /// @param amount The amount that was set aside
    /// @param terms_hash The hash of the Taker's Leg of the Terms, as the caller presents it
    #[external("private")]
    fn release(maker: AztecAddress, taker: AztecAddress, amount: u128, terms_hash: Field) {
        self.internal._check_freeze_policy();
        let regulator = regulation::keys(self.context).read().address;
        let lock = compute_lock(self.msg_sender(), terms_hash);

        self.storage.pending_notes.at(maker).spend(taker, amount, lock);

        self.internal._increase_private_balance(taker, amount, regulator);

        self.internal._report_to_regulator(maker, taker, amount, regulator);
    }

    /// @notice Takes `amount` out of the caller's private balance and holds it under `lock`, with no note and no
    ///         named recipient.
    /// @dev The caller is the depositor. Fails unless the depositor is registered and not Frozen. Pushes a marker
    ///      that depends only on `lock` and `amount`, so a second deposit of the same amount under the same lock
    ///      fails. Sends the Regulator the depositor, the amount and the lock. The total supply does not change.
    /// @param amount The amount of tokens to deposit
    /// @param lock Who may release the deposit and under which Terms, as made by `lock_for`
    #[external("private")]
    fn make_repayment(amount: u128, lock: Field) {
        self.internal._check_freeze_policy();
        let from = self.msg_sender();
        let regulator = regulation::keys(self.context).read().address;
        self.storage.freeze_status.at(from).spend_and_renew(regulator);

        self.internal._decrease_private_balance(from, amount, regulator);

        self.context.push_nullifier_unsafe(compute_deposit_marker(lock, amount));

        self.emit(Deposit { from, amount, lock }).deliver_to(
            regulator,
            MessageDelivery::onchain_constrained(),
        );
    }

    /// @notice Releases a deposit to `to`. The amount joins the private balance of `to`.
    /// @dev Succeeds only when the caller and `terms_hash` together give the lock the deposit was made under, and
    ///      only when the deposit was made in an earlier block. A different caller, amount or `terms_hash` finds no
    ///      deposit. A deposit is released once. There is no account freeze check, so the Regulator stops a release with
    ///      `force_release_repayment`. Fails unless `to` is registered. Sends the Regulator the recipient, the
    ///      amount and the lock.
    /// @param to The address that receives the amount
    /// @param amount The amount that was deposited
    /// @param terms_hash The hash of the Terms, as the caller presents it
    #[external("private")]
    fn release_repayment(to: AztecAddress, amount: u128, terms_hash: Field) {
        self.internal._check_freeze_policy();
        let regulator = regulation::keys(self.context).read().address;
        let lock = compute_lock(self.msg_sender(), terms_hash);
        let marker = compute_deposit_marker(lock, amount);

        assert_settled(self.context, marker);
        self.context.push_nullifier_unsafe(compute_claimed_nullifier(marker));

        self.internal._increase_private_balance(to, amount, regulator);

        self.emit(DepositReleased { to, amount, lock }).deliver_to(
            regulator,
            MessageDelivery::onchain_constrained(),
        );
    }

    /// @notice Cancels a Pending Note. The amount the caller set aside for `taker` returns to the caller's private
    ///         balance.
    /// @dev The caller is the Maker. Fails unless the Maker is registered and not Frozen. A Pending Note is looked
    ///      for only among the caller's own, so nobody else can Cancel it. `lock` only says which Pending Note is
    ///      meant. Fails when there is no such Pending Note, which includes one that was already released or
    ///      Cancelled.
    /// @param taker The address the amount was set aside for
    /// @param amount The amount that was set aside
    /// @param lock The lock the amount was set aside under
    #[external("private")]
    fn cancel(taker: AztecAddress, amount: u128, lock: Field) {
        self.internal._check_freeze_policy();
        let maker = self.msg_sender();
        let regulator = regulation::keys(self.context).read().address;
        self.storage.freeze_status.at(maker).spend_and_renew(regulator);

        self.storage.pending_notes.at(maker).spend(taker, amount, lock);

        self.internal._increase_private_balance(maker, amount, regulator);
    }

    /// @notice Cancels a Pending Note of any Maker. Only the Regulator can call this.
    /// @dev Works whether or not `maker` is Frozen. The amount returns to the private balance of `maker`. Fails
    ///      when there is no such Pending Note.
    /// @param maker The address that set the amount aside
    /// @param taker The address the amount was set aside for
    /// @param amount The amount that was set aside
    /// @param lock The lock the amount was set aside under
    #[external("private")]
    fn force_cancel(maker: AztecAddress, taker: AztecAddress, amount: u128, lock: Field) {
        self.internal._check_freeze_policy();
        let regulator = regulation::assert_caller_is_regulator(self.context);

        self.storage.pending_notes.at(maker).spend(taker, amount, lock);

        self.internal._increase_private_balance(maker, amount, regulator);
    }

    /// @notice Releases a repayment under any lock to `to`. Only the Regulator can call this.
    /// @dev Needs nothing from the contract the lock names, and takes the lock itself, not the Terms. Succeeds
    ///      only when the repayment was made in an earlier block. Emits the same "claimed" nullifier as
    ///      `release_repayment`, so a repayment is released once, by either function. Fails unless `to` is
    ///      registered, and works whether or not `to` is Frozen. Sends the Regulator the recipient, the amount and
    ///      the lock.
    /// @param to The address that receives the amount
    /// @param amount The amount that was deposited
    /// @param lock The lock the amount was deposited under
    #[external("private")]
    fn force_release_repayment(to: AztecAddress, amount: u128, lock: Field) {
        self.internal._check_freeze_policy();
        let regulator = regulation::assert_caller_is_regulator(self.context);
        let marker = compute_deposit_marker(lock, amount);

        assert_settled(self.context, marker);
        self.context.push_nullifier_unsafe(compute_claimed_nullifier(marker));

        self.internal._increase_private_balance(to, amount, regulator);

        self.emit(DepositReleased { to, amount, lock }).deliver_to(
            regulator,
            MessageDelivery::onchain_constrained(),
        );
    }

    #[external("private")]
    #[only_self]
    fn recurse_subtract_balance_internal(
        account: AztecAddress,
        amount: u128,
        regulator: AztecAddress,
    ) {
        self.internal._subtract_balance(
            account,
            amount,
            RECURSIVE_TRANSFER_CALL_MAX_NOTES,
            regulator,
        );
    }

    /// @notice Returns the name of the token
    /// @return The name of the token
    #[external("public")]
    #[view]
    fn name() -> FieldCompressedString {
        self.storage.name.read()
    }

    /// @notice Returns the symbol of the token
    /// @return The symbol of the token
    #[external("public")]
    #[view]
    fn symbol() -> FieldCompressedString {
        self.storage.symbol.read()
    }

    /// @notice Returns the decimals of the token
    /// @return The decimals of the token
    #[external("public")]
    #[view]
    fn decimals() -> u8 {
        self.storage.decimals.read()
    }

    /// @notice Returns the Regulator's address
    /// @return The Regulator's address
    #[external("public")]
    #[view]
    fn get_regulator() -> AztecAddress {
        regulation::address(self.context).read()
    }

    /// @notice Returns the authorized minter address
    /// @return The minter address (zero address means minting is disabled)
    #[external("public")]
    #[view]
    fn get_minter() -> AztecAddress {
        self.storage.minter.read()
    }

    /// @notice Returns the private balance of an account
    /// @param owner The address to query
    /// @return The private balance of the address
    #[external("utility")]
    unconstrained fn balance_of_private(owner: AztecAddress) -> u128 {
        self.storage.private_balances.at(owner).balance_of(TOKEN_ID)
    }

    /// @notice Returns the amount `maker` has set aside for `taker` that has been neither released nor Cancelled
    /// @param maker The address that set the amount aside
    /// @param taker The address the amount was set aside for
    /// @return The sum of the Maker's Pending Notes for the Taker
    #[external("utility")]
    unconstrained fn pending_amount(maker: AztecAddress, taker: AztecAddress) -> u128 {
        self.storage.pending_notes.at(maker).amount_for(taker)
    }

    /// @notice Returns whether `amount` is deposited under `lock`, as far as this wallet can tell
    /// @dev True from the block that mined the deposit, and still true after the release.
    /// @param lock The lock the amount was deposited under
    /// @param amount The amount that was deposited
    /// @return Whether the deposit exists
    #[external("utility")]
    unconstrained fn is_deposited(lock: Field, amount: u128) -> bool {
        check_nullifier_exists(compute_deposit_marker(lock, amount))
    }

    /// @notice Returns the lock to set an amount aside under, so that only `releaser` can release it, and only with
    ///         `terms_hash`
    /// @dev The same rule `release` applies to its caller.
    /// @param releaser The address that will call `release`
    /// @param terms_hash The hash of the Taker's Leg of the Terms, as `releaser` will present it
    /// @return The lock to pass to `set_aside`
    #[external("utility")]
    unconstrained fn lock_for(releaser: AztecAddress, terms_hash: Field) -> Field {
        compute_lock(releaser, terms_hash)
    }

    /// @notice Returns the registration id that an account's wallet derives, for a wallet that holds its keys
    /// @dev The account sends it to the Regulator to be registered, and then to whoever sends them tokens, who
    ///      save it with `remember_registration_id`.
    /// @param registrant The address to query
    /// @return The registration id of the address
    #[external("utility")]
    unconstrained fn get_registration_id(registrant: AztecAddress) -> Field {
        registration::get_registration_id(registrant)
    }

    /// @notice Saves an account's registration id in this wallet, which needs it to send that account tokens
    /// @dev The account gives the sender its registration id with its address. A wrong id makes the transfer fail.
    ///      The Regulator's wallet does not need this. It reads the id from the note that `register` created.
    /// @param account The account the registration id belongs to
    /// @param registration_id The registration id of `account`
    #[external("utility")]
    unconstrained fn remember_registration_id(account: AztecAddress, registration_id: Field) {
        registration::remember_registration_id(account, registration_id);
    }

    /// @notice Returns whether this wallet holds no freeze note for an account
    /// @dev True for a Frozen Registrant, for an account that never registered, and for an account whose freeze
    ///      notes this wallet was never sent. Only the Registrant's and the Regulator's wallets receive all of them.
    /// @param registrant The address to query
    /// @return Whether the address is Frozen as far as this wallet can tell
    #[external("utility")]
    unconstrained fn is_frozen(registrant: AztecAddress) -> bool {
        self.storage.freeze_status.at(registrant).is_frozen()
    }

    /// @notice Mints tokens to a private balance
    /// @dev Mints tokens to a private balance. Makes no public call: the contract keeps no public total supply.
    ///      Fails unless `to` is registered. Sends the Regulator the recipient and the amount.
    /// @param to The address of the recipient
    /// @param amount The amount of tokens to mint
    #[external("private")]
    fn mint_to_private(to: AztecAddress, amount: u128) {
        self.internal._check_freeze_policy();
        _validate_minter(self.msg_sender(), self.storage.minter.read());
        let regulator = regulation::keys(self.context).read().address;

        self.internal._increase_private_balance(to, amount, regulator);

        self.internal._report_to_regulator(AztecAddress::zero(), to, amount, regulator);
    }

    /// @notice Burns tokens from a private balance
    /// @dev Burns tokens from a private balance. Makes no public call: the contract keeps no public total supply.
    ///      Fails unless `from` is registered and not Frozen. Sends the Regulator the sender and the amount.
    /// @param from The address of the sender
    /// @param amount The amount of tokens to burn
    /// @param _nonce The nonce used for authwitness
    #[authorize_once("from", "_nonce")]
    #[external("private")]
    fn burn_private(from: AztecAddress, amount: u128, _nonce: Field) {
        self.internal._check_freeze_policy();
        let regulator = regulation::keys(self.context).read().address;
        self.storage.freeze_status.at(from).spend_and_renew(regulator);

        self.internal._decrease_private_balance(from, amount, regulator);
        self.internal._report_to_regulator(from, AztecAddress::zero(), amount, regulator);
    }

    /// @notice Cancels a private authentication witness the caller previously granted
    /// @dev Emits the authwit nullifier for `(msg_sender, inner_hash)`, so an authwit that has been
    ///      granted but not yet consumed can no longer be used. Matches the upstream Token contract.
    /// @param inner_hash The inner hash of the authwit to cancel
    #[external("private")]
    fn cancel_authwit(inner_hash: Field) {
        let on_behalf_of = self.msg_sender();
        let nullifier = compute_authwit_nullifier(on_behalf_of, inner_hash);
        self.context.push_nullifier_unsafe(nullifier);
    }

    #[contract_library_method]
    fn _validate_minter(sender: AztecAddress, minter: AztecAddress) {
        assert(minter.eq(sender), "caller is not minter");
    }

    #[internal("private")]
    fn _report_to_regulator(
        from: AztecAddress,
        to: AztecAddress,
        amount: u128,
        regulator: AztecAddress,
    ) {
        self.emit(Transfer { from, to, amount }).deliver_to(
            regulator,
            MessageDelivery::onchain_constrained(),
        );
    }

    #[internal("private")]
    fn _decrease_private_balance(account: AztecAddress, amount: u128, regulator: AztecAddress) {
        self.internal._subtract_balance(account, amount, INITIAL_TRANSFER_CALL_MAX_NOTES, regulator);
    }

    #[internal("private")]
    fn _increase_private_balance(to: AztecAddress, amount: u128, regulator: AztecAddress) {
        self.storage.private_balances.at(to).add(TOKEN_ID, amount, regulator);
    }

    #[internal("private")]
    fn _subtract_balance(
        account: AztecAddress,
        amount: u128,
        max_notes: u32,
        regulator: AztecAddress,
    ) {
        let missing =
            self.storage.private_balances.at(account).sub(TOKEN_ID, amount, max_notes, regulator);
        if missing != 0 {
            assert(missing < amount, "Balance too low");

            self.call_self.recurse_subtract_balance_internal(account, missing, regulator);
        }
    }

}
