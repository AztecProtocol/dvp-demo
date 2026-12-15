import { useId, type CSSProperties, type ReactNode } from 'react'
import { CONSTANTS, type DealAmounts, DEFAULT_VIEWERS, PARTIES, canSee, formatAmount, loanFee, type DomainState, type Party, type Viewer, type VisibilityItem } from './domain'
import { LIT_BY_N, isLendingPhase, phaseOfStep, type OnchainArrowKey, type PhaseNumber, type StepNumber } from './onchainArrows'
import { displayToken } from './tokenDisplay'
import { useFitScale } from './useFitScale'

const VIEWER_BUTTONS: readonly Viewer[] = [
  'Outsider',
  'Debtor',
  'SCD',
  'FIDC',
  'Lender',
  'CCB Authority',
  'Stablecoin Authority',
  'Lending Authority',
]

const VIEWERS_OF_THE_LENDING_PHASE: readonly Viewer[] = ['Lender', 'Lending Authority']

function viewerButtonsAtStep(n: number): readonly Viewer[] {
  return isLendingPhase(n) ? VIEWER_BUTTONS : VIEWER_BUTTONS.filter((viewer) => !VIEWERS_OF_THE_LENDING_PHASE.includes(viewer))
}

function viewerButtonStyle(pressed: boolean): CSSProperties {
  return {
    minHeight: 30,
    padding: '0 12px',
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    border: `1px solid ${pressed ? '#eeedff' : '#6d68c4'}`,
    background: pressed ? '#eeedff' : 'transparent',
    color: pressed ? '#1e1b4b' : '#d6d3f5',
  }
}

type ContractKey = 'CCB contract' | 'Settlement contract' | 'Lending contract' | 'Stablecoin contract'
type ContractWithState = 'CCB contract' | 'Lending contract' | 'Stablecoin contract'
type ContractBesideItsState = Exclude<ContractWithState, 'Lending contract'>

export type OnchainBoxKey = Party | ContractKey

type LabelDir = 'up' | 'down' | 'mid'

interface ArrowGeometry {
  from: OnchainBoxKey
  to: OnchainBoxKey
  d: string
  anchorX: number
  anchorY: number
  dir: LabelDir
  maxWidth: number
}

type Rect = { x: number; y: number; w: number; h: number }

function boxAround(centerX: number, row: { top: number; bottom: number }, width: number): Rect {
  return { x: centerX - width / 2, y: row.top, w: width, h: row.bottom - row.top }
}

const CANVAS = { width: 1120, height: 476 } as const
const PARTY_ROW = { top: 22, bottom: 118 } as const
const SETTLEMENT_ROW = { top: 250, bottom: 306 } as const
const LENDING_ROW = { top: 362, bottom: 418 } as const
const ROWS_OF_THE_OUTER_CONTRACTS = { top: SETTLEMENT_ROW.top, bottom: LENDING_ROW.bottom } as const
const MIDDLE_OF_THE_OUTER_CONTRACTS = (ROWS_OF_THE_OUTER_CONTRACTS.top + ROWS_OF_THE_OUTER_CONTRACTS.bottom) / 2
const MIDDLE_OF_THE_UPPER_GAP = (PARTY_ROW.bottom + SETTLEMENT_ROW.top) / 2
const CENTER_X = CANVAS.width / 2
const PARTY_WIDTH = 176
const PARTY_SPACING = PARTY_WIDTH + 60
const OUTER_CONTRACT_WIDTH = 176
const INNER_CONTRACT_WIDTH = 196
const WIDTH_BETWEEN_THE_OUTER_CONTRACTS = 440
const SETTLEMENT_TO_CCB_GAP = 90
const LENDING_IS_RIGHT_OF_SETTLEMENT_BY = WIDTH_BETWEEN_THE_OUTER_CONTRACTS - INNER_CONTRACT_WIDTH - 2 * SETTLEMENT_TO_CCB_GAP
const CCB_RIGHT = CENTER_X - WIDTH_BETWEEN_THE_OUTER_CONTRACTS / 2
const STABLECOIN_LEFT = CENTER_X + WIDTH_BETWEEN_THE_OUTER_CONTRACTS / 2
const SETTLEMENT_LEFT = CCB_RIGHT + SETTLEMENT_TO_CCB_GAP
const SETTLEMENT_RIGHT = SETTLEMENT_LEFT + INNER_CONTRACT_WIDTH
const LENDING_LEFT = SETTLEMENT_LEFT + LENDING_IS_RIGHT_OF_SETTLEMENT_BY
const STABLECOIN_RIGHT = STABLECOIN_LEFT + OUTER_CONTRACT_WIDTH

function between(left: number, row: { top: number; bottom: number }, width: number): Rect {
  return { x: left, y: row.top, w: width, h: row.bottom - row.top }
}

const BOX_RECTS: Record<OnchainBoxKey, Rect> = {
  Debtor: boxAround(CENTER_X - 1.5 * PARTY_SPACING, PARTY_ROW, PARTY_WIDTH),
  SCD: boxAround(CENTER_X - 0.5 * PARTY_SPACING, PARTY_ROW, PARTY_WIDTH),
  FIDC: boxAround(CENTER_X + 0.5 * PARTY_SPACING, PARTY_ROW, PARTY_WIDTH),
  Lender: boxAround(CENTER_X + 1.5 * PARTY_SPACING, PARTY_ROW, PARTY_WIDTH),
  'CCB contract': between(CCB_RIGHT - OUTER_CONTRACT_WIDTH, ROWS_OF_THE_OUTER_CONTRACTS, OUTER_CONTRACT_WIDTH),
  'Settlement contract': between(SETTLEMENT_LEFT, SETTLEMENT_ROW, INNER_CONTRACT_WIDTH),
  'Lending contract': between(LENDING_LEFT, LENDING_ROW, INNER_CONTRACT_WIDTH),
  'Stablecoin contract': between(STABLECOIN_LEFT, ROWS_OF_THE_OUTER_CONTRACTS, OUTER_CONTRACT_WIDTH),
}

const STATE_BOX = { width: 300, gapToContract: 24 } as const
const CCB_STATE_BOX_X = BOX_RECTS['CCB contract'].x - STATE_BOX.gapToContract - STATE_BOX.width
const STABLECOIN_STATE_BOX_X = STABLECOIN_RIGHT + STATE_BOX.gapToContract
const MARGIN_AROUND_THE_DIAGRAM = 6
const SMALLEST_SCALE = 0.85
const WIDTH_WITH_STATE_BOXES = STABLECOIN_STATE_BOX_X + STATE_BOX.width - CCB_STATE_BOX_X

const CALL_INSET = 16
const LABEL_GAP = 12
const WIDEST_NESTED_LABEL = 210
const ON_THE_CCB_SIDE = { anchorX: CCB_RIGHT + (WIDEST_NESTED_LABEL + 10) / 2, maxWidth: WIDEST_NESTED_LABEL } as const
const ON_THE_STABLECOIN_SIDE = { anchorX: STABLECOIN_LEFT - (WIDEST_NESTED_LABEL + 10) / 2, maxWidth: WIDEST_NESTED_LABEL } as const
const ABOVE_SETTLEMENT = { anchorY: SETTLEMENT_ROW.top - LABEL_GAP, dir: 'up' } as const
const BELOW_SETTLEMENT = { anchorY: SETTLEMENT_ROW.bottom + LABEL_GAP, dir: 'down' } as const
const BELOW_LENDING = { anchorY: LENDING_ROW.bottom + LABEL_GAP, dir: 'down' } as const
const LABEL_IN_THE_UPPER_GAP = { anchorY: MIDDLE_OF_THE_UPPER_GAP, dir: 'mid', maxWidth: 190 } as const

type Side = 'CCB contract' | 'Stablecoin contract'
type Coordinator = 'Settlement contract' | 'Lending contract'
type Level = 'upper' | 'lower'

function nestedCall(from: Coordinator, to: Side, level: Level, label: { anchorY: number; dir: LabelDir }): ArrowGeometry {
  const row = BOX_RECTS[from]
  const y = level === 'upper' ? row.y + CALL_INSET : row.y + row.h - CALL_INSET
  const toCcb = to === 'CCB contract'
  const d = toCcb ? `M${row.x},${y} L${CCB_RIGHT},${y}` : `M${row.x + row.w},${y} L${STABLECOIN_LEFT},${y}`
  return { from, to, d, ...(toCcb ? ON_THE_CCB_SIDE : ON_THE_STABLECOIN_SIDE), ...label }
}

function callFromParty(from: OnchainBoxKey, to: OnchainBoxKey, startX: number, endX: number): ArrowGeometry {
  return {
    from,
    to,
    d: `M${startX},${PARTY_ROW.bottom} L${endX},${BOX_RECTS[to].y}`,
    anchorX: (startX + endX) / 2,
    ...LABEL_IN_THE_UPPER_GAP,
  }
}

const DEBTOR_TO_CCB_X = BOX_RECTS.Debtor.x + 122
const SCD_TO_SETTLEMENT_X = BOX_RECTS.SCD.x + PARTY_WIDTH - 14
const FIDC_TO_SETTLEMENT_X = BOX_RECTS.FIDC.x + 18
const LENDING_TOP_RIGHT_OF_SETTLEMENT = SETTLEMENT_RIGHT + LENDING_IS_RIGHT_OF_SETTLEMENT_BY / 2
const PLEDGE_CALL_X = LENDING_TOP_RIGHT_OF_SETTLEMENT - 12
const REDEEM_CALL_X = LENDING_TOP_RIGHT_OF_SETTLEMENT + 12

const ARROWS: Record<OnchainArrowKey, ArrowGeometry> = {
  f1: callFromParty('Debtor', 'CCB contract', DEBTOR_TO_CCB_X, DEBTOR_TO_CCB_X),
  f2: callFromParty('SCD', 'Settlement contract', SCD_TO_SETTLEMENT_X, SCD_TO_SETTLEMENT_X),
  f3: nestedCall('Settlement contract', 'CCB contract', 'upper', ABOVE_SETTLEMENT),
  f4: nestedCall('Settlement contract', 'Stablecoin contract', 'upper', ABOVE_SETTLEMENT),
  f5: nestedCall('Settlement contract', 'Stablecoin contract', 'lower', BELOW_SETTLEMENT),
  f6: nestedCall('Settlement contract', 'CCB contract', 'lower', BELOW_SETTLEMENT),
  h1: callFromParty('FIDC', 'Lending contract', PLEDGE_CALL_X, PLEDGE_CALL_X),
  h2: nestedCall('Lending contract', 'CCB contract', 'upper', BELOW_LENDING),
  h3: nestedCall('Lending contract', 'Stablecoin contract', 'upper', BELOW_LENDING),
  h4: callFromParty('FIDC', 'Lending contract', REDEEM_CALL_X, REDEEM_CALL_X),
  h5: nestedCall('Lending contract', 'Stablecoin contract', 'lower', BELOW_LENDING),
  h6: nestedCall('Lending contract', 'CCB contract', 'lower', BELOW_LENDING),
  g7: callFromParty('Debtor', 'Stablecoin contract', BOX_RECTS.Debtor.x + 154, STABLECOIN_LEFT + 50),
  g8: callFromParty('FIDC', 'Settlement contract', FIDC_TO_SETTLEMENT_X, FIDC_TO_SETTLEMENT_X),
  g9: nestedCall('Settlement contract', 'CCB contract', 'upper', BELOW_SETTLEMENT),
  g10: nestedCall('Settlement contract', 'Stablecoin contract', 'upper', BELOW_SETTLEMENT),
}

const ARROW_KEYS = Object.keys(ARROWS) as OnchainArrowKey[]

const LENDING_STATE_BOX = { width: 260, minHeight: 132 } as const

const PLACEHOLDER_RECTS: Record<ContractWithState, { x: number; y: number; w: number; minH: number }> = {
  'CCB contract': { x: CCB_STATE_BOX_X, y: 226, w: STATE_BOX.width, minH: 190 },
  'Lending contract': {
    x: STABLECOIN_STATE_BOX_X + STATE_BOX.width - LENDING_STATE_BOX.width,
    y: PARTY_ROW.top,
    w: LENDING_STATE_BOX.width,
    minH: LENDING_STATE_BOX.minHeight,
  },
  'Stablecoin contract': { x: STABLECOIN_STATE_BOX_X, y: 170, w: STATE_BOX.width, minH: 280 },
}

const STATE_ARROWS: Record<ContractBesideItsState, { d: string }> = {
  'CCB contract': {
    d: `M${BOX_RECTS['CCB contract'].x},${MIDDLE_OF_THE_OUTER_CONTRACTS} L${CCB_STATE_BOX_X + STATE_BOX.width},${MIDDLE_OF_THE_OUTER_CONTRACTS}`,
  },
  'Stablecoin contract': {
    d: `M${STABLECOIN_RIGHT},${MIDDLE_OF_THE_OUTER_CONTRACTS} L${STABLECOIN_STATE_BOX_X},${MIDDLE_OF_THE_OUTER_CONTRACTS}`,
  },
}

const LIT_COLOR = '#f2f2f0'
const GREY_COLOR = '#4b4797'

function labelWhenLit(key: OnchainArrowKey, amounts: DealAmounts): string {
  const P = formatAmount(amounts.P)
  const L = formatAmount(amounts.L)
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
      return `draw_down · R$ ${formatAmount(amounts.A)} · Lender’s commitment to FIDC`
    case 'h4':
      return 'redeem'
    case 'h5':
      return `money transfer · R$ ${formatAmount(amounts.R)} · FIDC to Lender`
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

const STEP_BUTTON_ARROW_BY_N: Record<number, OnchainArrowKey | null> = {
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

const BOXES_IN_THE_STEP_BY_N: Record<number, OnchainBoxKey[]> = {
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

type ItemsChangedInABox = Partial<Record<ContractWithState, VisibilityItem[]>>

const STATE_ITEMS_CHANGED_BY_LAST_STEP_BY_N: Record<number, ItemsChangedInABox> = {
  1: {},
  2: { 'CCB contract': ['ccbState:tokenId', 'ccbState:nullifiers'] },
  3: {
    'CCB contract': ['ccbState:nullifiers', 'ccbState:holder:FIDC'],
    'Stablecoin contract': ['stablecoinState:row:Debtor', 'stablecoinState:row:SCD', 'stablecoinState:row:FIDC'],
  },
  4: {},
  5: {
    'CCB contract': ['ccbState:onHold', 'ccbState:holder:FIDC'],
    'Lending contract': ['lendingState:loan'],
    'Stablecoin contract': ['stablecoinState:row:FIDC', 'stablecoinState:row:Lender'],
  },
  6: {},
  7: {
    'CCB contract': ['ccbState:onHold', 'ccbState:holder:FIDC'],
    'Lending contract': ['lendingState:loan'],
    'Stablecoin contract': ['stablecoinState:row:FIDC', 'stablecoinState:row:Lender'],
  },
  8: {},
  9: { 'Stablecoin contract': ['stablecoinState:row:Debtor'] },
  10: {
    'CCB contract': ['ccbState:holder:FIDC'],
    'Stablecoin contract': ['stablecoinState:row:FIDC', 'stablecoinState:nullifiers'],
  },
}

function stateBoxesWithAVisibleChange(stepNumber: number, viewerSelection: readonly Viewer[]): Set<ContractWithState> {
  const changed = STATE_ITEMS_CHANGED_BY_LAST_STEP_BY_N[stepNumber] ?? {}
  const boxes = Object.keys(changed) as ContractWithState[]
  return new Set(boxes.filter((box) => (changed[box] ?? []).some((item) => canSee(viewerSelection, item))))
}

const PHASE_ARROWS: Record<PhaseNumber, OnchainArrowKey[]> = {
  1: ['f1', 'f2', 'f5', 'f3', 'f4', 'f6'],
  2: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
  3: ['g7', 'g8', 'g9', 'g10'],
}

function phaseArrowsForN(n: number): OnchainArrowKey[] {
  return PHASE_ARROWS[phaseOfStep(n)]
}

const EM_DASH = '—'

function Encrypted() {
  return (
    <span
      data-encrypted="true"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        margin: '-1px 0',
        padding: '0 6px',
        border: '1px dashed #8d89d6',
        borderRadius: 4,
        color: '#8d89d6',
        fontStyle: 'italic',
        fontFamily: "'IBM Plex Mono', monospace",
        fontSize: 12,
        fontWeight: 600,
      }}
    >
      encrypted
    </span>
  )
}

function ccbHolderItem(party: Party): VisibilityItem {
  return `ccbState:holder:${party}`
}

function stablecoinRowItem(party: Party): VisibilityItem {
  return `stablecoinState:row:${party}`
}

const ON_HOLD = 'on hold'
const ON_HOLD_FOR_THE_LENDING_CONTRACT = 'FIDC, for Lending'

function holds(party: Party, state: DomainState): boolean {
  return party === 'FIDC' && state.ccb === 'FIDC'
}

function ccbLineFor(party: Party, state: DomainState): string {
  return holds(party, state) ? displayToken(state) : EM_DASH
}

function isOnHoldFor(party: Party, state: DomainState): boolean {
  return party === 'FIDC' && state.ccb === 'Pledged'
}

function ccbLineOfThePartyBox(party: Party, state: DomainState): string {
  return isOnHoldFor(party, state) ? ON_HOLD : ccbLineFor(party, state)
}

function onHoldValue(state: DomainState): string {
  return state.ccb === 'Pledged' ? ON_HOLD_FOR_THE_LENDING_CONTRACT : EM_DASH
}

function onHoldChange(state: DomainState, previous: DomainState | null | undefined): ChangeDir {
  if (!previous) return undefined
  const now = state.ccb === 'Pledged'
  const before = previous.ccb === 'Pledged'
  if (now && !before) return 'up'
  if (!now && before) return 'down'
  return undefined
}

const LOAN_FROM_LENDER_TO_FIDC = 'Lender to FIDC'

function loanIsOpen(state: DomainState | null | undefined): boolean {
  return state?.ccb === 'Pledged'
}

function loanChange(state: DomainState, previous: DomainState | null | undefined): ChangeDir {
  if (previous === null || previous === undefined) return undefined
  const now = loanIsOpen(state)
  const before = loanIsOpen(previous)
  if (now && !before) return 'up'
  if (!now && before) return 'down'
  return undefined
}

const GAIN_COLOR = 'rgb(76, 211, 138)'
const LOSS_COLOR = 'rgb(255, 138, 138)'

type ChangeDir = 'up' | 'down' | undefined

function changeColor(dir: ChangeDir): string | undefined {
  return dir === 'up' ? GAIN_COLOR : dir === 'down' ? LOSS_COLOR : undefined
}

function markedValueText(value: string, dir: ChangeDir): string {
  if (dir === 'up') return `▲ ${value}`
  if (dir === 'down') return `▼ ${value}`
  return value
}

function hasApproved(state: DomainState): boolean {
  return state.nullifiers.includes('approved')
}

function tokenIdValue(state: DomainState): string {
  return hasApproved(state) ? displayToken(state) : EM_DASH
}

function tokenIdChange(state: DomainState, previous: DomainState | null | undefined): ChangeDir {
  if (!previous) return undefined
  return hasApproved(state) && !hasApproved(previous) ? 'up' : undefined
}

function holderChange(party: Party, state: DomainState, previous: DomainState | null | undefined): ChangeDir {
  if (!previous) return undefined
  const now = holds(party, state)
  const before = holds(party, previous)
  if (now && !before) return 'up'
  if (!now && before) return 'down'
  return undefined
}

const CCB_NULLIFIER_KEYS = ['approved', 'minted'] as const

function ccbNullifiersValue(state: DomainState): string {
  const present = CCB_NULLIFIER_KEYS.filter((k) => state.nullifiers.includes(k))
  return present.length > 0 ? present.join(', ') : EM_DASH
}

function ccbNullifierCount(state: DomainState): number {
  return CCB_NULLIFIER_KEYS.filter((k) => state.nullifiers.includes(k)).length
}

function ccbNullifiersChange(state: DomainState, previous: DomainState | null | undefined): ChangeDir {
  if (!previous) return undefined
  return ccbNullifierCount(state) > ccbNullifierCount(previous) ? 'up' : undefined
}

function stablecoinNullifiersValue(state: DomainState): string {
  return state.nullifiers.includes('claimed') ? 'claimed' : EM_DASH
}

function stablecoinNullifiersChange(state: DomainState, previous: DomainState | null | undefined): ChangeDir {
  if (!previous) return undefined
  const now = state.nullifiers.includes('claimed')
  const before = previous.nullifiers.includes('claimed')
  return now && !before ? 'up' : undefined
}

function pendingOf(party: Party, state: DomainState): number | undefined {
  if (party === 'FIDC') return state.cancelled ? 0 : state.allowance
  if (party === 'Lender') return state.credit
  return undefined
}

function moneyCellParts(
  newValue: number,
  previousValue: number | null | undefined,
): { amountText: string; dir: ChangeDir; lineText: string | undefined } {
  const amountText = `R$ ${formatAmount(newValue)}`
  if (previousValue === null || previousValue === undefined) {
    return { amountText, dir: undefined, lineText: undefined }
  }
  const delta = newValue - previousValue
  if (delta === 0) {
    return { amountText, dir: undefined, lineText: undefined }
  }
  const dir: ChangeDir = delta > 0 ? 'up' : 'down'
  const lineText = dir === 'up' ? `▲ +${formatAmount(Math.abs(delta))}` : `▼ −${formatAmount(Math.abs(delta))}`
  return { amountText, dir, lineText }
}

const CHANGE_LINE_STYLE: CSSProperties = { fontSize: 11, fontWeight: 600 }

function ChangeLineSlot({ lineText }: { lineText?: string }) {
  if (lineText === undefined) {
    return (
      <span data-change-line-slot aria-hidden="true" style={{ ...CHANGE_LINE_STYLE, visibility: 'hidden' }}>
        {' '}
      </span>
    )
  }
  return (
    <>
      {' '}
      <span data-change-line-slot data-change-line style={CHANGE_LINE_STYLE}>
        {lineText}
      </span>
    </>
  )
}

function MoneyCell({
  cellKey,
  value,
  previousValue,
  align = 'flex-end',
  masked = false,
}: {
  cellKey: string
  value: number
  previousValue: number | null | undefined
  align?: 'flex-end' | 'flex-start'
  masked?: boolean
}) {
  if (masked) {
    return (
      <span
        data-stablecoin-cell={cellKey}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: align,
          gap: 1,
          fontFamily: "'IBM Plex Mono', monospace",
          fontSize: 12,
          lineHeight: 1.35,
        }}
      >
        <span style={{ display: 'flex', justifyContent: align }}>
          <Encrypted />
        </span>
        <ChangeLineSlot />
      </span>
    )
  }
  const { amountText, dir, lineText } = moneyCellParts(value, previousValue)
  return (
    <span
      data-stablecoin-cell={cellKey}
      data-change={dir}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: align,
        gap: 1,
        color: changeColor(dir),
        fontFamily: "'IBM Plex Mono', monospace",
        fontSize: 12,
        lineHeight: 1.35,
      }}
    >
      {amountText}
      <ChangeLineSlot lineText={lineText} />
    </span>
  )
}

function CCBValueCell({
  valueKey,
  value,
  dir,
  masked = false,
  dataName = 'data-ccb-value',
}: {
  valueKey: string
  value: string
  dir: ChangeDir
  masked?: boolean
  dataName?: 'data-ccb-value' | 'data-lending-value'
}) {
  const name = { [dataName]: valueKey }
  if (masked) {
    return (
      <span {...name} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, fontWeight: 600 }}>
        <Encrypted />
      </span>
    )
  }
  return (
    <span
      {...name}
      data-change={dir}
      style={{
        color: changeColor(dir),
        fontFamily: "'IBM Plex Mono', monospace",
        fontSize: 12,
        fontWeight: 600,
      }}
    >
      {markedValueText(value, dir)}
    </span>
  )
}

const stateBoxTitleStyle: CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  textAlign: 'center',
  color: '#eeedff',
}

const ccbRowStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'baseline',
  gap: 8,
  fontSize: 12,
}

const ccbLabelStyle: CSSProperties = {
  color: '#b4b0e8',
  whiteSpace: 'nowrap',
}

function stateBoxStyle(rect: { x: number; y: number; w: number; minH: number }, highlighted: boolean): CSSProperties {
  const border = `1px solid ${highlighted ? '#8d89d6' : '#4743a0'}`
  return {
    position: 'absolute',
    left: rect.x,
    top: rect.y,
    width: rect.w,
    minHeight: rect.minH,
    boxSizing: 'border-box',
    padding: '10px 12px',
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
    borderRadius: 12,
    color: '#eeedff',
    background: '#1a1844',
    borderTop: '3px solid #b4b0e8',
    borderRight: border,
    borderBottom: border,
    borderLeft: border,
    boxShadow: '0 2px 10px rgba(0, 0, 0, 0.35)',
    zIndex: 1,
  }
}

export interface StateBoxProps {
  state: DomainState
  previous?: DomainState | null
  highlighted: boolean
  viewerSelection?: readonly Viewer[]
  showsTheLender?: boolean
}

function partiesWithARow(showsTheLender: boolean): readonly Party[] {
  return showsTheLender ? PARTIES : PARTIES.filter((party) => party !== 'Lender')
}

const CCB_BOX_RECT = PLACEHOLDER_RECTS['CCB contract']
const LENDING_BOX_RECT = PLACEHOLDER_RECTS['Lending contract']
const STABLECOIN_BOX_RECT = PLACEHOLDER_RECTS['Stablecoin contract']

export interface LendingStateBoxProps extends StateBoxProps {
  amounts?: DealAmounts
}

export function LendingStateBox({
  state,
  previous,
  highlighted,
  amounts = CONSTANTS,
  viewerSelection = DEFAULT_VIEWERS,
}: LendingStateBoxProps) {
  const open = loanIsOpen(state)
  const dir = loanChange(state, previous)
  const money = (centavos: number) => (open ? `R$ ${formatAmount(centavos)}` : EM_DASH)
  const rows: Array<{ key: 'loan' | 'principal' | 'fee' | 'owed'; label: string; value: string; dir: ChangeDir }> = [
    { key: 'loan', label: 'Loan', value: open ? LOAN_FROM_LENDER_TO_FIDC : EM_DASH, dir },
    { key: 'principal', label: 'Principal', value: money(amounts.A), dir },
    { key: 'fee', label: 'Fee', value: money(loanFee(amounts)), dir },
    { key: 'owed', label: 'Owed', value: money(amounts.R), dir },
  ]
  const visible = canSee(viewerSelection, 'lendingState:loan')
  return (
    <div
      data-state-placeholder="Lending contract"
      data-state-box="Lending"
      data-highlight={highlighted ? 'true' : undefined}
      style={stateBoxStyle(LENDING_BOX_RECT, highlighted)}
    >
      <span style={stateBoxTitleStyle}>Lender Loan Terms</span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {rows.map((row) => (
          <div key={row.key} data-lending-row={row.key} style={ccbRowStyle}>
            <span style={ccbLabelStyle}>{row.label}</span>
            <CCBValueCell valueKey={row.key} value={row.value} dir={row.dir} masked={!visible} dataName="data-lending-value" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function CCBStateBox({ state, previous, highlighted, viewerSelection = DEFAULT_VIEWERS, showsTheLender = true }: StateBoxProps) {
  const rows: Array<{
    key: 'tokenId' | Party | 'onHold' | 'nullifiers'
    label: string
    value: string
    dir: ChangeDir
    item: VisibilityItem
  }> = [
    { key: 'tokenId', label: 'token_id', value: tokenIdValue(state), dir: tokenIdChange(state, previous), item: 'ccbState:tokenId' },
    ...partiesWithARow(showsTheLender).map((party) => ({
      key: party,
      label: party,
      value: ccbLineFor(party, state),
      dir: holderChange(party, state, previous),
      item: ccbHolderItem(party),
    })),
    { key: 'onHold', label: 'On hold', value: onHoldValue(state), dir: onHoldChange(state, previous), item: 'ccbState:onHold' },
    { key: 'nullifiers', label: 'Nullifiers', value: ccbNullifiersValue(state), dir: ccbNullifiersChange(state, previous), item: 'ccbState:nullifiers' },
  ]
  return (
    <div
      data-state-placeholder="CCB contract"
      data-state-box="CCB"
      data-highlight={highlighted ? 'true' : undefined}
      style={stateBoxStyle(CCB_BOX_RECT, highlighted)}
    >
      <span style={stateBoxTitleStyle}>CCB contract state</span>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {rows.map((row) => {
          const visible = canSee(viewerSelection, row.item)
          return (
            <div key={row.key} data-ccb-row={row.key} style={ccbRowStyle}>
              <span style={ccbLabelStyle}>{row.label}</span>
              <CCBValueCell valueKey={row.key} value={row.value} dir={row.dir} masked={!visible} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

const TABLE_LABEL_W = 50
const TABLE_VALUE_W = 94

export function StablecoinStateBox({ state, previous, highlighted, viewerSelection = DEFAULT_VIEWERS, showsTheLender = true }: StateBoxProps) {
  const nullifiersVisible = canSee(viewerSelection, 'stablecoinState:nullifiers')

  return (
    <div
      data-state-placeholder="Stablecoin contract"
      data-state-box="Stablecoin"
      data-highlight={highlighted ? 'true' : undefined}
      style={stateBoxStyle(STABLECOIN_BOX_RECT, highlighted)}
    >
      <span style={stateBoxTitleStyle}>Stablecoin contract state</span>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', gap: 8, fontSize: 11, color: '#b4b0e8' }}>
          <span style={{ width: TABLE_LABEL_W, flexShrink: 0 }} aria-hidden="true" />
          <span style={{ width: TABLE_VALUE_W, textAlign: 'right' }}>Balance</span>
          <span style={{ width: TABLE_VALUE_W, textAlign: 'right' }}>Pending</span>
        </div>

        {partiesWithARow(showsTheLender).map((party) => {
          const visible = canSee(viewerSelection, stablecoinRowItem(party))
          const pending = pendingOf(party, state)
          return (
            <div key={party} data-stablecoin-row={party} style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 12 }}>
              <span style={{ width: TABLE_LABEL_W, flexShrink: 0, color: '#b4b0e8' }}>{party}</span>
              <span style={{ width: TABLE_VALUE_W }}>
                <MoneyCell
                  cellKey={`${party}:balance`}
                  value={state.bal[party]}
                  previousValue={previous ? previous.bal[party] : previous}
                  masked={!visible}
                />
              </span>
              <span style={{ width: TABLE_VALUE_W }}>
                {pending !== undefined ? (
                  <MoneyCell
                    cellKey={`${party}:pending`}
                    value={pending}
                    previousValue={previous ? pendingOf(party, previous) : previous}
                    masked={!visible}
                  />
                ) : visible ? (
                  <span
                    data-stablecoin-cell={`${party}:pending`}
                    style={{ display: 'block', textAlign: 'right', fontFamily: "'IBM Plex Mono', monospace", fontSize: 12 }}
                  >
                    {EM_DASH}
                  </span>
                ) : (
                  <span data-stablecoin-cell={`${party}:pending`} style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <Encrypted />
                  </span>
                )}
              </span>
            </div>
          )
        })}
      </div>

      <div data-stablecoin-row="nullifiers" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 12, gap: 8 }}>
        <span style={{ color: '#b4b0e8', whiteSpace: 'nowrap' }}>Nullifiers</span>
        {nullifiersVisible ? (
          (() => {
            const dir = stablecoinNullifiersChange(state, previous)
            const value = stablecoinNullifiersValue(state)
            return (
              <span
                data-stablecoin-cell="nullifiers:value"
                data-change={dir}
                style={{ color: changeColor(dir), fontFamily: "'IBM Plex Mono', monospace", fontSize: 12, fontWeight: 600 }}
              >
                {markedValueText(value, dir)}
              </span>
            )
          })()
        ) : (
          <span data-stablecoin-cell="nullifiers:value">
            <Encrypted />
          </span>
        )}
      </div>
    </div>
  )
}

export interface OnchainFlowLaneProps {
  amounts?: DealAmounts
  stepNumber: StepNumber
  showFullRoute: boolean
  stepButtonLabel: string
  stepEnabled: boolean
  onStepAction: () => void
  state: DomainState
  previousState?: DomainState | null
  viewerSelection: readonly Viewer[]
  onToggleViewer: (viewer: Viewer) => void
}

function OnchainBox({
  box,
  highlighted,
  children,
}: {
  box: OnchainBoxKey
  highlighted: boolean
  children: ReactNode
}) {
  const rect = BOX_RECTS[box]
  const isContract = box.endsWith(' contract')
  return (
    <div
      data-box={box}
      data-highlight={highlighted ? 'true' : undefined}
      style={{
        position: 'absolute',
        left: rect.x,
        top: rect.y,
        width: rect.w,
        height: rect.h,
        boxSizing: 'border-box',
        padding: '8px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: 3,
        whiteSpace: isContract ? 'nowrap' : undefined,
        justifyContent: isContract ? 'center' : 'flex-start',
        alignItems: isContract ? 'center' : 'stretch',
        textAlign: isContract ? 'center' : 'left',
        borderRadius: 12,
        color: '#eeedff',
        background: isContract ? '#24215a' : '#2a2766',
        border: `1px ${isContract ? 'dashed' : 'solid'} ${highlighted ? '#8d89d6' : isContract ? '#6d68c4' : '#4743a0'}`,
        boxShadow: '0 2px 10px rgba(0, 0, 0, 0.35)',
        zIndex: 1,
      }}
    >
      {children}
    </div>
  )
}

function PartyBox({
  box,
  role,
  state,
  viewerSelection,
}: {
  box: Party
  role: string
  state: DomainState
  viewerSelection: readonly Viewer[]
}) {
  const balanceVisible = canSee(viewerSelection, stablecoinRowItem(box))
  const ccbVisible = canSee(viewerSelection, isOnHoldFor(box, state) ? 'ccbState:onHold' : ccbHolderItem(box))
  return (
    <>
      <span style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#b4b0e8' }}>{role}</span>
      <span style={{ fontSize: 14, fontWeight: 600 }}>{box}</span>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, fontSize: 12 }}>
        <span style={{ color: '#b4b0e8' }}>BRLx note</span>
        {balanceVisible ? (
          <span data-line-value="BRLx note" style={{ fontFamily: "'IBM Plex Mono', monospace" }}>
            {`R$ ${formatAmount(state.bal[box])}`}
          </span>
        ) : (
          <span data-line-value="BRLx note">
            <Encrypted />
          </span>
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, fontSize: 12 }}>
        <span style={{ color: '#b4b0e8' }}>CCB</span>
        {ccbVisible ? (
          <span data-line-value="CCB" style={{ fontFamily: "'IBM Plex Mono', monospace" }}>
            {ccbLineOfThePartyBox(box, state)}
          </span>
        ) : (
          <span data-line-value="CCB">
            <Encrypted />
          </span>
        )}
      </div>
    </>
  )
}

function ContractBox({ role, name }: { role: string; name: OnchainBoxKey }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      <span style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#b4b0e8' }}>{role}</span>
      <span style={{ fontSize: 14, fontWeight: 600 }}>{name}</span>
    </div>
  )
}

function ArrowLabel({
  arrowKey,
  text,
  isButtonArrow,
  buttonLabel,
  stepEnabled,
  onStepAction,
}: {
  arrowKey: OnchainArrowKey
  text: string
  isButtonArrow: boolean
  buttonLabel: string
  stepEnabled: boolean
  onStepAction: () => void
}) {
  const def = ARROWS[arrowKey]
  const transform =
    def.dir === 'up' ? 'translate(-50%, -100%)' : def.dir === 'down' ? 'translate(-50%, 0)' : 'translate(-50%, -50%)'
  return (
    <div
      data-arrow-label={arrowKey}
      style={{
        position: 'absolute',
        left: def.anchorX,
        top: def.anchorY,
        transform,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 4,
        zIndex: 2,
        width: 'max-content',
        maxWidth: def.maxWidth,
      }}
    >
      {!isButtonArrow && (
        <span
          data-arrow-text={arrowKey}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            fontSize: 11,
            fontWeight: 600,
            textAlign: 'center',
            lineHeight: 1.35,
            padding: '3px 9px',
            borderRadius: 8,
            color: '#1e1b4b',
            background: LIT_COLOR,
            fontFamily: "'IBM Plex Mono', monospace",
          }}
        >
          {text}
        </span>
      )}
      {isButtonArrow && (
        <button
          type="button"
          disabled={!stepEnabled}
          onClick={onStepAction}
          style={{
            minHeight: 34,
            padding: '6px 14px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            textAlign: 'center',
            fontFamily: "'IBM Plex Mono', monospace",
            border: `1px solid ${LIT_COLOR}`,
            background: LIT_COLOR,
            color: '#1e1b4b',
            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.18)',
            cursor: stepEnabled ? 'pointer' : 'not-allowed',
          }}
        >
          {buttonLabel}
        </button>
      )}
    </div>
  )
}

export default function OnchainFlowLane({
  amounts = CONSTANTS,
  stepNumber,
  showFullRoute,
  stepButtonLabel,
  stepEnabled,
  onStepAction,
  state,
  previousState,
  viewerSelection,
  onToggleViewer,
}: OnchainFlowLaneProps) {
  const rawId = useId().replace(/:/g, '')
  const { containerRef, scale, smallestHeight } = useFitScale<HTMLDivElement>(
    WIDTH_WITH_STATE_BOXES + 2 * MARGIN_AROUND_THE_DIAGRAM,
    CANVAS.height + 2 * MARGIN_AROUND_THE_DIAGRAM,
    SMALLEST_SCALE,
  )
  const markerIds = {
    lit: `${rawId}-oc-lit`,
    grey: `${rawId}-oc-grey`,
    stateArrow: `${rawId}-oc-state-arrow`,
  }
  const viewableByLabelId = `${rawId}-viewable-by-label`

  const litSet = (LIT_BY_N[stepNumber] ?? []).filter((key) => canSee(viewerSelection, key))
  const seesACallOfThisStep = litSet.length > 0
  const buttonArrow = STEP_BUTTON_ARROW_BY_N[stepNumber] ?? null
  const highlighted = new Set<OnchainBoxKey>(seesACallOfThisStep ? (BOXES_IN_THE_STEP_BY_N[stepNumber] ?? []) : [])
  const stateBoxHighlighted = stateBoxesWithAVisibleChange(stepNumber, viewerSelection)
  const phaseArrows = phaseArrowsForN(stepNumber)
  const greySet = showFullRoute ? phaseArrows.filter((k) => !litSet.includes(k)) : []
  const showsTheLenderAndTheLoan = isLendingPhase(stepNumber)

  return (
    <section
      aria-label="On-chain Flow"
      style={{
        background: '#1e1b4b',
        color: '#eeedff',
        border: '1px solid #312e81',
        borderRadius: 12,
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
      }}
    >
      <div
        ref={containerRef}
        style={{
          position: 'relative',
          flex: '1 1 auto',
          minHeight: smallestHeight,
          overflow: 'hidden',
          backgroundImage:
            'linear-gradient(rgba(238, 237, 255, 0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(238, 237, 255, 0.06) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
          borderRadius: '12px 12px 0 0',
        }}
      >
       <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: CANVAS.width,
          height: CANVAS.height,
          transform: `translate(-50%, -50%) scale(${scale})`,
        }}
       >
        <svg width={CANVAS.width} height={CANVAS.height} viewBox={`0 0 ${CANVAS.width} ${CANVAS.height}`} aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
          <defs>
            <marker id={markerIds.lit} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" style={{ fill: LIT_COLOR }} />
            </marker>
            <marker id={markerIds.grey} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" style={{ fill: GREY_COLOR }} />
            </marker>
            <marker id={markerIds.stateArrow} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" style={{ fill: '#b4b0e8' }} />
            </marker>
          </defs>
          {ARROW_KEYS.map((key) => {
            const lit = litSet.includes(key)
            const grey = !lit && greySet.includes(key)
            if (!lit && !grey) return null
            const def = ARROWS[key]
            const color = lit ? LIT_COLOR : GREY_COLOR
            const markerId = lit ? markerIds.lit : markerIds.grey
            return (
              <path
                key={key}
                data-arrow={key}
                data-arrow-state={lit ? 'lit' : 'route'}
                d={def.d}
                style={{
                  fill: 'none',
                  stroke: color,
                  strokeWidth: lit ? 3 : 1.2,
                  markerEnd: `url(#${markerId})`,
                }}
              />
            )
          })}
          {(['CCB contract', 'Stablecoin contract'] as const).map((contractKey) => (
            <path
              key={contractKey}
              data-state-arrow={contractKey}
              d={STATE_ARROWS[contractKey].d}
              style={{
                fill: 'none',
                stroke: '#b4b0e8',
                strokeWidth: 1.6,
                markerEnd: `url(#${markerIds.stateArrow})`,
              }}
            />
          ))}
        </svg>

        <OnchainBox box="Debtor" highlighted={highlighted.has('Debtor')}>
          <PartyBox box="Debtor" role="Party" state={state} viewerSelection={viewerSelection} />
        </OnchainBox>
        <OnchainBox box="SCD" highlighted={highlighted.has('SCD')}>
          <PartyBox box="SCD" role="Party" state={state} viewerSelection={viewerSelection} />
        </OnchainBox>
        <OnchainBox box="FIDC" highlighted={highlighted.has('FIDC')}>
          <PartyBox
            box="FIDC"
            role={
              state.ccb === 'FIDC' && canSee(viewerSelection, 'ccbState:holder:FIDC') ? 'Party · holder' : 'Party'
            }
            state={state}
            viewerSelection={viewerSelection}
          />
        </OnchainBox>
        {showsTheLenderAndTheLoan && (
          <OnchainBox box="Lender" highlighted={highlighted.has('Lender')}>
            <PartyBox box="Lender" role="Party" state={state} viewerSelection={viewerSelection} />
          </OnchainBox>
        )}
        <OnchainBox box="CCB contract" highlighted={highlighted.has('CCB contract')}>
          <ContractBox role="MultiToken" name="CCB contract" />
        </OnchainBox>
        <OnchainBox box="Settlement contract" highlighted={highlighted.has('Settlement contract')}>
          <ContractBox role="Contract" name="Settlement contract" />
        </OnchainBox>
        {showsTheLenderAndTheLoan && (
          <OnchainBox box="Lending contract" highlighted={highlighted.has('Lending contract')}>
            <ContractBox role="Contract" name="Lending contract" />
          </OnchainBox>
        )}
        <OnchainBox box="Stablecoin contract" highlighted={highlighted.has('Stablecoin contract')}>
          <ContractBox role="Token" name="Stablecoin contract" />
        </OnchainBox>

        <CCBStateBox
          state={state}
          previous={previousState}
          highlighted={stateBoxHighlighted.has('CCB contract')}
          viewerSelection={viewerSelection}
          showsTheLender={showsTheLenderAndTheLoan}
        />
        {showsTheLenderAndTheLoan && (
          <LendingStateBox
            state={state}
            previous={previousState}
            highlighted={stateBoxHighlighted.has('Lending contract')}
            amounts={amounts}
            viewerSelection={viewerSelection}
          />
        )}
        <StablecoinStateBox
          state={state}
          previous={previousState}
          highlighted={stateBoxHighlighted.has('Stablecoin contract')}
          viewerSelection={viewerSelection}
          showsTheLender={showsTheLenderAndTheLoan}
        />

        {ARROW_KEYS.filter((key) => litSet.includes(key)).map((key) => {
          const isButtonArrow = buttonArrow === key
          return (
            <ArrowLabel
              key={key}
              arrowKey={key}
              text={labelWhenLit(key, amounts)}
              isButtonArrow={isButtonArrow}
              buttonLabel={stepButtonLabel}
              stepEnabled={stepEnabled}
              onStepAction={onStepAction}
            />
          )
        })}
       </div>
      </div>
      <div
        style={{
          padding: '9px 18px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '6px 14px',
          alignItems: 'center',
        }}
      >
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>On-chain Flow</h2>
        <span
          style={{
            display: 'inline-flex',
            padding: '2px 10px',
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 600,
            color: '#1e1b4b',
            background: '#eeedff',
          }}
        >
          Aztec Network
        </span>

        <div
          role="group"
          aria-labelledby={viewableByLabelId}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
            alignItems: 'center',
          }}
        >
          <span id={viewableByLabelId} style={{ fontSize: 12, fontWeight: 600, color: '#eeedff', marginRight: 4 }}>
            Viewable by
          </span>
          {viewerButtonsAtStep(stepNumber).map((viewer) => {
            const pressed = viewerSelection.includes(viewer)
            return (
              <button
                key={viewer}
                type="button"
                aria-pressed={pressed}
                onClick={() => onToggleViewer(viewer)}
                style={viewerButtonStyle(pressed)}
              >
                {viewer}
              </button>
            )
          })}
        </div>
      </div>
    </section>
  )
}
