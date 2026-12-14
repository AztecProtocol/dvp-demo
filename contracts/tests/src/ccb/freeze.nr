use aztec::test::helpers::test_environment::{PrivateContextOptions, TestEnvironment};
use ccb::CCB;
use compliance::freeze_policy;
use crate::ccb::utils::{self, mint_amount};

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn a_frozen_registrant_cannot_transfer() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::freeze(env, parties, parties.alice);
    assert(utils::is_frozen(env, parties, parties.alice));

    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn a_frozen_registrant_cannot_burn() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::freeze(env, parties, parties.alice);

    utils::burn(env, parties, parties.alice, 1_000);
}

#[test]
unconstrained fn a_frozen_registrant_can_still_receive() {
    let (env, parties) = utils::setup_registered();
    utils::freeze(env, parties, parties.bob);

    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);

    assert_eq(utils::balance(env, parties, parties.bob), 1_000);
}

#[test]
unconstrained fn freezing_one_registrant_leaves_the_others_alone() {
    let (env, parties) = utils::setup_registered();
    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);
    utils::freeze(env, parties, parties.alice);

    utils::transfer(env, parties, parties.bob, parties.alice, 400);

    assert(!utils::is_frozen(env, parties, parties.bob));
    assert_eq(utils::balance(env, parties, parties.bob), 600);
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn the_regulator_can_freeze_a_registrant_who_has_already_spent() {
    let (env, parties) = utils::setup_registered();
    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);
    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);

    utils::freeze(env, parties, parties.alice);

    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);
}

#[test]
unconstrained fn an_unfrozen_registrant_can_transfer_again() {
    let (env, parties) = utils::setup_registered();
    utils::freeze(env, parties, parties.alice);

    utils::unfreeze(env, parties, parties.alice);
    assert(!utils::is_frozen(env, parties, parties.alice));
    utils::transfer(env, parties, parties.alice, parties.bob, 1_000);

    assert_eq(utils::balance(env, parties, parties.alice), mint_amount - 1_000);
    assert_eq(utils::balance(env, parties, parties.bob), 1_000);
}

#[test(should_fail_with = "Already frozen or not registered")]
unconstrained fn freezing_a_frozen_registrant_fails() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::freeze(env, parties, parties.alice);

    utils::freeze(env, parties, parties.alice);
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn only_the_regulator_can_freeze() {
    let (env, parties) = utils::setup();

    env.call_private(parties.bob, CCB::at(parties.token).freeze(parties.alice));
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn a_frozen_registrant_cannot_unfreeze_themself() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::freeze(env, parties, parties.alice);

    env.call_private(parties.alice, CCB::at(parties.token).unfreeze(parties.alice));
}

#[test(should_fail_with = "Account is not frozen")]
unconstrained fn unfreezing_an_account_that_is_not_registered_fails() {
    let (env, parties) = utils::setup();
    utils::remember_own_registration_id(env, parties, parties.alice);

    utils::unfreeze(env, parties, parties.alice);
}

#[test(should_fail_with = "Account is not frozen")]
unconstrained fn unfreeze_requires_a_fresh_receipt_for_the_same_account() {
    let (env, parties) = utils::setup_registered();
    utils::freeze(env, parties, parties.alice);
    utils::freeze(env, parties, parties.bob);
    utils::unfreeze(env, parties, parties.alice);
    utils::unfreeze(env, parties, parties.alice);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn asset_freeze_stops_a_second_holder() {
    let (env, parties) = utils::setup_registered();
    utils::transfer(env, parties, parties.alice, parties.bob, 10);
    let token = CCB::at(parties.token);
    env.call_private(parties.regulator, token.freeze_asset(utils::token_id(parties)));
    utils::transfer(env, parties, parties.bob, parties.alice, 1);
}

#[test]
unconstrained fn asset_freeze_is_scoped_and_independent_of_the_contract_pause() {
    let (env, parties) = utils::setup_registered();
    let token = CCB::at(parties.token);
    let id = utils::token_id(parties);
    let other = utils::mint_id(env, parties, parties.alice, 8, 300);
    env.call_private(parties.regulator, token.freeze_asset(id));
    env.call_private(parties.regulator, token.freeze_contract());
    assert(env.execute_utility(token.is_contract_frozen()));
    env.call_private(parties.regulator, token.unfreeze_contract());
    assert(env.execute_utility(token.is_asset_frozen(id)));
    assert(!env.execute_utility(token.is_asset_frozen(other)));
    utils::freeze(env, parties, parties.bob);
    env.call_private(parties.alice, token.transfer_private_to_private(parties.alice, parties.bob, other, 20, 0));
    assert_eq(utils::balance_id(env, parties, parties.bob, other), 20);
    env.call_private(parties.regulator, token.unfreeze_asset(id));
    utils::transfer(env, parties, parties.alice, parties.bob, 5);
    assert(utils::is_frozen(env, parties, parties.bob));
    assert_eq(utils::balance(env, parties, parties.bob), 5);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn an_asset_freeze_applies_to_regulator_transfers() {
    let (env, parties) = utils::setup_registered();
    env.call_private(parties.regulator, CCB::at(parties.token).freeze_asset(utils::token_id(parties)));
    utils::force_transfer(env, parties, parties.alice, parties.bob, 3);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn an_asset_freeze_blocks_burns_of_that_asset() {
    let (env, parties) = utils::setup_registered();
    env.call_private(parties.regulator, CCB::at(parties.token).freeze_asset(utils::token_id(parties)));
    utils::burn(env, parties, parties.alice, 1);
}

#[test]
unconstrained fn an_asset_freeze_leaves_burns_of_other_assets_and_ends_with_the_unfreeze() {
    let (env, parties) = utils::setup_registered();
    let token = CCB::at(parties.token);
    let other = utils::mint_id(env, parties, parties.alice, 8, 300);
    env.call_private(parties.regulator, token.freeze_asset(utils::token_id(parties)));
    env.call_private(parties.alice, token.burn_private(parties.alice, other, 100, 0));
    assert_eq(utils::balance_id(env, parties, parties.alice, other), 200);
    env.call_private(parties.regulator, token.unfreeze_asset(utils::token_id(parties)));
    utils::burn(env, parties, parties.alice, 1);
    assert_eq(utils::balance(env, parties, parties.alice), utils::mint_amount - 1);
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn only_the_regulator_can_freeze_an_asset() {
    let (env, parties) = utils::setup();
    env.call_private(parties.bob, CCB::at(parties.token).freeze_asset(0));
}

#[test(should_fail_with = "Freeze status already set")]
unconstrained fn an_active_asset_cannot_be_reopened() {
    let (env, parties) = utils::setup();
    env.call_private(parties.regulator, CCB::at(parties.token).unfreeze_asset(0));
}

#[test]
unconstrained fn asset_zero_and_the_contract_have_independent_markers_across_periods() {
    let (env, parties) = utils::setup();
    let token = CCB::at(parties.token);
    for _ in 0..3 {
        env.call_private(parties.regulator, token.freeze_asset(0));
        assert(env.execute_utility(token.is_asset_frozen(0)));
        assert(!env.execute_utility(token.is_contract_frozen()));
        env.call_private(parties.regulator, token.unfreeze_asset(0));
        assert(!env.execute_utility(token.is_asset_frozen(0)));
    }
}

#[test]
unconstrained fn a_frozen_registrant_can_receive_but_not_send_what_they_received() {
    let (env, parties) = utils::setup_registered();
    utils::transfer(env, parties, parties.alice, parties.bob, 10);
    utils::freeze(env, parties, parties.alice);
    utils::transfer(env, parties, parties.bob, parties.alice, 4);
    assert_eq(utils::balance(env, parties, parties.alice), utils::mint_amount - 6);
    assert(utils::is_frozen(env, parties, parties.alice));
}

#[test(should_fail_with = "Frozen or not registered")]
unconstrained fn a_frozen_registrant_cannot_send_what_they_received_while_frozen() {
    let (env, parties) = utils::setup_registered();
    utils::transfer(env, parties, parties.alice, parties.bob, 10);
    utils::freeze(env, parties, parties.alice);
    utils::transfer(env, parties, parties.bob, parties.alice, 4);
    utils::transfer(env, parties, parties.alice, parties.bob, 1);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn a_contract_pause_blocks_transfers_of_every_asset() {
    let (env, parties) = utils::setup_registered();
    let token = CCB::at(parties.token);
    let other = utils::mint_id(env, parties, parties.alice, 8, 300);
    env.call_private(parties.regulator, token.freeze_contract());
    env.call_private(parties.alice, token.transfer_private_to_private(parties.alice, parties.bob, other, 1, 0));
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn a_contract_pause_blocks_burns() {
    let (env, parties) = utils::setup_registered();
    env.call_private(parties.regulator, CCB::at(parties.token).freeze_contract());
    utils::burn(env, parties, parties.alice, 1);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn a_contract_pause_blocks_issuance() {
    let (env, parties) = utils::setup_registered();
    env.call_private(parties.regulator, CCB::at(parties.token).freeze_contract());
    let _ = utils::mint_id(env, parties, parties.alice, 8, 300);
}

#[test]
unconstrained fn transfers_resume_when_the_contract_reopens() {
    let (env, parties) = utils::setup_registered();
    let token = CCB::at(parties.token);
    env.call_private(parties.regulator, token.freeze_contract());
    env.call_private(parties.regulator, token.unfreeze_contract());
    utils::transfer(env, parties, parties.alice, parties.bob, 3);
    assert_eq(utils::balance(env, parties, parties.bob), 3);
}

// The expiry that a movement of `id` sets when it is proved at `anchor`.
unconstrained fn expiry_proved_at(env: TestEnvironment, parties: utils::Parties, anchor: u32, id: Field) -> u64 {
    env.private_context_opts(
        PrivateContextOptions::new().at_contract_address(parties.token).at_anchor_block_number(anchor),
        |context| {
            freeze_policy::assert_active_and_limit_lifetime(context, Option::some(id));
            (*context).finish().expiration_timestamp
        },
    )
}

unconstrained fn timestamp_of(env: TestEnvironment, parties: utils::Parties, anchor: u32) -> u64 {
    env.private_context_opts(
        PrivateContextOptions::new().at_contract_address(parties.token).at_anchor_block_number(anchor),
        |context| context.get_anchor_block_header().timestamp(),
    )
}

// The contracts make no public call, so a movement proved before a freeze stays valid after it. What bounds the
// time it can still be included is its expiry.
#[test]
unconstrained fn a_movement_expires_ten_minutes_after_its_anchor_block() {
    let (env, parties) = utils::setup_registered();
    let anchor = env.last_block_number();
    let expiry = expiry_proved_at(env, parties, anchor, utils::token_id(parties));
    assert_eq(freeze_policy::MOVEMENT_LIFETIME, 600);
    assert_eq(expiry, timestamp_of(env, parties, anchor) + 600);
}

#[test]
unconstrained fn a_transfer_proved_before_an_asset_freeze_keeps_its_ten_minute_expiry() {
    let (env, parties) = utils::setup_registered();
    let id = utils::token_id(parties);
    let anchor = env.last_block_number();
    env.call_private(parties.regulator, CCB::at(parties.token).freeze_asset(id));
    let expiry = expiry_proved_at(env, parties, anchor, id);
    assert_eq(expiry, timestamp_of(env, parties, anchor) + 600);
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn a_transfer_cannot_be_proved_at_a_block_after_the_asset_freeze() {
    let (env, parties) = utils::setup_registered();
    let id = utils::token_id(parties);
    env.call_private(parties.regulator, CCB::at(parties.token).freeze_asset(id));
    let _ = expiry_proved_at(env, parties, env.last_block_number(), id);
}
