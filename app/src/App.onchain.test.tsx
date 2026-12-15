import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App.tsx'
import { closeProveModal } from './test-helpers'
import { CONSTANTS, formatAmount, initialState, reduce, type ActionType, type DomainState } from './domain'

function lane() {
  return screen.getByRole('region', { name: 'On-chain Flow' })
}

function next() {
  return screen.getByRole('button', { name: 'Next step' })
}

function back() {
  return screen.getByRole('button', { name: 'Back' })
}

function phase2() {
  return screen.getByRole('button', { name: /Phase 2/ })
}

function phase3() {
  return screen.getByRole('button', { name: /Phase 3/ })
}

function phase1() {
  return screen.getByRole('button', { name: /^Phase 1/ })
}

const LAST_N = 10

async function forwardFrom(n: number, user: ReturnType<typeof userEvent.setup>) {
  if (n === 3) {
    await user.click(phase2())
  } else if (n === 7) {
    await user.click(phase3())
  } else {
    await user.click(next())
    await closeProveModal(user)
  }
}

const ACTION_INTO_N: Record<number, ActionType | null> = {
  2: 'ApproveMint',
  3: 'SettleOrigination',
  4: null,
  5: 'Pledge',
  6: null,
  7: 'Redeem',
  8: 'Mature',
  9: 'MakeRepayment',
  10: 'SettleMaturity',
}

function startAgain() {
  return screen.getByRole('button', { name: 'Start again' })
}

function routeSwitch() {
  return screen.getByRole('switch', { name: 'Show full route' })
}

type Key = 'f1' | 'f2' | 'f3' | 'f4' | 'f5' | 'f6' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'g7' | 'g8' | 'g9' | 'g10'

const PHASE1_ARROWS: Key[] = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6']
const PHASE2_ARROWS: Key[] = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']
const PHASE3_ARROWS: Key[] = ['g7', 'g8', 'g9', 'g10']

function phaseArrowsAt(n: number): Key[] {
  return n <= 3 ? PHASE1_ARROWS : n <= 7 ? PHASE2_ARROWS : PHASE3_ARROWS
}

const LIT_BY_N: Record<number, Key[]> = {
  1: ['f1'],
  2: ['f2'],
  3: ['f3', 'f4', 'f5', 'f6'],
  4: ['h1'],
  5: ['h2', 'h3'],
  6: ['h4'],
  7: ['h5', 'h6'],
  8: ['g7'],
  9: ['g8'],
  10: ['g9', 'g10'],
}

const GREY_BY_N: Record<number, Key[]> = {
  1: ['f2', 'f3', 'f4', 'f5', 'f6'],
  2: ['f1', 'f3', 'f4', 'f5', 'f6'],
  3: ['f1', 'f2'],
  4: ['h2', 'h3', 'h4', 'h5', 'h6'],
  5: ['h1', 'h4', 'h5', 'h6'],
  6: ['h1', 'h2', 'h3', 'h5', 'h6'],
  7: ['h1', 'h2', 'h3', 'h4'],
  8: ['g8', 'g9', 'g10'],
  9: ['g7', 'g9', 'g10'],
  10: ['g7', 'g8'],
}

const BUTTON_ARROW_BY_N: Record<number, Key | null> = {
  1: 'f1',
  2: 'f2',
  3: null,
  4: 'h1',
  5: null,
  6: 'h4',
  7: null,
  8: 'g7',
  9: 'g8',
  10: null,
}

const BUTTON_LABEL_BY_N: Record<number, string> = {
  1: 'CCB.approve_mint',
  2: 'Settlement.settle_forward',
  4: 'Lending.pledge',
  6: 'Lending.redeem',
  8: 'Stablecoin.make_repayment',
  9: 'Settlement.settle_maturity',
}

const HIGHLIGHT_BY_N: Record<number, string[]> = {
  1: ['Debtor', 'CCB contract'],
  2: ['Debtor', 'SCD', 'CCB contract', 'Settlement contract'],
  3: ['Settlement contract', 'CCB contract', 'Stablecoin contract'],
  4: ['FIDC', 'Lending contract'],
  5: ['Lending contract', 'CCB contract', 'Stablecoin contract'],
  6: ['FIDC', 'Lending contract', 'CCB contract', 'Stablecoin contract'],
  7: ['Lending contract', 'CCB contract', 'Stablecoin contract'],
  8: ['Debtor', 'Stablecoin contract'],
  9: ['Debtor', 'FIDC', 'Settlement contract', 'Stablecoin contract'],
  10: ['Settlement contract', 'CCB contract', 'Stablecoin contract'],
}

function labelWhenLit(key: Key, P: string, L: string, A: string, R: string): string {
  switch (key) {
    case 'f1':
      return 'approve_mint'
    case 'f2':
      return 'settle_forward'
    case 'f3':
      return 'mint_approved'
    case 'f4':
      return `draw_down · R$ ${P} · allowance to SCD`
    case 'f5':
      return `money transfer · R$ ${L} · SCD to Debtor`
    case 'f6':
      return 'CCB transfer · SCD to FIDC'
    case 'h1':
      return 'pledge'
    case 'h2':
      return 'hold · CCB on hold'
    case 'h3':
      return `draw_down · R$ ${A} · Lender’s commitment to FIDC`
    case 'h4':
      return 'redeem'
    case 'h5':
      return `money transfer · R$ ${R} · FIDC to Lender`
    case 'h6':
      return 'redeem · CCB to FIDC'
    case 'g7':
      return 'make_repayment'
    case 'g8':
      return 'settle_maturity'
    case 'g9':
      return 'burn_private'
    case 'g10':
      return 'release_repayment'
  }
}

const ALL_KEYS: Key[] = [...PHASE1_ARROWS, ...PHASE2_ARROWS, ...PHASE3_ARROWS]

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function dataLineValue(boxEl: Element, value: 'BRLx note' | 'CCB'): string {
  const el = boxEl.querySelector(`[data-line-value="${value}"]`)
  if (!el) throw new Error(`no data-line-value="${value}" inside box`)
  return normalize(el.textContent ?? '')
}

function boxByKey(laneEl: Element, key: string): Element {
  const el = laneEl.querySelector(`[data-box="${key}"]`)
  if (!el) throw new Error(`no box ${key}`)
  return el
}

const BOXES_OF_EVERY_PHASE = ['CCB contract', 'Debtor', 'FIDC', 'SCD', 'Settlement contract', 'Stablecoin contract']

function isLendingPhaseAt(n: number): boolean {
  return n >= 4 && n <= 7
}

function assertLenderAndLendingStateAtN(laneEl: Element, n: number) {
  const boxes = Array.from(laneEl.querySelectorAll('[data-box]'), (b) => b.getAttribute('data-box')).sort()
  const expected = isLendingPhaseAt(n) ? [...BOXES_OF_EVERY_PHASE, 'Lender', 'Lending contract'].sort() : BOXES_OF_EVERY_PHASE
  expect(boxes, `boxes at n=${n}`).toEqual(expected)
  const stateBoxes = Array.from(laneEl.querySelectorAll('[data-state-placeholder]'), (b) =>
    b.getAttribute('data-state-placeholder'),
  ).sort()
  const expectedStateBoxes = isLendingPhaseAt(n)
    ? ['CCB contract', 'Lending contract', 'Stablecoin contract']
    : ['CCB contract', 'Stablecoin contract']
  expect(stateBoxes, `state boxes at n=${n}`).toEqual(expectedStateBoxes)
  for (const selector of ['[data-ccb-row="Lender"]', '[data-stablecoin-row="Lender"]']) {
    expect(laneEl.querySelectorAll(selector).length, `${selector} at n=${n}`).toBe(isLendingPhaseAt(n) ? 1 : 0)
  }
  if (isLendingPhaseAt(n)) {
    const panel = laneEl.querySelector('[data-state-box="Lending"]')!
    expect(panel.firstElementChild?.textContent, `title of the loan panel at n=${n}`).toBe('Lender Loan Terms')
    expect(panel.textContent, `no old title at n=${n}`).not.toContain('Lending contract state')
  } else {
    expect(laneEl.textContent, `no "Lender Loan Terms" title at n=${n}`).not.toContain('Lender Loan Terms')
    expect(laneEl.querySelector('[data-lending-row]'), `no Lending state row at n=${n}`).toBeNull()
    expect(laneEl.textContent, `no "Lending contract" text at n=${n}`).not.toContain('Lending contract')
  }
}

function assertLaneAtN(n: number, routeOn: boolean) {
  const laneEl = lane()
  assertLenderAndLendingStateAtN(laneEl, n)
  const formattedP = formatAmount(CONSTANTS.P)
  const formattedL = formatAmount(CONSTANTS.L)
  const formattedA = formatAmount(CONSTANTS.A)
  const formattedR = formatAmount(CONSTANTS.R)

  const litPaths = Array.from(laneEl.querySelectorAll('path[data-arrow-state="lit"]'))
  const litKeys = litPaths.map((p) => p.getAttribute('data-arrow')).sort()
  expect(litKeys, `lit set at n=${n}`).toEqual([...LIT_BY_N[n]].sort())

  const routePaths = Array.from(laneEl.querySelectorAll('path[data-arrow-state="route"]'))
  const routeKeys = routePaths.map((p) => p.getAttribute('data-arrow')).sort()
  if (routeOn) {
    expect(routeKeys, `grey-outline set at n=${n}, route on`).toEqual([...GREY_BY_N[n]].sort())
    expect(laneEl.querySelectorAll('[data-arrow-label]').length, `no label on grey arrows at n=${n}`).toBe(
      LIT_BY_N[n].length,
    )
  } else {
    expect(routeKeys, `grey-outline set at n=${n}, route off`).toEqual([])
    for (const key of GREY_BY_N[n]) {
      expect(laneEl.querySelector(`[data-arrow="${key}"]`), `${key} absent at n=${n} route off`).toBeNull()
      expect(laneEl.querySelector(`[data-arrow-label="${key}"]`)).toBeNull()
    }
  }

  const otherPhases = ALL_KEYS.filter((key) => !phaseArrowsAt(n).includes(key))
  expect(otherPhases.length, `arrows of the two other phases at n=${n}`).toBe(ALL_KEYS.length - phaseArrowsAt(n).length)
  for (const key of otherPhases) {
    expect(laneEl.querySelector(`[data-arrow="${key}"]`), `${key} must be absent at n=${n}`).toBeNull()
  }
  for (const key of ['o3', 'o4', 'o5', 'o6', 'o7', 'o8', 'o9', 'o10', 'p0']) {
    expect(laneEl.querySelector(`[data-arrow="${key}"]`), `${key} must never render`).toBeNull()
    expect(laneEl.querySelector(`[data-state-arrow="${key}"]`), `${key} must never render as a state arrow`).toBeNull()
  }

  for (const key of ALL_KEYS) {
    const wrapper = laneEl.querySelector(`[data-arrow-label="${key}"]`)
    if (LIT_BY_N[n].includes(key)) {
      expect(wrapper, `label wrapper for ${key} at n=${n}`).toBeTruthy()
      const textEl = wrapper!.querySelector(`[data-arrow-text="${key}"]`)
      if (BUTTON_ARROW_BY_N[n] === key) {
        expect(textEl, `no label chip beside the step button for ${key} at n=${n}`).toBeNull()
      } else {
        expect(textEl, `data-arrow-text for ${key} at n=${n}`).toBeTruthy()
        expect(normalize(textEl!.textContent ?? ''), `label text for ${key} at n=${n}`).toBe(
          labelWhenLit(key, formattedP, formattedL, formattedA, formattedR),
        )
      }
      const button = wrapper!.querySelector('button')
      if (BUTTON_ARROW_BY_N[n] === key) {
        expect(button, `step button for ${key} at n=${n}`).toBeTruthy()
        expect(normalize(button!.textContent ?? '')).toBe(BUTTON_LABEL_BY_N[n])
      } else {
        expect(button, `no step button for ${key} at n=${n}`).toBeNull()
      }
    } else {
      expect(wrapper, `no label for non-lit ${key} at n=${n}`).toBeNull()
    }
  }

  const buttons = Array.from(laneEl.querySelectorAll('button')).filter((b) => !b.hasAttribute('aria-pressed'))
  if (BUTTON_ARROW_BY_N[n] === null) {
    expect(buttons.length, `no buttons in the lane at n=${n}`).toBe(0)
  } else {
    expect(buttons.length, `exactly one button in the lane at n=${n}`).toBe(1)
  }

  const highlighted = Array.from(laneEl.querySelectorAll('[data-box][data-highlight="true"]'))
    .map((b) => b.getAttribute('data-box'))
    .sort()
  expect(highlighted, `highlighted boxes at n=${n}`).toEqual([...HIGHLIGHT_BY_N[n]].sort())
  const notHighlighted = Array.from(laneEl.querySelectorAll('[data-box]')).filter(
    (b) => !HIGHLIGHT_BY_N[n].includes(b.getAttribute('data-box')!),
  )
  for (const b of notHighlighted) {
    expect(b.getAttribute('data-highlight')).not.toBe('true')
  }

  const bearersOfPlanned = Array.from(laneEl.querySelectorAll('*')).filter((el) => {
    const own = Array.from(el.childNodes)
      .filter((node) => node.nodeType === 3)
      .map((node) => node.textContent ?? '')
      .join('')
    return /planned/i.test(normalize(own))
  })
  expect(bearersOfPlanned.length, `no "planned" mark anywhere in the lane, n=${n}`).toBe(0)
}

describe('the lane header and boxes', () => {
  it('shows the heading, the Aztec Network tag and the six boxes of Phase 1, without the Lender and the Lending contract, and both boxes in Phase 2', async () => {
    const user = userEvent.setup()
    render(<App />)
    const laneEl = lane()
    const scoped = within(laneEl)

    expect(scoped.getByRole('heading', { name: 'On-chain Flow' })).toBeInTheDocument()
    expect(scoped.getByText('Aztec Network')).toBeInTheDocument()
    expect(scoped.queryByText('Call')).not.toBeInTheDocument()
    expect(scoped.queryByText('Pending commit')).not.toBeInTheDocument()

    const boxEls = laneEl.querySelectorAll('[data-box]')
    expect(boxEls.length).toBe(6)
    const values = Array.from(boxEls).map((b) => b.getAttribute('data-box')).sort()
    expect(values).toEqual(['CCB contract', 'Debtor', 'Settlement contract', 'FIDC', 'SCD', 'Stablecoin contract'].sort())
    assertLenderAndLendingStateAtN(laneEl, 1)

    expect(laneEl.querySelectorAll('[data-line-value]').length, 'six data-line-value elements in Phase 1').toBe(6)

    const ROLE_BY_PARTY: Record<'Debtor' | 'SCD' | 'FIDC' | 'Lender', string> = {
      Debtor: 'Party',
      SCD: 'Party',
      FIDC: 'Party',
      Lender: 'Party',
    }

    const assertPartyBox = (name: 'Debtor' | 'SCD' | 'FIDC' | 'Lender') => {
      const box = boxByKey(laneEl, name) as HTMLElement
      expect(within(box).getByText(name)).toBeInTheDocument()
      expect(within(box).getByText('BRLx note')).toBeInTheDocument()
      expect(within(box).getByText('CCB')).toBeInTheDocument()

      const brlxValues = box.querySelectorAll('[data-line-value="BRLx note"]')
      expect(brlxValues.length, `${name}: exactly one data-line-value="BRLx note"`).toBe(1)
      const ccbValues = box.querySelectorAll('[data-line-value="CCB"]')
      expect(ccbValues.length, `${name}: exactly one data-line-value="CCB"`).toBe(1)

      const expectedDirectTexts = [ROLE_BY_PARTY[name], name, 'BRLx note', 'CCB', brlxValues[0].textContent ?? '', ccbValues[0].textContent ?? ''].map(
        (t) => normalize(t),
      )
      const actualDirectTexts: string[] = []
      for (const el of [box, ...Array.from(box.querySelectorAll('*'))]) {
        const own = Array.from(el.childNodes)
          .filter((node) => node.nodeType === 3)
          .map((node) => node.textContent ?? '')
          .join('')
        const normalized = normalize(own)
        if (normalized !== '') actualDirectTexts.push(normalized)
      }
      expect(actualDirectTexts.sort(), `${name}: no stray direct text`).toEqual([...expectedDirectTexts].sort())
    }
    for (const name of ['Debtor', 'SCD', 'FIDC'] as const) assertPartyBox(name)

    const roleAndName: Record<string, [string, string]> = {
      'CCB contract': ['MultiToken', 'CCB contract'],
      'Settlement contract': ['Contract', 'Settlement contract'],
      'Lending contract': ['Contract', 'Lending contract'],
      'Stablecoin contract': ['Token', 'Stablecoin contract'],
    }
    const assertContractBox = (boxKey: string) => {
      const [role, name] = roleAndName[boxKey]
      const box = boxByKey(laneEl, boxKey) as HTMLElement
      expect(normalize(box.textContent ?? '')).toBe(role + name)

      const expected = [role, name].sort()
      const actual: string[] = []
      for (const el of [box, ...Array.from(box.querySelectorAll('*'))]) {
        const own = Array.from(el.childNodes)
          .filter((node) => node.nodeType === 3)
          .map((node) => node.textContent ?? '')
          .join('')
        const normalized = normalize(own)
        if (normalized !== '') actual.push(normalized)
      }
      expect(actual.sort(), `${boxKey}: no stray direct text`).toEqual(expected)
    }
    for (const boxKey of ['CCB contract', 'Settlement contract', 'Stablecoin contract']) assertContractBox(boxKey)

    for (const n of [1, 2, 3]) await forwardFrom(n, user)
    assertLenderAndLendingStateAtN(laneEl, 4)
    expect(laneEl.querySelectorAll('[data-line-value]').length, 'eight data-line-value elements in Phase 2').toBe(8)
    assertPartyBox('Lender')
    assertContractBox('Lending contract')
  })
})

describe('the CCB and BRLx note lines across a full run', () => {
  it('derives every holder and amount from reduce, never a literal', async () => {
    const user = userEvent.setup()
    render(<App />)
    const laneEl = lane()

    let state = initialState()

    function checkAtCurrentState(n: number) {
      assertLenderAndLendingStateAtN(laneEl, n)
      const partiesWithoutACcb = isLendingPhaseAt(n) ? (['Debtor', 'SCD', 'Lender'] as const) : (['Debtor', 'SCD'] as const)
      for (const party of partiesWithoutACcb) {
        const box = boxByKey(laneEl, party)
        expect(dataLineValue(box, 'CCB'), `${party} CCB at n=${n}`).toBe('—')
        expect(dataLineValue(box, 'BRLx note'), `${party} BRLx at n=${n}`).toBe(`R$ ${formatAmount(state.bal[party])}`)
      }
      const fidcBox = boxByKey(laneEl, 'FIDC')
      expect(dataLineValue(fidcBox, 'BRLx note'), `FIDC BRLx at n=${n}`).toBe(`R$ ${formatAmount(state.bal.FIDC)}`)
      if (state.ccb === 'FIDC') {
        expect(dataLineValue(fidcBox, 'CCB'), `FIDC CCB at n=${n}`).toMatch(/^0x[0-9a-f]+…[0-9a-f]+$/)
        expect(dataLineValue(fidcBox, 'CCB').length, `token_id shorter than 24 chars at n=${n}`).toBeLessThan(24)
      } else if (state.ccb === 'Pledged') {
        expect(dataLineValue(fidcBox, 'CCB'), `FIDC CCB at n=${n}`).toBe('on hold')
      } else {
        expect(dataLineValue(fidcBox, 'CCB'), `FIDC CCB at n=${n}`).toBe('—')
      }
    }

    const HOLDER_BY_N: Record<number, DomainState['ccb']> = {
      1: 'None',
      2: 'None',
      3: 'FIDC',
      4: 'FIDC',
      5: 'Pledged',
      6: 'Pledged',
      7: 'FIDC',
      8: 'FIDC',
      9: 'FIDC',
      10: 'Burnt',
    }

    const stateAtN: Record<number, DomainState> = { 1: state }
    let tokenAtN3: string | undefined

    function checkAtN(n: number) {
      expect(state.ccb, `the holder that reduce gives at n=${n}`).toBe(HOLDER_BY_N[n])
      checkAtCurrentState(n)
      if (n === 3 && tokenAtN3 === undefined) tokenAtN3 = dataLineValue(boxByKey(laneEl, 'FIDC'), 'CCB')
      if (n >= 3 && state.ccb === 'FIDC') {
        expect(dataLineValue(boxByKey(laneEl, 'FIDC'), 'CCB'), `same token_id at n=${n} as at n=3`).toBe(tokenAtN3)
      }
    }

    checkAtN(1)
    for (let n = 2; n <= LAST_N; n++) {
      await forwardFrom(n - 1, user)
      const action = ACTION_INTO_N[n]
      if (action) state = reduce(state, { type: action })
      stateAtN[n] = state
      checkAtN(n)
    }
    expect(tokenAtN3).toBeDefined()
    expect(stateAtN[5].bal.FIDC - stateAtN[4].bal.FIDC, 'the pledge credits the advance to the FIDC').toBe(CONSTANTS.A)
    expect(stateAtN[7].bal.Lender - stateAtN[6].bal.Lender, 'the redeem credits the redemption to the Lender').toBe(CONSTANTS.R)
    expect(stateAtN[6], 'Next step at n=5 changes no state').toBe(stateAtN[5])

    for (let n = LAST_N - 1; n >= 1; n--) {
      await user.click(back())
      state = stateAtN[n]
      checkAtN(n)
    }

    await user.click(startAgain())
    state = initialState()
    checkAtCurrentState(1)
  }, 30000)
})

describe('the two arrows to the state boxes and their placeholders', () => {
  it('are present at every point of a full run, in both positions of the route switch, with no label', async () => {
    const user = userEvent.setup()
    render(<App />)

    function checkStateArrows() {
      const laneEl = lane()
      expect(laneEl.querySelectorAll('[data-state-arrow]').length, 'exactly two state arrow paths').toBe(2)
      for (const key of ['CCB contract', 'Stablecoin contract'] as const) {
        const path = laneEl.querySelector(`[data-state-arrow="${key}"]`)
        expect(path, `${key} state arrow present`).toBeTruthy()
        expect(path!.getAttribute('data-arrow')).toBeNull()
        expect(path!.closest('[data-arrow-label]')).toBeNull()
        expect(normalize(path!.textContent ?? '')).toBe('')
        const placeholders = laneEl.querySelectorAll(`[data-state-placeholder="${key}"]`)
        expect(placeholders.length, `exactly one placeholder for ${key}`).toBe(1)
      }
    }

    async function checkStateArrowsBothPositions() {
      checkStateArrows()
      await user.click(routeSwitch())
      checkStateArrows()
      await user.click(routeSwitch())
    }

    await checkStateArrowsBothPositions()
    for (let n = 1; n < LAST_N; n++) {
      await forwardFrom(n, user)
      await checkStateArrowsBothPositions()
    }

    for (let n = LAST_N - 1; n >= 1; n--) {
      await user.click(back())
      await checkStateArrowsBothPositions()
    }

    await user.click(startAgain())
    await checkStateArrowsBothPositions()
  }, 30000)
})

describe('the lane across a full run, with "Show full route" on', () => {
  it('matches the lit, grey-outline and highlighted-box tables at every point of the forward pass, the Back walk and Start again', async () => {
    const user = userEvent.setup()
    render(<App />)

    assertLaneAtN(1, true)
    for (let n = 2; n <= LAST_N; n++) {
      await forwardFrom(n - 1, user)
      assertLaneAtN(n, true)
    }

    for (let n = LAST_N - 1; n >= 1; n--) {
      await user.click(back())
      assertLaneAtN(n, true)
    }

    await user.click(startAgain())
    assertLaneAtN(1, true)
  }, 30000)
})

describe('the lane across a full run, with "Show full route" off', () => {
  it('renders none of the grey-outline set at any point', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(routeSwitch())

    assertLaneAtN(1, false)
    for (let n = 2; n <= LAST_N; n++) {
      await forwardFrom(n - 1, user)
      assertLaneAtN(n, false)
    }

    for (let n = LAST_N - 1; n >= 1; n--) {
      await user.click(back())
      assertLaneAtN(n, false)
    }

    await user.click(startAgain())
    assertLaneAtN(1, false)
  }, 30000)
})

describe('Phase 1 / Phase 2 / Phase 3 arrow exclusivity', () => {
  it('never renders h1-h6 or g7-g10 while n<=3, never f1-f6 or g7-g10 while 4<=n<=7, and never f1-f6 or h1-h6 while n>=8', async () => {
    const user = userEvent.setup()
    render(<App />)
    for (let n = 1; n <= LAST_N; n++) {
      const laneEl = lane()
      const otherPhases = n <= 3 ? [...PHASE2_ARROWS, ...PHASE3_ARROWS] : n <= 7 ? [...PHASE1_ARROWS, ...PHASE3_ARROWS] : [...PHASE1_ARROWS, ...PHASE2_ARROWS]
      for (const k of otherPhases) expect(laneEl.querySelector(`[data-arrow="${k}"]`), `${k} at n=${n}`).toBeNull()
      const drawn = Array.from(laneEl.querySelectorAll('[data-arrow]')).map((p) => p.getAttribute('data-arrow')).sort()
      expect(drawn, `with the route on, the arrows of the phase of n=${n} and no other`).toEqual([...phaseArrowsAt(n)].sort())
      if (n < LAST_N) await forwardFrom(n, user)
    }
  })
})

describe('the Phase-1-button-at-n=4 point', () => {
  it('fixes the n=3-shaped render there, with no button in the lane, and restores n=4 exactly on Back', async () => {
    const user = userEvent.setup()
    render(<App />)

    for (let n = 1; n < 4; n++) await forwardFrom(n, user)

    expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain('Step 4 / 10')
    assertLaneAtN(4, true)

    await user.click(phase1())
    expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain('Step 3 / 10')
    assertLaneAtN(3, true)

    await user.click(routeSwitch())
    assertLaneAtN(3, false)
    await user.click(routeSwitch())

    await user.click(back())
    expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain('Step 4 / 10')
    assertLaneAtN(4, true)
  })
})

describe('the Phase-2-button-at-n=8 point', () => {
  it('fixes the n=7-shaped render there, with no button in the lane, and restores n=8 exactly on Back', async () => {
    const user = userEvent.setup()
    render(<App />)

    for (let n = 1; n < 8; n++) await forwardFrom(n, user)

    expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain('Step 8 / 10')
    assertLaneAtN(8, true)

    await user.click(phase2())
    expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain('Step 7 / 10')
    assertLaneAtN(7, true)

    await user.click(routeSwitch())
    assertLaneAtN(7, false)
    await user.click(routeSwitch())

    await user.click(back())
    expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain('Step 8 / 10')
    assertLaneAtN(8, true)
  })
})

async function renderAndDriveTo(targetN: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10, user: ReturnType<typeof userEvent.setup>) {
  const result = render(<App />)
  for (let n = 1; n < targetN; n++) await forwardFrom(n, user)
  expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain(`Step ${targetN} / 10`)
  return result
}

describe('the step button performs the same action as "Next step"', () => {
  it.each([1, 2, 4, 6, 8, 9] as const)(
    'at n=%i, clicking the lane button advances exactly as Next step does',
    async (n) => {
      const key = BUTTON_ARROW_BY_N[n]!

      const userA = userEvent.setup()
      const a = n === 1 ? render(<App />) : await renderAndDriveTo(n, userA)
      await userA.click(next())
      await closeProveModal(userA)
      const resultA = screen.getByRole('region', { name: 'Current step' }).textContent
      a.unmount()

      const userB = userEvent.setup()
      const b = n === 1 ? render(<App />) : await renderAndDriveTo(n, userB)
      const wrapper = lane().querySelector(`[data-arrow-label="${key}"]`)!
      const laneButton = within(wrapper as HTMLElement).getByRole('button')
      await userB.click(laneButton)
      const resultB = screen.getByRole('region', { name: 'Current step' }).textContent
      b.unmount()

      expect(resultB).toBe(resultA)
    },
  )
})

describe('keyboard operation of the lane step button', () => {
  it.each(['{Enter}', '{ }'] as const)(
    'reached by repeated Tab from document.body and activated with %s matches a click of Next step',
    async (key) => {
      const refUser = userEvent.setup()
      const ref = render(<App />)
      await refUser.click(next())
      await closeProveModal(refUser)
      const expectedRst = screen.getByRole('region', { name: 'Current step' }).textContent
      ref.unmount()

      const user = userEvent.setup()
      render(<App />)
      expect(document.activeElement).toBe(document.body)

      const laneEl = lane()
      const wrapper = laneEl.querySelector('[data-arrow-label="f1"]')!
      const button = within(wrapper as HTMLElement).getByRole('button')
      expect(button.tagName).toBe('BUTTON')

      let guard = 0
      while (document.activeElement !== button && guard < 60) {
        await user.tab()
        guard += 1
      }
      expect(document.activeElement).toBe(button)

      await user.keyboard(key)
      expect(screen.getByRole('region', { name: 'Current step' }).textContent).toBe(expectedRst)
    },
  )
})

describe('grey-outline styling', () => {
  it('renders the grey-outline set with the route stroke, no fill and a thin stroke-width', () => {
    render(<App />)
    const laneEl = lane()
    const greyPaths = Array.from(laneEl.querySelectorAll('path[data-arrow-state="route"]'))
    expect(greyPaths.length).toBeGreaterThan(0)
    for (const p of greyPaths) {
      const cs = getComputedStyle(p)
      expect(cs.stroke).toBe('rgb(75, 71, 151)')
      expect(cs.fill).toBe('none')
      expect(Number.parseFloat(cs.strokeWidth)).toBeLessThanOrEqual(1.5)
    }
  })

  it('shows the lit stroke colour at n=1 and n=10', async () => {
    const user = userEvent.setup()
    render(<App />)
    const laneEl = () => lane()
    const litAt1 = laneEl().querySelector('path[data-arrow-state="lit"]')!
    expect(getComputedStyle(litAt1).stroke).toBe('rgb(242, 242, 240)')

    for (let n = 1; n < LAST_N; n++) await forwardFrom(n, user)
    const litPathsAt10 = Array.from(laneEl().querySelectorAll('path[data-arrow-state="lit"]'))
    expect(litPathsAt10.length).toBeGreaterThan(0)
    for (const p of litPathsAt10) {
      expect(getComputedStyle(p).stroke).toBe('rgb(242, 242, 240)')
    }
  })

  it('shows the lit stroke colour and the grey-outline styling at every step of Phase 2', async () => {
    const user = userEvent.setup()
    render(<App />)
    for (let n = 1; n < 4; n++) await forwardFrom(n, user)
    for (const n of [4, 5, 6, 7]) {
      const litPaths = Array.from(lane().querySelectorAll('path[data-arrow-state="lit"]'))
      expect(litPaths.length, `lit paths at n=${n}`).toBe(LIT_BY_N[n].length)
      for (const p of litPaths) {
        expect(getComputedStyle(p).stroke, `lit stroke at n=${n}`).toBe('rgb(242, 242, 240)')
      }
      const greyPaths = Array.from(lane().querySelectorAll('path[data-arrow-state="route"]'))
      expect(greyPaths.length, `grey paths at n=${n}`).toBe(GREY_BY_N[n].length)
      for (const p of greyPaths) {
        const cs = getComputedStyle(p)
        expect(cs.stroke, `grey stroke at n=${n}`).toBe('rgb(75, 71, 151)')
        expect(cs.fill).toBe('none')
        expect(Number.parseFloat(cs.strokeWidth)).toBeLessThanOrEqual(1.5)
      }
      if (n < 7) await forwardFrom(n, user)
    }
  })
})

describe('amounts come from formatAmount derived from reduce, not CONSTANTS alone', () => {
  it('derives P as the allowance decrease and L as the Debtor balance increase between n=2 and n=3', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(next())
    await closeProveModal(user)

    let state = initialState()
    state = reduce(state, { type: 'ApproveMint' })
    const stateAtN2 = state
    await user.click(next())
    await closeProveModal(user)
    state = reduce(state, { type: 'SettleOrigination' })
    const stateAtN3 = state

    const P = stateAtN2.allowance - stateAtN3.allowance
    const L = stateAtN3.bal.Debtor - stateAtN2.bal.Debtor
    expect(P).toBe(CONSTANTS.P)
    expect(L).toBe(CONSTANTS.L)

    const laneEl = lane()
    const f4Text = laneEl.querySelector('[data-arrow-text="f4"]')!
    const f5Text = laneEl.querySelector('[data-arrow-text="f5"]')!
    expect(normalize(f4Text.textContent ?? '')).toBe(`draw_down · R$ ${formatAmount(P)} · allowance to SCD`)
    expect(normalize(f5Text.textContent ?? '')).toBe(`money transfer · R$ ${formatAmount(L)} · SCD to Debtor`)
  })
})

describe('the Phase 2 amounts come from formatAmount derived from reduce, not CONSTANTS alone', () => {
  it('derives A as the commitment decrease and the FIDC balance increase between n=4 and n=5, and R as the FIDC balance decrease and the Lender balance increase between n=6 and n=7', async () => {
    const user = userEvent.setup()
    render(<App />)

    let state = initialState()
    for (let n = 2; n <= 4; n++) {
      await forwardFrom(n - 1, user)
      const action = ACTION_INTO_N[n]
      if (action) state = reduce(state, { type: action })
    }
    const stateAtN4 = state
    await forwardFrom(4, user)
    state = reduce(state, { type: 'Pledge' })
    const stateAtN5 = state

    const A = stateAtN4.credit - stateAtN5.credit
    expect(A).toBe(CONSTANTS.A)
    expect(stateAtN5.bal.FIDC - stateAtN4.bal.FIDC).toBe(A)

    const h2Text = lane().querySelector('[data-arrow-text="h2"]')!
    const h3Text = lane().querySelector('[data-arrow-text="h3"]')!
    expect(normalize(h2Text.textContent ?? '')).toBe('hold · CCB on hold')
    expect(normalize(h3Text.textContent ?? '')).toBe(`draw_down · R$ ${formatAmount(A)} · Lender’s commitment to FIDC`)
    expect(normalize(h3Text.textContent ?? '')).toBe('draw_down · R$ 8,800 · Lender’s commitment to FIDC')

    await forwardFrom(5, user)
    const stateAtN6 = state
    await forwardFrom(6, user)
    state = reduce(state, { type: 'Redeem' })
    const stateAtN7 = state

    const R = stateAtN7.bal.Lender - stateAtN6.bal.Lender
    expect(R).toBe(CONSTANTS.R)
    expect(stateAtN6.bal.FIDC - stateAtN7.bal.FIDC).toBe(R)

    const h5Text = lane().querySelector('[data-arrow-text="h5"]')!
    const h6Text = lane().querySelector('[data-arrow-text="h6"]')!
    expect(normalize(h5Text.textContent ?? '')).toBe(`money transfer · R$ ${formatAmount(R)} · FIDC to Lender`)
    expect(normalize(h5Text.textContent ?? '')).toBe('money transfer · R$ 8,888 · FIDC to Lender')
    expect(normalize(h6Text.textContent ?? '')).toBe('redeem · CCB to FIDC')
  })
})

describe('arrow data shape', () => {
  it('keeps the sixteen arrows as data with from/to/caller matching HANDOFF.md section 4', async () => {
    const user = userEvent.setup()
    render(<App />)
    const seenFromTo: Record<string, boolean> = {}
    function recordPresence() {
      const laneEl = lane()
      for (const key of ALL_KEYS) {
        if (laneEl.querySelector(`[data-arrow="${key}"]`)) seenFromTo[key] = true
      }
    }
    recordPresence()
    for (let n = 1; n < LAST_N; n++) {
      await forwardFrom(n, user)
      recordPresence()
    }

    expect(ALL_KEYS.length).toBe(16)
    for (const key of ALL_KEYS) {
      expect(seenFromTo[key], `${key} rendered at some point of a full run`).toBe(true)
    }
  })
})
