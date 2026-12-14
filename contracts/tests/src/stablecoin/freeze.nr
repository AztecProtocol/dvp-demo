use stablecoin::Stablecoin;
use crate::stablecoin::utils::{self, mint_amount};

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

    env.call_private(parties.bob, Stablecoin::at(parties.token).freeze(parties.alice));
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn a_frozen_registrant_cannot_unfreeze_themself() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::freeze(env, parties, parties.alice);

    env.call_private(parties.alice, Stablecoin::at(parties.token).unfreeze(parties.alice));
}

#[test(should_fail_with = "Account is not frozen")]
unconstrained fn unfreezing_an_account_that_is_not_registered_fails() {
    let (env, parties) = utils::setup();
    utils::remember_own_registration_id(env, parties, parties.alice);

    utils::unfreeze(env, parties, parties.alice);
}

#[test(should_fail_with = "Account is not frozen")]
unconstrained fn registering_an_account_does_not_issue_an_unfreeze_receipt() {
    let (env, parties) = utils::setup();
    utils::register(env, parties, parties.alice);
    utils::unfreeze(env, parties, parties.alice);
}

#[test(should_fail_with = "caller is not regulator")]
unconstrained fn only_the_regulator_can_pause_the_contract() {
    let (env, parties) = utils::setup();
    env.call_private(parties.bob, Stablecoin::at(parties.token).freeze_contract());
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn a_contract_pause_blocks_forced_transfers() {
    let (env, parties) = utils::setup_registered();
    env.call_private(parties.regulator, Stablecoin::at(parties.token).freeze_contract());
    utils::force_transfer(env, parties, parties.alice, parties.bob, 1);
}

#[test(should_fail_with = "Freeze status already set")]
unconstrained fn a_second_contract_freeze_fails() {
    let (env, parties) = utils::setup();
    let token = Stablecoin::at(parties.token);
    env.call_private(parties.regulator, token.freeze_contract());
    env.call_private(parties.regulator, token.freeze_contract());
}

#[test(should_fail_with = "Transfers frozen")]
unconstrained fn a_contract_pause_blocks_transfers() {
    let (env, parties) = utils::setup_registered();
    env.call_private(parties.regulator, Stablecoin::at(parties.token).freeze_contract());
    utils::transfer(env, parties, parties.alice, parties.bob, 1);
}

#[test]
unconstrained fn transfers_resume_when_the_contract_reopens_and_account_freezes_remain() {
    let (env, parties) = utils::setup_registered();
    let token = Stablecoin::at(parties.token);
    utils::freeze(env, parties, parties.bob);
    env.call_private(parties.regulator, token.freeze_contract());
    env.call_private(parties.regulator, token.unfreeze_contract());
    utils::transfer(env, parties, parties.alice, parties.bob, 3);
    assert_eq(utils::balance(env, parties, parties.bob), 3);
    assert(utils::is_frozen(env, parties, parties.bob));
}
