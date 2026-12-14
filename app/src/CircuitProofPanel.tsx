import { useEffect, useId, useRef, type ReactNode } from 'react'
import type { ProveCircuitRow, ProveGroup } from './proveCircuits'

export type CircuitStatus = 'queued' | 'proving' | 'proven' | 'failed' | 'unrecorded'
export interface CircuitRow extends ProveCircuitRow {
  status: CircuitStatus
  detail?: string
}

const GROUP_HEADINGS: Partial<Record<ProveGroup, string>> = {
  'App circuits': 'App circuits · private functions',
  Prepare: '1 · Prepare',
  Proving: '2 · Proving · app and kernel circuits',
  Submission: '3 · Network',
}

function statusText(status: CircuitStatus): string {
  switch (status) {
    case 'proven':
      return 'proven'
    case 'proving':
      return 'proving…'
    case 'queued':
      return 'queued'
    case 'failed':
      return 'failed'
    case 'unrecorded':
      return 'Not recorded'
  }
}

export function CircuitProofPanel({
  step,
  call,
  prover,
  rows,
  progress,
  indeterminate = false,
  footer,
  native = false,
  onClose,
}: {
  step: number
  call: string
  prover?: string
  rows: CircuitRow[]
  progress?: { completed: number; total: number }
  footer: ReactNode
  indeterminate?: boolean
  native?: boolean
  onClose(): void
}) {
  const headingId = useId()
  const dialogRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    const element = dialogRef.current!
    const previous = document.activeElement
    if (native) {
      const dialog = element as HTMLDialogElement
      if (dialog.showModal) dialog.showModal()
      else dialog.setAttribute('open', '')
    }
    element.focus()
    return () => {
      if (native) {
        ;(element as HTMLDialogElement).close?.()
        if (previous instanceof HTMLElement) previous.focus()
      }
    }
  }, [native])
  const Panel = native ? 'dialog' : 'div'
  const groups = new Map<ProveGroup, CircuitRow[]>()
  for (const row of rows) {
    const group = groups.get(row.group)
    if (group) group.push(row)
    else groups.set(row.group, [row])
  }
  const panel = (
    <Panel
      ref={(el: HTMLElement | null) => {
        dialogRef.current = el
      }}
      className={native ? 'circuit-proof circuit-proof-native' : 'circuit-proof'}
      onCancel={native ? onClose : undefined}
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      tabIndex={-1}
      style={{
        boxSizing: 'border-box',
        width: native ? 'calc(100% - 48px)' : '100%',
        maxWidth: 622,
        maxHeight: 'calc(100vh - 48px)',
        overflow: 'auto',
        background: '#1e1b4b',
        color: '#eeedff',
        border: '1px solid #4743a0',
        borderRadius: 14,
        boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
        display: 'flex',
        flexDirection: 'column',
        outline: 'none',
      }}
    >
      <div
        style={{
          padding: '18px 20px 12px',
          display: 'flex',
          justifyContent: 'space-between',
          gap: 12,
          alignItems: 'flex-start',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            minWidth: 0,
          }}
        >
          <span
            style={{
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#b4b0e8',
            }}
          >
            {`Step ${step} · proving circuits`}
          </span>
          <h2
            id={headingId}
            style={{
              margin: 0,
              fontSize: 17,
              fontWeight: 600,
              fontFamily: "'IBM Plex Mono', monospace",
              wordBreak: 'break-word',
            }}
          >
            {call}
          </h2>
          <span style={{ fontSize: 12, color: '#b4b0e8' }}>{prover}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          style={{
            width: 40,
            height: 40,
            flex: 'none',
            borderRadius: 8,
            border: '1px solid #4743a0',
            background: 'transparent',
            color: '#eeedff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 16,
            cursor: 'pointer',
          }}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div style={{ padding: '0 20px' }}>
        <span
          role="progressbar"
          aria-valuemin={progress ? 0 : undefined}
          aria-valuemax={progress?.total}
          aria-valuenow={progress?.completed}
          aria-label="Circuit progress"
          style={{
            display: 'block',
            height: 4,
            background: '#312e81',
            borderRadius: 2,
          }}
        >
          <span
            className={
              indeterminate ? 'circuit-progress-indeterminate' : undefined
            }
            style={{
              display: 'block',
              height: 4,
              borderRadius: 2,
              background: '#4cd38a',
              transition: 'width .3s ease',
              width: progress
                ? `${(100 * progress.completed) / progress.total}%`
                : indeterminate
                  ? undefined
                  : 0,
            }}
          />
        </span>
      </div>
      <div
        style={{
          padding: '14px 20px',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        {Array.from(groups, ([group, rows]) => (
          <div
            key={group}
            data-prove-group={group}
            style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: '#8e89d0',
              }}
            >
              {GROUP_HEADINGS[group] ?? group}
            </span>
            {rows.map((row, index) => {
              const status = row.status
              return (
                <div
                  key={index}
                  data-row-name={row.name}
                  data-row-status={status}
                  className="circuit-row"
                >
                  <span
                    aria-hidden="true"
                    className="circuit-mark"
                  >
                    {status === 'proven' ? '✓' : ''}
                  </span>
                  <span
                    style={{
                      fontFamily: "'IBM Plex Mono', monospace",
                      fontSize: 12,
                      wordBreak: 'break-word',
                    }}
                  >
                    {row.name}{' '}
                  </span>
                  <span className="circuit-status">
                    {row.detail ?? statusText(status)}
                  </span>
                </div>
              )
            })}
          </div>
        ))}
      </div>
      <div
        style={{
          padding: '12px 20px 18px',
          borderTop: '1px solid #312e81',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div
          aria-live="polite"
          style={{
            minWidth: 0,
            overflowWrap: 'anywhere',
            fontSize: 13,
            color: '#b4b0e8',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {footer}
        </div>
        <button
          type="button"
          onClick={onClose}
          style={{
            height: 40,
            padding: '0 18px',
            borderRadius: 8,
            border: '1px solid #eeedff',
            background: '#eeedff',
            color: '#1e1b4b',
            font: 'inherit',
            fontSize: 14,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Continue
        </button>
      </div>
    </Panel>
  )
  if (native) return panel
  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        background: 'rgba(15, 13, 40, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        boxSizing: 'border-box',
      }}
    >
      {panel}
    </div>
  )
}
