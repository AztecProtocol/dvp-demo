import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import App from './App.tsx'
import { closeProveModal } from './test-helpers'
import { CCBStateBox, StablecoinStateBox } from './OnchainFlowLane.tsx'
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

function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function ccbBox(): HTMLElement {
  const el = lane().querySelector('[data-state-box="CCB"]')
  if (!el) throw new Error('CCB state box not found')
  return el as HTMLElement
}

function stablecoinBox(): HTMLElement {
  const el = lane().querySelector('[data-state-box="Stablecoin"]')
  if (!el) throw new Error('Stablecoin state box not found')
  return el as HTMLElement
}

function ccbValueEl(key: string): HTMLElement {
  const el = ccbBox().querySelector(`[data-ccb-value="${key}"]`)
  if (!el) throw new Error(`no data-ccb-value="${key}"`)
  return el as HTMLElement
}

function stablecoinCellEl(key: string): HTMLElement {
  const el = stablecoinBox().querySelector(`[data-stablecoin-cell="${key}"]`)
  if (!el) throw new Error(`no data-stablecoin-cell="${key}"`)
  return el as HTMLElement
}

function rowValueText(el: Element): string {
  const text = normalize(el.textContent ?? '')
  const dir = el.getAttribute('data-change')
  if (!dir) return text
  const changeLine = el.querySelector('[data-change-line]')
  if (changeLine) {
    const lineText = normalize(changeLine.textContent ?? '')
    const suffix = ` ${lineText}`
    if (!text.endsWith(suffix)) throw new Error(`"${text}" does not end with "${suffix}"`)
    return text.slice(0, text.length - suffix.length)
  }
  if (text.startsWith('▲ ')) return text.slice(2)
  if (text.startsWith('▼ ')) return text.slice(2)
  throw new Error(`marked element "${text}" has neither a change-line nor a ▲/▼ prefix`)
}

function checkNoStrayText(boxEl: Element, titleText: string, labelTexts: string[]) {
  const all = [boxEl, ...Array.from(boxEl.querySelectorAll('*'))]
  for (const el of all) {
    const own = normalize(
      Array.from(el.childNodes)
        .filter((node) => node.nodeType === 3)
        .map((node) => node.textContent ?? '')
        .join(''),
    )
    if (own === '') continue
    const isTitle = own === titleText
    const isLabel = labelTexts.includes(own)
    const isValueOrChangeLine =
      el.hasAttribute('data-ccb-value') || el.hasAttribute('data-stablecoin-cell') || el.hasAttribute('data-change-line')
    expect(isTitle || isLabel || isValueOrChangeLine, `stray direct text "${own}" on <${el.tagName}>`).toBe(true)
  }
}

const CCB_ROW_KEYS = ['tokenId', 'Debtor', 'SCD', 'FIDC', 'Lender', 'onHold', 'nullifiers'] as const
const STABLECOIN_ROW_KEYS = ['Debtor', 'SCD', 'FIDC', 'Lender', 'nullifiers'] as const
const STABLECOIN_CELL_KEYS = [
  'Debtor:balance',
  'Debtor:pending',
  'SCD:balance',
  'SCD:pending',
  'FIDC:balance',
  'FIDC:pending',
  'Lender:balance',
  'Lender:pending',
  'nullifiers:value',
] as const

function currentN(): number {
  const text = screen.getByRole('region', { name: 'Current step' }).textContent ?? ''
  const match = /Step (\d+) \/ 10/.exec(text)
  if (!match) throw new Error('the current step is not on screen')
  return Number(match[1])
}

function lenderRowsAreOnScreenAt(n: number): boolean {
  return n >= 4 && n <= 7
}

function keysOnScreenAt<T extends string>(keys: readonly T[], n: number): T[] {
  return keys.filter((key) => lenderRowsAreOnScreenAt(n) || !key.startsWith('Lender'))
}

function expectNoLenderRows(where: string) {
  expect(lane().querySelector('[data-ccb-row="Lender"]'), `${where}: no Lender row in the CCB state`).toBeNull()
  expect(lane().querySelector('[data-ccb-value="Lender"]'), `${where}: no Lender value in the CCB state`).toBeNull()
  expect(lane().querySelector('[data-stablecoin-row="Lender"]'), `${where}: no Lender row in the Stablecoin state`).toBeNull()
  expect(lane().querySelector('[data-stablecoin-cell^="Lender:"]'), `${where}: no Lender cell in the Stablecoin state`).toBeNull()
}

function directBearersOf(root: Element, text: string): Element[] {
  return [root, ...Array.from(root.querySelectorAll('*'))].filter((el) => {
    const own = normalize(
      Array.from(el.childNodes)
        .filter((node) => node.nodeType === 3)
        .map((node) => node.textContent ?? '')
        .join(''),
    )
    return own === text
  })
}

function checkBoxStatics() {
  const n = currentN()
  const ccbRowKeys = keysOnScreenAt(CCB_ROW_KEYS, n)
  const stablecoinRowKeys = keysOnScreenAt(STABLECOIN_ROW_KEYS, n)
  const stablecoinCellKeys = keysOnScreenAt(STABLECOIN_CELL_KEYS, n)
  expect(ccbRowKeys.length, `n=${n} rows of the CCB state`).toBe(lenderRowsAreOnScreenAt(n) ? 7 : 6)
  expect(stablecoinRowKeys.length, `n=${n} rows of the Stablecoin state`).toBe(lenderRowsAreOnScreenAt(n) ? 5 : 4)
  expect(stablecoinCellKeys.length, `n=${n} cells of the Stablecoin state`).toBe(lenderRowsAreOnScreenAt(n) ? 9 : 7)
  expect(lane().querySelector('[data-stablecoin-row="heldForBearer"]'), `n=${n} no "Held for bearer" row`).toBeNull()
  expect(lane().querySelector('[data-stablecoin-cell^="heldForBearer"]'), `n=${n} no "Held for bearer" cell`).toBeNull()
  expect(lane().textContent, `n=${n} no "Held for bearer" text`).not.toContain('Held for bearer')
  if (!lenderRowsAreOnScreenAt(n)) expectNoLenderRows(`n=${n}`)
  const ccb = ccbBox()
  expect(directBearersOf(ccb, 'CCB contract state').length, 'exactly one CCB title bearer').toBe(1)
  expect(ccb.closest('[data-state-placeholder="CCB contract"]'), 'CCB box is at/inside its placeholder').toBeTruthy()
  for (const key of ccbRowKeys) {
    expect(ccb.querySelectorAll(`[data-ccb-row="${key}"]`).length, `exactly one data-ccb-row="${key}"`).toBe(1)
    expect(ccb.querySelectorAll(`[data-ccb-value="${key}"]`).length, `exactly one data-ccb-value="${key}"`).toBe(1)
  }
  expect(lane().querySelectorAll('[data-ccb-row]').length).toBe(ccbRowKeys.length)
  expect(lane().querySelectorAll('[data-ccb-value]').length).toBe(ccbRowKeys.length)
  const rowOrder = Array.from(ccb.querySelectorAll('[data-ccb-row]')).map((el) => el.getAttribute('data-ccb-row'))
  expect(rowOrder).toEqual(ccbRowKeys)

  const labelByRow: Record<string, string> = {
    tokenId: 'token_id',
    Debtor: 'Debtor',
    SCD: 'SCD',
    FIDC: 'FIDC',
    Lender: 'Lender',
    onHold: 'On hold',
    nullifiers: 'Nullifiers',
  }
  for (const key of ccbRowKeys) {
    const row = ccb.querySelector(`[data-ccb-row="${key}"]`) as HTMLElement
    expect(within(row).getByText(labelByRow[key])).toBeTruthy()
  }
  checkNoStrayText(ccb, 'CCB contract state', ccbRowKeys.map((key) => labelByRow[key]))

  const stablecoin = stablecoinBox()
  expect(directBearersOf(stablecoin, 'Stablecoin contract state').length, 'exactly one Stablecoin title bearer').toBe(
    1,
  )
  expect(stablecoin.closest('[data-state-placeholder="Stablecoin contract"]'), 'Stablecoin box is at/inside its placeholder').toBeTruthy()
  expect(within(stablecoin).getByText('Balance')).toBeTruthy()
  expect(within(stablecoin).getByText('Pending')).toBeTruthy()
  for (const key of stablecoinRowKeys) {
    expect(stablecoin.querySelectorAll(`[data-stablecoin-row="${key}"]`).length, `exactly one data-stablecoin-row="${key}"`).toBe(1)
  }
  for (const key of stablecoinCellKeys) {
    expect(stablecoin.querySelectorAll(`[data-stablecoin-cell="${key}"]`).length, `exactly one data-stablecoin-cell="${key}"`).toBe(1)
  }
  expect(lane().querySelectorAll('[data-stablecoin-row]').length).toBe(stablecoinRowKeys.length)
  expect(lane().querySelectorAll('[data-stablecoin-cell]').length).toBe(stablecoinCellKeys.length)
  const stableRowOrder = Array.from(stablecoin.querySelectorAll('[data-stablecoin-row]')).map((el) => el.getAttribute('data-stablecoin-row'))
  expect(stableRowOrder).toEqual(stablecoinRowKeys)

  const stableLabelByRow: Record<string, string> = {
    Debtor: 'Debtor',
    SCD: 'SCD',
    FIDC: 'FIDC',
    Lender: 'Lender',
    nullifiers: 'Nullifiers',
  }
  for (const key of stablecoinRowKeys) {
    const row = stablecoin.querySelector(`[data-stablecoin-row="${key}"]`) as HTMLElement
    expect(within(row).getByText(stableLabelByRow[key])).toBeTruthy()
  }
  checkNoStrayText(stablecoin, 'Stablecoin contract state', ['Balance', 'Pending', ...stablecoinRowKeys.map((key) => stableLabelByRow[key])])
}

describe('the two state boxes: titles, rows and cells', () => {
  it('shows both boxes with exactly their defined rows/cells and no stray text, present at every point of a full run', async () => {
    const user = userEvent.setup()
    render(<App />)
    checkBoxStatics()
    for (let n = 1; n < LAST_N; n++) {
      await forwardFrom(n, user)
      checkBoxStatics()
    }
    for (let n = LAST_N - 1; n >= 1; n--) {
      await user.click(back())
      checkBoxStatics()
    }
    await user.click(startAgain())
    checkBoxStatics()
  }, 30000)
})

interface MoneyLiterals {
  debtorBal: string
  scdBal: string
  fidcBal: string
  lenderBal: string
  fidcPending: string
  lenderPending: string
  held: string
}

const MONEY_AT_THE_START: MoneyLiterals = { debtorBal: '2,000', scdBal: '15,000', fidcBal: '1,000', lenderBal: '0', fidcPending: '100,000', lenderPending: '40,000', held: '0' }
const MONEY_AFTER_THE_SETTLE: MoneyLiterals = { debtorBal: '12,000', scdBal: '15,091.74', fidcBal: '1,000', lenderBal: '0', fidcPending: '89,908.26', lenderPending: '40,000', held: '0' }
const MONEY_AFTER_THE_PLEDGE: MoneyLiterals = { debtorBal: '12,000', scdBal: '15,091.74', fidcBal: '9,800', lenderBal: '0', fidcPending: '89,908.26', lenderPending: '31,200', held: '0' }
const MONEY_AFTER_THE_REDEEM: MoneyLiterals = { debtorBal: '12,000', scdBal: '15,091.74', fidcBal: '912', lenderBal: '8,888', fidcPending: '89,908.26', lenderPending: '31,200', held: '0' }

const MONEY_LITERALS_BY_N: Record<number, MoneyLiterals> = {
  1: MONEY_AT_THE_START,
  2: MONEY_AT_THE_START,
  3: MONEY_AFTER_THE_SETTLE,
  4: MONEY_AFTER_THE_SETTLE,
  5: MONEY_AFTER_THE_PLEDGE,
  6: MONEY_AFTER_THE_PLEDGE,
  7: MONEY_AFTER_THE_REDEEM,
  8: MONEY_AFTER_THE_REDEEM,
  9: { debtorBal: '1,000', scdBal: '15,091.74', fidcBal: '912', lenderBal: '8,888', fidcPending: '89,908.26', lenderPending: '31,200', held: '11,000' },
  10: { debtorBal: '1,000', scdBal: '15,091.74', fidcBal: '11,912', lenderBal: '8,888', fidcPending: '89,908.26', lenderPending: '31,200', held: '0' },
}

const CCB_NULLIFIERS_TEXT_BY_N: Record<number, string> = {
  1: '—',
  2: 'approved',
  3: 'approved, minted',
  4: 'approved, minted',
  5: 'approved, minted',
  6: 'approved, minted',
  7: 'approved, minted',
  8: 'approved, minted',
  9: 'approved, minted',
  10: 'approved, minted',
}

const STABLECOIN_NULLIFIERS_TEXT_BY_N: Record<number, string> = {
  1: '—',
  2: '—',
  3: '—',
  4: '—',
  5: '—',
  6: '—',
  7: '—',
  8: '—',
  9: '—',
  10: 'claimed',
}

const ON_HOLD_TEXT_BY_N: Record<number, string> = {
  1: '—',
  2: '—',
  3: '—',
  4: '—',
  5: 'FIDC, for Lending',
  6: 'FIDC, for Lending',
  7: '—',
  8: '—',
  9: '—',
  10: '—',
}

const FIDC_HOLDS_AT_N: Record<number, boolean> = {
  1: false,
  2: false,
  3: true,
  4: true,
  5: false,
  6: false,
  7: true,
  8: true,
  9: true,
  10: false,
}

type ChangeEntry = { box: 'ccb' | 'stablecoin'; key: string; dir: 'up' | 'down' }

const CHANGES_BY_N: Record<number, ChangeEntry[]> = {
  1: [],
  2: [
    { box: 'ccb', key: 'tokenId', dir: 'up' },
    { box: 'ccb', key: 'nullifiers', dir: 'up' },
  ],
  3: [
    { box: 'ccb', key: 'FIDC', dir: 'up' },
    { box: 'ccb', key: 'nullifiers', dir: 'up' },
    { box: 'stablecoin', key: 'Debtor:balance', dir: 'up' },
    { box: 'stablecoin', key: 'SCD:balance', dir: 'up' },
    { box: 'stablecoin', key: 'FIDC:pending', dir: 'down' },
  ],
  4: [],
  5: [
    { box: 'ccb', key: 'FIDC', dir: 'down' },
    { box: 'ccb', key: 'onHold', dir: 'up' },
    { box: 'stablecoin', key: 'FIDC:balance', dir: 'up' },
    { box: 'stablecoin', key: 'Lender:pending', dir: 'down' },
  ],
  6: [],
  7: [
    { box: 'ccb', key: 'FIDC', dir: 'up' },
    { box: 'ccb', key: 'onHold', dir: 'down' },
    { box: 'stablecoin', key: 'FIDC:balance', dir: 'down' },
    { box: 'stablecoin', key: 'Lender:balance', dir: 'up' },
  ],
  8: [],
  9: [{ box: 'stablecoin', key: 'Debtor:balance', dir: 'down' }],
  10: [
    { box: 'ccb', key: 'FIDC', dir: 'down' },
    { box: 'stablecoin', key: 'FIDC:balance', dir: 'up' },
    { box: 'stablecoin', key: 'nullifiers:value', dir: 'up' },
  ],
}

describe('both state boxes across a full run, against HANDOFF.md section 6.2', () => {
  it('derives every cell, mark and highlight from `reduce`, matching the contract tables exactly at every point', async () => {
    const user = userEvent.setup()
    render(<App />)

    let state = initialState()
    let previous: DomainState | undefined
    const stateAtN: Record<number, DomainState> = { 1: state }
    let tokenLiteral: string | undefined

    const STATE_HIGHLIGHT_NS: Record<'CCB contract' | 'Stablecoin contract', number[]> = {
      'CCB contract': [2, 3, 5, 7, 10],
      'Stablecoin contract': [3, 5, 7, 9, 10],
    }
    function expectedStateHighlighted(key: 'CCB contract' | 'Stablecoin contract', n: number): boolean {
      return STATE_HIGHLIGHT_NS[key].includes(n)
    }

    function checkAtN(n: number) {
      const money = MONEY_LITERALS_BY_N[n]
      const moneyChecks: Array<[string, number, string]> = [
        ['Debtor:balance', state.bal.Debtor, money.debtorBal],
        ['SCD:balance', state.bal.SCD, money.scdBal],
        ['FIDC:balance', state.bal.FIDC, money.fidcBal],
        ['FIDC:pending', state.cancelled ? 0 : state.allowance, money.fidcPending],
        ['Lender:balance', state.bal.Lender, money.lenderBal],
        ['Lender:pending', state.credit, money.lenderPending],
      ]
      expect(formatAmount(state.held), `the amount held for the bearer at n=${n} (from reduce, not on screen)`).toBe(money.held)
      expect(currentN(), 'the page is at the step that the test follows').toBe(n)
      if (!lenderRowsAreOnScreenAt(n)) expectNoLenderRows(`n=${n}`)
      for (const [key, field, literal] of moneyChecks.filter(([key]) => keysOnScreenAt([key], n).length === 1)) {
        const el = stablecoinCellEl(key)
        const text = rowValueText(el)
        expect(text, `${key} at n=${n} (from reduce)`).toBe(`R$ ${formatAmount(field)}`)
        expect(text, `${key} at n=${n} (literal)`).toBe(`R$ ${literal}`)
      }

      for (const key of ['Debtor:pending', 'SCD:pending']) {
        const el = stablecoinCellEl(key)
        expect(rowValueText(el), `${key} at n=${n}`).toBe('—')
        expect(el.getAttribute('data-change'), `${key} never carries data-change, n=${n}`).toBeNull()
        expect(el.querySelector('[data-change-line]'), `${key} never has a change-line, n=${n}`).toBeNull()
      }

      for (const party of keysOnScreenAt(['Debtor', 'SCD', 'Lender'] as const, n)) {
        const el = ccbValueEl(party)
        expect(rowValueText(el), `CCB ${party} holder at n=${n}`).toBe('—')
        expect(el.getAttribute('data-change'), `CCB ${party} holder never marked, n=${n}`).toBeNull()
      }
      const fidcPartyCcbLineEl = lane().querySelector('[data-box="FIDC"] [data-line-value="CCB"]')
      if (!fidcPartyCcbLineEl) throw new Error('FIDC party box CCB line not found')
      const onHoldEl = ccbValueEl('onHold')
      expect(rowValueText(onHoldEl), `On hold row at n=${n} (from state)`).toBe(state.ccb === 'Pledged' ? 'FIDC, for Lending' : '—')
      expect(rowValueText(onHoldEl), `On hold row at n=${n} (literal)`).toBe(ON_HOLD_TEXT_BY_N[n])
      expect(normalize(fidcPartyCcbLineEl.textContent ?? '') === 'on hold', `FIDC party box reads "on hold" at n=${n}`).toBe(
        state.ccb === 'Pledged',
      )
      expect(state.ccb === 'FIDC', `FIDC holds the CCB at n=${n} (literal cross-check)`).toBe(FIDC_HOLDS_AT_N[n])
      const fidcHolderEl = ccbValueEl('FIDC')
      const fidcHolderText = rowValueText(fidcHolderEl)
      if (state.ccb === 'FIDC') {
        expect(fidcHolderText, `FIDC holder shape at n=${n}`).toMatch(/^0x[0-9a-f]+…[0-9a-f]+$/)
        expect(fidcHolderText.length, `FIDC holder shortened at n=${n}`).toBeLessThan(24)
        if (tokenLiteral === undefined) tokenLiteral = fidcHolderText
        else expect(fidcHolderText, `same token_id at n=${n} as first seen`).toBe(tokenLiteral)
        expect(normalize(fidcPartyCcbLineEl.textContent ?? ''), `FIDC party box CCB line at n=${n}`).toBe(fidcHolderText)
      } else {
        expect(fidcHolderText, `FIDC holder at n=${n}`).toBe('—')
        expect(normalize(fidcPartyCcbLineEl.textContent ?? ''), `FIDC party box CCB line at n=${n}`).toBe(
          state.ccb === 'Pledged' ? 'on hold' : '—',
        )
      }

      const tokenIdEl = ccbValueEl('tokenId')
      const tokenIdText = rowValueText(tokenIdEl)
      const expectApproved = state.nullifiers.includes('approved')
      if (expectApproved) {
        expect(tokenIdText, `token_id shape at n=${n}`).toMatch(/^0x[0-9a-f]+…[0-9a-f]+$/)
        if (tokenLiteral === undefined) tokenLiteral = tokenIdText
        else expect(tokenIdText, `token_id equals the FIDC-holder literal at n=${n}`).toBe(tokenLiteral)
      } else {
        expect(tokenIdText, `token_id at n=${n}`).toBe('—')
      }
      expect(tokenIdEl.getAttribute('data-change') === 'up', `token_id up iff n=2, n=${n}`).toBe(n === 2)
      if (n !== 2) expect(tokenIdEl.getAttribute('data-change'), `token_id no mark at n=${n}`).toBeNull()

      const expectedCcbNullifiers =
        (['approved', 'minted'] as const).filter((k) => state.nullifiers.includes(k)).join(', ') || '—'
      const expectedStablecoinNullifiers = state.nullifiers.includes('claimed') ? 'claimed' : '—'
      const ccbNullifiersEl = ccbValueEl('nullifiers')
      expect(rowValueText(ccbNullifiersEl), `CCB nullifiers at n=${n} (from state)`).toBe(expectedCcbNullifiers)
      expect(expectedCcbNullifiers, `CCB nullifiers at n=${n} (literal cross-check)`).toBe(CCB_NULLIFIERS_TEXT_BY_N[n])
      const stablecoinNullifiersEl = stablecoinCellEl('nullifiers:value')
      expect(rowValueText(stablecoinNullifiersEl), `Stablecoin nullifiers at n=${n} (from state)`).toBe(
        expectedStablecoinNullifiers,
      )
      expect(expectedStablecoinNullifiers, `Stablecoin nullifiers at n=${n} (literal cross-check)`).toBe(
        STABLECOIN_NULLIFIERS_TEXT_BY_N[n],
      )
      for (const box of [ccbBox(), stablecoinBox()]) {
        const text = normalize(box.textContent ?? '').toLowerCase()
        expect(text, `no repayMarker/burnt text in box at n=${n}`).not.toMatch(/repaymarker|repayment marker|burnt/)
      }

      const expectedChanges = CHANGES_BY_N[n]
      const actualCcbChanges = Array.from(ccbBox().querySelectorAll('[data-ccb-value][data-change]')).map((el) => ({
        box: 'ccb' as const,
        key: el.getAttribute('data-ccb-value')!,
        dir: el.getAttribute('data-change') as 'up' | 'down',
      }))
      const actualStablecoinChanges = Array.from(stablecoinBox().querySelectorAll('[data-stablecoin-cell][data-change]')).map((el) => ({
        box: 'stablecoin' as const,
        key: el.getAttribute('data-stablecoin-cell')!,
        dir: el.getAttribute('data-change') as 'up' | 'down',
      }))
      const actual = [...actualCcbChanges, ...actualStablecoinChanges]
      const sortKey = (e: ChangeEntry) => `${e.box}:${e.key}:${e.dir}`
      expect(actual.map(sortKey).sort(), `change set at n=${n}`).toEqual(expectedChanges.map(sortKey).sort())

      expect(ccbNullifiersEl.getAttribute('data-change')).not.toBe('down')
      expect(stablecoinNullifiersEl.getAttribute('data-change')).not.toBe('down')

      for (const entry of expectedChanges.filter((e) => e.box === 'stablecoin' && e.key !== 'nullifiers:value')) {
        const el = stablecoinCellEl(entry.key)
        expect(el.getAttribute('data-change'), `${entry.key} direction at n=${n}`).toBe(entry.dir)
        const changeLine = el.querySelector('[data-change-line]')
        expect(changeLine, `${entry.key} has a change-line at n=${n}`).toBeTruthy()
        const fieldOf = (s: DomainState) =>
          entry.key === 'Debtor:balance'
            ? s.bal.Debtor
            : entry.key === 'SCD:balance'
              ? s.bal.SCD
              : entry.key === 'FIDC:balance'
                ? s.bal.FIDC
                : entry.key === 'FIDC:pending'
                  ? (s.cancelled ? 0 : s.allowance)
                  : entry.key === 'Lender:balance'
                    ? s.bal.Lender
                    : s.credit
        const delta = fieldOf(state) - fieldOf(previous as DomainState)
        const expectedLine = delta > 0 ? `▲ +${formatAmount(Math.abs(delta))}` : `▼ −${formatAmount(Math.abs(delta))}`
        expect(normalize(changeLine!.textContent ?? ''), `${entry.key} change-line text at n=${n}`).toBe(expectedLine)
        expect(normalize(el.textContent ?? ''), `${entry.key} full normalized text at n=${n}`).toBe(
          `R$ ${formatAmount(fieldOf(state))} ${expectedLine}`,
        )
      }
      if (n === 3) {
        expect(normalize(stablecoinCellEl('Debtor:balance').querySelector('[data-change-line]')!.textContent ?? '')).toBe('▲ +10,000')
        expect(normalize(stablecoinCellEl('FIDC:pending').querySelector('[data-change-line]')!.textContent ?? '')).toBe('▼ −10,091.74')
      }
      if (n === 5) {
        expect(normalize(stablecoinCellEl('FIDC:balance').querySelector('[data-change-line]')!.textContent ?? '')).toBe('▲ +8,800')
        expect(normalize(stablecoinCellEl('Lender:pending').querySelector('[data-change-line]')!.textContent ?? '')).toBe('▼ −8,800')
        expect(normalize(ccbValueEl('onHold').textContent ?? '')).toBe('▲ FIDC, for Lending')
      }
      if (n === 7) {
        expect(normalize(stablecoinCellEl('FIDC:balance').querySelector('[data-change-line]')!.textContent ?? '')).toBe('▼ −8,888')
        expect(normalize(stablecoinCellEl('Lender:balance').querySelector('[data-change-line]')!.textContent ?? '')).toBe('▲ +8,888')
        expect(normalize(ccbValueEl('onHold').textContent ?? '')).toBe('▼ —')
      }

      for (const entry of expectedChanges.filter((e) => e.box === 'ccb' || e.key === 'nullifiers:value')) {
        const el = entry.box === 'ccb' ? ccbValueEl(entry.key) : stablecoinCellEl(entry.key)
        const full = normalize(el.textContent ?? '')
        if (entry.dir === 'up') {
          expect(full, `${entry.box}:${entry.key} up text at n=${n}`).toBe(`▲ ${rowValueText(el)}`)
        } else {
          expect(full, `${entry.box}:${entry.key} down text at n=${n}`).toBe('▼ —')
        }
      }
      expect(ccbValueEl('Debtor').getAttribute('data-change')).toBeNull()
      expect(ccbValueEl('SCD').getAttribute('data-change')).toBeNull()
      if (lenderRowsAreOnScreenAt(n)) expect(ccbValueEl('Lender').getAttribute('data-change')).toBeNull()

      expect(ccbBox().getAttribute('data-highlight') === 'true', `CCB state box highlight at n=${n}`).toBe(
        expectedStateHighlighted('CCB contract', n),
      )
      expect(stablecoinBox().getAttribute('data-highlight') === 'true', `Stablecoin state box highlight at n=${n}`).toBe(
        expectedStateHighlighted('Stablecoin contract', n),
      )
    }

    checkAtN(1)

    for (let n = 2; n <= LAST_N; n++) {
      await forwardFrom(n - 1, user)
      previous = state
      const action = ACTION_INTO_N[n]
      if (action) state = reduce(state, { type: action })
      stateAtN[n] = state
      checkAtN(n)
    }
    expect(stateAtN[4], 'the Phase 2 button changes no state').toBe(stateAtN[3])
    expect(stateAtN[6], 'Next step at n=5 changes no state').toBe(stateAtN[5])
    expect(stateAtN[7].matured).toBe(false)
    expect(stateAtN[8].matured, 'the Phase 3 button is the moment the maturity date passes').toBe(true)

    for (let n = LAST_N - 1; n >= 2; n--) {
      await user.click(back())
      previous = stateAtN[n - 1]
      state = stateAtN[n]
      checkAtN(n)
    }

    await user.click(back())
    previous = undefined
    state = stateAtN[1]
    checkAtN(1)

    await user.click(startAgain())
    previous = undefined
    state = initialState()
    tokenLiteral = undefined
    checkAtN(1)
  }, 30000)
})

describe('the direct-render seam: FIDC pending reads the allowance, 0 when cancelled', () => {
  it('shows R$ 0 when cancelled, and the allowance otherwise', () => {
    const base = initialState()
    const craftedCancelled: DomainState = { ...base, allowance: 4_200_000, cancelled: true }
    const { unmount } = render(<StablecoinStateBox state={craftedCancelled} previous={undefined} highlighted={false} />)
    const cellCancelled = screen.getByText((_, el) => el?.getAttribute('data-stablecoin-cell') === 'FIDC:pending')
    expect(normalize(cellCancelled.textContent ?? '')).toBe(`R$ ${formatAmount(0)}`)
    unmount()

    const craftedNotCancelled: DomainState = { ...base, allowance: 4_200_000, cancelled: false }
    render(<StablecoinStateBox state={craftedNotCancelled} previous={undefined} highlighted={false} />)
    const cellNotCancelled = screen.getByText((_, el) => el?.getAttribute('data-stablecoin-cell') === 'FIDC:pending')
    expect(normalize(cellNotCancelled.textContent ?? '')).toBe(`R$ ${formatAmount(4_200_000)}`)
  })
})

describe('the direct-render seam: Lender pending reads the Lender\'s commitment', () => {
  it('shows `credit`, whether or not the FIDC cancelled its own commitment, and marks its decrease', () => {
    const base = initialState()
    const crafted: DomainState = { ...base, credit: 2_750_000 }
    const { unmount } = render(<StablecoinStateBox state={crafted} previous={undefined} highlighted={false} />)
    const cell = screen.getByText((_, el) => el?.getAttribute('data-stablecoin-cell') === 'Lender:pending')
    expect(normalize(cell.textContent ?? '')).toBe(`R$ ${formatAmount(2_750_000)}`)
    expect(cell.getAttribute('data-change')).toBeNull()
    unmount()

    const craftedCancelled: DomainState = { ...crafted, cancelled: true }
    const second = render(<StablecoinStateBox state={craftedCancelled} previous={undefined} highlighted={false} />)
    const cellCancelled = screen.getByText((_, el) => el?.getAttribute('data-stablecoin-cell') === 'Lender:pending')
    expect(normalize(cellCancelled.textContent ?? '')).toBe(`R$ ${formatAmount(2_750_000)}`)
    second.unmount()

    render(<StablecoinStateBox state={crafted} previous={base} highlighted={false} />)
    const cellAfterADraw = screen.getByText((_, el) => el?.getAttribute('data-stablecoin-cell') === 'Lender:pending')
    expect(cellAfterADraw.getAttribute('data-change')).toBe('down')
    expect(normalize(cellAfterADraw.textContent ?? '')).toBe(
      `R$ ${formatAmount(2_750_000)} ▼ −${formatAmount(CONSTANTS.LC - 2_750_000)}`,
    )
  })
})

describe('the direct-render seam: the "On hold" row reads "FIDC, for Lending" only while the CCB is pledged', () => {
  it('shows a dash in every other state of `ccb`, and marks the row at the pledge and at the redeem', () => {
    const s0 = initialState()
    const s1 = reduce(s0, { type: 'ApproveMint' })
    const s2 = reduce(s1, { type: 'SettleOrigination' })
    const s3 = reduce(s2, { type: 'Pledge' })
    const s4 = reduce(s3, { type: 'Redeem' })
    const s5 = reduce(reduce(s4, { type: 'Mature' }), { type: 'MakeRepayment' })
    const s6 = reduce(s5, { type: 'SettleMaturity' })
    expect([s0, s1, s2, s3, s4, s5, s6].map((s) => s.ccb)).toEqual(['None', 'None', 'FIDC', 'Pledged', 'FIDC', 'FIDC', 'Burnt'])

    function rowsOf(state: DomainState, previous: DomainState | undefined) {
      const r = render(<CCBStateBox state={state} previous={previous} highlighted={false} />)
      const read = (key: string) => {
        const el = r.container.querySelector(`[data-ccb-value="${key}"]`)
        if (!el) throw new Error(`no data-ccb-value="${key}"`)
        return { text: normalize(el.textContent ?? ''), change: el.getAttribute('data-change') }
      }
      const rows = { onHold: read('onHold'), FIDC: read('FIDC'), Lender: read('Lender') }
      r.unmount()
      return rows
    }

    for (const state of [s0, s1, s2, s4, s5, s6]) {
      expect(rowsOf(state, undefined).onHold, `ccb = ${state.ccb}, pc = ${state.pc}`).toEqual({ text: '—', change: null })
    }
    expect(rowsOf(s3, undefined)).toEqual({
      onHold: { text: 'FIDC, for Lending', change: null },
      FIDC: { text: '—', change: null },
      Lender: { text: '—', change: null },
    })
    expect(rowsOf(s3, s2)).toEqual({
      onHold: { text: '▲ FIDC, for Lending', change: 'up' },
      FIDC: { text: '▼ —', change: 'down' },
      Lender: { text: '—', change: null },
    })
    expect(rowsOf(s3, s3).onHold).toEqual({ text: 'FIDC, for Lending', change: null })
    const redeemed = rowsOf(s4, s3)
    expect(redeemed.onHold).toEqual({ text: '▼ —', change: 'down' })
    expect(redeemed.FIDC.change).toBe('up')
    expect(redeemed.FIDC.text).toMatch(/^▲ 0x[0-9a-f]+…[0-9a-f]+$/)
    expect(redeemed.Lender).toEqual({ text: '—', change: null })
  })
})

describe('the direct-render seam: a pure function of the current and previous DomainState alone', () => {
  it('renders byte-identically whether or not `matured` differs, and handles undefined/null previous without throwing', () => {
    const s0 = initialState()
    const s1 = reduce(s0, { type: 'ApproveMint' })
    const s2 = reduce(s1, { type: 'SettleOrigination' })
    const s3 = reduce(s2, { type: 'Pledge' })
    const s4 = reduce(s3, { type: 'Redeem' })
    const s4Matured = reduce(s4, { type: 'Mature' })
    expect(s4.pc).toBe('Redeemed')
    expect(s4.matured).toBe(false)
    expect(s4Matured.matured).toBe(true)

    function snapshot(container: HTMLElement) {
      const ccbValues = Array.from(container.querySelectorAll('[data-ccb-value]')).map((el) => ({
        key: el.getAttribute('data-ccb-value'),
        text: normalize(el.textContent ?? ''),
        change: el.getAttribute('data-change'),
      }))
      const cells = Array.from(container.querySelectorAll('[data-stablecoin-cell]')).map((el) => ({
        key: el.getAttribute('data-stablecoin-cell'),
        text: normalize(el.textContent ?? ''),
        change: el.getAttribute('data-change'),
      }))
      return { ccbValues, cells }
    }

    const renderA = render(
      <>
        <CCBStateBox state={s4} previous={s3} highlighted={false} />
        <StablecoinStateBox state={s4} previous={s3} highlighted={false} />
      </>,
    )
    const snapA = snapshot(renderA.container)
    renderA.unmount()

    const renderB = render(
      <>
        <CCBStateBox state={s4Matured} previous={s3} highlighted={false} />
        <StablecoinStateBox state={s4Matured} previous={s3} highlighted={false} />
      </>,
    )
    const snapB = snapshot(renderB.container)
    renderB.unmount()

    expect(snapB).toEqual(snapA)
    expect(snapA.ccbValues.some((v) => v.change !== null), 'the compared render carries marks').toBe(true)
    expect(snapA.cells.some((v) => v.change !== null), 'the compared render carries marks').toBe(true)

    for (const previous of [undefined, null] as const) {
      expect(() => {
        const r = render(
          <>
            <CCBStateBox state={initialState()} previous={previous} highlighted={false} />
            <StablecoinStateBox state={initialState()} previous={previous} highlighted={false} />
          </>,
        )
        const snap = snapshot(r.container)
        for (const v of [...snap.ccbValues, ...snap.cells]) {
          expect(v.change, `no data-change for ${v.key} with previous=${previous}`).toBeNull()
        }
        expect(snap.ccbValues.find((v) => v.key === 'tokenId')?.text).toBe('—')
        expect(snap.ccbValues.find((v) => v.key === 'FIDC')?.text).toBe('—')
        expect(snap.ccbValues.find((v) => v.key === 'Lender')?.text).toBe('—')
        expect(snap.ccbValues.find((v) => v.key === 'onHold')?.text).toBe('—')
        expect(snap.cells.find((v) => v.key === 'FIDC:pending')?.text).toBe(`R$ ${formatAmount(CONSTANTS.C)}`)
        expect(snap.cells.find((v) => v.key === 'FIDC:balance')?.text).toBe(`R$ ${formatAmount(CONSTANTS.F0)}`)
        expect(snap.cells.find((v) => v.key === 'Lender:pending')?.text).toBe(`R$ ${formatAmount(CONSTANTS.LC)}`)
        expect(snap.cells.find((v) => v.key === 'Lender:balance')?.text).toBe(`R$ ${formatAmount(0)}`)
        r.unmount()
      }).not.toThrow()
    }
  })
})

describe('the state box highlight', () => {
  it('uses a thin lavender border when highlighted', () => {
    const s = initialState()
    const { container, unmount } = render(<CCBStateBox state={s} previous={undefined} highlighted={true} />)
    const ccbOn = container.querySelector('[data-state-box="CCB"]') as HTMLElement
    const csOn = getComputedStyle(ccbOn)
    expect(csOn.borderLeftColor).toBe('rgb(141, 137, 214)')
    expect(csOn.borderLeftWidth).toBe('1px')
    unmount()

    const { container: container2, unmount: unmount2 } = render(<CCBStateBox state={s} previous={undefined} highlighted={false} />)
    const ccbOff = container2.querySelector('[data-state-box="CCB"]') as HTMLElement
    const csOff = getComputedStyle(ccbOff)
    expect(csOff.borderLeftColor).toBe('rgb(71, 67, 160)')
    unmount2()

    const { container: container3, unmount: unmount3 } = render(<StablecoinStateBox state={s} previous={undefined} highlighted={true} />)
    const scOn = container3.querySelector('[data-state-box="Stablecoin"]') as HTMLElement
    const csScOn = getComputedStyle(scOn)
    expect(csScOn.borderLeftColor).toBe('rgb(141, 137, 214)')
    expect(csScOn.borderLeftWidth).toBe('1px')
    unmount3()

    const { container: container4, unmount: unmount4 } = render(<StablecoinStateBox state={s} previous={undefined} highlighted={false} />)
    const scOff = container4.querySelector('[data-state-box="Stablecoin"]') as HTMLElement
    const csScOff = getComputedStyle(scOff)
    expect(csScOff.borderLeftColor).toBe('rgb(71, 67, 160)')
    unmount4()
  })
})

function checkRowWithNoMarks(label: string, n: number, ccbFidc: string | RegExp) {
  const money = MONEY_LITERALS_BY_N[n]

  const ccbExpected: Record<(typeof CCB_ROW_KEYS)[number], string | RegExp> = {
    tokenId: /^0x[0-9a-f]+…[0-9a-f]+$/,
    Debtor: '—',
    SCD: '—',
    FIDC: ccbFidc,
    Lender: '—',
    onHold: ON_HOLD_TEXT_BY_N[n],
    nullifiers: 'approved, minted',
  }
  expect(currentN(), `${label}: the page is at step ${n}`).toBe(n)
  if (!lenderRowsAreOnScreenAt(n)) expectNoLenderRows(label)
  for (const key of keysOnScreenAt(CCB_ROW_KEYS, n)) {
    const text = rowValueText(ccbValueEl(key))
    const expected = ccbExpected[key]
    if (expected instanceof RegExp) expect(text, `${label}: CCB ${key}`).toMatch(expected)
    else expect(text, `${label}: CCB ${key}`).toBe(expected)
  }

  const stablecoinExpected: Record<(typeof STABLECOIN_CELL_KEYS)[number], string> = {
    'Debtor:balance': `R$ ${money.debtorBal}`,
    'Debtor:pending': '—',
    'SCD:balance': `R$ ${money.scdBal}`,
    'SCD:pending': '—',
    'FIDC:balance': `R$ ${money.fidcBal}`,
    'FIDC:pending': `R$ ${money.fidcPending}`,
    'Lender:balance': `R$ ${money.lenderBal}`,
    'Lender:pending': `R$ ${money.lenderPending}`,
    'nullifiers:value': '—',
  }
  for (const key of keysOnScreenAt(STABLECOIN_CELL_KEYS, n)) {
    expect(rowValueText(stablecoinCellEl(key)), `${label}: Stablecoin ${key}`).toBe(stablecoinExpected[key])
  }

  for (const el of [
    ...Array.from(ccbBox().querySelectorAll('[data-ccb-value]')),
    ...Array.from(stablecoinBox().querySelectorAll('[data-stablecoin-cell]')),
  ]) {
    expect(el.getAttribute('data-change'), `${label}: ${el.getAttribute('data-ccb-value') ?? el.getAttribute('data-stablecoin-cell')}`).toBeNull()
  }
}

describe('the Phase-1-button-at-n=4 point and its Back', () => {
  it('renders the n=3/n=4 row with no marks, both at that point and after Back', async () => {
    const user = userEvent.setup()
    render(<App />)

    for (let n = 1; n < 4; n++) await forwardFrom(n, user)
    expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain('Step 4 / 10')

    await user.click(phase1())
    expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain('Step 3 / 10')
    checkRowWithNoMarks('after Phase 1 button at n=4', 3, /^0x[0-9a-f]+…[0-9a-f]+$/)

    await user.click(back())
    expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain('Step 4 / 10')
    checkRowWithNoMarks('after Back from the Phase 1 point', 4, /^0x[0-9a-f]+…[0-9a-f]+$/)
  })
})

describe('the Phase-2-button-at-n=8 point and its Back', () => {
  it('renders the n=7/n=8 row with no marks, both at that point and after Back', async () => {
    const user = userEvent.setup()
    render(<App />)

    for (let n = 1; n < 8; n++) await forwardFrom(n, user)
    expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain('Step 8 / 10')

    await user.click(phase2())
    expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain('Step 7 / 10')
    checkRowWithNoMarks('after Phase 2 button at n=8', 7, /^0x[0-9a-f]+…[0-9a-f]+$/)

    await user.click(back())
    expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain('Step 8 / 10')
    checkRowWithNoMarks('after Back from the Phase 2 point', 8, /^0x[0-9a-f]+…[0-9a-f]+$/)
  })
})

describe('the step that only offers the Redeem (n=6) and its Back', () => {
  it('renders the n=5/n=6 row with no marks at n=6, and restores the marks of the pledge on Back to n=5', async () => {
    const user = userEvent.setup()
    render(<App />)

    for (let n = 1; n < 6; n++) await forwardFrom(n, user)
    expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain('Step 6 / 10')
    checkRowWithNoMarks('at n=6', 6, '—')
    expect(ccbBox().getAttribute('data-highlight')).toBeNull()
    expect(stablecoinBox().getAttribute('data-highlight')).toBeNull()

    await user.click(back())
    expect(screen.getByRole('region', { name: 'Current step' }).textContent).toContain('Step 5 / 10')
    expect(ccbValueEl('onHold').getAttribute('data-change')).toBe('up')
    expect(normalize(ccbValueEl('onHold').textContent ?? '')).toBe('▲ FIDC, for Lending')
    expect(stablecoinCellEl('Lender:pending').getAttribute('data-change')).toBe('down')
    expect(ccbBox().getAttribute('data-highlight')).toBe('true')
    expect(stablecoinBox().getAttribute('data-highlight')).toBe('true')
  })
})
