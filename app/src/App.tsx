import { LiveStatus, type LiveControls } from './LiveStatus'
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import {
  CONSTANTS,
  type DealAmounts,
  DEFAULT_VIEWERS,
  canSee,
  initialState,
  loanFee,
  isEnabled,
  reduce,
  formatAmount,
  toggleViewer,
  type ActionType,
  type DomainState,
  type Viewer,
} from './domain'
import BusinessFlowLane from './BusinessFlowLane'
import OnchainFlowLane from './OnchainFlowLane'
import { PAGE_GAP, PAGE_SIDE_PADDING, PAGE_VERTICAL_PADDING } from './layout'
import { LAST_STEP, phaseOfStep, type OnchainArrowKey, type PhaseNumber, type StepNumber } from './onchainArrows'
import LogDrawer from './LogDrawer'
import ProveModal from './ProveModal'
import { logEntryCount, type LogOptions } from './onchainLog'
import type { ProveActionType } from './proveCircuits'

interface Position {
  phase: PhaseNumber
  redeemOffered: boolean
}

function stepNumber(state: DomainState, { phase, redeemOffered }: Position): StepNumber {
  switch (state.pc) {
    case 'Start':
      return 1
    case 'Signed':
      return 2
    case 'Settled':
      return phase >= 2 ? 4 : 3
    case 'Pledged':
      return redeemOffered ? 6 : 5
    case 'Redeemed':
      return phase === 3 ? 8 : 7
    case 'Repaid':
      return 9
    case 'Closed':
      return 10
  }
}

const STEP_THAT_SHOWS_THE_PLEDGE = 5
const LAST_STEP_OF_PHASE: Record<PhaseNumber, number> = { 1: 3, 2: 7, 3: LAST_STEP }

function positionAtLiveCursor(cursor: number): Position {
  return { phase: phaseOfStep(cursor + 1), redeemOffered: cursor >= STEP_THAT_SHOWS_THE_PLEDGE }
}

function actionForStep(n: number): ProveActionType | null {
  switch (n) {
    case 1:
      return 'ApproveMint'
    case 2:
      return 'SettleOrigination'
    case 4:
      return 'Pledge'
    case 6:
      return 'Redeem'
    case 8:
      return 'MakeRepayment'
    case 9:
      return 'SettleMaturity'
    default:
      return null
  }
}

const PHASE_TITLE: Record<PhaseNumber, string> = {
  1: 'Phase 1 · Origination + transfer',
  2: 'Phase 2 · Collateralisation',
  3: 'Phase 3 · Repayment at maturity',
}
const PHASE_STEPS: Record<PhaseNumber, string> = { 1: 'steps 1–3', 2: 'steps 4–7', 3: 'steps 8–10' }

function phaseName(n: number): string {
  return PHASE_TITLE[phaseOfStep(n)]
}

function phaseButtonName(phase: PhaseNumber, n: number): string {
  const name = `${PHASE_TITLE[phase]} · ${PHASE_STEPS[phase]}`
  if (phase > 1 && n === LAST_STEP_OF_PHASE[(phase - 1) as PhaseNumber]) return `Start ${name}`
  const finished = phase < phaseOfStep(n) || (phase === 3 && n === LAST_STEP)
  return finished ? `${name} ✓` : name
}

interface OnchainCall {
  arrow: OnchainArrowKey
  call: string
}

interface StepText {
  businessHeader: string
  businessLabel: string
  businessDetail?: string
  onchainHeader: string
  onchainCalls: readonly OnchainCall[]
  onchainTx: string
}

function stepText(n: number, amounts: DealAmounts): StepText {
  switch (n) {
    case 1:
      return {
        businessHeader: 'Business · Debtor → SCD',
        businessLabel: 'Sign loan formalization',
        onchainHeader: 'On-chain · Debtor',
        onchainCalls: [{ arrow: 'f1', call: 'CCB.approve_mint' }],
        onchainTx: 'Private transaction',
      }
    case 2:
      return {
        businessHeader: 'Business · SCD → CCB Registry',
        businessLabel: 'Execute',
        onchainHeader: 'On-chain · SCD',
        onchainCalls: [{ arrow: 'f2', call: 'Settlement.settle_forward' }],
        onchainTx: 'Private call · starts T1',
      }
    case 3:
      return {
        businessHeader: 'Business · Origination',
        businessLabel: 'Loan funded',
        businessDetail: `FIDC holds the CCB · SCD keeps R$ ${formatAmount(amounts.P - amounts.L)}`,
        onchainHeader: 'On-chain · Nested in settle_forward',
        onchainCalls: [
          { arrow: 'f5', call: 'Stablecoin.transfer_private_to_private' },
          { arrow: 'f3', call: 'CCB.mint_approved' },
          { arrow: 'f4', call: 'Stablecoin.draw_down' },
          { arrow: 'f6', call: 'CCB.transfer_private_to_private' },
        ],
        onchainTx: 'T1 · Atomic',
      }
    case 4:
      return {
        businessHeader: 'Business · FIDC → Lender',
        businessLabel: 'Pledge the CCB as collateral',
        onchainHeader: 'On-chain · FIDC (CCB holder)',
        onchainCalls: [{ arrow: 'h1', call: 'Lending.pledge' }],
        onchainTx: 'Private call · starts T2',
      }
    case 5:
      return {
        businessHeader: 'Business · Collateralisation',
        businessLabel: 'Advance received',
        businessDetail: `CCB locked for the Lender · FIDC received R$ ${formatAmount(amounts.A)} · fixed fee R$ ${formatAmount(loanFee(amounts))}`,
        onchainHeader: 'On-chain · Nested in pledge',
        onchainCalls: [
          { arrow: 'h2', call: 'CCB.pledge' },
          { arrow: 'h3', call: 'Stablecoin.draw_down' },
        ],
        onchainTx: 'T2 · Atomic',
      }
    case 6:
      return {
        businessHeader: 'Business · FIDC → Lender',
        businessLabel: `Redeem the CCB for R$ ${formatAmount(amounts.R)}`,
        businessDetail: `Advance R$ ${formatAmount(amounts.A)} + fixed fee R$ ${formatAmount(loanFee(amounts))}`,
        onchainHeader: 'On-chain · FIDC (pledger)',
        onchainCalls: [{ arrow: 'h4', call: 'Lending.redeem' }],
        onchainTx: 'Private call · starts T3',
      }
    case 7:
      return {
        businessHeader: 'Business · Collateralisation',
        businessLabel: 'CCB redeemed',
        businessDetail: `FIDC holds the CCB again · Lender earned the fee of R$ ${formatAmount(loanFee(amounts))}`,
        onchainHeader: 'On-chain · Nested in redeem',
        onchainCalls: [
          { arrow: 'h5', call: 'Stablecoin.transfer_private_to_private' },
          { arrow: 'h6', call: 'CCB.release_pledge' },
        ],
        onchainTx: 'T3 · Atomic',
      }
    case 8:
      return {
        businessHeader: 'Business · Debtor → CCB Registry',
        businessLabel: `Repay R$ ${formatAmount(amounts.F)} at maturity`,
        onchainHeader: 'On-chain · Debtor',
        onchainCalls: [{ arrow: 'g7', call: 'Stablecoin.make_repayment' }],
        onchainTx: 'Irrevocable private transaction',
      }
    case 9:
      return {
        businessHeader: 'Business · FIDC → CCB Registry',
        businessLabel: 'Settle at maturity',
        onchainHeader: 'On-chain · FIDC (CCB holder)',
        onchainCalls: [{ arrow: 'g8', call: 'Settlement.settle_maturity' }],
        onchainTx: 'Private call · starts T4',
      }
    default:
      return {
        businessHeader: 'Business · Repayment',
        businessLabel: 'Loan closed',
        businessDetail: 'The debtor never learns who held the CCB.',
        onchainHeader: 'On-chain · Nested in settle_maturity',
        onchainCalls: [
          { arrow: 'g9', call: 'CCB.burn_private' },
          { arrow: 'g10', call: 'Stablecoin.release_repayment' },
        ],
        onchainTx: 'T4 · Atomic',
      }
  }
}

const CALL_SEPARATOR = ' · '
const NO_CALL_VISIBLE = 'No call visible to the selected viewer'

function allCalls(calls: readonly OnchainCall[]): string {
  return calls.map(({ call }) => call).join(CALL_SEPARATOR)
}

function callsVisibleTo(selection: readonly Viewer[], calls: readonly OnchainCall[]): string {
  const visible = calls.filter(({ arrow }) => canSee(selection, arrow))
  return visible.length ? allCalls(visible) : NO_CALL_VISIBLE
}

interface Snapshot extends Position {
  state: DomainState
}

const headingStyle: CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
}

interface RunState extends Snapshot {
  history: Snapshot[]
}

function initialRunState(): RunState {
  return { state: initialState(), phase: 1, redeemOffered: false, history: [] }
}

function snapshotOf({ state, phase, redeemOffered }: RunState): Snapshot {
  return { state, phase, redeemOffered }
}

function rememberAnd(prev: RunState, next: Partial<Snapshot>): RunState {
  return { ...prev, ...next, history: [...prev.history, snapshotOf(prev)] }
}

interface AppProps {
  live?: LiveControls
  initialViewers?: readonly Viewer[]
}

const HEADER_WITHOUT_THE_CALLER = 'On-chain'

const CALL_THAT_NESTS_STEP: Partial<Record<number, OnchainArrowKey>> = { 3: 'f2', 5: 'h1', 7: 'h4', 10: 'g8' }

function maskedOnchainHeader(n: number, header: string, selection: readonly Viewer[]): string {
  const parent = CALL_THAT_NESTS_STEP[n]
  if (parent && !canSee(selection, parent)) return HEADER_WITHOUT_THE_CALLER
  if (n === 9 && !canSee(selection, 'ccbState:holder:FIDC')) return 'On-chain · CCB holder'
  return header
}

function App({ initialViewers, live }: AppProps = {}) {
  const [run, setRun] = useState<RunState>(initialRunState)
  const [logOpen, setLogOpen] = useState(false)
  const [routeOn, setRouteOn] = useState(true)
  const [proveAction, setProveAction] = useState<ProveActionType | null>(null)
  const [staticSelection, setSelection] = useState<readonly Viewer[]>(() => (initialViewers ? [...initialViewers] : [...DEFAULT_VIEWERS]))

  const selection = live?.viewers ?? staticSelection

  function handleToggleViewer(viewer: Viewer) {
    if (live) return live.changeViewer(viewer)
    setSelection((prev) => toggleViewer(prev, viewer))
  }

  const effectiveViewers = selection

  const { history } = run
  const state = live?.state ?? run.state
  const position: Position = live ? positionAtLiveCursor(live.cursor) : run

  const previousState: DomainState | undefined = live?.previousState ?? (history.length > 0 ? history[history.length - 1].state : undefined)

  const n = stepNumber(state, position)
  const amounts = live?.amounts ?? CONSTANTS
  const logOptions: LogOptions = live
    ? {
        amounts,
        live: {
          stage: live.cursor,
          receipts: Object.fromEntries(live.receipts.map((receipt) => [receipt.stage, receipt])),
          allowanceBeforeSettle: canSee(selection, 'stablecoinState:row:FIDC') ? live.allowanceBeforeSettle : undefined,
        },
      }
    : {}
  const logCount = logEntryCount(state, logOptions)
  const text = stepText(n, amounts)

  const headerRowRef = useRef<HTMLDivElement>(null)
  const [drawerTop, setDrawerTop] = useState(0)
  useLayoutEffect(() => {
    if (!logOpen) return
    const measure = () => setDrawerTop(Math.max(0, Math.round(headerRowRef.current?.getBoundingClientRect().bottom ?? 0)))
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, { passive: true })
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure)
    }
  }, [logOpen])

  const onchainCallDisplay = callsVisibleTo(selection, text.onchainCalls)
  const onchainHeaderDisplay =
    onchainCallDisplay === NO_CALL_VISIBLE ? HEADER_WITHOUT_THE_CALLER : maskedOnchainHeader(n, text.onchainHeader, selection)

  const currentAction = actionForStep(n)
  const stopsForThePhaseButton = n === LAST_STEP_OF_PHASE[1] || n === LAST_STEP_OF_PHASE[2]
  const nextEnabled = live
    ? !live.busy && n < LAST_STEP && !stopsForThePhaseButton
    : n === STEP_THAT_SHOWS_THE_PLEDGE || (currentAction !== null && isEnabled(state, { type: currentAction }))
  const backEnabled = live ? live.cursor > 0 && !live.busy : history.length > 0
  const startsPhase = (phase: PhaseNumber) => phase > 1 && n === LAST_STEP_OF_PHASE[(phase - 1) as PhaseNumber]
  const showsResultOfPhase = (phase: PhaseNumber) => phase < 3 && n === LAST_STEP_OF_PHASE[phase] + 1
  const phaseEnabled = (phase: PhaseNumber) => !live?.busy && (startsPhase(phase) || showsResultOfPhase(phase))

  function handleNext() {
    if (live) return live.advance()
    if (proveAction !== null) {
      return
    }
    if (!nextEnabled) {
      return
    }
    if (currentAction === null) {
      setRun((prev) =>
        stepNumber(prev.state, prev) === STEP_THAT_SHOWS_THE_PLEDGE ? rememberAnd(prev, { redeemOffered: true }) : prev,
      )
      return
    }
    const action = currentAction
    setRun((prev) => {
      const a = actionForStep(stepNumber(prev.state, prev))
      if (a === null || !isEnabled(prev.state, { type: a })) {
        return prev
      }
      return rememberAnd(prev, { state: reduce(prev.state, { type: a }) })
    })
    setProveAction(action)
  }

  function handleCloseProveModal() {
    setProveAction(null)
  }

  function handleBack() {
    if (live) return live.back()
    setRun((prev) => {
      if (prev.history.length === 0) {
        return prev
      }
      return { ...prev.history[prev.history.length - 1], history: prev.history.slice(0, -1) }
    })
  }

  function handlePhase(phase: PhaseNumber) {
    if (startsPhase(phase)) {
      if (live) return live.advance()
      setRun((prev) => {
        if (stepNumber(prev.state, prev) !== LAST_STEP_OF_PHASE[(phase - 1) as PhaseNumber]) {
          return prev
        }
        const matureAction: ActionType = 'Mature'
        const theMaturityDatePasses = phase === 3 && isEnabled(prev.state, { type: matureAction })
        return rememberAnd(prev, {
          state: theMaturityDatePasses ? reduce(prev.state, { type: matureAction }) : prev.state,
          phase,
        })
      })
      return
    }
    if (showsResultOfPhase(phase)) {
      if (live) return live.back()
      setRun((prev) => (stepNumber(prev.state, prev) === LAST_STEP_OF_PHASE[phase] + 1 ? rememberAnd(prev, { phase }) : prev))
    }
  }

  function handleStartAgain() {
    if (live) return live.replay()
    setRun(initialRunState())
  }

  function handleToggleLog() {
    setLogOpen((open) => !open)
  }

  function handleToggleRoute() {
    setRouteOn((on) => !on)
  }

  const navButtonStyle = (enabled: boolean): CSSProperties => ({
    height: 30,
    padding: '0 14px',
    borderRadius: 8,
    border: enabled ? '1px solid #1b1d1c' : '1px solid #d6d6cf',
    background: enabled ? '#1b1d1c' : '#f3f3f0',
    color: enabled ? '#ffffff' : '#9a9d99',
    fontSize: 13,
    fontWeight: 500,
    cursor: enabled ? 'pointer' : 'not-allowed',
  })

  const barButtonStyle = (borderColor: string): CSSProperties => ({
    height: 28,
    padding: '0 12px',
    borderRadius: 8,
    border: `1px solid ${borderColor}`,
    background: '#ffffff',
    color: '#1b1d1c',
    fontSize: 12.5,
    fontWeight: 500,
    whiteSpace: 'nowrap',
    flex: '0 0 auto',
  })

  const phaseLook = (phase: PhaseNumber): CSSProperties => {
    const current = phaseOfStep(n)
    if (phase === current) return { background: '#1b1d1c', color: '#ffffff', border: '1px solid #1b1d1c' }
    if (startsPhase(phase)) return { background: '#ffffff', color: '#1b1d1c', border: '1.5px dashed #1b1d1c' }
    if (phase < current) return { background: '#e4f0ee', color: '#134a44', border: '1px solid #e4f0ee' }
    return { background: '#f3f3ef', color: '#767a77', border: '1px solid #f3f3ef' }
  }

  const phaseButtonStyle = (phase: PhaseNumber, enabled: boolean): CSSProperties => ({
    height: 26,
    padding: '0 10px',
    borderRadius: 999,
    fontSize: 12.5,
    fontWeight: 500,
    cursor: enabled ? 'pointer' : 'default',
    whiteSpace: 'nowrap',
    ...phaseLook(phase),
  })

  return (
    <main
      style={{
        minHeight: '100vh',
        background: '#fbfbf9',
        fontFamily: "'IBM Plex Sans', system-ui, sans-serif",
        color: '#1b1d1c',
        padding: `${PAGE_VERTICAL_PADDING}px ${PAGE_SIDE_PADDING}px`,
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: PAGE_GAP,
      }}
    >
      <div
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 5,
          display: 'flex',
          flexDirection: 'column',
          background: '#ffffff',
          border: '1px solid #e3e3dd',
          borderRadius: 12,
          boxShadow: '0 6px 20px rgba(0,0,0,0.06)',
          overflow: 'hidden',
        }}
      >
        <div
          ref={headerRowRef}
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '8px 18px',
            padding: '9px 20px',
            borderBottom: '1px solid #efefea',
          }}
        >
          <header style={{ flex: '1 1 auto' }}>
            <h1 style={{ margin: 0, fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em' }}>
              Overview of the DvP Flows{live && ` · Loan ${live.id}/${live.runs}`}
            </h1>
          </header>
          <div role="group" aria-label="Phase" style={{ display: 'flex', flexWrap: 'wrap', flex: '0 1 auto', gap: '6px 10px' }}>
            {([1, 2, 3] as const).map((phase) => (
              <button
                key={phase}
                type="button"
                onClick={() => handlePhase(phase)}
                disabled={!phaseEnabled(phase)}
                style={phaseButtonStyle(phase, phaseEnabled(phase))}
              >
                {phaseButtonName(phase, n)}
              </button>
            ))}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={routeOn ? 'true' : 'false'}
            onClick={handleToggleRoute}
            style={{
              flex: '0 0 auto',
              minHeight: 26,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '0 4px',
              border: 0,
              background: 'transparent',
              color: '#1b1d1c',
              font: 'inherit',
              fontSize: 13,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
            }}
          >
            <span
              aria-hidden="true"
              style={{
                position: 'relative',
                width: 32,
                height: 18,
                borderRadius: 999,
                flex: 'none',
                transition: 'background-color .15s ease',
                background: routeOn ? '#1b1d1c' : '#c9c9c2',
              }}
            >
              <span
                style={{
                  position: 'absolute',
                  top: 2,
                  left: routeOn ? 16 : 2,
                  width: 14,
                  height: 14,
                  borderRadius: '50%',
                  background: '#ffffff',
                  transition: 'left .15s ease',
                  boxShadow: '0 1px 2px rgba(0,0,0,.25)',
                }}
              />
            </span>
            Show full route
          </button>
          <button type="button" onClick={handleToggleLog} style={barButtonStyle('#1b1d1c')}>
            {`${logOpen ? 'Hide' : 'Show'} on-chain log (${logCount})`}
          </button>
          <button type="button" disabled={live?.busy} onClick={handleStartAgain} style={barButtonStyle('#d6d6cf')}>
            {live ? 'Replay loan' : 'Start again'}
          </button>
        </div>

        {live && <LiveStatus live={live} />}
        <section aria-label="Current step" style={{ position: 'sticky', top: 0, display: 'flex', alignItems: 'stretch' }}>
          <div
            style={{
              flex: '0 0 auto',
              whiteSpace: 'nowrap',
              boxSizing: 'border-box',
              padding: '9px 20px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: 4,
              borderRight: '1px solid #efefea',
            }}
          >
            <span style={{ fontSize: 11, color: '#5c605d' }}>Step</span>
            <span data-step-text style={{ fontSize: 22, fontWeight: 600, lineHeight: 1.1 }}>{`Step ${n} / ${LAST_STEP}`}</span>
            <span data-phase-text style={{ fontSize: 11, color: '#5c605d' }}>{phaseName(n)}</span>
          </div>
          <div
            style={{
              flex: '0 0 auto',
              boxSizing: 'border-box',
              padding: '9px 20px',
              display: 'flex',
              flexDirection: 'row',
              gap: 10,
              alignItems: 'center',
              borderRight: '1px solid #efefea',
            }}
          >
            <button type="button" onClick={handleNext} disabled={!nextEnabled} style={navButtonStyle(nextEnabled)}>
              Next step
            </button>
            <button type="button" onClick={handleBack} disabled={!backEnabled} style={navButtonStyle(backEnabled)}>
              Back
            </button>
          </div>
          <div
            style={{
              flex: '1 1 0',
              boxSizing: 'border-box',
              padding: '9px 20px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: 4,
              borderRight: '1px solid #efefea',
              minWidth: 0,
            }}
          >
            <span style={{ ...headingStyle, color: '#5c605d' }}>{text.businessHeader}</span>
            <span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.3 }}>{text.businessLabel}</span>
            {text.businessDetail && (
              <span style={{ fontSize: 12.5, color: '#3d403e', lineHeight: 1.35 }}>{text.businessDetail}</span>
            )}
          </div>
          <div
            style={{
              flex: '1 1 0',
              boxSizing: 'border-box',
              padding: '9px 20px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: 4,
              background: '#1e1b4b',
              color: '#eeedff',
              minWidth: 0,
            }}
          >
            <span style={{ ...headingStyle, color: '#b4b0e8' }}>{onchainHeaderDisplay}</span>
            <span
              style={{
                fontSize: 12.5,
                fontWeight: 600,
                fontFamily: "'IBM Plex Mono', monospace",
                wordBreak: 'break-word',
                lineHeight: 1.35,
              }}
            >
              {onchainCallDisplay}
            </span>
            <span style={{ fontSize: 11.5, color: '#b4b0e8' }}>{text.onchainTx}</span>
          </div>
        </section>
      </div>

      <div style={{ flex: '1 1 auto', display: 'grid', gridTemplateRows: '1fr 2fr', gap: PAGE_GAP }}>
        <BusinessFlowLane
          amounts={amounts}
          stepNumber={n}
          showFullRoute={routeOn}
          stepButtonLabel={text.businessLabel}
          stepEnabled={nextEnabled}
          onStepAction={handleNext}
        />
        <OnchainFlowLane
          amounts={amounts}
          stepNumber={n}
          showFullRoute={routeOn}
          stepButtonLabel={allCalls(text.onchainCalls)}
          stepEnabled={nextEnabled}
          onStepAction={handleNext}
          state={state}
          previousState={previousState}
          viewerSelection={selection}
          onToggleViewer={handleToggleViewer}
        />
      </div>

      <LogDrawer
        open={logOpen}
        onClose={() => setLogOpen(false)}
        state={state}
        viewers={effectiveViewers}
        options={logOptions}
        top={drawerTop}
      />

      {proveAction !== null && <ProveModal action={proveAction} onClose={handleCloseProveModal} />}
    </main>
  )
}

export default App
