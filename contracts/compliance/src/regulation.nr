use crate::{freeze::{FreezeStatus, FrozenAccount, FrozenAccounts}, registration, shared_secret};
use aztec::{
    context::PrivateContext,
    keys::getters::get_public_keys,
    protocol::{
        address::AztecAddress,
        point::EmbeddedCurvePoint,
        traits::{Deserialize, Packable, Serialize},
    },
    state_vars::{PublicImmutable, StateVariable},
};

pub global REGULATOR_ADDRESS_SLOT: Field = 3650992843;
pub global REGULATOR_KEYS_SLOT: Field = 1788475571;

/// The Regulator's address with the public key of their nullifier key for this contract.
///
/// The key depends on the contract's address, so it cannot be known at deployment. The Regulator publishes it in
/// their first transaction, and nothing else works until they have.
#[derive(Deserialize, Eq, Packable, Serialize)]
pub struct RegulatorKeys {
    pub address: AztecAddress,
    pub public_key: EmbeddedCurvePoint,
}

/// Where the Regulator's address is stored from deployment. These two variables have fixed slots, outside the
/// contract's own storage struct, so that this library can read them from inside a note.
pub fn address<Context>(context: Context) -> PublicImmutable<AztecAddress, Context> {
    PublicImmutable::new(context, REGULATOR_ADDRESS_SLOT)
}

/// Where the Regulator's keys are stored once the Regulator has published them.
pub fn keys<Context>(context: Context) -> PublicImmutable<RegulatorKeys, Context> {
    PublicImmutable::new(context, REGULATOR_KEYS_SLOT)
}

/// The Regulator's keys, for the Regulator to publish. Fails unless the caller is the Regulator.
pub fn derive_keys(context: &mut PrivateContext) -> RegulatorKeys {
    let regulator = address(context).read();
    assert_caller_is(context, regulator);
    let nhk_app = context.request_nhk_app(get_public_keys(regulator).npk_m_hash);
    RegulatorKeys { address: regulator, public_key: shared_secret::public_key(nhk_app) }
}

fn assert_caller_is(context: &mut PrivateContext, regulator: AztecAddress) {
    assert(context.maybe_msg_sender() == Option::some(regulator), "caller is not regulator");
}

/// The Regulator's address. Fails unless the caller is the Regulator.
pub fn assert_caller_is_regulator(context: &mut PrivateContext) -> AztecAddress {
    let regulator = keys(context).read().address;
    assert_caller_is(context, regulator);
    regulator
}

/// Registers the Registrant of `freeze_status` under `registration_id` and gives them their first freeze note.
/// Fails unless the caller is the Regulator, unless the Registrant has requested registration under that id, and
/// for a Registrant who is already registered.
pub fn register(freeze_status: FreezeStatus<&mut PrivateContext>, registration_id: Field) {
    let regulator = assert_caller_is_regulator(freeze_status.context());
    registration::mark_registered(
        freeze_status.context(),
        regulator,
        freeze_status.registrant(),
        registration_id,
    );
    freeze_status.set_unfrozen(regulator);
}

/// Freezes the Registrant of `freeze_status`. Fails unless the caller is the Regulator, and fails when the Registrant
/// is already Frozen or was never registered.
pub fn freeze(freeze_status: FreezeStatus<&mut PrivateContext>, receipts: FrozenAccounts<&mut PrivateContext>) {
    let regulator = assert_caller_is_regulator(freeze_status.context());
    freeze_status.set_frozen();
    FrozenAccount::issue(receipts, regulator, freeze_status.registrant());
}

/// Unfreezes the Registrant of `freeze_status`. Fails unless the caller is the Regulator, and fails for an account
/// that never registered.
pub fn unfreeze(freeze_status: FreezeStatus<&mut PrivateContext>, receipts: FrozenAccounts<&mut PrivateContext>) {
    let regulator = assert_caller_is_regulator(freeze_status.context());
    let _ = registration::assert_registered(freeze_status.context(), regulator, freeze_status.registrant());
    FrozenAccount::consume(receipts, regulator, freeze_status.registrant());
    freeze_status.set_unfrozen(regulator);
}
