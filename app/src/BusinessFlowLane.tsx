import { useId } from 'react'
import { CONSTANTS, type DealAmounts, formatAmount } from './domain'
import { isLendingPhase, phaseOfStep, type PhaseNumber, type StepNumber } from './onchainArrows'
import { useFitScale } from './useFitScale'

export type BusinessArrowKey =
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

export type BusinessBoxKey = 'Debtor' | 'SCD' | 'FIDC' | 'Lender' | 'CCB Registry'

type ArrowKind = 'action' | 'money' | 'ccb'

interface ArrowGeometry {
  from: BusinessBoxKey
  to: BusinessBoxKey
  kind: ArrowKind
  d: string
  anchorX: number
  anchorY: number
  dir: 'up' | 'down' | 'mid'
  maxWidth: number
}

type Rect = { x: number; y: number; w: number; h: number }

const PARTY_ROW = { top: 30, bottom: 76 } as const
const PARTY_WIDTH = 116

function partyBoxAt(left: number): Rect {
  return { x: left, y: PARTY_ROW.top, w: PARTY_WIDTH, h: PARTY_ROW.bottom - PARTY_ROW.top }
}

const CANVAS = { width: 1200, height: 250 } as const
const PARTY_GAP = 184
const FIDC_TO_LENDER_GAP = 300
const PARTY_ROW_WIDTH = 4 * PARTY_WIDTH + 2 * PARTY_GAP + FIDC_TO_LENDER_GAP
const PARTY_ROW_LEFT = (CANVAS.width - PARTY_ROW_WIDTH) / 2
const DEBTOR = partyBoxAt(PARTY_ROW_LEFT)
const SCD = partyBoxAt(DEBTOR.x + PARTY_WIDTH + PARTY_GAP)
const FIDC = partyBoxAt(SCD.x + PARTY_WIDTH + PARTY_GAP)
const LENDER = partyBoxAt(FIDC.x + PARTY_WIDTH + FIDC_TO_LENDER_GAP)
const SCD_CENTER_X = SCD.x + PARTY_WIDTH / 2
const REGISTRY_WIDTH = 150
const REGISTRY: Rect = { x: SCD_CENTER_X - REGISTRY_WIDTH / 2, y: 198, w: REGISTRY_WIDTH, h: 42 }
const REGISTRY_RIGHT = REGISTRY.x + REGISTRY.w
const EDGE_GAP = 1
const UPPER_ARROW_Y = PARTY_ROW.top + 11
const LOWER_ARROW_Y = PARTY_ROW.bottom - 11
const BELOW_THE_PARTY_ROW = PARTY_ROW.bottom + EDGE_GAP
const ABOVE_THE_REGISTRY = REGISTRY.y - EDGE_GAP
const DEBTOR_RIGHT = DEBTOR.x + DEBTOR.w + EDGE_GAP
const SCD_LEFT = SCD.x - EDGE_GAP
const SCD_RIGHT = SCD.x + SCD.w + EDGE_GAP
const FIDC_LEFT = FIDC.x - EDGE_GAP
const FIDC_RIGHT = FIDC.x + FIDC.w + EDGE_GAP
const LENDER_LEFT = LENDER.x - EDGE_GAP
const SCD_TO_REGISTRY_X = SCD_CENTER_X - 30
const REGISTRY_TO_SCD_X = SCD_CENTER_X + 30
const WIDEST_LABEL_BETWEEN_PARTIES = 290

function straightLine(x1: number, y1: number, x2: number, y2: number) {
  return {
    d: `M${x1},${y1} L${x2},${y2}`,
    labelAt: (fraction: number, below = 0) => ({
      anchorX: x1 + (x2 - x1) * fraction,
      anchorY: y1 + (y2 - y1) * fraction + below,
    }),
  }
}

const DEBTOR_TO_REGISTRY = straightLine(DEBTOR.x + PARTY_WIDTH / 2, BELOW_THE_PARTY_ROW, REGISTRY.x - EDGE_GAP, REGISTRY.y + 12)
const FIDC_TO_REGISTRY = straightLine(FIDC.x + 28, BELOW_THE_PARTY_ROW, REGISTRY_RIGHT + EDGE_GAP, REGISTRY.y + 6)
const FIDC_BURN = straightLine(FIDC.x + 78, BELOW_THE_PARTY_ROW, REGISTRY_RIGHT + EDGE_GAP, REGISTRY.y + 18)
const REGISTRY_TO_FIDC = straightLine(REGISTRY_RIGHT + EDGE_GAP, REGISTRY.y + 32, FIDC.x + 108, BELOW_THE_PARTY_ROW)

const ARROWS: Record<BusinessArrowKey, ArrowGeometry> = {
  dToS: { from: 'Debtor', to: 'SCD', kind: 'action', d: `M${DEBTOR_RIGHT},${UPPER_ARROW_Y} L${SCD_LEFT},${UPPER_ARROW_Y}`, anchorX: (DEBTOR_RIGHT + SCD_LEFT) / 2, anchorY: UPPER_ARROW_Y, dir: 'mid', maxWidth: PARTY_GAP - 8 },
  sToD: { from: 'SCD', to: 'Debtor', kind: 'money', d: `M${SCD_LEFT},${LOWER_ARROW_Y} L${DEBTOR_RIGHT},${LOWER_ARROW_Y}`, anchorX: (DEBTOR_RIGHT + SCD_LEFT) / 2, anchorY: PARTY_ROW.bottom + 4, dir: 'down', maxWidth: WIDEST_LABEL_BETWEEN_PARTIES },
  sToF: { from: 'SCD', to: 'FIDC', kind: 'ccb', d: `M${SCD_RIGHT},${UPPER_ARROW_Y} L${FIDC_LEFT},${UPPER_ARROW_Y}`, anchorX: (SCD_RIGHT + FIDC_LEFT) / 2, anchorY: UPPER_ARROW_Y - 8, dir: 'up', maxWidth: WIDEST_LABEL_BETWEEN_PARTIES },
  fToS: { from: 'FIDC', to: 'SCD', kind: 'money', d: `M${FIDC_LEFT},${LOWER_ARROW_Y} L${SCD_RIGHT},${LOWER_ARROW_Y}`, anchorX: (SCD_RIGHT + FIDC_LEFT) / 2, anchorY: PARTY_ROW.bottom + 4, dir: 'down', maxWidth: WIDEST_LABEL_BETWEEN_PARTIES },
  sToR: { from: 'SCD', to: 'CCB Registry', kind: 'action', d: `M${SCD_TO_REGISTRY_X},${BELOW_THE_PARTY_ROW} L${SCD_TO_REGISTRY_X},${ABOVE_THE_REGISTRY}`, anchorX: SCD_TO_REGISTRY_X, anchorY: 121, dir: 'mid', maxWidth: 190 },
  rToS: { from: 'CCB Registry', to: 'SCD', kind: 'ccb', d: `M${REGISTRY_TO_SCD_X},${ABOVE_THE_REGISTRY} L${REGISTRY_TO_SCD_X},${BELOW_THE_PARTY_ROW}`, anchorX: REGISTRY_TO_SCD_X, anchorY: 153, dir: 'mid', maxWidth: 190 },
  fToLp: { from: 'FIDC', to: 'Lender', kind: 'action', d: `M${FIDC_RIGHT},${UPPER_ARROW_Y} L${LENDER_LEFT},${UPPER_ARROW_Y}`, anchorX: (FIDC_RIGHT + LENDER_LEFT) / 2, anchorY: UPPER_ARROW_Y, dir: 'mid', maxWidth: FIDC_TO_LENDER_GAP - 8 },
  fPledge: { from: 'FIDC', to: 'Lender', kind: 'ccb', d: `M${FIDC_RIGHT},${UPPER_ARROW_Y} L${LENDER_LEFT},${UPPER_ARROW_Y}`, anchorX: (FIDC_RIGHT + LENDER_LEFT) / 2, anchorY: UPPER_ARROW_Y - 8, dir: 'up', maxWidth: WIDEST_LABEL_BETWEEN_PARTIES },
  lToF: { from: 'Lender', to: 'FIDC', kind: 'money', d: `M${LENDER_LEFT},${LOWER_ARROW_Y} L${FIDC_RIGHT},${LOWER_ARROW_Y}`, anchorX: (FIDC_RIGHT + LENDER_LEFT) / 2, anchorY: PARTY_ROW.bottom + 4, dir: 'down', maxWidth: WIDEST_LABEL_BETWEEN_PARTIES },
  fToLr: { from: 'FIDC', to: 'Lender', kind: 'action', d: `M${FIDC_RIGHT},${UPPER_ARROW_Y} L${LENDER_LEFT},${UPPER_ARROW_Y}`, anchorX: (FIDC_RIGHT + LENDER_LEFT) / 2, anchorY: UPPER_ARROW_Y, dir: 'mid', maxWidth: FIDC_TO_LENDER_GAP - 8 },
  fToL: { from: 'FIDC', to: 'Lender', kind: 'money', d: `M${FIDC_RIGHT},${UPPER_ARROW_Y} L${LENDER_LEFT},${UPPER_ARROW_Y}`, anchorX: (FIDC_RIGHT + LENDER_LEFT) / 2, anchorY: UPPER_ARROW_Y - 8, dir: 'up', maxWidth: WIDEST_LABEL_BETWEEN_PARTIES },
  lToFc: { from: 'Lender', to: 'FIDC', kind: 'ccb', d: `M${LENDER_LEFT},${LOWER_ARROW_Y} L${FIDC_RIGHT},${LOWER_ARROW_Y}`, anchorX: (FIDC_RIGHT + LENDER_LEFT) / 2, anchorY: PARTY_ROW.bottom + 4, dir: 'down', maxWidth: WIDEST_LABEL_BETWEEN_PARTIES },
  dToR: { from: 'Debtor', to: 'CCB Registry', kind: 'money', d: DEBTOR_TO_REGISTRY.d, ...DEBTOR_TO_REGISTRY.labelAt(0.41, 34), dir: 'mid', maxWidth: 250 },
  fToR: { from: 'FIDC', to: 'CCB Registry', kind: 'action', d: FIDC_TO_REGISTRY.d, ...FIDC_TO_REGISTRY.labelAt(0.45, -13), dir: 'mid', maxWidth: 220 },
  fBurn: { from: 'FIDC', to: 'CCB Registry', kind: 'ccb', d: FIDC_BURN.d, ...FIDC_BURN.labelAt(0.5), dir: 'mid', maxWidth: 190 },
  rToF: { from: 'CCB Registry', to: 'FIDC', kind: 'money', d: REGISTRY_TO_FIDC.d, ...REGISTRY_TO_FIDC.labelAt(0.3), dir: 'mid', maxWidth: 160 },
}

const SMALLEST_SCALE = 0.65

const ARROW_KEYS = Object.keys(ARROWS) as BusinessArrowKey[]

const BOX_KEYS: BusinessBoxKey[] = ['Debtor', 'SCD', 'FIDC', 'Lender', 'CCB Registry']

function boxesShownAtStep(n: number): BusinessBoxKey[] {
  return isLendingPhase(n) ? BOX_KEYS : BOX_KEYS.filter((box) => box !== 'Lender')
}

const BOX_RECTS: Record<BusinessBoxKey, Rect> = {
  Debtor: DEBTOR,
  SCD,
  FIDC,
  Lender: LENDER,
  'CCB Registry': REGISTRY,
}

const KIND_COLOR: Record<ArrowKind, string> = {
  action: '#1b1d1c',
  money: '#1f6e66',
  ccb: '#c27a24',
}

const GREY = '#c4c6c1'

const LIT_BY_N: Record<number, BusinessArrowKey[]> = {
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

const STEP_BUTTON_ARROW_BY_N: Record<number, BusinessArrowKey | null> = {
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

const HIGHLIGHT_BY_N: Record<number, BusinessBoxKey[]> = {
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

const PHASE_ARROWS: Record<PhaseNumber, BusinessArrowKey[]> = {
  1: ['dToS', 'sToR', 'rToS', 'sToF', 'fToS', 'sToD'],
  2: ['fToLp', 'fPledge', 'lToF', 'fToLr', 'fToL', 'lToFc'],
  3: ['dToR', 'fToR', 'fBurn', 'rToF'],
}

function phaseArrowsForN(n: number): BusinessArrowKey[] {
  return PHASE_ARROWS[phaseOfStep(n)]
}

export interface BusinessFlowLaneProps {
  amounts?: DealAmounts
  stepNumber: StepNumber
  showFullRoute: boolean
  stepButtonLabel: string
  stepEnabled: boolean
  onStepAction: () => void
}

function BusinessBox({ box, highlighted }: { box: BusinessBoxKey; highlighted: boolean }) {
  const rect = BOX_RECTS[box]
  return (
    <div
      data-box={box}
      data-highlight={highlighted ? 'true' : undefined}
      style={{
        position: 'absolute',
        left: rect.x,
        top: rect.y,
        width: rect.w,
        minHeight: rect.h,
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        borderRadius: 12,
        background: '#ffffff',
        border: `1px solid ${highlighted ? '#6b82aa' : '#c9c9c2'}`,
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.05)',
        fontSize: 14,
        fontWeight: 600,
        color: '#1b1d1c',
        zIndex: 1,
      }}
    >
      {box}
    </div>
  )
}

function arrowLabelPosition(arrowKey: BusinessArrowKey) {
  const { anchorX, anchorY, dir, maxWidth } = ARROWS[arrowKey]
  const transform =
    dir === 'up' ? 'translate(-50%, -100%)' : dir === 'down' ? 'translate(-50%, 0)' : 'translate(-50%, -50%)'
  return { position: 'absolute' as const, left: anchorX, top: anchorY, transform, zIndex: 2, width: 'max-content', maxWidth }
}

function StepButton({
  arrowKey,
  buttonLabel,
  stepEnabled,
  onStepAction,
}: {
  arrowKey: BusinessArrowKey
  buttonLabel: string
  stepEnabled: boolean
  onStepAction: () => void
}) {
  return (
    <div data-arrow-label={arrowKey} style={arrowLabelPosition(arrowKey)}>
      <button
        type="button"
        className="biz-step-btn"
        disabled={!stepEnabled}
        onClick={onStepAction}
        style={{
          display: 'block',
          minHeight: 34,
          padding: '6px 14px',
          borderRadius: 8,
          fontSize: 12,
          fontWeight: 600,
          textAlign: 'center',
          border: '1px solid #1b1d1c',
          background: '#1b1d1c',
          color: '#ffffff',
          boxShadow: '0 2px 6px rgba(0, 0, 0, 0.18)',
          cursor: stepEnabled ? 'pointer' : 'not-allowed',
        }}
      >
        {buttonLabel}
      </button>
    </div>
  )
}

export default function BusinessFlowLane({ amounts = CONSTANTS, stepNumber, showFullRoute, stepButtonLabel, stepEnabled, onStepAction }: BusinessFlowLaneProps) {
  const outcomeLabels: Partial<Record<BusinessArrowKey, string>> = {
    rToS: 'CCB minted',
    sToF: 'CCB assigned',
    fToS: `Purchase price · R$ ${formatAmount(amounts.P)}`,
    sToD: `Loan disbursed · R$ ${formatAmount(amounts.L)}`,
    fPledge: 'CCB pledged',
    lToF: `Advance · R$ ${formatAmount(amounts.A)}`,
    fToL: `Advance and fee · R$ ${formatAmount(amounts.R)}`,
    lToFc: 'CCB returned',
    fBurn: 'CCB burnt',
    rToF: `Paid to FIDC · R$ ${formatAmount(amounts.F)}`,
  }
  const rawId = useId().replace(/:/g, '')
  const { containerRef, scale, smallestHeight } = useFitScale<HTMLDivElement>(CANVAS.width, CANVAS.height, SMALLEST_SCALE)
  const markerIds: Record<ArrowKind | 'grey', string> = {
    action: `${rawId}-arrow-action`,
    money: `${rawId}-arrow-money`,
    ccb: `${rawId}-arrow-ccb`,
    grey: `${rawId}-arrow-grey`,
  }

  const litSet = LIT_BY_N[stepNumber] ?? []
  const buttonArrow = STEP_BUTTON_ARROW_BY_N[stepNumber] ?? null
  const highlighted = new Set<BusinessBoxKey>(HIGHLIGHT_BY_N[stepNumber] ?? [])
  const phaseArrows = phaseArrowsForN(stepNumber)
  const greySet = showFullRoute ? phaseArrows.filter((k) => !litSet.includes(k)) : []

  return (
    <section
      aria-label="Business Flow"
      style={{
        background: '#eef3fb',
        border: '1px solid #b9c8e4',
        borderRadius: 12,
        display: 'flex',
        flexDirection: 'column',
        minWidth: 0,
        boxShadow: '0 2px 10px rgba(36, 64, 122, 0.06)',
      }}
    >
      <div
        style={{
          padding: '9px 18px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          alignItems: 'baseline',
          background: '#dfe8f7',
          borderBottom: '1px solid #b9c8e4',
          borderRadius: '12px 12px 0 0',
        }}
      >
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: '#1a2d52' }}>Business Flow</h2>
        <span
          style={{
            display: 'inline-flex',
            padding: '2px 10px',
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 600,
            color: '#ffffff',
            background: '#2c4a86',
          }}
        >
          Off-chain
        </span>
      </div>

      <div
        ref={containerRef}
        style={{
          position: 'relative',
          flex: '1 1 auto',
          minHeight: smallestHeight,
          overflow: 'hidden',
          backgroundColor: '#eef3fb',
          backgroundImage:
            'linear-gradient(rgba(44, 74, 134, 0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(44, 74, 134, 0.08) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
          borderRadius: '0 0 12px 12px',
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
        <svg width={CANVAS.width} height={CANVAS.height} viewBox={`0 0 ${CANVAS.width} ${CANVAS.height}`} aria-hidden="true" style={{ position: 'absolute', inset: 0 }}>
          <defs>
            <marker id={markerIds.action} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" style={{ fill: KIND_COLOR.action }} />
            </marker>
            <marker id={markerIds.money} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" style={{ fill: KIND_COLOR.money }} />
            </marker>
            <marker id={markerIds.ccb} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" style={{ fill: KIND_COLOR.ccb }} />
            </marker>
            <marker id={markerIds.grey} viewBox="0 0 10 10" refX={9} refY={5} markerWidth={7} markerHeight={7} orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" style={{ fill: GREY }} />
            </marker>
          </defs>
          {ARROW_KEYS.map((key) => {
            const lit = litSet.includes(key)
            const grey = !lit && greySet.includes(key)
            if (!lit && !grey) return null
            const def = ARROWS[key]
            const color = lit ? KIND_COLOR[def.kind] : GREY
            const markerId = lit ? markerIds[def.kind] : markerIds.grey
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
        </svg>

        {boxesShownAtStep(stepNumber).map((box) => (
          <BusinessBox key={box} box={box} highlighted={highlighted.has(box)} />
        ))}

        {litSet.map((arrowKey) => {
          const label = outcomeLabels[arrowKey]
          return label && (
            <span
              key={arrowKey}
              data-arrow-label={arrowKey}
              style={{
                ...arrowLabelPosition(arrowKey),
                fontSize: 11,
                fontWeight: 600,
                textAlign: 'center',
                lineHeight: 1.35,
                padding: '3px 9px',
                borderRadius: 8,
                color: '#ffffff',
                background: KIND_COLOR[ARROWS[arrowKey].kind],
              }}
            >
              {label}
            </span>
          )
        })}

        {buttonArrow !== null && (
          <StepButton
            arrowKey={buttonArrow}
            buttonLabel={stepButtonLabel}
            stepEnabled={stepEnabled}
            onStepAction={onStepAction}
          />
        )}
       </div>
      </div>
    </section>
  )
}
