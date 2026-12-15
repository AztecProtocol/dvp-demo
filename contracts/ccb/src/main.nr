pub mod hold_note;
pub mod loan_terms;

use aztec::macros::{aztec, AztecConfig};

#[aztec(AztecConfig::new().custom_sync_state(compliance::shared_secret::sync_remembering_account))]
pub contract CCB {
    use aztec::{
        authwit::auth::compute_authwit_nullifier,
        macros::{
            events::event,
            functions::{authorize_once, external, initializer, internal, only_self, view},
            storage::storage,
        },
        messages::delivery::MessageDelivery,
        protocol::address::AztecAddress,
        state_vars::{Owned, PublicImmutable, StateVariable},
    };
    use compliance::{
        balance::BalanceSet,
        custody,
        freeze::{FreezeStatus, FrozenAccounts},
        freeze_policy,
        nullifiers,
        registration,
        regulation::{self, RegulatorKeys},
    };
    use compressed_string::FieldCompressedString;
    use crate::hold_note::{compute_hold_lock, HoldNotes};
    use crate::loan_terms::{compute_approval_marker, compute_minted_nullifier, LoanTerms};

    global INITIAL_TRANSFER_CALL_MAX_NOTES: u32 = 2;
    global RECURSIVE_TRANSFER_CALL_MAX_NOTES: u32 = 8;
    // Arbitrary
    global FORCE_TRANSFER_MAX_NOTES: u32 = 8;

    /// @notice A movement of tokens of one token id. Sent privately to the Regulator on every transfer, mint and
    ///         burn, with the zero address standing for "nobody" in a mint or a burn. Never emitted publicly, as an
    ///         id-bearing public event would leak the token id.
    #[event]
    pub struct TransferSingle {
        pub from: AztecAddress,
        pub to: AztecAddress,
        pub id: Field,
        pub amount: u128,
    }

    /// @notice A Debtor's approval of the mint of a CCB. Sent privately to the recipient and to the Regulator. It
    ///         carries the five values behind the token id, so that the recipient can give them to a buyer.
    #[event]
    pub struct MintApproved {
        pub debtor: AztecAddress,
        pub money: AztecAddress,
        pub repayment_amount: u128,
        pub maturity: u64,
        pub salt: Field,
        pub recipient: AztecAddress,
        pub settlement: AztecAddress,
    }

    /// @notice A Debtor's withdrawal of the approval of a mint. Sent privately to the Regulator.
    #[event]
    pub struct ApprovalWithdrawn {
        pub debtor: AztecAddress,
        pub token_id: Field,
    }

    /// @notice A hold on units of one token id, with the custodian that made it. Sent privately to the Regulator.
    ///         It does not say why the units are held. The custodian keeps the terms.
    #[event]
    pub struct Held {
        pub holder: AztecAddress,
        pub custodian: AztecAddress,
        pub id: Field,
        pub amount: u128,
        pub lock: Field,
    }

    /// @notice The end of a hold, with the address that received the units. Sent privately to the Regulator.
    #[event]
    pub struct HoldRedeemed {
        pub holder: AztecAddress,
        pub to: AztecAddress,
        pub id: Field,
        pub amount: u128,
        pub lock: Field,
    }

    #[storage]
    struct Storage<Context> {
        name: PublicImmutable<FieldCompressedString, Context>,
        symbol: PublicImmutable<FieldCompressedString, Context>,
        private_balances: Owned<BalanceSet<Context>, Context>,
        freeze_status: Owned<FreezeStatus<Context>, Context>,
        frozen_accounts: FrozenAccounts<Context>,
        holds: Owned<HoldNotes<Context>, Context>,
    }

    /// @notice Initializes the multi-token. It has no minter: each CCB is minted once, after its Debtor approves.
    /// @param name The name of the token
    /// @param symbol The symbol of the token
    /// @param regulator The address of the Regulator
    #[external("public")]
    #[initializer]
    fn constructor(name: FieldCompressedString, symbol: FieldCompressedString, regulator: AztecAddress) {
        self.storage.name.initialize(name);
        self.storage.symbol.initialize(symbol);
        regulation::address(self.context).initialize(regulator);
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

    #[external("private")]
    fn freeze_asset(id: Field) {
        freeze_policy::transition(self.context, Option::some(id), true);
    }

    #[external("private")]
    fn unfreeze_asset(id: Field) {
        freeze_policy::transition(self.context, Option::some(id), false);
    }

    #[external("utility")]
    unconstrained fn is_asset_frozen(id: Field) -> bool {
        freeze_policy::is_frozen(Option::some(id))
    }

    #[internal("private")]
    fn _check_freeze_policy(asset: Option<Field>) {
        freeze_policy::assert_active_and_limit_lifetime(self.context, asset);
    }

    /// @notice Transfer tokens from a private balance to another private balance
    /// @dev Spends notes, emits a new note with any remaining change, and sends a note to the recipient.
    ///      Makes no public call. The transaction expires `MOVEMENT_LIFETIME` after its anchor block.
    ///      Fails unless `from` is registered and not Frozen and `to` is registered, and unless this wallet knows
    ///      the registration id of `to` (see `remember_registration_id`). Sends the Regulator the
    ///      parties, the token id and the amount.
    /// @param from The address of the sender
    /// @param to The address of the recipient
    /// @param id The token id to transfer
    /// @param amount The amount of tokens to transfer
    /// @param _nonce The nonce used for authwitness
    #[authorize_once("from", "_nonce")]
    #[external("private")]
    fn transfer_private_to_private(
        from: AztecAddress,
        to: AztecAddress,
        id: Field,
        amount: u128,
        _nonce: Field,
    ) {
        self.internal._check_freeze_policy(Option::some(id));
        let regulator = regulation::keys(self.context).read().address;
        self.storage.freeze_status.at(from).spend_and_renew(regulator);

        self.internal._decrease_private_balance(from, id, amount, regulator);

        self.internal._increase_private_balance(to, id, amount, regulator);

        self.internal._report_to_regulator(from, to, id, amount, regulator);
    }

    /// @notice Moves tokens from any Registrant's private balance to another's. Only the Regulator can call this.
    /// @dev Needs nothing from `from`, and works whether or not `from` is Frozen. It leaves their freeze note alone.
    ///      Fails unless `to` is registered. One call spends at most 8 of the notes of `from`, largest first, and
    ///      fails when those do not cover `amount`. To take more, call again.
    ///      It races with the spends of `from`, which nullify the same notes, so freeze `from` first.
    /// @param from The Registrant to take the tokens from
    /// @param to The address of the recipient
    /// @param id The token id to transfer
    /// @param amount The amount of tokens to transfer
    #[external("private")]
    fn force_transfer(from: AztecAddress, to: AztecAddress, id: Field, amount: u128) {
        self.internal._check_freeze_policy(Option::some(id));
        let regulator = regulation::assert_caller_is_regulator(self.context);

        let missing = self.storage.private_balances.at(from).sub(
            id,
            amount,
            FORCE_TRANSFER_MAX_NOTES,
            regulator,
        );
        assert(missing == 0, "Balance too low");

        self.internal._increase_private_balance(to, id, amount, regulator);

        self.internal._report_to_regulator(from, to, id, amount, regulator);
    }

    #[external("private")]
    #[only_self]
    fn recurse_subtract_balance_internal(
        account: AztecAddress,
        id: Field,
        amount: u128,
        regulator: AztecAddress,
    ) {
        self.internal._subtract_balance(
            account,
            id,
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

    /// @notice Returns the Regulator's address
    /// @return The Regulator's address
    #[external("public")]
    #[view]
    fn get_regulator() -> AztecAddress {
        regulation::address(self.context).read()
    }

    /// @notice Returns the private balance of `owner` for `id`
    /// @dev Off-chain utility that pages through the owner's notes, filtered by token id, and sums their values. Its
    ///      cost grows with the owner's note count; there is no on-chain or proving cost, and no fixed cap.
    /// @param owner The address to query
    /// @param id The token id to query
    /// @return The private balance of `owner` for `id`
    #[external("utility")]
    unconstrained fn balance_of_private(owner: AztecAddress, id: Field) -> u128 {
        self.storage.private_balances.at(owner).balance_of(id)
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

    /// @notice Returns the token id of the CCB for a loan
    /// @param loan The five values behind the token id
    /// @return The token id
    #[external("utility")]
    unconstrained fn token_id_of(loan: LoanTerms) -> Field {
        loan.token_id()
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

    /// @notice Approves the mint of a CCB to `recipient`. Mints nothing.
    /// @dev The caller is the Debtor. Fails unless the Debtor is registered and not Frozen. The token id comes from
    ///      the caller and the four other loan values, so nobody can approve a CCB in another account's name. Emits the
    ///      approval marker, which `mint_approved` later proves. Sends `MintApproved` to `recipient` and to the
    ///      Regulator.
    /// @param money The money contract that the CCB is repaid in
    /// @param repayment_amount What the CCB repays in total, which is also the number of units to mint
    /// @param maturity The maturity date
    /// @param salt A random value that makes the token id unique
    /// @param recipient The account that receives the CCB
    /// @param settlement The only address that can call the mint
    /// @param deal_hash The hash of the Debtor's deal, which `settlement` must present
    #[external("private")]
    fn approve_mint(
        money: AztecAddress,
        repayment_amount: u128,
        maturity: u64,
        salt: Field,
        recipient: AztecAddress,
        settlement: AztecAddress,
        deal_hash: Field,
    ) {
        self.internal._check_freeze_policy(Option::none());
        let debtor = self.msg_sender();
        let regulator = regulation::keys(self.context).read().address;
        self.storage.freeze_status.at(debtor).spend_and_renew(regulator);

        let token_id = LoanTerms { debtor, money, repayment_amount, maturity, salt }.token_id();
        self.context.push_nullifier_unsafe(compute_approval_marker(token_id, recipient, settlement, deal_hash));

        let approval =
            self.emit(MintApproved { debtor, money, repayment_amount, maturity, salt, recipient, settlement });
        approval.deliver_to(recipient, MessageDelivery::onchain_constrained());
        approval.deliver_to(regulator, MessageDelivery::onchain_constrained());
    }

    /// @notice Mints a CCB that its Debtor approved: `loan.repayment_amount` units of its token id, to `recipient`
    /// @dev The caller is the Settlement contract that the approval names. Fails unless the approval marker for the token id,
    ///      `recipient`, the caller and `deal_hash` was emitted in an earlier block. Emits the token id's "minted"
    ///      nullifier, so a CCB is minted at most once. Fails unless `recipient` is registered and this wallet
    ///      knows their registration id. Sends the Regulator the recipient, the token id and the amount.
    /// @param loan The five values behind the token id
    /// @param recipient The account that receives the CCB
    /// @param deal_hash The hash of the Debtor's deal
    #[external("private")]
    fn mint_approved(loan: LoanTerms, recipient: AztecAddress, deal_hash: Field) {
        self.internal._check_freeze_policy(Option::none());
        let regulator = regulation::keys(self.context).read().address;
        let token_id = loan.token_id();

        nullifiers::assert_settled(
            self.context,
            compute_approval_marker(token_id, recipient, self.msg_sender(), deal_hash),
        );
        self.context.push_nullifier_unsafe(compute_minted_nullifier(token_id));

        self.internal._increase_private_balance(recipient, token_id, loan.repayment_amount, regulator);

        self.internal._report_to_regulator(
            AztecAddress::zero(),
            recipient,
            token_id,
            loan.repayment_amount,
            regulator,
        );
    }

    /// @notice Withdraws the approval of a mint. The CCB can then never be minted.
    /// @dev The caller is the Debtor. Fails unless the Debtor is registered and not Frozen. Emits the token id's
    ///      "minted" nullifier, so this fails after the mint and the mint fails after this. Sends
    ///      `ApprovalWithdrawn` to the Regulator.
    /// @param money The money contract of the approval
    /// @param repayment_amount The repayment amount of the approval
    /// @param maturity The maturity date of the approval
    /// @param salt The salt of the approval
    #[external("private")]
    fn withdraw_approval(money: AztecAddress, repayment_amount: u128, maturity: u64, salt: Field) {
        let debtor = self.msg_sender();
        let regulator = regulation::keys(self.context).read().address;
        self.storage.freeze_status.at(debtor).spend_and_renew(regulator);

        let token_id = LoanTerms { debtor, money, repayment_amount, maturity, salt }.token_id();
        self.context.push_nullifier_unsafe(compute_minted_nullifier(token_id));

        self.emit(ApprovalWithdrawn { debtor, token_id }).deliver_to(
            regulator,
            MessageDelivery::onchain_constrained(),
        );
    }

    /// @notice Burns `amount` of `id` from a private balance
    /// @dev Spends notes and emits any remaining change. Makes no public call.
    ///      Fails unless `from` is registered and not Frozen, and unless the contract and the token id `id` are
    ///      both active: a frozen CCB cannot be redeemed. Sends the Regulator the sender, the token id and
    ///      the amount.
    /// @param from The address of the sender
    /// @param id The token id to burn
    /// @param amount The amount of tokens to burn
    /// @param _nonce The nonce used for authwitness
    #[authorize_once("from", "_nonce")]
    #[external("private")]
    fn burn_private(from: AztecAddress, id: Field, amount: u128, _nonce: Field) {
        self.internal._check_freeze_policy(Option::some(id));
        let regulator = regulation::keys(self.context).read().address;
        self.storage.freeze_status.at(from).spend_and_renew(regulator);

        self.internal._decrease_private_balance(from, id, amount, regulator);

        self.internal._report_to_regulator(from, AztecAddress::zero(), id, amount, regulator);
    }

    /// @notice Approves a custodian, which can then put tokens on hold. Only the Regulator can call this.
    /// @dev A custodian needs no keys and no registration, so a contract can be one. It never has a balance. Fails
    ///      for a custodian that is approved already. The approval is not a secret: anybody who knows the address
    ///      of a custodian can ask a node whether it is approved.
    /// @param custodian The address to approve, usually a contract
    #[external("private")]
    fn approve_custodian(custodian: AztecAddress) {
        custody::set_approved(self.context, custodian, true);
    }

    /// @notice Revokes the approval of a custodian, which can then make no new hold. Only the Regulator can call
    ///         this.
    /// @dev It races with a `hold` that was proved before it, which can still be included until it expires,
    ///      `MOVEMENT_LIFETIME` after its anchor block. The custodian can still redeem the holds that it made. The
    ///      Regulator ends those with `force_redeem`. Fails for a custodian that is not approved.
    /// @param custodian The address to revoke
    #[external("private")]
    fn revoke_custodian(custodian: AztecAddress) {
        custody::set_approved(self.context, custodian, false);
    }

    /// @notice Returns whether an address is an approved custodian, as the node of this wallet answers
    /// @param custodian The address to query
    /// @return Whether the Regulator approved the address and has not revoked it
    #[external("utility")]
    unconstrained fn is_custodian(custodian: AztecAddress) -> bool {
        custody::is_approved(custodian)
    }

    /// @notice Puts `amount` units of `id` on hold. The units leave the private balance of `from` and are in
    ///         nobody's balance until `redeem`.
    /// @dev The caller is the custodian of the hold. Fails unless the Regulator approved the caller as a custodian,
    ///      unless `from` is registered and not Frozen and holds the units, unless `counterparty` is registered,
    ///      and unless the contract and the token id are active. This wallet must know the registration id of
    ///      `counterparty` (see `remember_registration_id`). Creates a Hold Note under the lock of the caller and
    ///      `terms_hash`, so only the caller can redeem it. This contract does not know why the units are held:
    ///      the custodian keeps the terms and decides who receives the units. Sends the Hold Note to `from`, to
    ///      `counterparty` and to the Regulator, and `Held` to the Regulator. Neither names `counterparty`.
    /// @param from The holder of the units
    /// @param id The token id of the units
    /// @param amount The number of units to hold
    /// @param terms_hash The hash of the custodian's terms for this hold, which this contract cannot interpret
    /// @param counterparty A second account whose wallet needs the Hold Note, to redeem it through the custodian
    /// @param _nonce The nonce used for authwitness
    #[authorize_once("from", "_nonce")]
    #[external("private")]
    fn hold(
        from: AztecAddress,
        id: Field,
        amount: u128,
        terms_hash: Field,
        counterparty: AztecAddress,
        _nonce: Field,
    ) {
        self.internal._check_freeze_policy(Option::some(id));
        let custodian = self.msg_sender();
        custody::assert_approved(self.context, custodian);
        let regulator = regulation::keys(self.context).read().address;
        self.storage.freeze_status.at(from).spend_and_renew(regulator);
        let _ = registration::assert_registered(self.context, regulator, counterparty);

        self.internal._decrease_private_balance(from, id, amount, regulator);

        let lock = compute_hold_lock(custodian, terms_hash);
        let hold_note = self.storage.holds.at(from).add(id, amount, lock);
        hold_note.deliver(MessageDelivery::onchain_constrained());
        hold_note.deliver_to(counterparty, MessageDelivery::onchain_constrained());
        hold_note.deliver_to(regulator, MessageDelivery::onchain_constrained());

        self.emit(Held { holder: from, custodian, id, amount, lock }).deliver_to(
            regulator,
            MessageDelivery::onchain_constrained(),
        );
    }

    /// @notice Ends a hold. Its units go to the private balance of `to`.
    /// @dev The caller is the custodian of the hold. Succeeds only when the caller and `terms_hash` together give
    ///      the lock of the Hold Note. A different caller, or the right caller with different terms, finds no Hold
    ///      Note. There is no other check on the caller: the custodian decides who receives the units, and a
    ///      custodian whose approval was revoked can still redeem the holds that it made. There is no account
    ///      freeze check. Fails unless `to` is registered, and unless the contract and the token id are active.
    ///      Sends `HoldRedeemed` to the Regulator.
    /// @param holder The address whose units are on hold
    /// @param to The address that receives the units
    /// @param id The token id of the units
    /// @param amount The number of units that are on hold
    /// @param terms_hash The hash of the custodian's terms for this hold, as the caller presents it
    #[external("private")]
    fn redeem(holder: AztecAddress, to: AztecAddress, id: Field, amount: u128, terms_hash: Field) {
        self.internal._check_freeze_policy(Option::some(id));
        let regulator = regulation::keys(self.context).read().address;
        let lock = compute_hold_lock(self.msg_sender(), terms_hash);

        self.internal._redeem(holder, to, id, amount, lock, regulator);
    }

    /// @notice Ends a hold under any lock. Its units go to the private balance of `to`. Only the Regulator can call
    ///         this.
    /// @dev Needs nothing from the custodian that the lock names, and takes the lock itself, not the terms. Works
    ///      whether or not `holder` is Frozen. `force_transfer` does not reach units on hold, because they are in
    ///      no balance. Fails unless `to` is registered, and unless the contract and the token id are active.
    /// @param holder The address whose units are on hold
    /// @param to The address that receives the units
    /// @param id The token id of the units
    /// @param amount The number of units that are on hold
    /// @param lock The lock of the Hold Note
    #[external("private")]
    fn force_redeem(holder: AztecAddress, to: AztecAddress, id: Field, amount: u128, lock: Field) {
        self.internal._check_freeze_policy(Option::some(id));
        let regulator = regulation::assert_caller_is_regulator(self.context);

        self.internal._redeem(holder, to, id, amount, lock, regulator);
    }

    #[internal("private")]
    fn _redeem(
        holder: AztecAddress,
        to: AztecAddress,
        id: Field,
        amount: u128,
        lock: Field,
        regulator: AztecAddress,
    ) {
        self.storage.holds.at(holder).spend(id, amount, lock);

        self.internal._increase_private_balance(to, id, amount, regulator);

        self.emit(HoldRedeemed { holder, to, id, amount, lock }).deliver_to(
            regulator,
            MessageDelivery::onchain_constrained(),
        );
    }

    /// @notice Returns the number of units of `id` that `holder` has on hold, as far as this wallet can tell
    /// @dev Only the wallets of the holder, of the counterparty and of the Regulator are sent the Hold Notes.
    /// @param holder The address whose units are on hold
    /// @param id The token id to query
    /// @return The units on hold
    #[external("utility")]
    unconstrained fn held_amount(holder: AztecAddress, id: Field) -> u128 {
        self.storage.holds.at(holder).amount_of(id)
    }

    /// @notice Returns the lock of a Hold Note that `custodian` made with `terms_hash`
    /// @param custodian The address that called `hold`
    /// @param terms_hash The hash of the custodian's terms for the hold
    /// @return The lock, as `force_redeem` takes it
    #[external("utility")]
    unconstrained fn hold_lock_for(custodian: AztecAddress, terms_hash: Field) -> Field {
        compute_hold_lock(custodian, terms_hash)
    }

    /// @notice Cancels a private authentication witness the caller previously granted
    /// @dev Emits the authwit nullifier for `(msg_sender, inner_hash)`, so an authwit that has been
    ///      granted but not yet consumed can no longer be used. Matches the upstream token contracts.
    /// @param inner_hash The inner hash of the authwit to cancel
    #[external("private")]
    fn cancel_authwit(inner_hash: Field) {
        let on_behalf_of = self.msg_sender();
        let nullifier = compute_authwit_nullifier(on_behalf_of, inner_hash);
        self.context.push_nullifier_unsafe(nullifier);
    }

    #[internal("private")]
    fn _report_to_regulator(
        from: AztecAddress,
        to: AztecAddress,
        id: Field,
        amount: u128,
        regulator: AztecAddress,
    ) {
        self.emit(TransferSingle { from, to, id, amount }).deliver_to(
            regulator,
            MessageDelivery::onchain_constrained(),
        );
    }

    #[internal("private")]
    fn _decrease_private_balance(
        account: AztecAddress,
        id: Field,
        amount: u128,
        regulator: AztecAddress,
    ) {
        self.internal._subtract_balance(
            account,
            id,
            amount,
            INITIAL_TRANSFER_CALL_MAX_NOTES,
            regulator,
        );
    }

    #[internal("private")]
    fn _increase_private_balance(
        to: AztecAddress,
        id: Field,
        amount: u128,
        regulator: AztecAddress,
    ) {
        self.storage.private_balances.at(to).add(id, amount, regulator);
    }

    #[internal("private")]
    fn _subtract_balance(
        account: AztecAddress,
        id: Field,
        amount: u128,
        max_notes: u32,
        regulator: AztecAddress,
    ) {
        let missing =
            self.storage.private_balances.at(account).sub(id, amount, max_notes, regulator);
        if missing != 0 {
            assert(missing < amount, "Balance too low");

            self.call_self.recurse_subtract_balance_internal(account, id, missing, regulator);
        }
    }

}
