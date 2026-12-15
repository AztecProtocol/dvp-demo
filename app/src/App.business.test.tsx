import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App.tsx'
import { closeProveModal } from './test-helpers'
import { CONSTANTS, formatAmount } from './domain'

function lane() {
  return screen.getByRole('region', { name: 'Business Flow' })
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

function startAgain() {
  return screen.getByRole('button', { name: 'Start again' })
}

function routeSwitch() {
  return screen.getByRole('switch', { name: 'Show full route' })
}

type Key =
  | 'dToS'
  | 'sToR'
  | 'rToS'
  | 'sToF'
  | 'fToS'
  | 'sToD'
  | 'fToLp'
  | 'fPledge'
  | 'lToF'
  | 'fToLr'
  | 'fToL'
  | 'lToFc'
  | 'dToR'
  | 'fToR'
  | 'fBurn'
  | 'rToF'

const PHASE1_ARROWS: Key[] = ['dToS', 'sToR', 'rToS', 'sToF', 'fToS', 'sToD']
const PHASE2_ARROWS: Key[] = ['fToLp', 'fPledge', 'lToF', 'fToLr', 'fToL', 'lToFc']
const PHASE3_ARROWS: Key[] = ['dToR', 'fToR', 'fBurn', 'rToF']

const LIT_BY_N: Record<number, Key[]> = {
  1: ['dToS'],
  2: ['sToR'],
  3: ['rToS', 'sToF', 'fToS', 'sToD'],
  4: ['fToLp'],
  5: ['fPledge', 'lToF'],
  6: ['fToLr'],
  7: ['fToL', 'lToFc'],
  8: ['dToR'],
  9: ['fToR'],
  10: ['fBurn', 'rToF'],
}

const GREY_BY_N: Record<number, Key[]> = {
  1: ['sToR', 'rToS', 'sToF', 'fToS', 'sToD'],
  2: ['dToS', 'rToS', 'sToF', 'fToS', 'sToD'],
  3: ['dToS', 'sToR'],
  4: ['fPledge', 'lToF', 'fToLr', 'fToL', 'lToFc'],
  5: ['fToLp', 'fToLr', 'fToL', 'lToFc'],
  6: ['fToLp', 'fPledge', 'lToF', 'fToL', 'lToFc'],
  7: ['fToLp', 'fPledge', 'lToF', 'fToLr'],
  8: ['fToR', 'fBurn', 'rToF'],
  9: ['dToR', 'fBurn', 'rToF'],
  10: ['dToR', 'fToR'],
}

const BUTTON_ARROW_BY_N: Record<number, Key | null> = {
  1: 'dToS',
  2: 'sToR',
  3: null,
  4: 'fToLp',
  5: null,
  6: 'fToLr',
  7: null,
  8: 'dToR',
  9: 'fToR',
  10: null,
}

const BUTTON_LABEL_BY_N: Record<number, string> = {
  1: 'Sign loan formalization',
  2: 'Execute',
  4: 'Pledge the CCB as collateral',
  6: `Redeem the CCB for R$ ${formatAmount(CONSTANTS.R)}`,
  8: `Repay R$ ${formatAmount(CONSTANTS.F)} at maturity`,
  9: 'Settle at maturity',
}

const OUTCOME_LABELS_BY_N: Partial<Record<number, string[]>> = {
  3: [
    'CCB minted',
    'CCB assigned',
    `Purchase price · R$ ${formatAmount(CONSTANTS.P)}`,
    `Loan disbursed · R$ ${formatAmount(CONSTANTS.L)}`,
  ],
  5: ['CCB pledged', `Advance · R$ ${formatAmount(CONSTANTS.A)}`],
  7: [`Advance and fee · R$ ${formatAmount(CONSTANTS.R)}`, 'CCB returned'],
  10: ['CCB burnt', `Paid to FIDC · R$ ${formatAmount(CONSTANTS.F)}`],
}

const HIGHLIGHT_BY_N: Record<number, string[]> = {
  1: ['Debtor', 'SCD'],
  2: ['Debtor', 'SCD', 'CCB Registry'],
  3: ['Debtor', 'SCD', 'FIDC', 'CCB Registry'],
  4: ['FIDC', 'Lender'],
  5: ['FIDC', 'Lender'],
  6: ['FIDC', 'Lender'],
  7: ['FIDC', 'Lender'],
  8: ['Debtor', 'CCB Registry'],
  9: ['Debtor', 'FIDC', 'CCB Registry'],
  10: ['FIDC', 'CCB Registry'],
}

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

const BOXES_OF_EVERY_PHASE = ['CCB Registry', 'Debtor', 'FIDC', 'SCD']

function boxesAtN(n: number): string[] {
  return n >= 4 && n <= 7 ? [...BOXES_OF_EVERY_PHASE, 'Lender'].sort() : BOXES_OF_EVERY_PHASE
}

function assertLaneAtN(n: number, routeOn: boolean) {
  const laneEl = lane()

  const boxes = Array.from(laneEl.querySelectorAll('[data-box]'), (b) => b.getAttribute('data-box')).sort()
  expect(boxes, `boxes at n=${n}`).toEqual(boxesAtN(n))

  const litPaths = Array.from(laneEl.querySelectorAll('path[data-arrow-state="lit"]'))
  const litKeys = litPaths.map((p) => p.getAttribute('data-arrow')).sort()
  expect(litKeys, `lit set at n=${n}`).toEqual([...LIT_BY_N[n]].sort())

  const routePaths = Array.from(laneEl.querySelectorAll('path[data-arrow-state="route"]'))
  const routeKeys = routePaths.map((p) => p.getAttribute('data-arrow')).sort()
  if (routeOn) {
    expect(routeKeys, `grey-outline set at n=${n}, route on`).toEqual([...GREY_BY_N[n]].sort())
  } else {
    expect(routeKeys, `grey-outline set at n=${n}, route off`).toEqual([])
    for (const key of GREY_BY_N[n]) {
      expect(laneEl.querySelector(`[data-arrow="${key}"]`), `${key} absent at n=${n} route off`).toBeNull()
      expect(laneEl.querySelector(`[data-arrow-label="${key}"]`)).toBeNull()
    }
  }

  const otherPhases =
    n <= 3
      ? [...PHASE2_ARROWS, ...PHASE3_ARROWS]
      : n <= 7
        ? [...PHASE1_ARROWS, ...PHASE3_ARROWS]
        : [...PHASE1_ARROWS, ...PHASE2_ARROWS]
  for (const key of otherPhases) {
    expect(laneEl.querySelector(`[data-arrow="${key}"]`), `${key} must be absent at n=${n}`).toBeNull()
  }

  const buttonArrow = BUTTON_ARROW_BY_N[n]
  const outcomeLabels = Array.from(laneEl.querySelectorAll('span[data-arrow-label]'), (label) => label.textContent)
  expect(outcomeLabels).toEqual(OUTCOME_LABELS_BY_N[n] ?? [])

  const buttonLabels = laneEl.querySelectorAll('div[data-arrow-label]')
  const buttons = within(laneEl).queryAllByRole('button')
  if (buttonArrow === null) {
    expect(buttonLabels).toHaveLength(0)
    expect(buttons).toHaveLength(0)
  } else {
    expect(buttonLabels).toHaveLength(1)
    expect(buttons).toHaveLength(1)
    expect(buttonLabels[0]).toHaveAttribute('data-arrow-label', buttonArrow)
    expect(buttonLabels[0].children).toHaveLength(1)
    expect(buttonLabels[0].firstElementChild).toBe(buttons[0])
    expect(buttons[0]).toHaveAccessibleName(BUTTON_LABEL_BY_N[n])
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

  const numbered = Array.from(laneEl.querySelectorAll('*'))
    .filter((e) => /^([1-9]|10)$/.test(normalize(e.textContent ?? '')))
    .map((e) => `${e.tagName}:${normalize(e.textContent ?? '')}`)
  expect(numbered, `bare step number in the lane at n=${n}`).toEqual([])
}

describe('the lane header and boxes', () => {
  it('shows the heading, the Off-chain tag and the four boxes of Phase 1, without the Lender', () => {
    render(<App />)
    const laneEl = lane()
    const scoped = within(laneEl)

    expect(scoped.getByRole('heading', { name: 'Business Flow' })).toBeInTheDocument()
    expect(scoped.getByText('Off-chain')).toBeInTheDocument()
    expect(scoped.queryByText('Action')).not.toBeInTheDocument()
    expect(scoped.queryByText('Money')).not.toBeInTheDocument()
    expect(scoped.queryByText('CCB transfer')).not.toBeInTheDocument()
    expect(scoped.queryByText('Pending commit')).not.toBeInTheDocument()

    const boxEls = laneEl.querySelectorAll('[data-box]')
    expect(boxEls.length).toBe(4)
    const values = Array.from(boxEls).map((b) => b.getAttribute('data-box')).sort()
    expect(values).toEqual(['CCB Registry', 'Debtor', 'FIDC', 'SCD'])
    expect(scoped.queryByText('Lender')).not.toBeInTheDocument()
    for (const box of Array.from(boxEls)) {
      expect(normalize(box.textContent ?? '')).toBe(box.getAttribute('data-box'))
    }
  })

  it('in Phase 2, puts Debtor, SCD, FIDC and Lender in one row, in that order, above the CCB Registry and inside the canvas', async () => {
    const user = userEvent.setup()
    render(<App />)
    const laneEl = lane()
    const placeInPhase1 = (name: string) => laneEl.querySelector<HTMLElement>(`[data-box="${name}"]`)!.style.cssText
    const placesInPhase1 = Object.fromEntries(BOXES_OF_EVERY_PHASE.map((name) => [name, placeInPhase1(name)]))
    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    await closeProveModal(user)
    await user.click(phase2())
    assertLaneAtN(4, true)
    for (const name of BOXES_OF_EVERY_PHASE) {
      const style = laneEl.querySelector<HTMLElement>(`[data-box="${name}"]`)!.style
      const withoutTheBorder = (css: string) => css.replace(/border[^;]*;/g, '')
      expect(withoutTheBorder(style.cssText), `${name} does not move when the Lender appears`).toBe(
        withoutTheBorder(placesInPhase1[name]),
      )
    }
    const boxOf = (name: string) => laneEl.querySelector<HTMLElement>(`[data-box="${name}"]`)!
    const left = (name: string) => Number.parseFloat(boxOf(name).style.left)
    const top = (name: string) => Number.parseFloat(boxOf(name).style.top)
    const width = (name: string) => Number.parseFloat(boxOf(name).style.width)

    const parties = ['Debtor', 'SCD', 'FIDC', 'Lender']
    for (const party of parties) {
      expect(top(party), `${party} is in the party row`).toBe(top('Debtor'))
    }
    for (let i = 1; i < parties.length; i++) {
      expect(left(parties[i]), `${parties[i]} is right of ${parties[i - 1]}`).toBeGreaterThan(
        left(parties[i - 1]) + width(parties[i - 1]),
      )
    }
    expect(top('CCB Registry')).toBeGreaterThan(top('Debtor'))

    const canvasWidth = Number(laneEl.querySelector('svg')!.getAttribute('width'))
    expect(left('Debtor')).toBeGreaterThanOrEqual(0)
    expect(left('Lender') + width('Lender')).toBeLessThanOrEqual(canvasWidth)
  })
})

describe('the lane across a full run, with "Show full route" on', () => {
  it('matches the lit, grey-outline and highlighted-box tables at every point of the forward pass, the Back walk and Start again', async () => {
    const user = userEvent.setup()
    render(<App />)

    assertLaneAtN(1, true)
    await user.click(next())
    await closeProveModal(user)
    assertLaneAtN(2, true)
    await user.click(next())
    await closeProveModal(user)
    assertLaneAtN(3, true)
    await user.click(phase2())
    assertLaneAtN(4, true)
    await user.click(next())
    await closeProveModal(user)
    assertLaneAtN(5, true)
    await user.click(next())
    assertLaneAtN(6, true)
    await user.click(next())
    await closeProveModal(user)
    assertLaneAtN(7, true)
    await user.click(phase3())
    assertLaneAtN(8, true)
    await user.click(next())
    await closeProveModal(user)
    assertLaneAtN(9, true)
    await user.click(next())
    await closeProveModal(user)
    assertLaneAtN(10, true)

    await user.click(back())
    assertLaneAtN(9, true)
    await user.click(back())
    assertLaneAtN(8, true)
    await user.click(back())
    assertLaneAtN(7, true)
    await user.click(back())
    assertLaneAtN(6, true)
    await user.click(back())
    assertLaneAtN(5, true)
    await user.click(back())
    assertLaneAtN(4, true)
    await user.click(back())
    assertLaneAtN(3, true)
    await user.click(back())
    assertLaneAtN(2, true)
    await user.click(back())
    assertLaneAtN(1, true)

    await user.click(startAgain())
    assertLaneAtN(1, true)
  })
})

describe('the lane across a full run, with "Show full route" off', () => {
  it('renders none of the grey-outline set at any point', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(routeSwitch())

    assertLaneAtN(1, false)
    await user.click(next())
    await closeProveModal(user)
    assertLaneAtN(2, false)
    await user.click(next())
    await closeProveModal(user)
    assertLaneAtN(3, false)
    await user.click(phase2())
    assertLaneAtN(4, false)
    await user.click(next())
    await closeProveModal(user)
    assertLaneAtN(5, false)
    await user.click(next())
    assertLaneAtN(6, false)
    await user.click(next())
    await closeProveModal(user)
    assertLaneAtN(7, false)
    await user.click(phase3())
    assertLaneAtN(8, false)
    await user.click(next())
    await closeProveModal(user)
    assertLaneAtN(9, false)
    await user.click(next())
    await closeProveModal(user)
    assertLaneAtN(10, false)

    await user.click(back())
    assertLaneAtN(9, false)
    await user.click(back())
    assertLaneAtN(8, false)
    await user.click(back())
    assertLaneAtN(7, false)
    await user.click(back())
    assertLaneAtN(6, false)
    await user.click(back())
    assertLaneAtN(5, false)
    await user.click(back())
    assertLaneAtN(4, false)
    await user.click(back())
    assertLaneAtN(3, false)
    await user.click(back())
    assertLaneAtN(2, false)
    await user.click(back())
    assertLaneAtN(1, false)

    await user.click(startAgain())
    assertLaneAtN(1, false)
  })
})

describe('the Phase-1-button-at-n=4 point', () => {
  it('fixes the n=3-shaped render there, with no button in the lane, and restores n=4 exactly on Back', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    await closeProveModal(user)
    await user.click(phase2())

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
    await renderAndDriveTo(8, user)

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

describe('the two FIDC requests of Phase 2 to the Lender', () => {
  it('draws the pledge request (fToLp) and the redeem request (fToLr) on the same line, each with its own button', async () => {
    const user = userEvent.setup()
    await renderAndDriveTo(4, user)

    const pledgePath = lane().querySelector('path[data-arrow="fToLp"][data-arrow-state="lit"]')!
    const pledgeLine = pledgePath.getAttribute('d')
    const pledgeLabel = lane().querySelector<HTMLElement>('div[data-arrow-label="fToLp"]')!
    const pledgeAnchor = { left: pledgeLabel.style.left, top: pledgeLabel.style.top }
    expect(pledgeLine).toBeTruthy()
    expect(within(pledgeLabel).getByRole('button')).toHaveAccessibleName('Pledge the CCB as collateral')

    await user.click(next())
    await closeProveModal(user)
    await user.click(next())

    const redeemPath = lane().querySelector('path[data-arrow="fToLr"][data-arrow-state="lit"]')!
    const redeemLabel = lane().querySelector<HTMLElement>('div[data-arrow-label="fToLr"]')!
    expect(redeemPath.getAttribute('d')).toBe(pledgeLine)
    expect({ left: redeemLabel.style.left, top: redeemLabel.style.top }).toEqual(pledgeAnchor)
    expect(within(redeemLabel).getByRole('button')).toHaveAccessibleName(
      `Redeem the CCB for R$ ${formatAmount(CONSTANTS.R)}`,
    )
    expect(lane().querySelectorAll('path[data-arrow="fToLp"][data-arrow-state="lit"]')).toHaveLength(0)
  })
})

describe('Phase 2 in the Business lane is between the FIDC and the Lender', () => {
  const FROM_FIDC_TO_LENDER = ['fToLp', 'fPledge', 'fToLr', 'fToL'] as const
  const FROM_LENDER_TO_FIDC = ['lToF', 'lToFc'] as const

  function boxRect(name: string) {
    const box = lane().querySelector<HTMLElement>(`[data-box="${name}"]`)!
    const left = parseFloat(box.style.left)
    const top = parseFloat(box.style.top)
    return { left, right: left + parseFloat(box.style.width), top, bottom: top + parseFloat(box.style.minHeight) }
  }

  function endsOf(key: string) {
    const path = lane().querySelector(`path[data-arrow="${key}"]`)
    expect(path, `the path of ${key}`).not.toBeNull()
    const match = /^M([\d.]+),([\d.]+) L([\d.]+),([\d.]+)$/.exec(path!.getAttribute('d')!)
    expect(match, `the line of ${key}`).not.toBeNull()
    const [x1, y1, x2, y2] = match!.slice(1).map(Number)
    return { x1, y1, x2, y2 }
  }

  it('draws each Phase 2 arrow as a level line in the gap between the FIDC box and the Lender box', async () => {
    const user = userEvent.setup()
    await renderAndDriveTo(4, user)
    const fidc = boxRect('FIDC')
    const lender = boxRect('Lender')
    const registry = boxRect('CCB Registry')
    expect(fidc.right).toBeLessThan(lender.left)

    for (const key of [...FROM_FIDC_TO_LENDER, ...FROM_LENDER_TO_FIDC]) {
      const { x1, y1, x2, y2 } = endsOf(key)
      expect(y1, `${key} is level`).toBe(y2)
      expect(y1, `${key} is in the party row`).toBeGreaterThan(fidc.top)
      expect(y1, `${key} is in the party row`).toBeLessThan(fidc.bottom)
      expect(y1, `${key} is above the CCB Registry`).toBeLessThan(registry.top)
      for (const x of [x1, x2]) {
        expect(x, `${key} starts and ends in the gap`).toBeGreaterThanOrEqual(fidc.right)
        expect(x, `${key} starts and ends in the gap`).toBeLessThanOrEqual(lender.left)
      }
      expect(Math.abs(x2 - x1), `${key} joins the two boxes`).toBeGreaterThan(lender.left - fidc.right - 4)
    }
    for (const key of FROM_FIDC_TO_LENDER) {
      const { x1, x2 } = endsOf(key)
      expect(x1, `${key} points at the Lender`).toBeLessThan(x2)
    }
    for (const key of FROM_LENDER_TO_FIDC) {
      const { x1, x2 } = endsOf(key)
      expect(x1, `${key} points at the FIDC`).toBeGreaterThan(x2)
    }
  })

  it('never highlights the CCB Registry in steps 4 to 7, and always highlights the FIDC and the Lender', async () => {
    const user = userEvent.setup()
    await renderAndDriveTo(4, user)
    const highlighted = () =>
      Array.from(lane().querySelectorAll('[data-box][data-highlight="true"]'), (box) => box.getAttribute('data-box')).sort()

    expect(highlighted()).toEqual(['FIDC', 'Lender'])
    await user.click(next())
    await closeProveModal(user)
    expect(highlighted()).toEqual(['FIDC', 'Lender'])
    await user.click(next())
    expect(highlighted()).toEqual(['FIDC', 'Lender'])
    await user.click(next())
    await closeProveModal(user)
    expect(highlighted()).toEqual(['FIDC', 'Lender'])
  })

  it('names the FIDC and the Lender in the Now bar at the pledge and at the redeem', async () => {
    const user = userEvent.setup()
    await renderAndDriveTo(4, user)
    const nowBar = () => screen.getByRole('region', { name: 'Current step' }).textContent
    expect(nowBar()).toContain('Business · FIDC → Lender')
    expect(nowBar()).not.toContain('CCB Registry')
    await user.click(next())
    await closeProveModal(user)
    await user.click(next())
    expect(nowBar()).toContain('Step 6 / 10')
    expect(nowBar()).toContain('Business · FIDC → Lender')
    expect(nowBar()).not.toContain('CCB Registry')
  })
})

async function renderAndDriveTo(targetN: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10, user: ReturnType<typeof userEvent.setup>) {
  const result = render(<App />)
  if (targetN >= 2) {
    await user.click(next())
    await closeProveModal(user)
  }
  if (targetN >= 3) {
    await user.click(next())
    await closeProveModal(user)
  }
  if (targetN >= 4) await user.click(phase2())
  if (targetN >= 5) {
    await user.click(next())
    await closeProveModal(user)
  }
  if (targetN >= 6) await user.click(next())
  if (targetN >= 7) {
    await user.click(next())
    await closeProveModal(user)
  }
  if (targetN >= 8) await user.click(phase3())
  if (targetN >= 9) {
    await user.click(next())
    await closeProveModal(user)
  }
  if (targetN >= 10) {
    await user.click(next())
    await closeProveModal(user)
  }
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
      const wrapper = laneEl.querySelector('[data-arrow-label="dToS"]')!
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

  it.each([
    [4, 'fToLp', '{Enter}'],
    [4, 'fToLp', '{ }'],
    [6, 'fToLr', '{Enter}'],
    [6, 'fToLr', '{ }'],
  ] as const)(
    'at n=%i the %s button, reached by repeated Tab from document.body and activated with %s, matches a click of Next step',
    async (n, arrow, key) => {
      const refUser = userEvent.setup()
      const ref = await renderAndDriveTo(n, refUser)
      await refUser.click(next())
      await closeProveModal(refUser)
      const expectedRst = screen.getByRole('region', { name: 'Current step' }).textContent
      expect(expectedRst).toContain(`Step ${n + 1} / 10`)
      ref.unmount()

      const user = userEvent.setup()
      await renderAndDriveTo(n, user)
      ;(document.activeElement as HTMLElement | null)?.blur()
      expect(document.activeElement).toBe(document.body)

      const laneEl = lane()
      const wrapper = laneEl.querySelector(`[data-arrow-label="${arrow}"]`)!
      const button = within(wrapper as HTMLElement).getByRole('button')
      expect(button.tagName).toBe('BUTTON')

      let guard = 0
      while (document.activeElement !== button && guard < 60) {
        await user.tab()
        guard += 1
      }
      expect(document.activeElement).toBe(button)

      await user.keyboard(key)
      await closeProveModal(user)
      expect(screen.getByRole('region', { name: 'Current step' }).textContent).toBe(expectedRst)
    },
  )
})

describe('arrow kind colours and grey-outline styling', () => {
  it('shows one lit arrow of each kind with its kind colour, across the forward pass', async () => {
    const user = userEvent.setup()
    render(<App />)

    const seen: Record<string, string> = {}
    function recordLitColors() {
      const laneEl = lane()
      for (const p of Array.from(laneEl.querySelectorAll('path[data-arrow-state="lit"]'))) {
        const key = p.getAttribute('data-arrow') as Key
        const cs = getComputedStyle(p)
        seen[key] = cs.stroke
      }
    }
    recordLitColors()
    await user.click(next())
    await closeProveModal(user)
    recordLitColors()
    await user.click(next())
    await closeProveModal(user)
    recordLitColors()
    await user.click(phase2())
    recordLitColors()
    await user.click(next())
    await closeProveModal(user)
    recordLitColors()
    await user.click(next())
    recordLitColors()
    await user.click(next())
    await closeProveModal(user)
    recordLitColors()
    await user.click(phase3())
    recordLitColors()
    await user.click(next())
    await closeProveModal(user)
    recordLitColors()
    await user.click(next())
    await closeProveModal(user)
    recordLitColors()

    expect(Object.keys(seen).sort()).toEqual([...PHASE1_ARROWS, ...PHASE2_ARROWS, ...PHASE3_ARROWS].sort())

    expect(seen.dToS).toBe('rgb(27, 29, 28)')
    expect(seen.sToR).toBe('rgb(27, 29, 28)')
    expect(seen.fToR).toBe('rgb(27, 29, 28)')
    expect(seen.fToLp).toBe('rgb(27, 29, 28)')
    expect(seen.fToLr).toBe('rgb(27, 29, 28)')
    expect(seen.fToS).toBe('rgb(31, 110, 102)')
    expect(seen.sToD).toBe('rgb(31, 110, 102)')
    expect(seen.dToR).toBe('rgb(31, 110, 102)')
    expect(seen.rToF).toBe('rgb(31, 110, 102)')
    expect(seen.lToF).toBe('rgb(31, 110, 102)')
    expect(seen.fToL).toBe('rgb(31, 110, 102)')
    expect(seen.rToS).toBe('rgb(194, 122, 36)')
    expect(seen.sToF).toBe('rgb(194, 122, 36)')
    expect(seen.fBurn).toBe('rgb(194, 122, 36)')
    expect(seen.fPledge).toBe('rgb(194, 122, 36)')
    expect(seen.lToFc).toBe('rgb(194, 122, 36)')
  })

  it('renders the grey-outline set with the route stroke, no fill and a thin stroke-width', () => {
    render(<App />)
    const laneEl = lane()
    const greyPaths = Array.from(laneEl.querySelectorAll('path[data-arrow-state="route"]'))
    expect(greyPaths.length).toBeGreaterThan(0)
    for (const p of greyPaths) {
      const cs = getComputedStyle(p)
      expect(cs.stroke).toBe('rgb(196, 198, 193)')
      expect(cs.fill).toBe('none')
      expect(Number.parseFloat(cs.strokeWidth)).toBeLessThanOrEqual(1.5)
    }
  })

  it('renders the grey-outline set of Phase 2 with the same route stroke, no fill and a thin stroke-width', async () => {
    const user = userEvent.setup()
    await renderAndDriveTo(4, user)
    const laneEl = lane()
    const greyPaths = Array.from(laneEl.querySelectorAll('path[data-arrow-state="route"]'))
    expect(greyPaths.map((p) => p.getAttribute('data-arrow')).sort()).toEqual([...GREY_BY_N[4]].sort())
    for (const p of greyPaths) {
      const cs = getComputedStyle(p)
      expect(cs.stroke).toBe('rgb(196, 198, 193)')
      expect(cs.fill).toBe('none')
      expect(Number.parseFloat(cs.strokeWidth)).toBeLessThanOrEqual(1.5)
    }
  })
})
