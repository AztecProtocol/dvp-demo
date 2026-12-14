from typing import NamedTuple

LOAN, REPAYMENT, PRICE, COMMITMENT = 1_000_000, 1_100_000, 1_009_174, 10_000_000
DEBTOR_START, SCD_START, FIDC_START = 200_000, 1_500_000, 100_000
ADVANCE, LENDER_COMMITMENT = 880_000, 4_000_000
FEE = 8_800
REDEMPTION = ADVANCE + FEE
BEFORE_SETTLE = ("Start", "Signed")
AFTER_SETTLE = ("Settled", "Pledged", "Redeemed", "Repaid", "Closed")
AFTER_PLEDGE = ("Pledged", "Redeemed", "Repaid", "Closed")
AFTER_REDEEM = ("Redeemed", "Repaid", "Closed")


class Balances(NamedTuple):
    debtor: int
    scd: int
    fidc: int
    lender: int


class Knows(NamedTuple):
    debtor: frozenset
    scd: frozenset
    fidc: frozenset
    lender: frozenset


class PageState(NamedTuple):
    pc: str
    bal: Balances
    allowance: int
    credit: int
    held: int
    ccb: str
    nullifiers: frozenset
    cancelled: bool
    matured: bool
    knows: Knows


def state_after_phase_0():
    knows = Knows(debtor=frozenset(), scd=frozenset({"fidcIdentity"}), fidc=frozenset(), lender=frozenset())
    return PageState(
        pc="Start",
        bal=Balances(debtor=DEBTOR_START, scd=SCD_START, fidc=FIDC_START, lender=0),
        allowance=COMMITMENT,
        credit=LENDER_COMMITMENT,
        held=0,
        ccb="None",
        nullifiers=frozenset(),
        cancelled=False,
        matured=False,
        knows=knows,
    )


def approve_mint(s):
    if s.pc != "Start":
        return None
    knows = s.knows._replace(debtor=s.knows.debtor | {"loanTerms"}, scd=s.knows.scd | {"loanTerms"})
    return s._replace(pc="Signed", nullifiers=s.nullifiers | {"approved"}, knows=knows)


def settle_origination_is_enabled(s):
    return (
        s.pc == "Signed"
        and "approved" in s.nullifiers
        and "minted" not in s.nullifiers
        and not s.cancelled
        and s.allowance >= PRICE
        and s.bal.scd >= LOAN
    )


def settle_origination(s):
    if not settle_origination_is_enabled(s):
        return None
    knows = s.knows._replace(scd=s.knows.scd | {"ccbHolder"}, fidc=s.knows.fidc | {"loanTerms", "ccbHolder"})
    return s._replace(
        pc="Settled",
        bal=s.bal._replace(debtor=s.bal.debtor + LOAN, scd=s.bal.scd + PRICE - LOAN),
        allowance=s.allowance - PRICE,
        ccb="FIDC",
        nullifiers=s.nullifiers | {"minted"},
        knows=knows,
    )


def cancel(s):
    if s.pc not in BEFORE_SETTLE or s.cancelled:
        return None
    return s._replace(bal=s.bal._replace(fidc=s.bal.fidc + s.allowance), allowance=0, cancelled=True)


def set_allowance(s):
    if s.pc not in BEFORE_SETTLE or not s.cancelled or s.bal.fidc < COMMITMENT:
        return None
    return s._replace(bal=s.bal._replace(fidc=s.bal.fidc - COMMITMENT), allowance=COMMITMENT, cancelled=False)


def pledge(s):
    if s.pc != "Settled" or s.ccb != "FIDC" or s.matured or s.credit < ADVANCE:
        return None
    knows = s.knows._replace(
        fidc=s.knows.fidc | {"pledge"},
        lender=s.knows.lender | {"loanTerms", "fidcIdentity", "ccbHolder", "pledge"},
    )
    return s._replace(
        pc="Pledged",
        bal=s.bal._replace(fidc=s.bal.fidc + ADVANCE),
        credit=s.credit - ADVANCE,
        ccb="Pledged",
        knows=knows,
    )


def redeem(s):
    if s.pc != "Pledged" or s.ccb != "Pledged" or s.matured or s.bal.fidc < REDEMPTION:
        return None
    return s._replace(
        pc="Redeemed",
        bal=s.bal._replace(fidc=s.bal.fidc - REDEMPTION, lender=s.bal.lender + REDEMPTION),
        ccb="FIDC",
    )


def mature(s):
    if s.pc not in ("Redeemed", "Repaid") or s.matured:
        return None
    return s._replace(matured=True)


def make_repayment(s):
    if s.pc != "Redeemed" or s.bal.debtor < REPAYMENT:
        return None
    return s._replace(
        pc="Repaid",
        bal=s.bal._replace(debtor=s.bal.debtor - REPAYMENT),
        held=s.held + REPAYMENT,
        nullifiers=s.nullifiers | {"repayMarker"},
    )


def settle_maturity_is_enabled(s):
    return (
        s.pc == "Repaid"
        and s.matured
        and s.ccb == "FIDC"
        and "repayMarker" in s.nullifiers
        and "claimed" not in s.nullifiers
        and s.held >= REPAYMENT
    )


def settle_maturity(s):
    if not settle_maturity_is_enabled(s):
        return None
    return s._replace(
        pc="Closed",
        bal=s.bal._replace(fidc=s.bal.fidc + REPAYMENT),
        held=s.held - REPAYMENT,
        ccb="Burnt",
        nullifiers=s.nullifiers | {"claimed"},
    )


ACTIONS = (approve_mint, settle_origination, cancel, set_allowance, pledge, redeem, mature, make_repayment, settle_maturity)


def next_states(s):
    return [after for after in (action(s) for action in ACTIONS) if after is not None]


def matches_handoff_table_6_2(s):
    shown = (s.bal, s.allowance, s.credit, s.held, s.ccb, s.nullifiers)
    if s.pc in BEFORE_SETTLE:
        nullifiers = frozenset() if s.pc == "Start" else frozenset({"approved"})
        fidc, allowance = (FIDC_START + COMMITMENT, 0) if s.cancelled else (FIDC_START, COMMITMENT)
        bal = Balances(DEBTOR_START, SCD_START, fidc, 0)
        return shown == (bal, allowance, LENDER_COMMITMENT, 0, "None", nullifiers)
    scd = SCD_START + PRICE - LOAN
    borrowed, repaid = DEBTOR_START + LOAN, DEBTOR_START + LOAN - REPAYMENT
    pledged, redeemed = FIDC_START + ADVANCE, FIDC_START + ADVANCE - REDEMPTION
    drawn = LENDER_COMMITMENT - ADVANCE
    minted = {"approved", "minted"}
    after_step = {
        "Settled": (Balances(borrowed, scd, FIDC_START, 0), LENDER_COMMITMENT, 0, "FIDC", minted),
        "Pledged": (Balances(borrowed, scd, pledged, 0), drawn, 0, "Pledged", minted),
        "Redeemed": (Balances(borrowed, scd, redeemed, REDEMPTION), drawn, 0, "FIDC", minted),
        "Repaid": (Balances(repaid, scd, redeemed, REDEMPTION), drawn, REPAYMENT, "FIDC", minted | {"repayMarker"}),
        "Closed": (
            Balances(repaid, scd, redeemed + REPAYMENT, REDEMPTION),
            drawn,
            0,
            "Burnt",
            minted | {"repayMarker", "claimed"},
        ),
    }
    bal, credit, held, ccb, nullifiers = after_step[s.pc]
    return shown == (bal, COMMITMENT - PRICE, credit, held, ccb, frozenset(nullifiers))


def invariants(s):
    settled = s.pc in AFTER_SETTLE
    repaid_and_claimed = {"repayMarker", "claimed"} <= s.nullifiers
    return {
        "TypeOK": min(s.bal) >= 0 and s.allowance >= 0 and s.credit >= 0 and s.held >= 0,
        "Conservation": sum(s.bal) + s.allowance + s.credit + s.held
        == DEBTOR_START + SCD_START + COMMITMENT + FIDC_START + LENDER_COMMITMENT,
        "MintNeedsApproval": "minted" not in s.nullifiers or "approved" in s.nullifiers,
        "AtomicSettle": (("minted" in s.nullifiers) == settled)
        and (not settled or (s.ccb in ("FIDC", "Pledged", "Burnt") and s.allowance == COMMITMENT - PRICE)),
        "AtomicPledge": ((s.ccb == "Pledged") == (s.pc == "Pledged"))
        and s.credit == (LENDER_COMMITMENT - ADVANCE if s.pc in AFTER_PLEDGE else LENDER_COMMITMENT)
        and (s.pc != "Pledged" or s.bal.fidc == FIDC_START + ADVANCE),
        "LenderSecured": (s.ccb == "Pledged" or s.bal.lender + s.credit >= LENDER_COMMITMENT)
        and (s.pc not in AFTER_REDEEM or s.bal.lender + s.credit == LENDER_COMMITMENT + REDEMPTION - ADVANCE),
        "PledgedCannotBeClaimed": s.ccb != "Pledged" or not settle_maturity_is_enabled(s),
        "NoCCBBeforeSettle": s.pc not in BEFORE_SETTLE or s.ccb == "None",
        "NoSCDHoldsAtRest": s.ccb != "SCD",
        "NoDoubleClaim": (("claimed" in s.nullifiers) == (s.ccb == "Burnt")) and (s.pc != "Closed" or s.held == 0),
        "NoEarlyClaim": (s.pc != "Closed" or s.matured) and (not s.matured or s.pc in AFTER_REDEEM),
        "RepayBeforeRelease": (not (s.bal.fidc > FIDC_START + ADVANCE and not s.cancelled) or repaid_and_claimed)
        and (s.pc != "Closed" or repaid_and_claimed),
        "DepositIrrevocable": "repayMarker" not in s.nullifiers or s.held + s.bal.fidc >= REPAYMENT,
        "CancelOnlyBeforeSettle": not s.cancelled or s.pc in BEFORE_SETTLE,
        "SettleNeedsCommitment": not s.cancelled or not settle_origination_is_enabled(s),
        "DebtorNeverLearnsHolder": not (s.knows.debtor & {"fidcIdentity", "ccbHolder"}),
        "PledgeIsPrivate": "pledge" not in (s.knows.debtor | s.knows.scd),
        "ExpectedValues": matches_handoff_table_6_2(s),
    }


def main():
    start = state_after_phase_0()
    seen, queue = {start}, [start]
    while queue:
        s = queue.pop()
        failed = [name for name, holds in invariants(s).items() if not holds]
        assert not failed, (failed, s)
        for after in next_states(s):
            assert s.nullifiers <= after.nullifiers, ("NullifiersMonotone", s, after)
            if after not in seen:
                seen.add(after)
                queue.append(after)
    assert any(s.pc == "Closed" for s in seen), "Closed is not reachable"
    print(f"{len(seen)} states, {len(invariants(start))} invariants hold, Closed is reachable")


if __name__ == "__main__":
    main()
