import json

import check_model as page_model

ACTION_NAMES = {
    page_model.approve_mint: "ApproveMint",
    page_model.settle_origination: "SettleOrigination",
    page_model.cancel: "Cancel",
    page_model.set_allowance: "SetAllowance",
    page_model.pledge: "Pledge",
    page_model.redeem: "Redeem",
    page_model.mature: "Mature",
    page_model.make_repayment: "MakeRepayment",
    page_model.settle_maturity: "SettleMaturity",
}


def reachable_states():
    start = page_model.state_after_phase_0()
    ordered, queue = [start], [start]
    while queue:
        state = queue.pop(0)
        for after in page_model.next_states(state):
            if after not in ordered:
                ordered.append(after)
                queue.append(after)
    return ordered


def as_json(state):
    return {
        "pc": state.pc,
        "bal": {"Debtor": state.bal.debtor, "SCD": state.bal.scd, "FIDC": state.bal.fidc, "Lender": state.bal.lender},
        "allowance": state.allowance,
        "credit": state.credit,
        "held": state.held,
        "ccb": state.ccb,
        "nullifiers": sorted(state.nullifiers),
        "cancelled": state.cancelled,
        "matured": state.matured,
    }


def main():
    states = reachable_states()
    transitions = []
    for index, state in enumerate(states):
        for action, name in ACTION_NAMES.items():
            after = action(state)
            transitions.append(
                {
                    "from": index,
                    "action": name,
                    "enabled": after is not None,
                    "to": index if after is None else states.index(after),
                }
            )
    document = {
        "source": "dvp-flows-overview/spec/check_model.py, the mirror of DvPFlow.tla",
        "constants": {
            "L": page_model.LOAN,
            "F": page_model.REPAYMENT,
            "P": page_model.PRICE,
            "C": page_model.COMMITMENT,
            "D0": page_model.DEBTOR_START,
            "S0": page_model.SCD_START,
            "F0": page_model.FIDC_START,
            "A": page_model.ADVANCE,
            "R": page_model.REDEMPTION,
            "LC": page_model.LENDER_COMMITMENT,
        },
        "loan": {"fee": page_model.FEE},
        "actions": list(ACTION_NAMES.values()),
        "states": [as_json(state) for state in states],
        "transitions": transitions,
    }
    print(json.dumps(document, indent=2))


if __name__ == "__main__":
    main()
