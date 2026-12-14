use crate::ccb::utils::{self, mint_amount, token_id};
use crate::events::{private_events_received_by, was_received};
use aztec::protocol::address::AztecAddress;
use ccb::CCB::TransferSingle;

#[test]
unconstrained fn the_regulator_is_told_of_every_mint_transfer_and_burn() {
    let (env, parties) = utils::setup_registered();
    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);
    utils::burn(env, parties, parties.bob, 400);

    let events = private_events_received_by::<TransferSingle>(parties.token, parties.regulator);

    let nobody = AztecAddress::zero();
    let id = token_id(parties);
    let mint = TransferSingle { from: nobody, to: parties.alice, id, amount: mint_amount };
    let transfer = TransferSingle { from: parties.alice, to: parties.bob, id, amount: 1_000 };
    let burn = TransferSingle { from: parties.bob, to: nobody, id, amount: 400 };
    assert_eq(events.len(), 3);
    assert(was_received(events, mint));
    assert(was_received(events, transfer));
    assert(was_received(events, burn));
}

#[test]
unconstrained fn nobody_but_the_regulator_is_told() {
    let (env, parties) = utils::setup_registered();
    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);

    assert_eq(private_events_received_by::<TransferSingle>(parties.token, parties.alice).len(), 0);
    assert_eq(private_events_received_by::<TransferSingle>(parties.token, parties.bob).len(), 0);
    assert_eq(private_events_received_by::<TransferSingle>(parties.token, parties.minter).len(), 0);
}
