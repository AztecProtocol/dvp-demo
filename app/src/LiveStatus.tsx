import type { CSSProperties } from 'react'
import type { PreparationEntry } from './proofPreparation'
import { ResetButton } from './DemoReset'
import { seesEverything, type DealAmounts, type DomainState, type Viewer } from './domain'

export interface ProofDetails {
  preparation?: PreparationEntry[]
  activeKernel?: string
  circuits: { name: string; ms: number; kind?: 'app' | 'kernel' }[]
  provingMs?: number
}

export interface LiveReceipt {
  hash: string
  block: number
  payer?: string
  fee: string
  elapsed: number
  proofMs?: number
  submitMs?: number
  acceptMs?: number
  checkpointMs?: number
  proving?: ProofDetails
}

export interface LiveControls {
  viewers: readonly Viewer[]
  changeViewer(viewer: Viewer): void
  runs: number
  amounts?: DealAmounts
  active: number
  selectLoan(id: number): void
  state: DomainState
  previousState?: DomainState
  cursor: number
  id: number
  busy: boolean
  complete: boolean
  error: string
  receipt?: LiveReceipt
  receipts: (LiveReceipt & { stage: number })[]
  progress: string
  allowanceBeforeSettle?: number
  showProof?: () => void
  advance(): void
  back(): void
  replay(): void
  nextLoan(): void
}

const controlStyle: CSSProperties = {
  height: 24,
  padding: '0 10px',
  borderRadius: 6,
  border: '1px solid #d6d6cf',
  background: '#ffffff',
  color: '#1b1d1c',
  font: 'inherit',
  fontSize: 12,
  fontWeight: 500,
  whiteSpace: 'nowrap',
}

const monoStyle: CSSProperties = {
  fontFamily: "'IBM Plex Mono', monospace",
  fontSize: 11,
  overflowWrap: 'anywhere',
}

function groupDigits(value: string): string {
  return /^\d+$/.test(value) ? value.replace(/\B(?=(\d{3})+$)/g, ',') : value
}

export function LiveStatus({ live }: { live: LiveControls }) {
  const tone = live.error ? '#9b1c1c' : live.busy ? '#8a5a00' : '#134a44'
  return (
    <div
      role="status"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '6px 12px',
        padding: '6px 20px',
        borderBottom: '1px solid #efefea',
        background: '#fbfbf9',
        fontSize: 12,
        color: '#3d403e',
      }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 600, color: tone }}>
        <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: tone, flex: 'none' }} />
        {live.error || (live.busy ? live.progress + '…' : 'Local Aztec network')}
      </span>
      {live.showProof && (
        <button type="button" onClick={live.showProof} style={{ ...controlStyle, cursor: 'pointer' }}>
          {live.busy ? 'View proof progress' : 'View proof details'}
        </button>
      )}
      {live.receipt && seesEverything(live.viewers) && (
        <details style={{ minWidth: 0 }}>
          <summary style={{ cursor: 'pointer', color: '#134a44', fontWeight: 500 }}>
            Confirmed in block {live.receipt.block}
          </summary>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, padding: '4px 0 2px 14px' }}>
            <span>
              <code style={monoStyle}>{live.receipt.hash}</code>
            </span>
            <span>
              {groupDigits(live.receipt.fee)} fee units · {(live.receipt.elapsed / 1000).toFixed(1)} s to submission
            </span>
            {live.receipt.payer && (
              <span>
                Fee payer <code style={monoStyle}>{live.receipt.payer}</code>
              </span>
            )}
          </div>
        </details>
      )}
      <span style={{ flex: '1 1 0' }} />
      {live.complete && live.id === live.runs && (
        <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 600, color: '#134a44', background: '#e4f0ee' }}>
          Funded loans complete ({live.runs} of {live.runs}).
        </span>
      )}
      {live.active > 1 && (
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#5c605d' }}>
          Loan
          <select
            value={live.id}
            disabled={live.busy}
            onChange={(e) => live.selectLoan(Number(e.target.value))}
            style={{ ...controlStyle, padding: '0 6px' }}
          >
            {Array.from({ length: live.active }, (_, i) => (
              <option key={i + 1}>{i + 1}</option>
            ))}
          </select>
        </label>
      )}
      {live.complete && live.id === live.active && live.id < live.runs && (
        <button
          type="button"
          disabled={live.busy}
          onClick={live.nextLoan}
          style={{
            ...controlStyle,
            border: '1px solid #1b1d1c',
            background: '#1b1d1c',
            color: '#ffffff',
            cursor: live.busy ? 'not-allowed' : 'pointer',
          }}
        >
          Start next loan
        </button>
      )}
      <ResetButton disabled={live.busy} style={controlStyle} />
    </div>
  )
}
