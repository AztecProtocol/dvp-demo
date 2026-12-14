import { describe, expect, it } from 'vitest'
import { CONSTANTS, LOAN, initialState, isEnabled, loanFee, reduce } from '../src/domain'
import type { ActionType, DomainState } from '../src/domain'
import pageModel from './page-model.json'

interface ModelState {
  pc: string
  bal: { Debtor: number; SCD: number; FIDC: number; Lender: number }
  allowance: number
  credit: number
  held: number
  ccb: string
  nullifiers: string[]
  cancelled: boolean
  matured: boolean
}

const ACTIONS = pageModel.actions as ActionType[]
const MODEL_STATES = pageModel.states as ModelState[]

function shownOnThePage(state: DomainState): ModelState {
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

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const inner of Object.values(value)) deepFreeze(inner)
  }
  return value
}

function replay(actions: ActionType[]): DomainState {
  return actions.reduce((state, type) => reduce(state, { type }), initialState())
}

function pathTo(target: number): ActionType[] {
  const paths = new Map<number, ActionType[]>([[0, []]])
  const queue = [0]
  while (queue.length > 0) {
    const from = queue.shift() as number
    for (const step of pageModel.transitions) {
      if (step.from === from && step.enabled && !paths.has(step.to)) {
        paths.set(step.to, [...(paths.get(from) as ActionType[]), step.action as ActionType])
        queue.push(step.to)
      }
    }
  }
  return paths.get(target) as ActionType[]
}

describe('the constants of HANDOFF.md section 2, in centavos', () => {
  it('has the ten constants', () => {
    expect(CONSTANTS).toMatchObject(pageModel.constants)
    expect(Object.keys(CONSTANTS).sort()).toEqual(Object.keys(pageModel.constants).sort())
    expect(CONSTANTS.P).toBe(1_009_174)
    expect(CONSTANTS.A).toBe((CONSTANTS.F * 80) / 100)
    expect(CONSTANTS.R).toBe(CONSTANTS.A + LOAN.fee)
  })

  it('has the loan value of the model: a fixed fee of R$ 88', () => {
    expect(LOAN).toEqual(pageModel.loan)
    expect(LOAN.fee).toBe(8_800)
    expect(CONSTANTS.R).toBe(888_800)
  })

  it('reads the fee of a deal from its advance and its redemption', () => {
    expect(loanFee(CONSTANTS)).toBe(LOAN.fee)
    expect(loanFee({ A: 872, R: 880 })).toBe(8)
    expect(loanFee({ A: 500, R: 500 })).toBe(0)
  })
})

describe('reduce agrees with the TLA+ page model', () => {
  it('starts in the first state of the model', () => {
    expect(shownOnThePage(initialState())).toEqual(MODEL_STATES[0])
  })

  it('reaches each state of the model by the path of the model', () => {
    MODEL_STATES.forEach((expected, index) => {
      expect(shownOnThePage(replay(pathTo(index)))).toEqual(expected)
    })
  })

  describe.each(pageModel.transitions)('state $from, action $action', ({ from, action, enabled, to }) => {
    const type = action as ActionType

    it(enabled ? 'is enabled and gives the next state of the model' : 'is not enabled and changes nothing', () => {
      const before = replay(pathTo(from))
      expect(isEnabled(before, { type })).toBe(enabled)
      expect(shownOnThePage(reduce(before, { type }))).toEqual(MODEL_STATES[to])
    })

    it('does not change the state that it receives', () => {
      const before = deepFreeze(replay(pathTo(from)))
      const snapshot = JSON.stringify(shownOnThePage(before))
      reduce(before, { type })
      expect(JSON.stringify(shownOnThePage(before))).toBe(snapshot)
    })
  })

  it('reaches no state that the model does not have', () => {
    const known = new Set(MODEL_STATES.map((state) => JSON.stringify(state)))
    const seen = new Set<string>()
    const queue = [initialState()]
    while (queue.length > 0) {
      const state = queue.pop() as DomainState
      const key = JSON.stringify(shownOnThePage(state))
      if (seen.has(key)) continue
      seen.add(key)
      expect(known.has(key)).toBe(true)
      for (const type of ACTIONS) queue.push(reduce(state, { type }))
    }
    expect(seen.size).toBe(MODEL_STATES.length)
  })
})

describe('the table of HANDOFF.md section 6.2', () => {
  const row = (actions: ActionType[]) => {
    const state = shownOnThePage(replay(actions))
    return [
      state.bal.Debtor,
      state.bal.SCD,
      state.bal.FIDC,
      state.bal.Lender,
      state.allowance,
      state.credit,
      state.held,
      state.ccb,
      state.nullifiers,
    ]
  }
  const PHASE_1: ActionType[] = ['ApproveMint', 'SettleOrigination']
  const PHASE_2: ActionType[] = [...PHASE_1, 'Pledge', 'Redeem']
  const TOTAL = 15_800_000

  it('start', () => {
    expect(row([])).toEqual([200_000, 1_500_000, 100_000, 0, 10_000_000, 4_000_000, 0, 'None', []])
  })

  it('after step 1', () => {
    expect(row(['ApproveMint'])).toEqual([200_000, 1_500_000, 100_000, 0, 10_000_000, 4_000_000, 0, 'None', ['approved']])
  })

  it('after steps 2 and 3', () => {
    expect(row(PHASE_1)).toEqual([
      1_200_000, 1_509_174, 100_000, 0, 8_990_826, 4_000_000, 0, 'FIDC', ['approved', 'minted'],
    ])
  })

  it('after steps 4 and 5', () => {
    expect(row([...PHASE_1, 'Pledge'])).toEqual([
      1_200_000, 1_509_174, 980_000, 0, 8_990_826, 3_120_000, 0, 'Pledged', ['approved', 'minted'],
    ])
  })

  it('after steps 6 and 7', () => {
    expect(row(PHASE_2)).toEqual([
      1_200_000, 1_509_174, 91_200, 888_800, 8_990_826, 3_120_000, 0, 'FIDC', ['approved', 'minted'],
    ])
  })

  it('after step 8', () => {
    expect(row([...PHASE_2, 'Mature', 'MakeRepayment'])).toEqual([
      100_000, 1_509_174, 91_200, 888_800, 8_990_826, 3_120_000, 1_100_000, 'FIDC', ['approved', 'minted', 'repayMarker'],
    ])
  })

  it('after steps 9 and 10', () => {
    expect(row([...PHASE_2, 'Mature', 'MakeRepayment', 'SettleMaturity'])).toEqual([
      100_000, 1_509_174, 1_191_200, 888_800, 8_990_826, 3_120_000, 0, 'Burnt', ['approved', 'claimed', 'minted', 'repayMarker'],
    ])
  })

  it('has the same total of money in each state', () => {
    for (const state of MODEL_STATES) {
      const { Debtor, SCD, FIDC, Lender } = state.bal
      expect(Debtor + SCD + FIDC + Lender + state.allowance + state.credit + state.held).toBe(TOTAL)
    }
  })

  it('the claim fails before the maturity date', () => {
    const repaid = replay([...PHASE_2, 'MakeRepayment'])
    expect(repaid.pc).toBe('Repaid')
    expect(isEnabled(repaid, { type: 'SettleMaturity' })).toBe(false)
    expect(shownOnThePage(reduce(repaid, { type: 'SettleMaturity' }))).toEqual(shownOnThePage(repaid))
  })

  it('the repayment and the claim fail while the CCB is pledged', () => {
    const pledged = replay([...PHASE_1, 'Pledge'])
    for (const type of ['MakeRepayment', 'Mature', 'SettleMaturity', 'Pledge'] as ActionType[]) {
      expect(isEnabled(pledged, { type })).toBe(false)
      expect(shownOnThePage(reduce(pledged, { type }))).toEqual(shownOnThePage(pledged))
    }
  })

  it('the pledge fails when the commitment of the Lender does not cover the advance', () => {
    const settled = { ...replay(PHASE_1), credit: CONSTANTS.A - 1 }
    expect(isEnabled(settled, { type: 'Pledge' })).toBe(false)
    expect(reduce(settled, { type: 'Pledge' })).toBe(settled)
  })

  it('the redeem fails when the FIDC does not have the redemption', () => {
    const pledged = replay([...PHASE_1, 'Pledge'])
    const short = { ...pledged, bal: { ...pledged.bal, FIDC: CONSTANTS.R - 1 } }
    expect(isEnabled(short, { type: 'Redeem' })).toBe(false)
    expect(reduce(short, { type: 'Redeem' })).toBe(short)
  })

  it('a Cancel returns the allowance to the FIDC, and the Settle then changes nothing', () => {
    const cancelled = replay(['ApproveMint', 'Cancel'])
    expect(cancelled.bal.FIDC).toBe(100_000 + 10_000_000)
    expect(cancelled.allowance).toBe(0)
    expect(isEnabled(cancelled, { type: 'SettleOrigination' })).toBe(false)
    expect(shownOnThePage(reduce(cancelled, { type: 'SettleOrigination' }))).toEqual(shownOnThePage(cancelled))
  })
})
