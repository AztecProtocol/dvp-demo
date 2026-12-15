import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import App from './App.tsx'
import { closeProveModal } from './test-helpers'
import { DEFAULT_VIEWERS, canSee, type Viewer, type VisibilityItem } from './domain'

afterEach(() => {
  cleanup()
})

function lane(): HTMLElement {
  return screen.getByRole('region', { name: 'On-chain Flow' })
}

function businessLane(): HTMLElement {
  return screen.getByRole('region', { name: 'Business Flow' })
}

function nowBar(): HTMLElement {
  return screen.getByRole('region', { name: 'Current step' })
}

function onchainHeading(): HTMLElement {
  return within(nowBar()).getByText(/^On-chain( ·|$)/)
}

function onchainBlockText(): string {
  const header = onchainHeading()
  const block = header.closest('div')
  if (!block) throw new Error('on-chain block wrapper not found')
  return normalize(block.textContent ?? '')
}

function onchainCallSpanText(): string {
  const header = onchainHeading()
  const block = header.closest('div')
  if (!block) throw new Error('on-chain block wrapper not found')
  const spans = Array.from(block.children).filter((el) => el.tagName === 'SPAN')
  if (spans.length < 2) throw new Error('on-chain block has fewer than 2 direct span children')
  return normalize(spans[1].textContent ?? '')
}

function group(): HTMLElement {
  return screen.getByRole('group', { name: 'Viewable by' })
}

function viewerButton(name: Viewer): HTMLElement {
  return within(group()).getByRole('button', { name })
}

function next() {
  return screen.getByRole('button', { name: 'Next step' })
}

function back() {
  return screen.getByRole('button', { name: 'Back' })
}

function startPhase() {
  return screen.queryByRole('button', { name: /^Start Phase [23] / })
}

function startAgain() {
  return screen.getByRole('button', { name: 'Start again' })
}

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function routeSwitch(): HTMLElement {
  return screen.getByRole('switch', { name: 'Show full route' })
}

function arrowState(laneEl: Element, key: string): string | null {
  return laneEl.querySelector(`path[data-arrow="${key}"]`)?.getAttribute('data-arrow-state') ?? null
}

function highlightedBoxes(laneEl: Element): string[] {
  return Array.from(laneEl.querySelectorAll('[data-box][data-highlight="true"]')).map((el) => el.getAttribute('data-box') ?? '')
}

function highlightedStateBoxes(laneEl: Element): string[] {
  return Array.from(laneEl.querySelectorAll('[data-state-box][data-highlight="true"]')).map((el) => el.getAttribute('data-state-box') ?? '')
}

function valueText(selector: string): string {
  const el = lane().querySelector(selector)
  if (!el) throw new Error(`no element for ${selector}`)
  return normalize(el.textContent ?? '')
}

function expectArrowNotShown(laneEl: Element, key: string, pathState: 'route' | null = 'route') {
  expect(laneEl.querySelector(`[data-arrow-label="${key}"]`), `${key} has no label`).toBeNull()
  expect(laneEl.querySelector(`[data-arrow-text="${key}"]`), `${key} has no text`).toBeNull()
  expect(arrowState(laneEl, key), `${key} path state`).toBe(pathState)
  expect(normalize(laneEl.textContent ?? '')).not.toContain('encrypted call')
}

const NO_CALL_VISIBLE = 'No call visible to the selected viewer'

const LAST_N = 10

async function advance(user: ReturnType<typeof userEvent.setup>) {
  const start = startPhase()
  if (start?.hasAttribute('disabled') === false) {
    await user.click(start)
    return
  }
  await user.click(next())
  await closeProveModal(user)
}

async function advanceTo(user: ReturnType<typeof userEvent.setup>, targetN: number) {
  for (let n = 1; n < targetN; n++) await advance(user)
  expect(nowBar().textContent, `the page is at step ${targetN}`).toContain(`Step ${targetN} / 10`)
}

const ALL_ARROW_KEYS = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'g7', 'g8', 'g9', 'g10'] as const

const PLEDGE_ARROW_KEYS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const

const LIT_ARROWS_AT: Record<number, readonly (typeof ALL_ARROW_KEYS)[number][]> = {
  1: ['f1'],
  2: ['f2'],
  3: ['f5', 'f3', 'f4', 'f6'],
  4: ['h1'],
  5: ['h2', 'h3'],
  6: ['h4'],
  7: ['h5', 'h6'],
  8: ['g7'],
  9: ['g8'],
  10: ['g9', 'g10'],
}

const ALL_N = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const

interface Slot {
  slot: string
  item: VisibilityItem
  whenHidden: 'encrypted' | 'absent'
  find: (laneEl: Element) => Element | null
}

const PARTY_SLOTS: Slot[] = (['Debtor', 'SCD', 'FIDC', 'Lender'] as const).flatMap((party) =>
  (['BRLx note', 'CCB'] as const).map((line) => ({
    slot: `partyBox:${party}:${line}`,
    item: (line === 'BRLx note' ? `stablecoinState:row:${party}` : `ccbState:holder:${party}`) as VisibilityItem,
    whenHidden: 'encrypted' as const,
    find: (laneEl: Element) => laneEl.querySelector(`[data-box="${party}"] [data-line-value="${line}"]`),
  })),
)

const CCB_SLOTS: Slot[] = [
  { slot: 'ccb:tokenId', item: 'ccbState:tokenId', whenHidden: 'encrypted', find: (l) => l.querySelector('[data-ccb-value="tokenId"]') },
  { slot: 'ccb:holder:Debtor', item: 'ccbState:holder:Debtor', whenHidden: 'encrypted', find: (l) => l.querySelector('[data-ccb-value="Debtor"]') },
  { slot: 'ccb:holder:SCD', item: 'ccbState:holder:SCD', whenHidden: 'encrypted', find: (l) => l.querySelector('[data-ccb-value="SCD"]') },
  { slot: 'ccb:holder:FIDC', item: 'ccbState:holder:FIDC', whenHidden: 'encrypted', find: (l) => l.querySelector('[data-ccb-value="FIDC"]') },
  { slot: 'ccb:holder:Lender', item: 'ccbState:holder:Lender', whenHidden: 'encrypted', find: (l) => l.querySelector('[data-ccb-value="Lender"]') },
  { slot: 'ccb:onHold', item: 'ccbState:onHold', whenHidden: 'encrypted', find: (l) => l.querySelector('[data-ccb-value="onHold"]') },
  { slot: 'ccb:nullifiers', item: 'ccbState:nullifiers', whenHidden: 'encrypted', find: (l) => l.querySelector('[data-ccb-value="nullifiers"]') },
]

const STABLECOIN_SLOTS: Slot[] = [
  ...(['Debtor', 'SCD', 'FIDC', 'Lender'] as const).flatMap((party) => [
    {
      slot: `stablecoin:${party}:balance`,
      item: `stablecoinState:row:${party}` as VisibilityItem,
      whenHidden: 'encrypted' as const,
      find: (l: Element) => l.querySelector(`[data-stablecoin-cell="${party}:balance"]`),
    },
    {
      slot: `stablecoin:${party}:pending`,
      item: `stablecoinState:row:${party}` as VisibilityItem,
      whenHidden: 'encrypted' as const,
      find: (l: Element) => l.querySelector(`[data-stablecoin-cell="${party}:pending"]`),
    },
  ]),
  {
    slot: 'stablecoin:nullifiers',
    item: 'stablecoinState:nullifiers',
    whenHidden: 'encrypted',
    find: (l) => l.querySelector('[data-stablecoin-cell="nullifiers:value"]'),
  },
]

const ARROW_SLOTS: Slot[] = ALL_ARROW_KEYS.map((key) => ({
  slot: `arrow:${key}`,
  item: key as VisibilityItem,
  whenHidden: 'absent',
  find: (l) =>
    l.querySelector(`[data-arrow-text="${key}"]`) ?? l.querySelector(`[data-arrow-label="${key}"] button`),
}))

const LENDING_SLOTS: Slot[] = (['loan', 'principal', 'fee', 'owed'] as const).map((row) => ({
  slot: `lending:${row}`,
  item: 'lendingState:loan' as VisibilityItem,
  whenHidden: 'encrypted' as const,
  find: (laneEl: Element) => laneEl.querySelector(`[data-lending-value="${row}"]`),
}))

const ALL_SLOTS: Slot[] = [...PARTY_SLOTS, ...CCB_SLOTS, ...LENDING_SLOTS, ...STABLECOIN_SLOTS, ...ARROW_SLOTS]

const SLOTS_ON_SCREEN_IN_PHASE_2_ONLY = new Set([
  ...[...PARTY_SLOTS.filter((s) => s.slot.startsWith('partyBox:Lender:')), ...LENDING_SLOTS].map((s) => s.slot),
  'ccb:holder:Lender',
  'stablecoin:Lender:balance',
  'stablecoin:Lender:pending',
])

const LENDER_PARTY_BOX_LINES = ['[data-box="Lender"] [data-line-value="BRLx note"]', '[data-box="Lender"] [data-line-value="CCB"]']

const LENDER_CELLS_OF_THE_STATE_PANELS = [
  '[data-ccb-value="Lender"]',
  '[data-stablecoin-cell="Lender:balance"]',
  '[data-stablecoin-cell="Lender:pending"]',
]

const ALL_THAT_IS_ON_SCREEN_IN_PHASE_2_ONLY =
  '[data-box="Lender"], [data-box="Lending contract"], [data-state-box="Lending"], [data-ccb-row="Lender"], [data-stablecoin-row="Lender"]'

function isLendingPhaseAt(n: number): boolean {
  return n >= 4 && n <= 7
}

function expectNoLenderBoxAndNoLendingStateBox(laneEl: Element, where: string) {
  expect(laneEl.querySelector('[data-box="Lender"]'), `${where} no Lender party box outside Phase 2`).toBeNull()
  expect(laneEl.querySelector('[data-box="Lending contract"]'), `${where} no Lending contract box outside Phase 2`).toBeNull()
  expect(laneEl.querySelector('[data-state-box="Lending"]'), `${where} no Lending state box outside Phase 2`).toBeNull()
  expect(laneEl.querySelector('[data-lending-value]'), `${where} no Lending state value outside Phase 2`).toBeNull()
  expect(laneEl.querySelector('[data-ccb-row="Lender"]'), `${where} no Lender row in the CCB state outside Phase 2`).toBeNull()
  expect(laneEl.querySelector('[data-stablecoin-row="Lender"]'), `${where} no Lender row in the Stablecoin state outside Phase 2`).toBeNull()
  for (const selector of LENDER_CELLS_OF_THE_STATE_PANELS) {
    expect(laneEl.querySelector(selector), `${where} no ${selector} outside Phase 2`).toBeNull()
  }
  expect(laneEl.querySelector(ALL_THAT_IS_ON_SCREEN_IN_PHASE_2_ONLY), `${where} nothing of Phase 2 is on screen`).toBeNull()
  const viewerButtons = Array.from(laneEl.querySelectorAll('button[aria-pressed]'), (button) => button.textContent)
  expect(viewerButtons, `${where} the viewer buttons outside Phase 2`).toEqual(['Outsider', 'Debtor', 'SCD', 'FIDC', 'CCB Authority', 'Stablecoin Authority'])
}

function expectNoHeldForBearerRow(laneEl: Element, where: string) {
  expect(laneEl.querySelector('[data-stablecoin-row="heldForBearer"]'), `${where} no "Held for bearer" row`).toBeNull()
  expect(laneEl.querySelector('[data-stablecoin-cell^="heldForBearer"]'), `${where} no "Held for bearer" cell`).toBeNull()
  expect(laneEl.textContent, `${where} no "Held for bearer" text`).not.toContain('Held for bearer')
}

function laneTextWithoutTheBoxesOfPhase2(laneEl: Element): string {
  const copy = laneEl.cloneNode(true) as Element
  for (const el of Array.from(copy.querySelectorAll(ALL_THAT_IS_ON_SCREEN_IN_PHASE_2_ONLY))) el.remove()
  for (const button of Array.from(copy.querySelectorAll('button[aria-pressed]'))) {
    if (['Lender', 'Lending Authority'].includes(button.textContent ?? '')) button.remove()
  }
  return normalize(copy.textContent ?? '')
}

const FIDC_PARTY_BOX_CCB_SLOT = 'partyBox:FIDC:CCB'
const WORD_ON_HOLD = 'on hold'

type StateBox = 'CCB' | 'Lending' | 'Stablecoin'

const STATE_BOXES: readonly StateBox[] = ['CCB', 'Lending', 'Stablecoin']

const STATE_BOX_SLOTS: Record<StateBox, Slot[]> = { CCB: CCB_SLOTS, Lending: LENDING_SLOTS, Stablecoin: STABLECOIN_SLOTS }

const STATE_VALUES_CHANGED_AT: Record<number, Record<StateBox, VisibilityItem[]>> = {
  1: { CCB: [], Lending: [], Stablecoin: [] },
  2: { CCB: ['ccbState:tokenId', 'ccbState:nullifiers'], Lending: [], Stablecoin: [] },
  3: {
    CCB: ['ccbState:nullifiers', 'ccbState:holder:FIDC'],
    Lending: [],
    Stablecoin: ['stablecoinState:row:Debtor', 'stablecoinState:row:SCD', 'stablecoinState:row:FIDC'],
  },
  4: { CCB: [], Lending: [], Stablecoin: [] },
  5: {
    CCB: ['ccbState:holder:FIDC', 'ccbState:onHold'],
    Lending: ['lendingState:loan'],
    Stablecoin: ['stablecoinState:row:FIDC', 'stablecoinState:row:Lender'],
  },
  6: { CCB: [], Lending: [], Stablecoin: [] },
  7: {
    CCB: ['ccbState:holder:FIDC', 'ccbState:onHold'],
    Lending: ['lendingState:loan'],
    Stablecoin: ['stablecoinState:row:FIDC', 'stablecoinState:row:Lender'],
  },
  8: { CCB: [], Lending: [], Stablecoin: [] },
  9: { CCB: [], Lending: [], Stablecoin: ['stablecoinState:row:Debtor'] },
  10: {
    CCB: ['ccbState:holder:FIDC'],
    Lending: [],
    Stablecoin: ['stablecoinState:row:FIDC', 'stablecoinState:nullifiers'],
  },
}

function stateBoxesWithAChangeVisibleTo(selection: readonly Viewer[], n: number): StateBox[] {
  return STATE_BOXES.filter((stateBox) => STATE_VALUES_CHANGED_AT[n][stateBox].some((item) => canSee(selection, item)))
}

function itemsMarkedAsChanged(laneEl: Element, stateBox: StateBox): VisibilityItem[] {
  const marked = STATE_BOX_SLOTS[stateBox].filter((s) => s.find(laneEl)?.hasAttribute('data-change')).map((s) => s.item)
  return [...new Set(marked)].sort()
}

function snapshotSlots(laneEl: Element): Record<string, string> {
  const out: Record<string, string> = {}
  for (const s of ALL_SLOTS) {
    const el = s.find(laneEl)
    if (el) out[s.slot] = normalize(el.textContent ?? '')
  }
  return out
}

const SELECTIONS: readonly Viewer[][] = [
  ['Outsider'],
  ['Debtor'],
  ['SCD'],
  ['FIDC'],
  ['CCB Authority'],
  ['Stablecoin Authority'],
  ['CCB Authority', 'Stablecoin Authority'],
  [...DEFAULT_VIEWERS],
  ['Debtor', 'SCD'],
  ['Debtor', 'FIDC'],
  ['SCD', 'FIDC'],
  ['Debtor', 'SCD', 'FIDC'],
  ['Debtor', 'CCB Authority'],
  ['FIDC', 'Stablecoin Authority'],
  ['Lender'],
  ['FIDC', 'Lender'],
  ['Debtor', 'Lender'],
  ['SCD', 'Lender'],
  ['Lender', 'CCB Authority'],
  ['Lender', 'Stablecoin Authority'],
  ['Debtor', 'SCD', 'FIDC', 'Lender'],
  ['Lending Authority'],
  ['Debtor', 'Lending Authority'],
  ['CCB Authority', 'Stablecoin Authority', 'Lending Authority'],
]

const SINGLE_VIEWERS: readonly Viewer[] = ['Outsider', 'Debtor', 'SCD', 'FIDC', 'Lender', 'CCB Authority', 'Stablecoin Authority', 'Lending Authority']

describe('every item agrees with canSee, at every step of a full run', () => {
  it('for every selection, every party/state-box slot is shown or masked per canSee, and every lit arrow is shown or left out per canSee, against the default sees-everything baseline', async () => {
    const userBaseline = userEvent.setup()
    render(<App />)
    const baselineByN: Record<number, Record<string, string>> = {}
    const baselineBoxesByN: Record<number, string[]> = {}
    const baselineStateBoxesByN: Record<number, string[]> = {}
    const baselineMarkedByN: Record<number, Record<StateBox, VisibilityItem[]>> = {}
    baselineByN[1] = snapshotSlots(lane())
    baselineBoxesByN[1] = highlightedBoxes(lane())
    baselineStateBoxesByN[1] = highlightedStateBoxes(lane())
    baselineMarkedByN[1] = { CCB: itemsMarkedAsChanged(lane(), 'CCB'), Lending: itemsMarkedAsChanged(lane(), 'Lending'), Stablecoin: itemsMarkedAsChanged(lane(), 'Stablecoin') }
    for (const n of ALL_N.slice(1)) {
      await advance(userBaseline)
      baselineByN[n] = snapshotSlots(lane())
      baselineBoxesByN[n] = highlightedBoxes(lane())
      baselineStateBoxesByN[n] = highlightedStateBoxes(lane())
      baselineMarkedByN[n] = { CCB: itemsMarkedAsChanged(lane(), 'CCB'), Lending: itemsMarkedAsChanged(lane(), 'Lending'), Stablecoin: itemsMarkedAsChanged(lane(), 'Stablecoin') }
    }
    cleanup()
    for (const n of ALL_N) {
      for (const stateBox of STATE_BOXES) {
        expect(baselineMarkedByN[n][stateBox], `n=${n} the values of the ${stateBox} state box that the baseline marks as changed`).toEqual(
          [...STATE_VALUES_CHANGED_AT[n][stateBox]].sort(),
        )
      }
    }
    for (const n of ALL_N) {
      for (const key of LIT_ARROWS_AT[n]) {
        expect(baselineByN[n], `n=${n} the baseline shows ${key}`).toHaveProperty(`arrow:${key}`)
      }
      expect(baselineBoxesByN[n].length, `n=${n} the baseline highlights boxes`).toBeGreaterThan(0)
      for (const s of [...PARTY_SLOTS, ...CCB_SLOTS, ...LENDING_SLOTS, ...STABLECOIN_SLOTS]) {
        if (SLOTS_ON_SCREEN_IN_PHASE_2_ONLY.has(s.slot) && !isLendingPhaseAt(n)) {
          expect(baselineByN[n], `n=${n} the baseline has no ${s.slot} outside Phase 2`).not.toHaveProperty(s.slot)
          continue
        }
        expect(baselineByN[n], `n=${n} the baseline shows ${s.slot}`).toHaveProperty(s.slot)
        expect(baselineByN[n][s.slot], `n=${n} the baseline shows ${s.slot} in full`).not.toBe('encrypted')
      }
    }
    expect(baselineStateBoxesByN).toEqual({
      1: [],
      2: ['CCB'],
      3: ['CCB', 'Stablecoin'],
      4: [],
      5: ['CCB', 'Lending', 'Stablecoin'],
      6: [],
      7: ['CCB', 'Lending', 'Stablecoin'],
      8: [],
      9: ['Stablecoin'],
      10: ['CCB', 'Stablecoin'],
    })
    expect(baselineByN[5][FIDC_PARTY_BOX_CCB_SLOT]).toBe(WORD_ON_HOLD)
    expect(baselineByN[6][FIDC_PARTY_BOX_CCB_SLOT]).toBe(WORD_ON_HOLD)
    expect(baselineByN[5]['ccb:onHold']).toBe('▲ FIDC, for Lending')
    expect(baselineByN[6]['ccb:onHold']).toBe('FIDC, for Lending')
    expect(baselineByN[7]['ccb:onHold']).toBe('▼ —')
    const loanAt = (n: number) => [baselineByN[n]['lending:loan'], baselineByN[n]['lending:principal'], baselineByN[n]['lending:fee'], baselineByN[n]['lending:owed']]
    expect(loanAt(4)).toEqual(['—', '—', '—', '—'])
    expect(loanAt(5)).toEqual(['▲ Lender to FIDC', '▲ R$ 8,800', '▲ R$ 88', '▲ R$ 8,888'])
    expect(loanAt(6)).toEqual(['Lender to FIDC', 'R$ 8,800', 'R$ 88', 'R$ 8,888'])
    expect(loanAt(7)).toEqual(['▼ —', '▼ —', '▼ —', '▼ —'])
    expect(loanAt(3)).toEqual([undefined, undefined, undefined, undefined])
    expect(loanAt(8)).toEqual([undefined, undefined, undefined, undefined])
    expect(baselineByN[5]['stablecoin:Lender:pending']).toBe('R$ 31,200 ▼ −8,800')
    expect(baselineByN[7]['stablecoin:Lender:balance']).toBe('R$ 8,888 ▲ +8,888')

    for (const selection of SELECTIONS) {
      const user = userEvent.setup()
      render(<App initialViewers={selection} />)
      let n = 1
      while (true) {
        const laneEl = lane()
        const current = snapshotSlots(laneEl)
        const where = `n=${n} selection=${selection.join('+')}`
        if (!isLendingPhaseAt(n)) expectNoLenderBoxAndNoLendingStateBox(laneEl, where)
        expectNoHeldForBearerRow(laneEl, where)
        for (const s of ALL_SLOTS) {
          if (!(s.slot in baselineByN[n])) {
            expect(current, `${where} slot=${s.slot} is not on screen in the baseline either`).not.toHaveProperty(s.slot)
            continue
          }
          const holdsTheWordOnHold = s.slot === FIDC_PARTY_BOX_CCB_SLOT && baselineByN[n][s.slot] === WORD_ON_HOLD
          const visible = canSee(selection, holdsTheWordOnHold ? 'ccbState:onHold' : s.item)
          if (visible) {
            expect(current[s.slot], `${where} slot=${s.slot} should show its real value`).toBe(baselineByN[n][s.slot])
          } else if (s.whenHidden === 'absent') {
            expect(current, `${where} slot=${s.slot} should not be rendered`).not.toHaveProperty(s.slot)
          } else {
            expect(current[s.slot], `${where} slot=${s.slot} should be masked`).toBe('encrypted')
          }
        }
        for (const key of ALL_ARROW_KEYS) {
          const shown = LIT_ARROWS_AT[n].includes(key) && canSee(selection, key)
          if (shown) {
            expect(arrowState(laneEl, key), `${where} ${key} is lit`).toBe('lit')
            expect(laneEl.querySelector(`[data-arrow-label="${key}"]`), `${where} ${key} has a label`).not.toBeNull()
          } else {
            expect(arrowState(laneEl, key), `${where} ${key} is not lit`).not.toBe('lit')
            expect(laneEl.querySelector(`[data-arrow-label="${key}"]`), `${where} ${key} has no label`).toBeNull()
            expect(laneEl.querySelector(`[data-arrow-text="${key}"]`), `${where} ${key} has no text`).toBeNull()
          }
        }
        const seesACall = LIT_ARROWS_AT[n].some((key) => canSee(selection, key))
        expect(highlightedBoxes(laneEl), `${where} highlighted boxes`).toEqual(seesACall ? baselineBoxesByN[n] : [])
        expect(highlightedStateBoxes(laneEl), `${where} highlighted state boxes`).toEqual(stateBoxesWithAChangeVisibleTo(selection, n))
        expect(normalize(laneEl.textContent ?? ''), where).not.toContain('encrypted call')
        if (n === LAST_N) break
        await advance(user)
        n += 1
      }
      cleanup()
    }
  }, 240000)
})

describe('Outsider sees nothing, the parties with the three authorities see everything', () => {
  it('Outsider: no R$ amount, token_id, nullifier name or call text anywhere in the on-chain lane or the Now bar, across a full run', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Outsider']} />)

    const forbidden = [
      'approve_mint',
      'settle_forward',
      'mint_approved',
      'draw_down',
      'pledge',
      'redeem',
      'FIDC to Lender',
      'CCB.hold',
      'hold ·',
      'on hold',
      'FIDC, for Lending',
      'make_repayment',
      'settle_maturity',
      'burn_private',
      'release_repayment',
      'approved',
      'minted',
      'claimed',
      '0x7f2c91',
    ]

    async function checkHere() {
      expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
      const text = normalize(lane().textContent ?? '') + ' ' + onchainCallSpanText()
      expect(text).not.toMatch(/R\$\s*[\d,]/)
      for (const needle of forbidden) {
        expect(text, `must not contain "${needle}"`).not.toContain(needle)
      }
      expect(text).not.toContain('encrypted call')
      expect(lane().querySelector('[data-arrow-label]')).toBeNull()
      expect(lane().querySelector('[data-arrow-text]')).toBeNull()
      expect(lane().querySelector('path[data-arrow-state="lit"]')).toBeNull()
      expect(highlightedBoxes(lane())).toEqual([])
      expect(highlightedStateBoxes(lane())).toEqual([])
      expect(onchainHeading().textContent).toBe('On-chain')
    }

    await checkHere()
    for (let n = 2; n <= LAST_N; n++) {
      await advance(user)
      expect(nowBar().textContent).toContain(`Step ${n} / 10`)
      await checkHere()
    }
  })

  it('the parties with the three authorities: every one of those strings is readable when the step shows it', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={DEFAULT_VIEWERS} />)

    const READABLE_AT: Record<number, string[]> = {
      5: [
        'approved',
        'minted',
        '0x7f2c91',
        'hold · CCB on hold',
        'draw_down · R$ 8,800 · Lender’s commitment to FIDC',
        'FIDC, for Lending',
        'on hold',
        'On-chain · Nested in pledge',
        'CCB.hold · Stablecoin.draw_down',
      ],
      7: [
        'approved',
        'minted',
        '0x7f2c91',
        'money transfer · R$ 8,888 · FIDC to Lender',
        'redeem · CCB to FIDC',
        'On-chain · Nested in redeem',
        'Stablecoin.transfer_private_to_private · CCB.redeem',
      ],
      10: ['approved', 'minted', 'claimed', '0x7f2c91', 'burn_private', 'release_repayment'],
    }
    let at = 1
    for (const n of [5, 7, 10]) {
      for (; at < n; at++) await advance(user)
      expect(nowBar().textContent).toContain(`Step ${n} / 10`)
      const text = normalize(lane().textContent ?? '') + ' ' + onchainBlockText()
      for (const needle of READABLE_AT[n]) {
        expect(text, `n=${n} must contain "${needle}"`).toContain(needle)
      }
      if (n === 5) expect(valueText('[data-box="FIDC"] [data-line-value="CCB"]'), 'n=5 the word in the FIDC party box').toBe(WORD_ON_HOLD)
      expect(text).toMatch(/R\$\s*[\d,]/)
      expect(text, `n=${n}`).not.toContain('encrypted')
    }
  })
})

describe('Debtor selected hides exactly the items Debtor cannot see', () => {
  it('masks the FIDC party box, the FIDC CCB holder row, the FIDC Stablecoin row and the Stablecoin Nullifiers row, and leaves out the g9/g10 arrows', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Debtor']} />)
    await advanceTo(user, 10)
    const laneEl = lane()

    expect(normalize(laneEl.querySelector('[data-box="FIDC"] [data-line-value="BRLx note"]')!.textContent ?? '')).toBe('encrypted')
    expect(normalize(laneEl.querySelector('[data-box="FIDC"] [data-line-value="CCB"]')!.textContent ?? '')).toBe('encrypted')
    expect(normalize(laneEl.querySelector('[data-ccb-value="FIDC"]')!.textContent ?? '')).toBe('encrypted')
    expect(normalize(laneEl.querySelector('[data-stablecoin-cell="FIDC:balance"]')!.textContent ?? '')).toBe('encrypted')
    expect(normalize(laneEl.querySelector('[data-stablecoin-cell="FIDC:pending"]')!.textContent ?? '')).toBe('encrypted')
    expect(normalize(laneEl.querySelector('[data-stablecoin-cell="nullifiers:value"]')!.textContent ?? '')).toBe('encrypted')

    for (const key of ['g9', 'g10'] as const) {
      expectArrowNotShown(laneEl, key)
    }
    expect(highlightedBoxes(laneEl)).toEqual([])

    expect(normalize(laneEl.querySelector('[data-box="Debtor"] [data-line-value="BRLx note"]')!.textContent ?? '')).not.toBe('encrypted')
    expect(normalize(laneEl.querySelector('[data-ccb-value="Debtor"]')!.textContent ?? '')).not.toBe('encrypted')
  })

  it('masks the Lender party box, the Lender CCB holder row, the "On hold" row and the Lender Stablecoin row, at every step of a full run', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Debtor']} />)
    for (const n of ALL_N) {
      if (n > 1) await advance(user)
      expect(nowBar().textContent).toContain(`Step ${n} / 10`)
      if (!isLendingPhaseAt(n)) expectNoLenderBoxAndNoLendingStateBox(lane(), `n=${n}`)
      for (const selector of [
        ...(isLendingPhaseAt(n) ? [...LENDER_PARTY_BOX_LINES, ...LENDER_CELLS_OF_THE_STATE_PANELS] : []),
        '[data-ccb-value="onHold"]',
      ]) {
        expect(valueText(selector), `n=${n} ${selector}`).toBe('encrypted')
      }
      expect(valueText('[data-box="Debtor"] [data-line-value="BRLx note"]'), `n=${n} the Debtor's own line`).not.toBe('encrypted')
      expectNoHeldForBearerRow(lane(), `n=${n}`)
    }
  })

  it('leaves out f3, f4, f6 and g8 at the steps that light them, and still shows f5', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Debtor']} />)
    await advance(user)
    await advance(user)
    const laneEl1 = lane()
    for (const key of ['f3', 'f4', 'f6'] as const) {
      expectArrowNotShown(laneEl1, key)
    }
    expect(arrowState(laneEl1, 'f5')).toBe('lit')
    expect(normalize(laneEl1.querySelector('[data-arrow-text="f5"]')!.textContent ?? '')).not.toBe('')
    expect(highlightedBoxes(laneEl1).length).toBeGreaterThan(0)
    for (let n = 3; n < 9; n++) await advance(user)
    expect(nowBar().textContent).toContain('Step 9 / 10')
    const laneEl2 = lane()
    expectArrowNotShown(laneEl2, 'g8')
    expect(laneEl2.querySelector('[data-arrow-label] button')).toBeNull()
    expect(highlightedBoxes(laneEl2)).toEqual([])
  })

  it('with "Show full route" off, a lit arrow Debtor cannot see has no path at all, and one Debtor can see stays lit', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Debtor']} />)
    await advance(user)
    await advance(user)
    await user.click(routeSwitch())
    const laneEl = lane()
    for (const key of ['f3', 'f4', 'f6'] as const) {
      expectArrowNotShown(laneEl, key, null)
    }
    expect(arrowState(laneEl, 'f5')).toBe('lit')
    expect(laneEl.querySelector('path[data-arrow-state="route"]')).toBeNull()
  })

  it('leaves out each of h1 to h6 at the step that lights it, with no step button, no highlighted box and no call in the bar', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Debtor']} />)
    await advanceTo(user, 4)
    for (const n of [4, 5, 6, 7]) {
      if (n > 4) await advance(user)
      expect(nowBar().textContent).toContain(`Step ${n} / 10`)
      const laneEl = lane()
      for (const key of PLEDGE_ARROW_KEYS) {
        expectArrowNotShown(laneEl, key)
      }
      expect(laneEl.querySelector('[data-arrow-label] button'), `n=${n}`).toBeNull()
      expect(laneEl.querySelector('path[data-arrow-state="lit"]'), `n=${n}`).toBeNull()
      expect(highlightedBoxes(laneEl), `n=${n}`).toEqual([])
      expect(highlightedStateBoxes(laneEl), `n=${n}`).toEqual([])
      expect(onchainCallSpanText(), `n=${n}`).toBe(NO_CALL_VISIBLE)
      expect(onchainHeading().textContent, `n=${n}`).toBe('On-chain')
    }
  })

  it('with "Show full route" off, none of h1 to h6 has a path at any step of Phase 2', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Debtor']} />)
    await advanceTo(user, 4)
    await user.click(routeSwitch())
    for (const n of [4, 5, 6, 7]) {
      if (n > 4) await advance(user)
      const laneEl = lane()
      for (const key of PLEDGE_ARROW_KEYS) {
        expectArrowNotShown(laneEl, key, null)
      }
      expect(laneEl.querySelector('path[data-arrow]'), `n=${n}`).toBeNull()
    }
  })
})

describe('the two privacy properties of HANDOFF.md section 8', () => {
  it('the Debtor never sees which party holds its CCB: no f6, g8, g9 or g10, no FIDC row, no "holder" label and no FIDC in the bar, at every step of a full run', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Debtor']} />)
    for (const n of ALL_N) {
      if (n > 1) await advance(user)
      expect(nowBar().textContent).toContain(`Step ${n} / 10`)
      const laneEl = lane()
      const where = `n=${n}`
      for (const key of ['f6', 'g8', 'g9', 'g10'] as const) {
        expect(arrowState(laneEl, key), `${where} ${key} is not lit`).not.toBe('lit')
        expect(laneEl.querySelector(`[data-arrow-label="${key}"]`), `${where} ${key} has no label`).toBeNull()
        expect(laneEl.querySelector(`[data-arrow-text="${key}"]`), `${where} ${key} has no text`).toBeNull()
      }
      for (const selector of [
        '[data-box="FIDC"] [data-line-value="BRLx note"]',
        '[data-box="FIDC"] [data-line-value="CCB"]',
        '[data-ccb-value="FIDC"]',
        '[data-stablecoin-cell="FIDC:balance"]',
        '[data-stablecoin-cell="FIDC:pending"]',
      ]) {
        expect(valueText(selector), `${where} ${selector}`).toBe('encrypted')
      }
      const fidcBox = laneEl.querySelector('[data-box="FIDC"]') as HTMLElement
      expect(within(fidcBox).getByText(/^Party/).textContent, `${where} FIDC role line`).toBe('Party')
      expect(normalize(laneEl.textContent ?? ''), where).not.toContain('holder')
      expect(normalize(laneEl.textContent ?? ''), where).not.toContain('0x7f2c91…4a38bd0x7f2c91…4a38bd')
      expect(onchainBlockText(), where).not.toContain('FIDC')
      expect(onchainBlockText(), where).not.toContain('holder')
      expect(onchainBlockText(), where).not.toContain('pledger')
    }
  })

  it.each<[string, readonly Viewer[]]>([
    ['the Debtor', ['Debtor']],
    ['the SCD', ['SCD']],
    ['the Debtor and the SCD together', ['Debtor', 'SCD']],
  ])(
    '%s never sees that the CCB was pledged: none of h1 to h6, no "On hold" row, no Lender row, no "on hold" word and no mark, at every step of a full run, and no highlight of a box at steps 4 to 7',
    async (_name, selection) => {
      const user = userEvent.setup()
      render(<App initialViewers={selection} />)
      const laneTextAtN: Record<number, string> = {}
      const laneTextWithoutTheBoxesOfPhase2AtN: Record<number, string> = {}
      for (const n of ALL_N) {
        if (n > 1) await advance(user)
        expect(nowBar().textContent).toContain(`Step ${n} / 10`)
        const laneEl = lane()
        const where = `n=${n} selection=${selection.join('+')}`
        if (!isLendingPhaseAt(n)) expectNoLenderBoxAndNoLendingStateBox(laneEl, where)
        for (const key of PLEDGE_ARROW_KEYS) {
          expect(arrowState(laneEl, key), `${where} ${key} is not lit`).not.toBe('lit')
          expect(laneEl.querySelector(`[data-arrow-label="${key}"]`), `${where} ${key} has no label`).toBeNull()
          expect(laneEl.querySelector(`[data-arrow-text="${key}"]`), `${where} ${key} has no text`).toBeNull()
        }
        for (const selector of [
          '[data-ccb-value="onHold"]',
          '[data-ccb-value="FIDC"]',
          '[data-box="FIDC"] [data-line-value="CCB"]',
          '[data-box="FIDC"] [data-line-value="BRLx note"]',
          ...(isLendingPhaseAt(n) ? [...LENDER_PARTY_BOX_LINES, ...LENDER_CELLS_OF_THE_STATE_PANELS] : []),
          '[data-stablecoin-cell="FIDC:balance"]',
        ]) {
          expect(valueText(selector), `${where} ${selector}`).toBe('encrypted')
          expect(laneEl.querySelector(selector)!.getAttribute('data-change'), `${where} ${selector} carries no mark`).toBeNull()
          expect(laneEl.querySelector(selector)!.querySelector('[data-change-line]'), `${where} ${selector} has no change-line`).toBeNull()
        }
        const text = normalize(laneEl.textContent ?? '') + ' ' + onchainBlockText()
        for (const needle of ['pledge', 'redeem', 'FIDC to Lender', 'CCB.hold', 'hold ·', 'on hold', 'FIDC, for Lending', 'R$ 8,800', 'R$ 8,888', '9,800', '31,200', '40,000', 'Lending.', 'pledger']) {
          expect(text, `${where} must not contain "${needle}"`).not.toContain(needle)
        }
        if (n >= 4 && n <= 7) {
          expect(highlightedBoxes(laneEl), `${where} no party box and no contract box is highlighted`).toEqual([])
          expect(highlightedStateBoxes(laneEl), `${where} no state box is highlighted`).toEqual([])
          expect(laneEl.querySelector('[data-highlight="true"]'), `${where} nothing in the lane is highlighted`).toBeNull()
        }
        laneTextAtN[n] = normalize(laneEl.textContent ?? '')
        laneTextWithoutTheBoxesOfPhase2AtN[n] = laneTextWithoutTheBoxesOfPhase2(laneEl)
      }
      for (const n of [4, 5, 6, 7]) {
        expect(laneTextAtN[n], `the lane reads the same at n=${n} as before the pledge`).toBe(laneTextAtN[4])
      }
      expect(laneTextAtN[4], 'the Lender box and the Lending state box are on screen in Phase 2').not.toBe(
        laneTextWithoutTheBoxesOfPhase2AtN[4],
      )
      for (const n of selection.includes('Debtor') ? [] : [8, 9, 10]) {
        expect(laneTextAtN[n], `outside the two boxes of Phase 2, the lane reads the same at n=${n} as before the pledge`).toBe(
          laneTextWithoutTheBoxesOfPhase2AtN[4],
        )
      }
    },
  )

  it('the SCD sees its own holder row only: the FIDC holder row and the FIDC party box CCB line stay masked for the SCD at every step', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['SCD']} />)
    for (const n of ALL_N) {
      if (n > 1) await advance(user)
      expect(valueText('[data-ccb-value="SCD"]'), `n=${n} the SCD's own holder row`).toBe('—')
      expect(valueText('[data-ccb-value="FIDC"]'), `n=${n} the FIDC holder row`).toBe('encrypted')
      expect(valueText('[data-ccb-value="Debtor"]'), `n=${n} the Debtor holder row`).toBe('encrypted')
      if (isLendingPhaseAt(n)) {
        expect(valueText('[data-ccb-value="Lender"]'), `n=${n} the Lender holder row`).toBe('encrypted')
      } else {
        expectNoLenderBoxAndNoLendingStateBox(lane(), `n=${n}`)
      }
      expect(valueText('[data-box="FIDC"] [data-line-value="CCB"]'), `n=${n} the FIDC party box CCB line`).toBe('encrypted')
    }
  })
})

describe('the Lender sees the pledge through its Hold Note, and never the two Lending calls of the FIDC', () => {
  it('sees h2, h3, h5 and h6 with their labels, the "On hold" row and its own rows, and neither h1 nor h4', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Lender']} />)
    await advanceTo(user, 4)
    expectArrowNotShown(lane(), 'h1')
    expect(lane().querySelector('[data-arrow-label] button')).toBeNull()
    expect(highlightedBoxes(lane())).toEqual([])
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
    expect(valueText('[data-ccb-value="onHold"]')).toBe('—')
    expect(valueText('[data-stablecoin-cell="Lender:pending"]')).toBe('R$ 40,000')
    expect(valueText('[data-stablecoin-cell="Lender:balance"]')).toBe('R$ 0')
    expect(valueText('[data-lending-value="loan"]')).toBe('—')
    expect(highlightedStateBoxes(lane())).toEqual([])

    await advance(user)
    expect(nowBar().textContent).toContain('Step 5 / 10')
    expect(highlightedStateBoxes(lane())).toEqual(['CCB', 'Lending', 'Stablecoin'])
    expect(valueText('[data-lending-value="loan"]')).toBe('▲ Lender to FIDC')
    expect(valueText('[data-lending-value="principal"]')).toBe('▲ R$ 8,800')
    expect(valueText('[data-lending-value="fee"]')).toBe('▲ R$ 88')
    expect(valueText('[data-lending-value="owed"]')).toBe('▲ R$ 8,888')
    expect(arrowState(lane(), 'h2')).toBe('lit')
    expect(arrowState(lane(), 'h3')).toBe('lit')
    expect(valueText('[data-arrow-text="h2"]')).toBe('hold · CCB on hold')
    expect(valueText('[data-arrow-text="h3"]')).toBe('draw_down · R$ 8,800 · Lender’s commitment to FIDC')
    expectArrowNotShown(lane(), 'h1')
    expect([...highlightedBoxes(lane())].sort()).toEqual(['CCB contract', 'Lending contract', 'Stablecoin contract'])
    expect(valueText('[data-ccb-value="onHold"]')).toBe('▲ FIDC, for Lending')
    expect(valueText('[data-ccb-value="Lender"]')).toBe('—')
    expect(valueText('[data-ccb-value="tokenId"]')).toBe('0x7f2c91…4a38bd')
    expect(valueText('[data-ccb-value="nullifiers"]')).toBe('approved, minted')
    expect(valueText('[data-ccb-value="FIDC"]')).toBe('encrypted')
    expect(valueText('[data-stablecoin-cell="Lender:pending"]')).toBe('R$ 31,200 ▼ −8,800')
    expect(valueText('[data-stablecoin-cell="FIDC:balance"]')).toBe('encrypted')
    expect(valueText('[data-box="Lender"] [data-line-value="BRLx note"]')).toBe('R$ 0')
    expect(valueText('[data-box="Lender"] [data-line-value="CCB"]')).toBe('—')
    expect(valueText('[data-box="FIDC"] [data-line-value="BRLx note"]')).toBe('encrypted')
    expect(onchainCallSpanText()).toBe('CCB.hold · Stablecoin.draw_down')
    expect(onchainHeading().textContent).toBe('On-chain')

    await advance(user)
    expect(nowBar().textContent).toContain('Step 6 / 10')
    expectArrowNotShown(lane(), 'h4')
    expect(lane().querySelector('[data-arrow-label] button')).toBeNull()
    expect(lane().querySelector('path[data-arrow-state="lit"]')).toBeNull()
    expect(highlightedBoxes(lane())).toEqual([])
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
    expect(onchainHeading().textContent).toBe('On-chain')
    expect(onchainBlockText()).not.toContain('pledger')
    expect(valueText('[data-ccb-value="onHold"]')).toBe('FIDC, for Lending')
    expect(highlightedStateBoxes(lane())).toEqual([])
    expect(valueText('[data-lending-value="principal"]')).toBe('R$ 8,800')
    expect(valueText('[data-lending-value="fee"]')).toBe('R$ 88')
    expect(valueText('[data-lending-value="owed"]')).toBe('R$ 8,888')

    await advance(user)
    expect(nowBar().textContent).toContain('Step 7 / 10')
    expect(highlightedStateBoxes(lane())).toEqual(['CCB', 'Lending', 'Stablecoin'])
    expect(valueText('[data-lending-value="loan"]')).toBe('▼ —')
    expect(valueText('[data-lending-value="owed"]')).toBe('▼ —')
    expect(arrowState(lane(), 'h5')).toBe('lit')
    expect(arrowState(lane(), 'h6')).toBe('lit')
    expect(valueText('[data-arrow-text="h5"]')).toBe('money transfer · R$ 8,888 · FIDC to Lender')
    expect(valueText('[data-arrow-text="h6"]')).toBe('redeem · CCB to FIDC')
    expectArrowNotShown(lane(), 'h4')
    expect([...highlightedBoxes(lane())].sort()).toEqual(['CCB contract', 'Lending contract', 'Stablecoin contract'])
    expect(valueText('[data-ccb-value="onHold"]')).toBe('▼ —')
    expect(valueText('[data-ccb-value="FIDC"]')).toBe('encrypted')
    expect(valueText('[data-stablecoin-cell="Lender:balance"]')).toBe('R$ 8,888 ▲ +8,888')
    expect(valueText('[data-stablecoin-cell="Lender:pending"]')).toBe('R$ 31,200')
    expect(valueText('[data-box="Lender"] [data-line-value="BRLx note"]')).toBe('R$ 8,888')
    expect(valueText('[data-box="FIDC"] [data-line-value="CCB"]')).toBe('encrypted')
    expect(onchainCallSpanText()).toBe('Stablecoin.transfer_private_to_private · CCB.redeem')
    expect(onchainHeading().textContent).toBe('On-chain')
  })

  it('sees none of the arrows of Phase 1 and Phase 3, and not the Stablecoin nullifiers', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Lender']} />)
    for (const n of ALL_N) {
      if (n > 1) await advance(user)
      if (n >= 4 && n <= 7) continue
      const where = `n=${n}`
      expect(lane().querySelector('path[data-arrow-state="lit"]'), where).toBeNull()
      expect(lane().querySelector('[data-arrow-label]'), where).toBeNull()
      expect(highlightedBoxes(lane()), where).toEqual([])
      expect(onchainCallSpanText(), where).toBe(NO_CALL_VISIBLE)
      expect(onchainHeading().textContent, where).toBe('On-chain')
      expectNoHeldForBearerRow(lane(), where)
      expect(valueText('[data-stablecoin-cell="nullifiers:value"]'), where).toBe('encrypted')
      expect(valueText('[data-stablecoin-cell="Debtor:balance"]'), where).toBe('encrypted')
      expect(valueText('[data-stablecoin-cell="SCD:balance"]'), where).toBe('encrypted')
    }
  })

  it.each<[string, readonly Viewer[]]>([
    ['CCB Authority', ['CCB Authority']],
    ['Stablecoin Authority', ['Stablecoin Authority']],
    ['the CCB and Stablecoin Authorities', ['CCB Authority', 'Stablecoin Authority']],
    ['the three authorities', ['CCB Authority', 'Stablecoin Authority', 'Lending Authority']],
  ])('%s: neither Lending.pledge (h1) nor Lending.redeem (h4) is drawn, and the lane has no step button for them', async (_name, selection) => {
    const user = userEvent.setup()
    render(<App initialViewers={selection} />)
    await advanceTo(user, 4)
    expectArrowNotShown(lane(), 'h1')
    expect(lane().querySelector('[data-arrow-label] button')).toBeNull()
    expect(highlightedBoxes(lane())).toEqual([])
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
    expect(onchainHeading().textContent).toBe('On-chain')
    await advance(user)
    expect(onchainHeading().textContent).toBe('On-chain')
    expect(highlightedBoxes(lane()).length).toBeGreaterThan(0)
    await advance(user)
    expectArrowNotShown(lane(), 'h4')
    expect(lane().querySelector('[data-arrow-label] button')).toBeNull()
    expect(highlightedBoxes(lane())).toEqual([])
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
    expect(onchainHeading().textContent).toBe('On-chain')
  })
})

describe('a state box is highlighted only for a viewer that sees a value of that box that the step changed (HANDOFF.md section 8)', () => {
  const NONE: string[] = []
  const CCB = ['CCB']
  const STABLECOIN = ['Stablecoin']
  const BOTH = ['CCB', 'Stablecoin']
  const LENDING = ['Lending']
  const ALL = ['CCB', 'Lending', 'Stablecoin']

  const HIGHLIGHTED_STATE_BOXES: [Viewer, string[][]][] = [
    ['Outsider', [NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE, NONE]],
    ['Debtor', [NONE, CCB, BOTH, NONE, NONE, NONE, NONE, NONE, STABLECOIN, NONE]],
    ['SCD', [NONE, CCB, BOTH, NONE, NONE, NONE, NONE, NONE, NONE, NONE]],
    ['FIDC', [NONE, CCB, BOTH, NONE, ALL, NONE, ALL, NONE, NONE, BOTH]],
    ['Lender', [NONE, CCB, CCB, NONE, ALL, NONE, ALL, NONE, NONE, NONE]],
    ['CCB Authority', [NONE, CCB, CCB, NONE, CCB, NONE, CCB, NONE, NONE, CCB]],
    ['Stablecoin Authority', [NONE, NONE, STABLECOIN, NONE, STABLECOIN, NONE, STABLECOIN, NONE, STABLECOIN, STABLECOIN]],
    ['Lending Authority', [NONE, NONE, NONE, NONE, LENDING, NONE, LENDING, NONE, NONE, NONE]],
  ]

  it.each(HIGHLIGHTED_STATE_BOXES)('%s alone, at every step of a full run', async (viewer, expectedAtEachStep) => {
    expect(expectedAtEachStep).toHaveLength(LAST_N)
    const user = userEvent.setup()
    render(<App initialViewers={[viewer]} />)
    for (const n of ALL_N) {
      if (n > 1) await advance(user)
      expect(nowBar().textContent).toContain(`Step ${n} / 10`)
      expect(highlightedStateBoxes(lane()), `n=${n} viewer=${viewer}`).toEqual(expectedAtEachStep[n - 1])
    }
  })

  it('the Lending Authority reads the loan record at step 5, and no other value and no call', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Lending Authority']} />)
    await advanceTo(user, 5)
    expect(valueText('[data-lending-value="loan"]')).toBe('▲ Lender to FIDC')
    expect(valueText('[data-lending-value="principal"]')).toBe('▲ R$ 8,800')
    expect(valueText('[data-lending-value="fee"]')).toBe('▲ R$ 88')
    expect(valueText('[data-lending-value="owed"]')).toBe('▲ R$ 8,888')
    expect(valueText('[data-ccb-value="onHold"]')).toBe('encrypted')
    expect(valueText('[data-ccb-value="tokenId"]')).toBe('encrypted')
    expect(valueText('[data-stablecoin-cell="Lender:pending"]')).toBe('encrypted')
    expect(valueText('[data-stablecoin-cell="FIDC:balance"]')).toBe('encrypted')
    expect(valueText('[data-box="FIDC"] [data-line-value="CCB"]')).toBe('encrypted')
    expect(highlightedBoxes(lane())).toEqual([])
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
  })

  it('the CCB Authority does not read the loan record', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['CCB Authority']} />)
    await advanceTo(user, 5)
    for (const row of ['loan', 'principal', 'fee', 'owed']) {
      expect(valueText(`[data-lending-value="${row}"]`), row).toBe('encrypted')
    }
    expect(valueText('[data-ccb-value="onHold"]')).toBe('▲ FIDC, for Lending')
  })

  it('the parties with the three authorities: the CCB state box at steps 2, 3, 5, 7 and 10, the Lending state box at steps 5 and 7, the Stablecoin state box at steps 3, 5, 7, 9 and 10', async () => {
    const user = userEvent.setup()
    render(<App />)
    const seen: string[][] = []
    for (const n of ALL_N) {
      if (n > 1) await advance(user)
      seen.push(highlightedStateBoxes(lane()))
    }
    expect(seen).toEqual([NONE, CCB, BOTH, NONE, ALL, NONE, ALL, NONE, STABLECOIN, BOTH])
  })

  it('the pledge and the redeem highlight no state box for the Debtor, for the SCD, or for the two together', async () => {
    for (const selection of [['Debtor'], ['SCD'], ['Debtor', 'SCD']] as const) {
      const user = userEvent.setup()
      render(<App initialViewers={selection} />)
      await advanceTo(user, 3)
      expect(highlightedStateBoxes(lane()), `n=3 selection=${selection.join('+')}`).toEqual(BOTH)
      for (const n of [4, 5, 6, 7]) {
        await advance(user)
        expect(nowBar().textContent).toContain(`Step ${n} / 10`)
        expect(highlightedStateBoxes(lane()), `n=${n} selection=${selection.join('+')}`).toEqual(NONE)
        expect(lane().querySelector('[data-state-box][data-highlight]'), `n=${n} selection=${selection.join('+')}`).toBeNull()
      }
      cleanup()
    }
  })

  it('the Lender gets no Stablecoin highlight at step 3, the SCD gets none at steps 9 and 10, and the Debtor gets the Stablecoin box at step 9 only and no CCB box at step 10', async () => {
    const atSteps = async (selection: readonly Viewer[], steps: number[]) => {
      const user = userEvent.setup()
      render(<App initialViewers={selection} />)
      const out: Record<number, string[]> = {}
      for (const n of ALL_N) {
        if (n > 1) await advance(user)
        if (steps.includes(n)) out[n] = highlightedStateBoxes(lane())
      }
      cleanup()
      return out
    }
    expect(await atSteps(['Lender'], [3])).toEqual({ 3: ['CCB'] })
    expect(await atSteps(['SCD'], [9, 10])).toEqual({ 9: [], 10: [] })
    expect(await atSteps(['Debtor'], [9, 10])).toEqual({ 9: ['Stablecoin'], 10: [] })
    expect(await atSteps(['FIDC'], [9, 10])).toEqual({ 9: [], 10: ['CCB', 'Stablecoin'] })
  })

  it('a highlighted state box of a viewer that sees one changed value still masks the changed values it cannot see', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Lender']} />)
    await advanceTo(user, 5)
    expect(highlightedStateBoxes(lane())).toEqual(ALL)
    expect(valueText('[data-ccb-value="onHold"]')).toBe('▲ FIDC, for Lending')
    expect(valueText('[data-ccb-value="FIDC"]')).toBe('encrypted')
    expect(lane().querySelector('[data-ccb-value="FIDC"]')!.getAttribute('data-change')).toBeNull()
    expect(valueText('[data-stablecoin-cell="Lender:pending"]')).toBe('R$ 31,200 ▼ −8,800')
    expect(valueText('[data-stablecoin-cell="FIDC:balance"]')).toBe('encrypted')
    expect(lane().querySelector('[data-stablecoin-cell="FIDC:balance"]')!.getAttribute('data-change')).toBeNull()
  })
})

describe('the word "on hold" in the FIDC party box is readable by the FIDC, the Lender and the CCB Authority (HANDOFF.md section 8)', () => {
  it.each(SINGLE_VIEWERS.map((viewer) => [viewer, canSee([viewer], 'ccbState:onHold')] as const))(
    'while the CCB is pledged (steps 5 and 6), %s reads the word "on hold" there: %s',
    async (viewer, visible) => {
      expect(visible).toBe(['FIDC', 'Lender', 'CCB Authority'].includes(viewer))
      const user = userEvent.setup()
      render(<App initialViewers={[viewer]} />)
      await advanceTo(user, 4)
      expect(valueText('[data-box="FIDC"] [data-line-value="CCB"]'), 'n=4, before the pledge').not.toBe(WORD_ON_HOLD)
      for (const n of [5, 6]) {
        await advance(user)
        expect(nowBar().textContent).toContain(`Step ${n} / 10`)
        expect(valueText('[data-box="FIDC"] [data-line-value="CCB"]'), `n=${n} viewer=${viewer}`).toBe(visible ? WORD_ON_HOLD : 'encrypted')
      }
      await advance(user)
      expect(valueText('[data-box="FIDC"] [data-line-value="CCB"]'), 'n=7, after the redeem').not.toBe(WORD_ON_HOLD)
    },
  )

  it('each selection reads "on hold" there if it holds the FIDC, the Lender or the CCB Authority, and "encrypted" if it holds none of them', async () => {
    const READERS: readonly Viewer[] = ['FIDC', 'Lender', 'CCB Authority']
    const readsTheWord = SELECTIONS.filter((selection) => selection.some((viewer) => READERS.includes(viewer)))
    expect(readsTheWord.length).toBeGreaterThan(0)
    expect(readsTheWord.length).toBeLessThan(SELECTIONS.length)
    expect(readsTheWord.some((selection) => selection.includes('Lender') && !selection.includes('FIDC') && !selection.includes('CCB Authority'))).toBe(true)
    for (const selection of SELECTIONS) {
      const user = userEvent.setup()
      render(<App initialViewers={selection} />)
      await advanceTo(user, 5)
      const expected = readsTheWord.includes(selection) ? WORD_ON_HOLD : 'encrypted'
      expect(valueText('[data-box="FIDC"] [data-line-value="CCB"]'), `n=5 selection=${selection.join('+')}`).toBe(expected)
      await advance(user)
      expect(valueText('[data-box="FIDC"] [data-line-value="CCB"]'), `n=6 selection=${selection.join('+')}`).toBe(expected)
      cleanup()
    }
  }, 60000)

  it('with the parties and the three authorities selected, it reads "on hold" at steps 5 and 6, and the token_id before and after', async () => {
    const user = userEvent.setup()
    render(<App />)
    await advanceTo(user, 4)
    expect(valueText('[data-box="FIDC"] [data-line-value="CCB"]')).toBe('0x7f2c91…4a38bd')
    await advance(user)
    expect(valueText('[data-box="FIDC"] [data-line-value="CCB"]')).toBe(WORD_ON_HOLD)
    await advance(user)
    expect(valueText('[data-box="FIDC"] [data-line-value="CCB"]')).toBe(WORD_ON_HOLD)
    await advance(user)
    expect(valueText('[data-box="FIDC"] [data-line-value="CCB"]')).toBe('0x7f2c91…4a38bd')
  })
})

describe('an arrow the viewer cannot see carries no step button, and the bar\'s "Next step" still advances the page', () => {
  it('n=1 (f1, hidden from Outsider): Outsider gets no f1 arrow and no step button in the lane, and "Next step" advances to n=2, where f2 is hidden too', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Outsider']} />)
    const laneEl = lane()
    expectArrowNotShown(laneEl, 'f1')
    expect(laneEl.querySelector('[data-arrow-label] button')).toBeNull()
    expect(onchainBlockText()).toMatch(/^On-chainNo call visible to the selected viewer/)

    await user.click(within(nowBar()).getByRole('button', { name: 'Next step' }))
    await closeProveModal(user)
    const laneEl2 = lane()
    expect(onchainBlockText()).toMatch(/^On-chainNo call visible to the selected viewer/)
    expectArrowNotShown(laneEl2, 'f1')
    expectArrowNotShown(laneEl2, 'f2')
    expect(laneEl2.querySelector('[data-arrow-label] button')).toBeNull()
  })

  it('n=8 (g7, hidden from SCD): SCD gets no g7 arrow and no step button in the lane, and "Next step" advances to n=9, where g8 is hidden too', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['SCD']} />)
    await advanceTo(user, 8)
    const laneEl = lane()
    expectArrowNotShown(laneEl, 'g7')
    expect(laneEl.querySelector('[data-arrow-label] button')).toBeNull()
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)

    await user.click(within(nowBar()).getByRole('button', { name: 'Next step' }))
    await closeProveModal(user)
    expect(nowBar().textContent).toContain('Step 9 / 10')
    const laneEl2 = lane()
    expect(onchainBlockText()).toMatch(/^On-chainNo call visible to the selected viewer/)
    expectArrowNotShown(laneEl2, 'g7')
    expectArrowNotShown(laneEl2, 'g8')
  })

  it.each<[string, readonly Viewer[]]>([
    ['Lender', ['Lender']],
    ['SCD', ['SCD']],
    ['CCB Authority', ['CCB Authority']],
    ['Outsider', ['Outsider']],
  ])(
    'n=4 (h1) and n=6 (h4), hidden from %s: no h1 or h4 arrow and no step button in the lane, and "Next step" still pledges and redeems',
    async (_name, selection) => {
      const user = userEvent.setup()
      render(<App initialViewers={selection} />)
      await advanceTo(user, 4)
      expectArrowNotShown(lane(), 'h1')
      expect(lane().querySelector('[data-arrow-label] button')).toBeNull()
      expect(onchainBlockText()).toMatch(/^On-chainNo call visible to the selected viewer/)

      await user.click(within(nowBar()).getByRole('button', { name: 'Next step' }))
      await closeProveModal(user)
      expect(nowBar().textContent).toContain('Step 5 / 10')
      expectArrowNotShown(lane(), 'h1')
      expect(lane().querySelector('[data-arrow-label] button')).toBeNull()

      await user.click(within(nowBar()).getByRole('button', { name: 'Next step' }))
      expect(nowBar().textContent).toContain('Step 6 / 10')
      expectArrowNotShown(lane(), 'h4')
      expect(lane().querySelector('[data-arrow-label] button')).toBeNull()
      expect(onchainBlockText()).toMatch(/^On-chainNo call visible to the selected viewer/)

      await user.click(within(nowBar()).getByRole('button', { name: 'Next step' }))
      await closeProveModal(user)
      expect(nowBar().textContent).toContain('Step 7 / 10')
      expectArrowNotShown(lane(), 'h4')
      expect(lane().querySelector('[data-arrow-label] button')).toBeNull()
    },
  )

  it('n=4 and n=6: FIDC, who can see h1 and h4, keeps the step button on each arrow, and clicking it pledges and redeems', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['FIDC']} />)
    await advanceTo(user, 4)
    const pledgeButton = lane().querySelector('[data-arrow-label="h1"] button') as HTMLButtonElement
    expect(pledgeButton).toBeTruthy()
    expect(normalize(pledgeButton.textContent ?? '')).toBe('Lending.pledge')
    expect(arrowState(lane(), 'h1')).toBe('lit')
    expect(onchainHeading().textContent).toBe('On-chain · FIDC (CCB holder)')
    expect(onchainCallSpanText()).toBe('Lending.pledge')

    await user.click(pledgeButton)
    await closeProveModal(user)
    expect(nowBar().textContent).toContain('Step 5 / 10')
    expect(lane().querySelector('[data-arrow-label="h1"]')).toBeNull()
    expect(lane().querySelector('[data-arrow-label] button')).toBeNull()
    expect(onchainCallSpanText()).toBe('CCB.hold · Stablecoin.draw_down')

    await advance(user)
    expect(nowBar().textContent).toContain('Step 6 / 10')
    const redeemButton = lane().querySelector('[data-arrow-label="h4"] button') as HTMLButtonElement
    expect(redeemButton).toBeTruthy()
    expect(normalize(redeemButton.textContent ?? '')).toBe('Lending.redeem')
    expect(arrowState(lane(), 'h4')).toBe('lit')
    expect(onchainHeading().textContent).toBe('On-chain · FIDC (pledger)')
    expect(onchainCallSpanText()).toBe('Lending.redeem')

    await user.click(redeemButton)
    await closeProveModal(user)
    expect(nowBar().textContent).toContain('Step 7 / 10')
    expect(lane().querySelector('[data-arrow-label="h4"]')).toBeNull()
    expect(onchainCallSpanText()).toBe('Stablecoin.transfer_private_to_private · CCB.redeem')
  })

  it('n=1: Debtor, who can see f1, keeps the step button on the f1 arrow, and clicking it advances', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Debtor']} />)
    const button = lane().querySelector('[data-arrow-label="f1"] button') as HTMLButtonElement
    expect(button).toBeTruthy()
    expect(normalize(button.textContent ?? '')).not.toBe('')
    expect(arrowState(lane(), 'f1')).toBe('lit')

    await user.click(button)
    await closeProveModal(user)
    expect(onchainBlockText()).toMatch(/^On-chainNo call visible to the selected viewer/)
    expect(lane().querySelector('[data-arrow-label="f1"]')).toBeNull()
  })
})

describe('the forward flow is built, so f4 carries no "planned" badge', () => {
  it('FIDC, who can see f4: the f4 label shows its call and nothing beside it', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['FIDC']} />)
    await advance(user)
    await advance(user)
    const laneEl = lane()
    const wrapper = laneEl.querySelector('[data-arrow-label="f4"]')!
    const textEl = wrapper.querySelector('[data-arrow-text="f4"]')!
    expect(normalize(textEl.textContent ?? '')).toContain('draw_down')
    const planned = Array.from(wrapper.querySelectorAll('*')).find(
      (el) => el !== textEl && normalize(el.textContent ?? '') === 'planned',
    )
    expect(planned, 'no planned badge on f4').toBeUndefined()
  })

  it('Outsider: f4 has no label, no text and no "planned" badge anywhere in the lane', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Outsider']} />)
    await advance(user)
    await advance(user)
    const laneEl = lane()
    expectArrowNotShown(laneEl, 'f4')
    expect(normalize(laneEl.textContent ?? '')).not.toContain('planned')
  })
})

describe('the FIDC party box names the holder only to a viewer that can see the holder', () => {
  const fidcRoleLine = () => {
    const box = lane().querySelector('[data-box="FIDC"]') as HTMLElement
    return within(box).getByText(/^Party/).textContent
  }

  it('reads "Party" at the start, when no party holds the CCB', () => {
    render(<App initialViewers={DEFAULT_VIEWERS} />)
    expect(fidcRoleLine()).toBe('Party')
  })

  const HOLDER_LABEL_CASES: [string, readonly Viewer[], string][] = [
    ['the default selection', DEFAULT_VIEWERS, 'Party · holder'],
    ['FIDC', ['FIDC'], 'Party · holder'],
    ['CCB Authority', ['CCB Authority'], 'Party · holder'],
    ['Stablecoin Authority', ['Stablecoin Authority'], 'Party'],
    ['Debtor', ['Debtor'], 'Party'],
    ['SCD', ['SCD'], 'Party'],
    ['Lender', ['Lender'], 'Party'],
    ['Outsider', ['Outsider'], 'Party'],
  ]

  it.each(HOLDER_LABEL_CASES)('after the Settle, %s reads "%s"', async (_name, selection, expected) => {
    const user = userEvent.setup()
    render(<App initialViewers={selection} />)
    await advance(user)
    await advance(user)
    expect(fidcRoleLine()).toBe(expected)
  })

  it.each(HOLDER_LABEL_CASES)('while the CCB is pledged (steps 5 and 6), %s reads "Party", because nobody holds the CCB', async (_name, selection) => {
    const user = userEvent.setup()
    render(<App initialViewers={selection} />)
    await advanceTo(user, 5)
    expect(fidcRoleLine()).toBe('Party')
    await advance(user)
    expect(nowBar().textContent).toContain('Step 6 / 10')
    expect(fidcRoleLine()).toBe('Party')
  })

  it.each(HOLDER_LABEL_CASES)('after the Redeem, and until the burn, %s reads "%s" again', async (_name, selection, expected) => {
    const user = userEvent.setup()
    render(<App initialViewers={selection} />)
    await advanceTo(user, 7)
    expect(fidcRoleLine()).toBe(expected)
    await advance(user)
    expect(fidcRoleLine()).toBe(expected)
    await advance(user)
    expect(nowBar().textContent).toContain('Step 9 / 10')
    expect(fidcRoleLine()).toBe(expected)
    await advance(user)
    expect(nowBar().textContent).toContain('Step 10 / 10')
    expect(fidcRoleLine()).toBe('Party')
  })
})

describe('the Now bar heading reads just "On-chain" for a viewer that cannot see the nested call', () => {
  const heading = () => onchainHeading().textContent

  it.each<[string, readonly Viewer[], boolean]>([
    ['the default selection', DEFAULT_VIEWERS, true],
    ['SCD', ['SCD'], true],
    ['Debtor', ['Debtor'], false],
    ['FIDC', ['FIDC'], false],
    ['Lender', ['Lender'], false],
    ['CCB Authority', ['CCB Authority'], false],
    ['Stablecoin Authority', ['Stablecoin Authority'], false],
    ['the CCB and Stablecoin Authorities', ['CCB Authority', 'Stablecoin Authority'], false],
    ['Outsider', ['Outsider'], false],
  ])('at step 3, %s sees settle_forward: %s', async (_name, selection, visible) => {
    const user = userEvent.setup()
    render(<App initialViewers={selection} />)
    await advance(user)
    await advance(user)
    expect(heading()).toBe(
      visible
        ? 'On-chain · Nested in settle_forward'
        : 'On-chain',
    )
  })

  const SEES_THE_LENDING_CALLS: [string, readonly Viewer[], boolean][] = [
    ['the default selection', DEFAULT_VIEWERS, true],
    ['FIDC', ['FIDC'], true],
    ['FIDC and Lender', ['FIDC', 'Lender'], true],
    ['Lender', ['Lender'], false],
    ['Debtor', ['Debtor'], false],
    ['SCD', ['SCD'], false],
    ['CCB Authority', ['CCB Authority'], false],
    ['Stablecoin Authority', ['Stablecoin Authority'], false],
    ['the CCB and Stablecoin Authorities', ['CCB Authority', 'Stablecoin Authority'], false],
    ['Lender, CCB Authority and Stablecoin Authority', ['Lender', 'CCB Authority', 'Stablecoin Authority'], false],
    ['Outsider', ['Outsider'], false],
  ]

  it.each(SEES_THE_LENDING_CALLS)('at step 5, %s sees Lending.pledge: %s', async (_name, selection, visible) => {
    const user = userEvent.setup()
    render(<App initialViewers={selection} />)
    await advanceTo(user, 5)
    expect(heading()).toBe(
      visible
        ? 'On-chain · Nested in pledge'
        : 'On-chain',
    )
  })

  it.each(SEES_THE_LENDING_CALLS)('at step 7, %s sees Lending.redeem: %s', async (_name, selection, visible) => {
    const user = userEvent.setup()
    render(<App initialViewers={selection} />)
    await advanceTo(user, 7)
    expect(heading()).toBe(
      visible
        ? 'On-chain · Nested in redeem'
        : 'On-chain',
    )
  })

  it.each<[string, readonly Viewer[], boolean]>([
    ['the default selection', DEFAULT_VIEWERS, true],
    ['FIDC', ['FIDC'], true],
    ['Debtor', ['Debtor'], false],
    ['SCD', ['SCD'], false],
    ['Lender', ['Lender'], false],
    ['CCB Authority', ['CCB Authority'], false],
    ['Stablecoin Authority', ['Stablecoin Authority'], false],
    ['the CCB and Stablecoin Authorities', ['CCB Authority', 'Stablecoin Authority'], false],
    ['Outsider', ['Outsider'], false],
  ])('at step 10, %s sees settle_maturity: %s', async (_name, selection, visible) => {
    const user = userEvent.setup()
    render(<App initialViewers={selection} />)
    await advanceTo(user, 10)
    expect(heading()).toBe(
      visible
        ? 'On-chain · Nested in settle_maturity'
        : 'On-chain',
    )
  })
})

describe('the Now bar on-chain block', () => {
  it('n=1 (Debtor\'s private call): Outsider gets "No call visible to the selected viewer" in the call span; the header and transaction spans are unaffected', () => {
    render(<App initialViewers={['Outsider']} />)
    const bar = onchainBlockText()
    expect(bar).toMatch(/^On-chainNo call visible to the selected viewer/)
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
    expect(bar).not.toContain('encrypted call')
    expect(bar).not.toContain('CCB.approve_mint')
    expect(bar).toContain('Private transaction')
  })

  it('n=1: Debtor (who can see f1) sees the call text in full', () => {
    render(<App initialViewers={['Debtor']} />)
    const bar = onchainBlockText()
    expect(onchainCallSpanText()).toBe('CCB.approve_mint')
    expect(bar).toContain('CCB.approve_mint')
    expect(bar).not.toContain('encrypted call')
    expect(bar).not.toContain(NO_CALL_VISIBLE)
  })

  it('n=9: the header names FIDC (CCB holder) only when the selection can see ccbState:holder:FIDC', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Outsider']} />)
    await advanceTo(user, 9)
    const bar = onchainBlockText()
    expect(bar).toMatch(/^On-chainNo call visible to the selected viewer/)
    expect(bar).not.toContain('FIDC (CCB holder)')
    expect(bar).not.toContain('encrypted call')
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
  })

  it('n=9: FIDC selected sees the real header and the real call text', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['FIDC']} />)
    await advanceTo(user, 9)
    const bar = onchainBlockText()
    expect(bar).toContain('On-chain · FIDC (CCB holder)')
    expect(bar).toContain('Settlement.settle_maturity')
  })

  it.each<[string, readonly Viewer[]]>([
    ['Outsider', ['Outsider']],
    ['Lender', ['Lender']],
    ['Debtor', ['Debtor']],
    ['SCD', ['SCD']],
    ['the CCB and Stablecoin Authorities', ['CCB Authority', 'Stablecoin Authority']],
  ])('n=4 and n=6: %s reads neither the caller, FIDC (CCB holder) or FIDC (pledger), nor the Lending call', async (_name, selection) => {
    const user = userEvent.setup()
    render(<App initialViewers={selection} />)
    await advanceTo(user, 4)
    const barAt4 = onchainBlockText()
    expect(barAt4).toMatch(/^On-chainNo call visible to the selected viewer/)
    expect(barAt4).not.toContain('FIDC')
    expect(barAt4).not.toContain('Lending.pledge')
    expect(barAt4).not.toContain('encrypted call')
    expect(barAt4).toContain('Private call · starts T2')
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)

    await advance(user)
    await advance(user)
    expect(nowBar().textContent).toContain('Step 6 / 10')
    const barAt6 = onchainBlockText()
    expect(barAt6).toMatch(/^On-chainNo call visible to the selected viewer/)
    expect(barAt6).not.toContain('FIDC')
    expect(barAt6).not.toContain('pledger')
    expect(barAt6).not.toContain('Lending.redeem')
    expect(barAt6).not.toContain('encrypted call')
    expect(barAt6).toContain('Private call · starts T3')
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
  })

  it('n=4 and n=6: FIDC selected sees the real header and the real call text', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['FIDC']} />)
    await advanceTo(user, 4)
    expect(onchainBlockText()).toBe('On-chain · FIDC (CCB holder)Lending.pledgePrivate call · starts T2')
    await advance(user)
    await advance(user)
    expect(nowBar().textContent).toContain('Step 6 / 10')
    expect(onchainBlockText()).toBe('On-chain · FIDC (pledger)Lending.redeemPrivate call · starts T3')
  })

  it('n=3: each of f3/f4/f5/f6 is left out independently of the Now bar call span, and the ones left keep their order and separator', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['FIDC']} />)
    await advance(user)
    await advance(user)
    const bar = onchainBlockText()
    expect(bar).toContain('Stablecoin.draw_down')
    expect(bar).toContain('CCB.transfer_private_to_private')
    expect(bar).not.toContain('CCB.mint_approved')
    expect(bar).not.toContain('Stablecoin.transfer_private_to_private')
    expect(bar).not.toContain('encrypted call')
    expect(onchainCallSpanText()).toBe('Stablecoin.draw_down · CCB.transfer_private_to_private')
  })

  it.each<[string, readonly Viewer[], string]>([
    ['Debtor (sees f5)', ['Debtor'], 'Stablecoin.transfer_private_to_private'],
    ['CCB Authority (sees f3, f6)', ['CCB Authority'], 'CCB.mint_approved · CCB.transfer_private_to_private'],
    [
      'Stablecoin Authority (sees f5, f4)',
      ['Stablecoin Authority'],
      'Stablecoin.transfer_private_to_private · Stablecoin.draw_down',
    ],
    [
      'SCD (sees all four)',
      ['SCD'],
      'Stablecoin.transfer_private_to_private · CCB.mint_approved · Stablecoin.draw_down · CCB.transfer_private_to_private',
    ],
    ['Lender (sees none)', ['Lender'], NO_CALL_VISIBLE],
    ['Outsider (sees none)', ['Outsider'], NO_CALL_VISIBLE],
  ])('n=3: %s reads exactly the calls it can see', async (_name, selection, expected) => {
    const user = userEvent.setup()
    render(<App initialViewers={selection} />)
    await advance(user)
    await advance(user)
    expect(onchainCallSpanText()).toBe(expected)
  })

  it.each<[string, readonly Viewer[], string]>([
    ['FIDC (sees both)', ['FIDC'], 'CCB.hold · Stablecoin.draw_down'],
    ['Lender (sees both)', ['Lender'], 'CCB.hold · Stablecoin.draw_down'],
    ['CCB Authority (sees h2)', ['CCB Authority'], 'CCB.hold'],
    ['Stablecoin Authority (sees h3)', ['Stablecoin Authority'], 'Stablecoin.draw_down'],
    ['the CCB and Stablecoin Authorities (see both)', ['CCB Authority', 'Stablecoin Authority'], 'CCB.hold · Stablecoin.draw_down'],
    ['Debtor (sees none)', ['Debtor'], NO_CALL_VISIBLE],
    ['SCD (sees none)', ['SCD'], NO_CALL_VISIBLE],
    ['Debtor and SCD (see none)', ['Debtor', 'SCD'], NO_CALL_VISIBLE],
    ['Outsider (sees none)', ['Outsider'], NO_CALL_VISIBLE],
  ])('n=5: h2/h3 are left out independently: %s', async (_name, selection, expected) => {
    const user = userEvent.setup()
    render(<App initialViewers={selection} />)
    await advanceTo(user, 5)
    expect(onchainCallSpanText()).toBe(expected)
    expect(onchainBlockText()).not.toContain('encrypted call')
    expect(onchainBlockText()).toContain('T2 · Atomic')
  })

  it.each<[string, readonly Viewer[], string]>([
    ['FIDC (sees both)', ['FIDC'], 'Stablecoin.transfer_private_to_private · CCB.redeem'],
    ['Lender (sees both)', ['Lender'], 'Stablecoin.transfer_private_to_private · CCB.redeem'],
    ['CCB Authority (sees h6)', ['CCB Authority'], 'CCB.redeem'],
    ['Stablecoin Authority (sees h5)', ['Stablecoin Authority'], 'Stablecoin.transfer_private_to_private'],
    ['the CCB and Stablecoin Authorities (see both)', ['CCB Authority', 'Stablecoin Authority'], 'Stablecoin.transfer_private_to_private · CCB.redeem'],
    ['Debtor (sees none)', ['Debtor'], NO_CALL_VISIBLE],
    ['SCD (sees none)', ['SCD'], NO_CALL_VISIBLE],
    ['Debtor and SCD (see none)', ['Debtor', 'SCD'], NO_CALL_VISIBLE],
    ['Outsider (sees none)', ['Outsider'], NO_CALL_VISIBLE],
  ])('n=7: h5/h6 are left out independently: %s', async (_name, selection, expected) => {
    const user = userEvent.setup()
    render(<App initialViewers={selection} />)
    await advanceTo(user, 7)
    expect(onchainCallSpanText()).toBe(expected)
    expect(onchainBlockText()).not.toContain('encrypted call')
    expect(onchainBlockText()).toContain('T3 · Atomic')
  })

  it('n=10: Debtor sees neither g9 nor g10, so the call span reads "No call visible to the selected viewer"', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Debtor']} />)
    await advanceTo(user, 10)
    const bar = onchainBlockText()
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
    expect(bar).not.toContain('encrypted call')
    expect(bar).not.toContain('CCB.burn_private')
    expect(bar).not.toContain('Stablecoin.release_repayment')
  })

  it.each<[string, readonly Viewer[], string]>([
    ['CCB Authority (sees g9)', ['CCB Authority'], 'CCB.burn_private'],
    ['Stablecoin Authority (sees g10)', ['Stablecoin Authority'], 'Stablecoin.release_repayment'],
    ['FIDC (sees both)', ['FIDC'], 'CCB.burn_private · Stablecoin.release_repayment'],
    ['Lender (sees none)', ['Lender'], NO_CALL_VISIBLE],
  ])('n=10: g9/g10 are left out independently: %s', async (_name, selection, expected) => {
    const user = userEvent.setup()
    render(<App initialViewers={selection} />)
    await advanceTo(user, 10)
    expect(onchainCallSpanText()).toBe(expected)
  })
})

describe('the Business Flow lane is identical for every selection', () => {
  it('box labels, arrow labels and step-button text never change across any of the selections, at every step of a full run', async () => {
    const userBaseline = userEvent.setup()
    render(<App />)
    const baselineAtN: Record<number, string> = { 1: normalize(businessLane().textContent ?? '') }
    for (const n of ALL_N.slice(1)) {
      await advance(userBaseline)
      baselineAtN[n] = normalize(businessLane().textContent ?? '')
    }
    cleanup()
    expect(Object.keys(baselineAtN)).toHaveLength(LAST_N)
    expect(baselineAtN[5]).toContain('CCB pledged')
    expect(baselineAtN[7]).toContain('CCB returned')

    for (const selection of SELECTIONS) {
      const u = userEvent.setup()
      render(<App initialViewers={selection} />)
      expect(normalize(businessLane().textContent ?? ''), `n=1 selection=${selection.join('+')}`).toBe(baselineAtN[1])
      for (const n of ALL_N.slice(1)) {
        await advance(u)
        expect(normalize(businessLane().textContent ?? ''), `n=${n} selection=${selection.join('+')}`).toBe(baselineAtN[n])
      }
      cleanup()
    }
  }, 240000)
})

describe('masking and hidden arrows survive Back and Start again, and never change the selection itself', () => {
  it('Back to n=2 still masks and hides per the selection; Start again still masks and hides per the selection; the selection itself is unchanged', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(viewerButton('Outsider'))
    expect(normalize(lane().querySelector('[data-box="Debtor"] [data-line-value="BRLx note"]')!.textContent ?? '')).toBe('encrypted')

    await advance(user)
    await advance(user)
    expect(normalize(lane().querySelector('[data-ccb-value="tokenId"]')!.textContent ?? '')).toBe('encrypted')

    await user.click(back())
    expect(onchainBlockText()).toMatch(/^On-chainNo call visible to the selected viewer/)
    expectArrowNotShown(lane(), 'f2')
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
    expect(normalize(lane().querySelector('[data-ccb-value="tokenId"]')!.textContent ?? '')).toBe('encrypted')
    expect(viewerButton('Outsider').getAttribute('aria-pressed')).toBe('true')

    await user.click(startAgain())
    expect(onchainBlockText()).toMatch(/^On-chainNo call visible to the selected viewer/)
    expectArrowNotShown(lane(), 'f1')
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
    expect(normalize(lane().querySelector('[data-box="SCD"] [data-line-value="BRLx note"]')!.textContent ?? '')).toBe('encrypted')
    expect(viewerButton('Outsider').getAttribute('aria-pressed')).toBe('true')
  })

  it('in Phase 2, Back from n=7 to n=6 and n=5 still masks and hides per the selection, for the Debtor and for the Lender; Start again too; the selection itself is unchanged', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(viewerButton('Outsider'))
    await user.click(viewerButton('Debtor'))
    await advanceTo(user, 7)
    expect(valueText('[data-ccb-value="onHold"]')).toBe('encrypted')
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 6 / 10')
    expectArrowNotShown(lane(), 'h4')
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
    expect(valueText('[data-ccb-value="onHold"]')).toBe('encrypted')
    expect(valueText('[data-box="FIDC"] [data-line-value="CCB"]')).toBe('encrypted')

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 5 / 10')
    expectArrowNotShown(lane(), 'h2')
    expectArrowNotShown(lane(), 'h3')
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
    expect(valueText('[data-ccb-value="onHold"]')).toBe('encrypted')
    expect(lane().querySelector('[data-ccb-value="onHold"]')!.getAttribute('data-change')).toBeNull()
    expect(valueText('[data-stablecoin-cell="Lender:pending"]')).toBe('encrypted')
    expect(viewerButton('Debtor').getAttribute('aria-pressed')).toBe('true')

    await user.click(viewerButton('Lender'))
    await user.click(viewerButton('Debtor'))
    expect(viewerButton('Lender').getAttribute('aria-pressed')).toBe('true')
    expect(viewerButton('Debtor').getAttribute('aria-pressed')).toBe('false')
    expect(arrowState(lane(), 'h2')).toBe('lit')
    expect(arrowState(lane(), 'h3')).toBe('lit')
    expect(valueText('[data-ccb-value="onHold"]')).toBe('▲ FIDC, for Lending')
    expect(valueText('[data-stablecoin-cell="Lender:pending"]')).toBe('R$ 31,200 ▼ −8,800')

    await user.click(back())
    expect(nowBar().textContent).toContain('Step 4 / 10')
    expectArrowNotShown(lane(), 'h1')
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
    expect(valueText('[data-ccb-value="onHold"]')).toBe('—')
    expect(valueText('[data-stablecoin-cell="Lender:pending"]')).toBe('R$ 40,000')
    expect(valueText('[data-box="Lender"] [data-line-value="BRLx note"]')).toBe('R$ 0')

    await user.click(startAgain())
    expect(nowBar().textContent).toContain('Step 1 / 10')
    expectArrowNotShown(lane(), 'f1')
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
    expect(valueText('[data-box="FIDC"] [data-line-value="BRLx note"]')).toBe('encrypted')
    expectNoLenderBoxAndNoLendingStateBox(lane(), 'after Start again')
    expect(within(group()).queryByRole('button', { name: 'Lender' }), 'the Lender has no button at step 1').toBeNull()
    expect(within(group()).queryByRole('button', { name: 'Lending Authority' })).toBeNull()
    expect(viewerButton('Debtor').getAttribute('aria-pressed')).toBe('false')
    await advanceTo(user, 4)
    expect(viewerButton('Lender').getAttribute('aria-pressed'), 'the Lender is still selected in Phase 2').toBe('true')
    expect(valueText('[data-box="Lender"] [data-line-value="BRLx note"]')).toBe('R$ 0')
  })
})

describe('mounting modes still mask values and hide arrows per canSee', () => {
  it('no `initialViewers` prop defaults to the parties and the three authorities (everything shown) before any click', () => {
    render(<App />)
    expect(normalize(lane().querySelector('[data-box="FIDC"] [data-line-value="BRLx note"]')!.textContent ?? '')).not.toBe('encrypted')
    expect(normalize(lane().querySelector('[data-ccb-value="FIDC"]')!.textContent ?? '')).not.toBe('encrypted')
    expectNoLenderBoxAndNoLendingStateBox(lane(), 'at step 1')
    expect(valueText('[data-ccb-value="onHold"]')).toBe('—')
    expect(normalize(lane().textContent ?? '')).not.toContain('encrypted')
    expect(onchainBlockText()).not.toContain('encrypted')
    expect(arrowState(lane(), 'f1')).toBe('lit')
    expect(lane().querySelector('[data-arrow-label="f1"] button')).toBeTruthy()
  })

  it('initialViewers={["Outsider"]} masks every value and shows no arrow before any click', () => {
    render(<App initialViewers={['Outsider']} />)
    expect(normalize(lane().querySelector('[data-box="Debtor"] [data-line-value="BRLx note"]')!.textContent ?? '')).toBe('encrypted')
    expect(normalize(lane().querySelector('[data-ccb-value="tokenId"]')!.textContent ?? '')).toBe('encrypted')
    expectNoLenderBoxAndNoLendingStateBox(lane(), 'at step 1')
    expect(valueText('[data-ccb-value="onHold"]')).toBe('encrypted')
    expect(lane().querySelectorAll('[data-encrypted="true"]').length, 'each of the 6 party lines, 6 CCB rows and 7 Stablecoin cells').toBe(19)
    expectArrowNotShown(lane(), 'f1')
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
    expect(highlightedBoxes(lane())).toEqual([])
  })

  it('initialViewers={["Outsider"]} in Phase 2 also masks the Lender party box and the four loan rows', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Outsider']} />)
    for (let n = 1; n < 4; n++) await advance(user)
    expect(nowBar().textContent).toContain('Step 4 / 10')
    for (const selector of LENDER_PARTY_BOX_LINES) expect(valueText(selector), selector).toBe('encrypted')
    for (const row of ['loan', 'principal', 'fee', 'owed']) expect(valueText(`[data-lending-value="${row}"]`), row).toBe('encrypted')
    for (const selector of LENDER_CELLS_OF_THE_STATE_PANELS) expect(valueText(selector), selector).toBe('encrypted')
    expect(lane().querySelectorAll('[data-encrypted="true"]').length, 'each of the 8 party lines, 7 CCB rows, 4 loan rows and 9 Stablecoin cells').toBe(28)
    expectArrowNotShown(lane(), 'h1')
    expect(highlightedBoxes(lane())).toEqual([])
  })

  it('initialViewers={[]} renders without throwing, masks every value and shows no arrow (canSee on empty selection is always false)', () => {
    expect(() => render(<App initialViewers={[]} />)).not.toThrow()
    expect(normalize(lane().querySelector('[data-box="Debtor"] [data-line-value="BRLx note"]')!.textContent ?? '')).toBe('encrypted')
    expect(normalize(lane().querySelector('[data-stablecoin-cell="nullifiers:value"]')!.textContent ?? '')).toBe('encrypted')
    expectNoHeldForBearerRow(lane(), 'at step 1')
    expectArrowNotShown(lane(), 'f1')
    expect(onchainCallSpanText()).toBe(NO_CALL_VISIBLE)
    expect(highlightedBoxes(lane())).toEqual([])
  })
})

describe('a masked row carries no ▲/▼ mark, no data-change-line child, no gain/loss colour', () => {
  it('the CCB token_id row, masked at the step that would otherwise mark it', async () => {
    const user = userEvent.setup()
    render(<App initialViewers={['Outsider']} />)
    await advance(user)
    await advance(user)
    const tokenEl = lane().querySelector('[data-ccb-value="tokenId"]')!
    expect(tokenEl.getAttribute('data-change')).toBeNull()
    expect(tokenEl.querySelector('[data-change-line]')).toBeNull()
    expect(normalize(tokenEl.textContent ?? '')).toBe('encrypted')
    expect(getComputedStyle(tokenEl as Element).color).not.toBe('rgb(76, 211, 138)')
    expect(getComputedStyle(tokenEl as Element).color).not.toBe('rgb(255, 138, 138)')
  })

  it.each<[string, readonly Viewer[]]>([
    ['Outsider', ['Outsider']],
    ['Debtor', ['Debtor']],
    ['SCD', ['SCD']],
  ])('%s: the "On hold" row, the FIDC holder row, the FIDC balance and the Lender cells, masked at the pledge (n=5) and at the redeem (n=7), which would otherwise mark them', async (_name, selection) => {
    const baselineUser = userEvent.setup()
    render(<App />)
    await advanceTo(baselineUser, 5)
    const MARKED_AT: Record<number, string[]> = {
      5: ['[data-ccb-value="onHold"]', '[data-ccb-value="FIDC"]', '[data-stablecoin-cell="FIDC:balance"]', '[data-stablecoin-cell="Lender:pending"]'],
      7: ['[data-ccb-value="onHold"]', '[data-ccb-value="FIDC"]', '[data-stablecoin-cell="FIDC:balance"]', '[data-stablecoin-cell="Lender:balance"]'],
    }
    for (const selector of MARKED_AT[5]) {
      expect(lane().querySelector(selector)!.getAttribute('data-change'), `the baseline marks ${selector} at n=5`).not.toBeNull()
    }
    await advance(baselineUser)
    await advance(baselineUser)
    for (const selector of MARKED_AT[7]) {
      expect(lane().querySelector(selector)!.getAttribute('data-change'), `the baseline marks ${selector} at n=7`).not.toBeNull()
    }
    cleanup()

    const user = userEvent.setup()
    render(<App initialViewers={selection} />)
    await advanceTo(user, 5)
    for (const n of [5, 7]) {
      if (n === 7) {
        await advance(user)
        await advance(user)
      }
      expect(nowBar().textContent).toContain(`Step ${n} / 10`)
      for (const selector of MARKED_AT[n]) {
        const el = lane().querySelector(selector)!
        expect(el.getAttribute('data-change'), `n=${n} ${selector}`).toBeNull()
        expect(el.querySelector('[data-change-line]'), `n=${n} ${selector}`).toBeNull()
        expect(normalize(el.textContent ?? ''), `n=${n} ${selector}`).toBe('encrypted')
        expect(getComputedStyle(el).color, `n=${n} ${selector}`).not.toBe('rgb(76, 211, 138)')
        expect(getComputedStyle(el).color, `n=${n} ${selector}`).not.toBe('rgb(255, 138, 138)')
      }
    }
  })
})

describe('a box keeps its own width/height when masked vs shown in full', () => {
  it('in Phase 2, the Lender party box and the Lending contract box carry identical width/height style whether the sees-everything selection or Outsider is selected', async () => {
    const { unmount } = render(<App initialViewers={DEFAULT_VIEWERS} />)
    const toPhase2 = async () => {
      const user = userEvent.setup()
      for (let n = 1; n < 4; n++) await advance(user)
      expect(nowBar().textContent).toContain('Step 4 / 10')
    }
    await toPhase2()
    const sizeOf = (key: string) => {
      const el = lane().querySelector(`[data-box="${key}"]`) as HTMLElement
      return { width: el.style.width, height: el.style.height }
    }
    const lenderFull = sizeOf('Lender')
    const lendingFull = sizeOf('Lending contract')
    expect(lenderFull).toEqual(sizeOf('FIDC'))
    expect(lenderFull.width).not.toBe('')
    expect(lendingFull.width).not.toBe('')
    unmount()

    render(<App initialViewers={['Outsider']} />)
    await toPhase2()
    expect(sizeOf('Lender')).toEqual(lenderFull)
    expect(sizeOf('Lending contract')).toEqual(lendingFull)
  })

  it('the Debtor party box, the CCB state box and the Stablecoin state box carry identical width/height/minHeight style whether the sees-everything selection or Outsider is selected', () => {
    const { unmount } = render(<App initialViewers={DEFAULT_VIEWERS} />)
    const debtorFull = lane().querySelector('[data-box="Debtor"]') as HTMLElement
    const ccbFull = lane().querySelector('[data-state-box="CCB"]') as HTMLElement
    const stablecoinFull = lane().querySelector('[data-state-box="Stablecoin"]') as HTMLElement
    const debtorFullStyle = { width: debtorFull.style.width, height: debtorFull.style.height }
    const ccbFullStyle = { width: ccbFull.style.width, minHeight: ccbFull.style.minHeight }
    const stablecoinFullStyle = { width: stablecoinFull.style.width, minHeight: stablecoinFull.style.minHeight }
    unmount()

    render(<App initialViewers={['Outsider']} />)
    const debtorOutsider = lane().querySelector('[data-box="Debtor"]') as HTMLElement
    const ccbOutsider = lane().querySelector('[data-state-box="CCB"]') as HTMLElement
    const stablecoinOutsider = lane().querySelector('[data-state-box="Stablecoin"]') as HTMLElement
    expect({ width: debtorOutsider.style.width, height: debtorOutsider.style.height }).toEqual(debtorFullStyle)
    expect({ width: ccbOutsider.style.width, minHeight: ccbOutsider.style.minHeight }).toEqual(ccbFullStyle)
    expect({ width: stablecoinOutsider.style.width, minHeight: stablecoinOutsider.style.minHeight }).toEqual(
      stablecoinFullStyle,
    )
  })

  it('every data-stablecoin-cell money cell always renders a second-line slot of the same fixed font-size (masked, unmasked-unchanged, and unmasked-changed alike)', async () => {
    function secondLineSlot(cellEl: Element): Element | null {
      return cellEl.querySelector(':scope > [data-change-line-slot]')
    }

    const user = userEvent.setup()
    render(<App initialViewers={DEFAULT_VIEWERS} />)
    const scdBalanceN1 = lane().querySelector('[data-stablecoin-cell="SCD:balance"]') as HTMLElement
    expect(secondLineSlot(scdBalanceN1), 'unmasked unchanged cell has a second-line slot').not.toBeNull()
    expect(scdBalanceN1.querySelector('[data-change-line]'), 'unchanged cell has no data-change-line').toBeNull()

    await advance(user)
    await advance(user)
    const debtorBalanceN3 = lane().querySelector('[data-stablecoin-cell="Debtor:balance"]') as HTMLElement
    const changedSlot = secondLineSlot(debtorBalanceN3)
    expect(changedSlot, 'unmasked changed cell has a second-line slot').not.toBeNull()
    expect(changedSlot?.hasAttribute('data-change-line'), 'the slot IS the real change-line when changed').toBe(true)
    cleanup()

    const user2 = userEvent.setup()
    render(<App initialViewers={['Outsider']} />)
    await advance(user2)
    await advance(user2)
    const debtorBalanceOutsiderN3 = lane().querySelector('[data-stablecoin-cell="Debtor:balance"]') as HTMLElement
    const maskedSlot = secondLineSlot(debtorBalanceOutsiderN3)
    expect(maskedSlot, 'masked cell has a second-line slot').not.toBeNull()
    expect(maskedSlot?.hasAttribute('data-change-line'), 'masked cell never has a real data-change-line').toBe(false)
    expect(debtorBalanceOutsiderN3.querySelector('[data-encrypted="true"]'), 'masked cell shows the placeholder').not.toBeNull()
  })

  it('the two Lender money cells render the same second-line slot: unchanged at the start of Phase 2, changed at the pledge and the redeem, and masked for the Debtor', async () => {
    function secondLineSlot(cellEl: Element): Element | null {
      return cellEl.querySelector(':scope > [data-change-line-slot]')
    }
    const cell = (key: string) => lane().querySelector(`[data-stablecoin-cell="${key}"]`) as HTMLElement

    const user = userEvent.setup()
    render(<App initialViewers={DEFAULT_VIEWERS} />)
    await advanceTo(user, 4)
    for (const key of ['Lender:balance', 'Lender:pending']) {
      expect(secondLineSlot(cell(key)), `${key}: unmasked unchanged cell has a second-line slot`).not.toBeNull()
      expect(cell(key).querySelector('[data-change-line]'), `${key}: unchanged cell has no data-change-line`).toBeNull()
    }
    await advance(user)
    expect(nowBar().textContent).toContain('Step 5 / 10')
    expect(secondLineSlot(cell('Lender:pending'))?.hasAttribute('data-change-line'), 'the slot IS the real change-line at the pledge').toBe(true)
    expect(secondLineSlot(cell('Lender:balance'))?.hasAttribute('data-change-line')).toBe(false)
    await advance(user)
    await advance(user)
    expect(secondLineSlot(cell('Lender:balance'))?.hasAttribute('data-change-line'), 'the slot IS the real change-line at the redeem').toBe(true)
    expect(secondLineSlot(cell('Lender:pending'))?.hasAttribute('data-change-line')).toBe(false)
    const fontSizeOfTheChangedSlot = (secondLineSlot(cell('Lender:balance')) as HTMLElement).style.fontSize
    const fontSizeOfTheUnchangedSlot = (secondLineSlot(cell('Lender:pending')) as HTMLElement).style.fontSize
    expect(fontSizeOfTheChangedSlot).not.toBe('')
    expect(fontSizeOfTheUnchangedSlot).toBe(fontSizeOfTheChangedSlot)
    cleanup()

    const user2 = userEvent.setup()
    render(<App initialViewers={['Debtor']} />)
    await advanceTo(user2, 7)
    for (const key of ['Lender:balance', 'Lender:pending']) {
      const maskedSlot = secondLineSlot(cell(key))
      expect(maskedSlot, `${key}: masked cell has a second-line slot`).not.toBeNull()
      expect(maskedSlot?.hasAttribute('data-change-line'), `${key}: masked cell never has a real data-change-line`).toBe(false)
      expect((maskedSlot as HTMLElement).style.fontSize, `${key}: same fixed font-size`).toBe(fontSizeOfTheChangedSlot)
      expect(cell(key).querySelector('[data-encrypted="true"]'), `${key}: masked cell shows the placeholder`).not.toBeNull()
    }
  })
})

describe('the dashed border of the "encrypted" placeholder', () => {
  it('an "encrypted" placeholder renders with a dashed border style', () => {
    render(<App initialViewers={['Outsider']} />)
    const el = lane().querySelector('[data-box="Debtor"] [data-line-value="BRLx note"] [data-encrypted="true"]') as HTMLElement
    expect(el).toBeTruthy()
    expect(getComputedStyle(el).borderStyle).toBe('dashed')
  })
})
