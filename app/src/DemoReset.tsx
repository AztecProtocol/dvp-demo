import { useState, type CSSProperties } from 'react'
import { DEMO_RESET_EVENT, useDemoStatus, type DemoStatus } from './demoStatus'

const RESET_PATH = '/api/demo/reset'

export function ResetProgress({ status }: { status: DemoStatus }) {
  return (
    <p role="status" style={{ padding: 20, fontSize: 14 }}>
      Resetting the demo: {status.phase}…
    </p>
  )
}

export function ResetButton({ disabled, style }: { disabled: boolean; style: CSSProperties }) {
  const status = useDemoStatus()
  const [failed, setFailed] = useState(false)
  if (!status) return null
  const unavailable = disabled || !status.ready
  async function reset() {
    if (!window.confirm('Reset the demo? This starts a new chain, redeploys the contracts and funds four new loans. It takes a few minutes.')) return
    const response = await fetch(RESET_PATH, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    setFailed(!response.ok)
    if (response.ok) window.dispatchEvent(new Event(DEMO_RESET_EVENT))
  }
  return (
    <>
      {status.explorer && (
        <a href={status.explorer} target="_blank" rel="noreferrer" style={{ color: '#134a44', fontWeight: 500 }}>
          Block explorer
        </a>
      )}
      <button
        type="button"
        disabled={unavailable}
        onClick={() => void reset()}
        style={{ ...style, cursor: unavailable ? 'not-allowed' : 'pointer' }}
      >
        {failed ? 'Reset failed. Try again' : 'Reset demo'}
      </button>
    </>
  )
}
