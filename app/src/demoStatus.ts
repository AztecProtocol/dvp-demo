import { useEffect, useState } from 'react'

const STATUS_PATH = '/api/demo/status'
const POLL_MS = 2000
const SERVED_WITH_RESET = import.meta.env.VITE_DEMO_RESET === '1'
export const DEMO_RESET_EVENT = 'dvp-demo-reset'

export interface DemoStatus {
  ready: boolean
  phase: string
  explorer?: string
}

async function readStatus(): Promise<DemoStatus | undefined> {
  try {
    const response = await fetch(STATUS_PATH)
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return undefined
    return await response.json()
  } catch {
    return undefined
  }
}

export function useDemoStatus(): DemoStatus | undefined {
  const [status, setStatus] = useState<DemoStatus>()
  useEffect(() => {
    if (!SERVED_WITH_RESET) return
    let mounted = true
    let timer: ReturnType<typeof setTimeout>
    let wasNotReady = false
    async function poll() {
      const next = await readStatus()
      if (!mounted) return
      setStatus(next)
      if (!next) return
      if (next.ready && wasNotReady) return window.location.reload()
      wasNotReady = !next.ready
      if (!next.ready) timer = setTimeout(poll, POLL_MS)
    }
    void poll()
    const recheck = () => void poll()
    window.addEventListener(DEMO_RESET_EVENT, recheck)
    return () => {
      mounted = false
      clearTimeout(timer)
      window.removeEventListener(DEMO_RESET_EVENT, recheck)
    }
  }, [])
  return status
}
