import { describe, expect, it } from 'vitest'
import { CONSTANTS, LOAN, formatAmount, initialState, isEnabled, loanFee, reduce } from './domain'
import type { ActionType, DealAmounts, DomainState } from './domain'

function replay(actions: ActionType[]): DomainState {
  return actions.reduce((state, type) => reduce(state, { type }), initialState())
}

function shownOnThePage(state: DomainState) {
  return {
    pc: state.pc,
    bal: { Debtor: state.bal.Debtor, SCD: state.bal.SCD, FIDC: state.bal.FIDC, Lender: state.bal.Lender },
    allowance: state.allowance,
    credit: state.credit,
    held: state.held,
    ccb: state.ccb,
    nullifiers: [...state.nullifiers].sort(),
    cancelled: state.cancelled,
    matured: state.matured,
  }
}

const PHASE_1: ActionType[] = ['ApproveMint', 'SettleOrigination']
const PLEDGED: ActionType[] = [...PHASE_1, 'Pledge']
const PHASE_2: ActionType[] = [...PLEDGED, 'Redeem']
const REPAID: ActionType[] = [...PHASE_2, 'Mature', 'MakeRepayment']
const PHASE_3: ActionType[] = [...REPAID, 'SettleMaturity']

const ALL_ACTIONS: ActionType[] = [
  'ApproveMint',
  'SettleOrigination',
  'Cancel',
  'SetAllowance',
  'Pledge',
  'Redeem',
  'Mature',
  'MakeRepayment',
  'SettleMaturity',
]

describe('the start state of HANDOFF.md section 5.1', () => {
  it('holds the start value of each variable, with the FIDC at F0, the Lender at 0 and the commitment at LC', () => {
    expect(initialState()).toEqual({
      pc: 'Start',
      bal: { Debtor: CONSTANTS.D0, SCD: CONSTANTS.S0, FIDC: CONSTANTS.F0, Lender: 0 },
      allowance: CONSTANTS.C,
      credit: CONSTANTS.LC,
      held: 0,
      ccb: 'None',
      nullifiers: [],
      cancelled: false,
      matured: false,
    })
  })
})

describe('the table of HANDOFF.md section 6.2, row by row', () => {
  const row = (actions: ActionType[]) => {
    const state = replay(actions)
    return [
      state.bal.Debtor,
      state.bal.SCD,
      state.bal.FIDC,
      state.bal.Lender,
      state.allowance,
      state.credit,
      state.held,
      state.ccb,
      [...state.nullifiers].sort(),
    ] as const
  }

  it('amounts at start', () => {
    expect(row([])).toEqual([200_000, 1_500_000, 100_000, 0, 10_000_000, 4_000_000, 0, 'None', []])
  })

  it('amounts after step 1', () => {
    expect(row(['ApproveMint'])).toEqual([200_000, 1_500_000, 100_000, 0, 10_000_000, 4_000_000, 0, 'None', ['approved']])
  })

  it('amounts after steps 2 and 3', () => {
    expect(row(PHASE_1)).toEqual([
      1_200_000,
      1_509_174,
      100_000,
      0,
      8_990_826,
      4_000_000,
      0,
      'FIDC',
      ['approved', 'minted'],
    ])
  })

  it('amounts after steps 4 and 5', () => {
    expect(row(PLEDGED)).toEqual([
      1_200_000,
      1_509_174,
      980_000,
      0,
      8_990_826,
      3_120_000,
      0,
      'Pledged',
      ['approved', 'minted'],
    ])
  })

  it('amounts after steps 6 and 7', () => {
    expect(row(PHASE_2)).toEqual([
      1_200_000,
      1_509_174,
      91_200,
      888_800,
      8_990_826,
      3_120_000,
      0,
      'FIDC',
      ['approved', 'minted'],
    ])
  })

  it('amounts after step 8', () => {
    expect(row(REPAID)).toEqual([
      100_000,
      1_509_174,
      91_200,
      888_800,
      8_990_826,
      3_120_000,
      1_100_000,
      'FIDC',
      ['approved', 'minted', 'repayMarker'],
    ])
  })

  it('amounts after steps 9 and 10', () => {
    expect(row(PHASE_3)).toEqual([
      100_000,
      1_509_174,
      1_191_200,
      888_800,
      8_990_826,
      3_120_000,
      0,
      'Burnt',
      ['approved', 'claimed', 'minted', 'repayMarker'],
    ])
  })

  it('the seven rows are rendered through formatAmount the same way the page would show them', () => {
    const sequences: ActionType[][] = [[], ['ApproveMint'], PHASE_1, PLEDGED, PHASE_2, REPAID, PHASE_3]
    const expected = [
      ['2,000', '15,000', '1,000', '0', '100,000', '40,000', '0'],
      ['2,000', '15,000', '1,000', '0', '100,000', '40,000', '0'],
      ['12,000', '15,091.74', '1,000', '0', '89,908.26', '40,000', '0'],
      ['12,000', '15,091.74', '9,800', '0', '89,908.26', '31,200', '0'],
      ['12,000', '15,091.74', '912', '8,888', '89,908.26', '31,200', '0'],
      ['1,000', '15,091.74', '912', '8,888', '89,908.26', '31,200', '11,000'],
      ['1,000', '15,091.74', '11,912', '8,888', '89,908.26', '31,200', '0'],
    ]
    expect(sequences).toHaveLength(expected.length)
    sequences.forEach((actions, i) => {
      const state = replay(actions)
      expect([
        formatAmount(state.bal.Debtor),
        formatAmount(state.bal.SCD),
        formatAmount(state.bal.FIDC),
        formatAmount(state.bal.Lender),
        formatAmount(state.allowance),
        formatAmount(state.credit),
        formatAmount(state.held),
      ]).toEqual(expected[i])
    })
  })

  it('matured is false in the rows "start" to "6 and 7", and true in the rows "8" and "9 and 10"', () => {
    for (const actions of [[], ['ApproveMint'], PHASE_1, PLEDGED, PHASE_2] as ActionType[][]) {
      expect(replay(actions).matured, actions.join(',')).toBe(false)
    }
    expect(replay(REPAID).matured).toBe(true)
    expect(replay(PHASE_3).matured).toBe(true)
  })
})

describe('the Cancel-then-SettleOrigination revert', () => {
  it('a Cancel returns the allowance to the FIDC, and a later SettleOrigination is disabled and changes nothing', () => {
    const cancelled = replay(['ApproveMint', 'Cancel'])
    expect(cancelled.bal.FIDC).toBe(100_000 + 10_000_000)
    expect(cancelled.allowance).toBe(0)
    expect(cancelled.cancelled).toBe(true)
    expect(isEnabled(cancelled, { type: 'SettleOrigination' })).toBe(false)
    expect(shownOnThePage(reduce(cancelled, { type: 'SettleOrigination' }))).toEqual(shownOnThePage(cancelled))
  })

  it('a Cancel leaves the commitment of the Lender and the balance of the Lender as they were', () => {
    const cancelled = replay(['ApproveMint', 'Cancel'])
    expect(cancelled.credit).toBe(4_000_000)
    expect(cancelled.bal.Lender).toBe(0)
  })
})

describe('the Pledge of HANDOFF.md section 6.1 (A3, steps 4 and 5)', () => {
  it('is enabled only when the loan is settled and the FIDC holds the CCB', () => {
    const enabledAfter: Array<[ActionType[], boolean]> = [
      [[], false],
      [['ApproveMint'], false],
      [PHASE_1, true],
      [PLEDGED, false],
      [PHASE_2, false],
      [[...PHASE_2, 'Mature'], false],
      [REPAID, false],
      [PHASE_3, false],
    ]
    for (const [actions, expected] of enabledAfter) {
      expect(isEnabled(replay(actions), { type: 'Pledge' }), actions.join(',')).toBe(expected)
    }
  })

  it('locks the CCB, takes the advance from the commitment of the Lender and gives it to the FIDC, in one step', () => {
    const settled = replay(PHASE_1)
    const pledged = reduce(settled, { type: 'Pledge' })
    expect(shownOnThePage(pledged)).toEqual({
      ...shownOnThePage(settled),
      pc: 'Pledged',
      ccb: 'Pledged',
      credit: settled.credit - CONSTANTS.A,
      bal: { ...settled.bal, FIDC: settled.bal.FIDC + CONSTANTS.A },
    })
    expect(pledged.credit).toBe(3_120_000)
    expect(pledged.bal.FIDC).toBe(980_000)
  })

  it('emits no named nullifier', () => {
    expect(replay(PLEDGED).nullifiers).toEqual(replay(PHASE_1).nullifiers)
  })

  it('is disabled and changes nothing when the commitment of the Lender is one centavo short of the advance', () => {
    const short = { ...replay(PHASE_1), credit: CONSTANTS.A - 1 }
    expect(isEnabled(short, { type: 'Pledge' })).toBe(false)
    expect(shownOnThePage(reduce(short, { type: 'Pledge' }))).toEqual(shownOnThePage(short))
  })

  it('is enabled when the commitment of the Lender is exactly the advance, and leaves a commitment of 0', () => {
    const exact = { ...replay(PHASE_1), credit: CONSTANTS.A }
    expect(isEnabled(exact, { type: 'Pledge' })).toBe(true)
    expect(reduce(exact, { type: 'Pledge' }).credit).toBe(0)
  })

  it('is disabled and changes nothing after the maturity date has passed', () => {
    const matured = { ...replay(PHASE_1), matured: true }
    expect(isEnabled(matured, { type: 'Pledge' })).toBe(false)
    expect(shownOnThePage(reduce(matured, { type: 'Pledge' }))).toEqual(shownOnThePage(matured))
  })

  it('a second Pledge is disabled and changes nothing', () => {
    const pledged = replay(PLEDGED)
    expect(isEnabled(pledged, { type: 'Pledge' })).toBe(false)
    expect(shownOnThePage(reduce(pledged, { type: 'Pledge' }))).toEqual(shownOnThePage(pledged))
  })
})

describe('the Redeem of HANDOFF.md section 6.1 (A3b, steps 6 and 7)', () => {
  it('is enabled only while the CCB is pledged', () => {
    const enabledAfter: Array<[ActionType[], boolean]> = [
      [[], false],
      [['ApproveMint'], false],
      [PHASE_1, false],
      [PLEDGED, true],
      [PHASE_2, false],
      [[...PHASE_2, 'Mature'], false],
      [REPAID, false],
      [PHASE_3, false],
    ]
    for (const [actions, expected] of enabledAfter) {
      expect(isEnabled(replay(actions), { type: 'Redeem' }), actions.join(',')).toBe(expected)
    }
  })

  it('pays the advance and the fee to the Lender and returns the CCB to the FIDC, in one step', () => {
    const pledged = replay(PLEDGED)
    const redeemed = reduce(pledged, { type: 'Redeem' })
    expect(shownOnThePage(redeemed)).toEqual({
      ...shownOnThePage(pledged),
      pc: 'Redeemed',
      ccb: 'FIDC',
      bal: { ...pledged.bal, FIDC: pledged.bal.FIDC - CONSTANTS.R, Lender: pledged.bal.Lender + CONSTANTS.R },
    })
    expect(redeemed.bal.FIDC).toBe(91_200)
    expect(redeemed.bal.Lender).toBe(888_800)
  })

  it('does not return the advance to the commitment of the Lender, and emits no named nullifier', () => {
    const redeemed = replay(PHASE_2)
    expect(redeemed.credit).toBe(CONSTANTS.LC - CONSTANTS.A)
    expect(redeemed.nullifiers).toEqual(replay(PHASE_1).nullifiers)
  })

  it('is disabled and changes nothing when the FIDC is one centavo short of the redemption', () => {
    const pledged = replay(PLEDGED)
    const short = { ...pledged, bal: { ...pledged.bal, FIDC: CONSTANTS.R - 1 } }
    expect(isEnabled(short, { type: 'Redeem' })).toBe(false)
    expect(shownOnThePage(reduce(short, { type: 'Redeem' }))).toEqual(shownOnThePage(short))
  })

  it('is enabled when the FIDC has exactly the redemption, and leaves the FIDC a balance of 0', () => {
    const pledged = replay(PLEDGED)
    const exact = { ...pledged, bal: { ...pledged.bal, FIDC: CONSTANTS.R } }
    expect(isEnabled(exact, { type: 'Redeem' })).toBe(true)
    expect(reduce(exact, { type: 'Redeem' }).bal.FIDC).toBe(0)
  })

  it('is disabled and changes nothing after the maturity date has passed', () => {
    const matured = { ...replay(PLEDGED), matured: true }
    expect(isEnabled(matured, { type: 'Redeem' })).toBe(false)
    expect(shownOnThePage(reduce(matured, { type: 'Redeem' }))).toEqual(shownOnThePage(matured))
  })

  it('a second Redeem is disabled and changes nothing', () => {
    const redeemed = replay(PHASE_2)
    expect(isEnabled(redeemed, { type: 'Redeem' })).toBe(false)
    expect(shownOnThePage(reduce(redeemed, { type: 'Redeem' }))).toEqual(shownOnThePage(redeemed))
  })
})

describe('Phase 3 needs the Redeem', () => {
  it('Mature, MakeRepayment and SettleMaturity are disabled and change nothing while the loan is settled and not pledged', () => {
    const settled = replay(PHASE_1)
    for (const type of ['Mature', 'MakeRepayment', 'SettleMaturity'] as ActionType[]) {
      expect(isEnabled(settled, { type }), type).toBe(false)
      expect(shownOnThePage(reduce(settled, { type })), type).toEqual(shownOnThePage(settled))
    }
    expect(shownOnThePage(replay([...PHASE_1, 'Mature', 'MakeRepayment', 'SettleMaturity']))).toEqual(shownOnThePage(settled))
  })

  it('Mature, MakeRepayment and SettleMaturity are disabled and change nothing while the CCB is pledged', () => {
    const pledged = replay(PLEDGED)
    for (const type of ['Mature', 'MakeRepayment', 'SettleMaturity'] as ActionType[]) {
      expect(isEnabled(pledged, { type }), type).toBe(false)
      expect(shownOnThePage(reduce(pledged, { type })), type).toEqual(shownOnThePage(pledged))
    }
  })

  it('Mature and MakeRepayment are enabled once the CCB is redeemed', () => {
    const redeemed = replay(PHASE_2)
    expect(isEnabled(redeemed, { type: 'Mature' })).toBe(true)
    expect(isEnabled(redeemed, { type: 'MakeRepayment' })).toBe(true)
    expect(isEnabled(redeemed, { type: 'SettleMaturity' })).toBe(false)
  })

  it('Mature changes only matured, and a second Mature is disabled', () => {
    const redeemed = replay(PHASE_2)
    const matured = reduce(redeemed, { type: 'Mature' })
    expect(shownOnThePage(matured)).toEqual({ ...shownOnThePage(redeemed), matured: true })
    expect(isEnabled(matured, { type: 'Mature' })).toBe(false)
  })
})

describe('SettleMaturity before Mature', () => {
  it('is disabled and a no-op when the loan is repaid but the maturity date has not passed', () => {
    const repaidNotMatured = replay([...PHASE_2, 'MakeRepayment'])
    expect(repaidNotMatured.pc).toBe('Repaid')
    expect(repaidNotMatured.matured).toBe(false)
    expect(isEnabled(repaidNotMatured, { type: 'SettleMaturity' })).toBe(false)
    expect(shownOnThePage(reduce(repaidNotMatured, { type: 'SettleMaturity' }))).toEqual(
      shownOnThePage(repaidNotMatured),
    )
  })
})

describe('the conservation invariant of HANDOFF.md section 6.2', () => {
  it('Debtor + SCD + FIDC + Lender + allowance + commitment + held = 15,800,000 in every one of the 11 reachable states', () => {
    const seen: DomainState[] = []
    const seenKeys = new Set<string>()
    const queue: DomainState[] = [initialState()]
    while (queue.length > 0) {
      const state = queue.pop() as DomainState
      const key = JSON.stringify({ ...shownOnThePage(state), pc: state.pc, cancelled: state.cancelled, matured: state.matured })
      if (seenKeys.has(key)) continue
      seenKeys.add(key)
      seen.push(state)
      for (const type of ALL_ACTIONS) queue.push(reduce(state, { type }))
    }
    expect(seen.length).toBe(11)
    for (const state of seen) {
      expect(
        state.bal.Debtor + state.bal.SCD + state.bal.FIDC + state.bal.Lender + state.allowance + state.credit + state.held,
      ).toBe(15_800_000)
    }
    expect(seen.filter((state) => state.ccb === 'Pledged')).toHaveLength(1)
    expect(seen.filter((state) => state.pc === 'Redeemed')).toHaveLength(2)
  })
})

describe('the optional amounts argument', () => {
  const amounts: DealAmounts = { ...CONSTANTS, F0: 10_000, A: 500_000, R: 505_000, LC: 600_000 }
  const replayWith = (actions: ActionType[]) =>
    actions.reduce((state, type) => reduce(state, { type }, amounts), initialState(amounts))

  it('initialState starts the FIDC at the F0 and the commitment at the LC of the amounts it is given', () => {
    const start = initialState(amounts)
    expect(start.bal).toEqual({ Debtor: amounts.D0, SCD: amounts.S0, FIDC: 10_000, Lender: 0 })
    expect(start.credit).toBe(600_000)
  })

  it('reduce pledges and redeems with the A and the R of the amounts it is given', () => {
    const pledged = replayWith(PLEDGED)
    expect(pledged.bal.FIDC).toBe(510_000)
    expect(pledged.credit).toBe(100_000)
    const redeemed = replayWith(PHASE_2)
    expect(redeemed.bal.FIDC).toBe(5_000)
    expect(redeemed.bal.Lender).toBe(505_000)
    expect(redeemed.credit).toBe(100_000)
  })

  it('isEnabled compares the commitment with the A, and the balance of the FIDC with the R, of the amounts it is given', () => {
    const settled = replay(PHASE_1)
    expect(isEnabled(settled, { type: 'Pledge' })).toBe(true)
    expect(isEnabled(settled, { type: 'Pledge' }, { ...CONSTANTS, A: CONSTANTS.LC })).toBe(true)
    expect(isEnabled(settled, { type: 'Pledge' }, { ...CONSTANTS, A: CONSTANTS.LC + 1 })).toBe(false)

    const pledged = replay(PLEDGED)
    expect(isEnabled(pledged, { type: 'Redeem' })).toBe(true)
    expect(isEnabled(pledged, { type: 'Redeem' }, { ...CONSTANTS, R: pledged.bal.FIDC })).toBe(true)
    expect(isEnabled(pledged, { type: 'Redeem' }, { ...CONSTANTS, R: pledged.bal.FIDC + 1 })).toBe(false)
  })

  it('reduce changes nothing when the action is disabled under the amounts it is given', () => {
    const settled = replay(PHASE_1)
    const tooLarge = { ...CONSTANTS, A: CONSTANTS.LC + 1 }
    expect(shownOnThePage(reduce(settled, { type: 'Pledge' }, tooLarge))).toEqual(shownOnThePage(settled))
  })
})

describe('reduce on inputs outside the TLA+ model', () => {
  it('a nonsense action type is never enabled and changes nothing', () => {
    const s = initialState()
    expect(isEnabled(s, { type: 'Nonsense' as ActionType })).toBe(false)
    expect(shownOnThePage(reduce(s, { type: 'Nonsense' as ActionType }))).toEqual(shownOnThePage(s))
  })

  it('a missing action type changes nothing and throws nothing', () => {
    const s = initialState()
    expect(() => reduce(s, {} as never)).not.toThrow()
    expect(shownOnThePage(reduce(s, {} as never))).toEqual(shownOnThePage(s))
  })
})

describe('no shared state between calls', () => {
  it('two separate initialState() calls are deep-equal but not the same object, including bal', () => {
    const a = initialState()
    const b = initialState()
    expect(a).not.toBe(b)
    expect(a.bal).not.toBe(b.bal)
    expect(shownOnThePage(a)).toEqual(shownOnThePage(b))
  })

  it('replaying all 9 action types in a fixed order from two separate initialState() calls agrees at every step', () => {
    let left = initialState()
    let right = initialState()
    for (const type of ALL_ACTIONS) {
      left = reduce(left, { type })
      right = reduce(right, { type })
      expect(shownOnThePage(left)).toEqual(shownOnThePage(right))
    }
    expect(left.pc).toBe('Closed')
  })

  it('a Pledge and a Redeem do not change the state or the bal that they receive', () => {
    const settled = replay(PHASE_1)
    const settledBefore = JSON.stringify(settled)
    const pledged = reduce(settled, { type: 'Pledge' })
    expect(JSON.stringify(settled)).toBe(settledBefore)
    expect(pledged.bal).not.toBe(settled.bal)

    const pledgedBefore = JSON.stringify(pledged)
    const redeemed = reduce(pledged, { type: 'Redeem' })
    expect(JSON.stringify(pledged)).toBe(pledgedBefore)
    expect(redeemed.bal).not.toBe(pledged.bal)
  })
})

describe('CONSTANTS', () => {
  it('holds the section 2 values in centavos', () => {
    expect(CONSTANTS).toEqual({
      L: 1_000_000,
      F: 1_100_000,
      P: 1_009_174,
      C: 10_000_000,
      D0: 200_000,
      S0: 1_500_000,
      F0: 100_000,
      A: 880_000,
      R: 888_800,
      LC: 4_000_000,
    })
  })

  it('A is 80% of F, R is A and the fixed fee, and F0 + A covers R', () => {
    expect(CONSTANTS.A).toBe((CONSTANTS.F * 80) / 100)
    expect(CONSTANTS.R).toBe(CONSTANTS.A + LOAN.fee)
    expect(loanFee(CONSTANTS)).toBe(8_800)
    expect(CONSTANTS.F0 + CONSTANTS.A).toBeGreaterThanOrEqual(CONSTANTS.R)
  })
})
