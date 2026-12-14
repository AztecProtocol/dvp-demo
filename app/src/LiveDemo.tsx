import type { LiveReceipt } from './LiveStatus'
import { useEffect, useState } from 'react'
import App from './App'
import { LIVE_PROOF_STEPS } from './proveCircuits'
import { LAST_STEP } from './onchainArrows'
import { ResetProgress } from './DemoReset'
import { useDemoStatus } from './demoStatus'
import { ExplorerContext } from './explorer'
import LiveProofDialog, { type LiveProof } from './LiveProofDialog'
import {
  DEFAULT_VIEWERS,
  toggleViewer,
  viewParameter,
  type Viewer,
  type DealAmounts,
  type DomainState,
} from './domain'

const STAGE_THAT_PASSES_THE_MATURITY_DATE = 7

interface Checkpoint {
  state: DomainState
  receipt?: LiveReceipt
}
interface Loan {
  runs: number
  amounts?: DealAmounts
  deployment: string
  id: number
  active: number
  checkpoints: Checkpoint[]
}

export default function LiveDemo() {
  const [viewers, setViewers] = useState<Viewer[]>([...DEFAULT_VIEWERS])
  const [loan, setLoan] = useState<Loan>()
  const [cursor, setCursor] = useState(0)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [proof, setProof] = useState<LiveProof>()
  const [dialogOpen, setDialogOpen] = useState(false)
  const demo = useDemoStatus()
  const stage =
    busy && proof && !proof.error && proof.status !== 'Confirmed'
      ? proof.stage
      : undefined
  const deployment = loan?.deployment
  const id = loan?.id
  useEffect(() => {
    if (!stage || !deployment || !id) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const progressOrNothingOnFailure = async (): Promise<{ status?: string; proving?: LiveProof['proving'] }> => {
      const query = new URLSearchParams({
        stage: String(stage),
        loan: String(id),
        view: viewers.join(','),
      })
      return fetch('/api/live/progress?' + query, {
        signal: controller.signal,
        headers: { 'x-dvp-deployment': deployment },
      })
        .then((response) => (response.ok ? response.json() : {}))
        .catch(() => ({}))
    }
    const poll = async () => {
      const { status, proving } = await progressOrNothingOnFailure()
      if (controller.signal.aborted) return
      if (status && status !== 'Idle') {
        setProgress(status)
        setProof((prev) =>
          prev?.stage === stage && !prev.error && prev.status !== 'Confirmed'
            ? { ...prev, status, proving: proving ?? prev.proving }
            : prev,
        )
      }
      timer = setTimeout(poll, 400)
    }
    timer = setTimeout(poll, 250)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [stage, deployment, id, viewers])
  const [error, setError] = useState('')
  useEffect(() => {
    let mounted = true
    async function restore() {
      const stored = sessionStorage.getItem('dvp-viewers')?.split(',') ?? []
      const valid = stored.filter((v): v is Viewer =>
        v === 'Outsider' || DEFAULT_VIEWERS.includes(v as Viewer),
      )
      const selected = valid.length ? valid : [...DEFAULT_VIEWERS]
      async function load(id?: number): Promise<Loan> {
        const path =
          '/api/live?view=' + viewParameter(selected) + (id ? '&loan=' + id : '')
        const response = await fetch(path)
        if (!response.ok)
          throw Error(
            (await response.json()).error || 'Local runner unavailable',
          )
        return response.json()
      }
      let data = await load()
      const id = Number(sessionStorage.getItem('dvp-run-' + data.deployment))
      if (Number.isInteger(id) && id > 0 && id < data.active)
        data = await load(id)
      if (!mounted) return
      setViewers(selected)
      setLoan(data)
      const saved = sessionStorage.getItem(
        'dvp-cursor-' + data.deployment + '/' + data.id,
      )
      setCursor(
        Math.max(
          0,
          Math.min(
            data.checkpoints.length - 1,
            saved === null ? data.checkpoints.length - 1 : Number(saved) || 0,
          ),
        ),
      )
    }
    restore().catch((error) => {
      if (mounted) setError(error.message)
    })
    return () => {
      mounted = false
    }
  }, [])
  function display(id: number, step: number) {
    setCursor(step)
    sessionStorage.setItem('dvp-run-' + loan?.deployment, String(id))
    sessionStorage.setItem(
      'dvp-cursor-' + loan?.deployment + '/' + id,
      String(step),
    )
  }
  async function move(target: number | 'next') {
    if (!loan || busy) return
    setProof(undefined)
    setDialogOpen(false)
    if (typeof target === 'number' && loan.checkpoints[target]) {
      const receipt = loan.checkpoints[target].receipt
      if (target > cursor && LIVE_PROOF_STEPS[target] && receipt) {
        setProof({
          stage: target,
          status: 'Confirmed',
          cached: true,
          receipt,
          proving: receipt?.proving,
        })
        setDialogOpen(true)
      }
      display(loan.id, target)
      return
    }
    const transaction =
      typeof target === 'number' && Boolean(LIVE_PROOF_STEPS[target])
    if (transaction) {
      setProof({ stage: target, status: 'Preparing transaction' })
      setDialogOpen(true)
    }
    setError('')
    setProgress(target === STAGE_THAT_PASSES_THE_MATURITY_DATE ? 'Advancing to maturity' : 'Preparing')
    setBusy(true)
    try {
      const response = await fetch(
        '/api/live/' + loan.id + '/' + target + '?view=' + viewParameter(viewers),
        {
          method: 'POST',
          headers: { 'x-dvp-action': '1', 'x-dvp-deployment': loan.deployment },
        },
      )
      const data = await response.json()
      if (!response.ok) throw Error(data.error)
      if (transaction) {
        const receipt = data.checkpoints[target]?.receipt
        setProof((prev) => ({
          stage: target,
          status: 'Confirmed',
          receipt,
          proving: receipt?.proving ?? prev?.proving,
        }))
      }
      setLoan(data)
      display(data.id, target === 'next' ? 0 : target)
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Runner unavailable'
      setError(message)
      if (transaction)
        setProof(
          (prev) =>
            prev && { ...prev, status: 'Action incomplete', error: message },
        )
    } finally {
      setBusy(false)
    }
  }
  async function loadView(next: Viewer[], id: number) {
    if (busy) return
    setDialogOpen(false)
    setProof(undefined)
    setBusy(true)
    try {
      const r = await fetch('/api/live?view=' + viewParameter(next) + '&loan=' + id)
      if (!r.ok) throw Error('Could not load viewer')
      const data: Loan = await r.json()
      if (data.deployment !== loan?.deployment)
        throw Error('Deployment changed. Reload the page.')
      setError('')
      setLoan(data)
      setViewers(next)
      sessionStorage.setItem('dvp-viewers', next.join(','))
      if (data.id !== loan?.id) display(data.id, 0)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load view')
    } finally {
      setBusy(false)
    }
  }
  if (demo && !demo.ready) return <ResetProgress status={demo} />
  if (!loan)
    return (
      <p role="status">{error || 'Connecting to the local Aztec runner…'}</p>
    )
  const cp = loan.checkpoints[cursor]
  return (
    <ExplorerContext.Provider value={demo?.explorer}>
      <App
        live={{
          active: loan.active,
          runs: loan.runs,
          amounts: loan.amounts,
          selectLoan: (id) => void loadView(viewers, id),
          viewers,
          changeViewer: (v) => void loadView(toggleViewer(viewers, v), loan.id),
          state: cp.state,
          previousState: loan.checkpoints[cursor - 1]?.state,
          cursor,
          id: loan.id,
          busy,
          error: dialogOpen ? '' : error,
          progress,
          allowanceBeforeSettle: loan.checkpoints[0].state.allowance,
          showProof:
            proof || (cp.receipt && !busy)
              ? () => {
                  if (!proof)
                    setProof({
                      stage: cursor,
                      status: 'Confirmed',
                      cached: true,
                      receipt: cp.receipt,
                      proving: cp.receipt?.proving,
                    })
                  setDialogOpen(true)
                }
              : undefined,
          receipt: cp.receipt,
          receipts: loan.checkpoints
            .slice(0, cursor + 1)
            .flatMap((c, stage) =>
              c.receipt ? [{ stage, ...c.receipt }] : [],
            ),
          advance: () => void move(cursor + 1),
          back: () => void move(cursor - 1),
          replay: () => void move(0),
          nextLoan: () => void move('next'),
          complete: loan.checkpoints.length === LAST_STEP,
        }}
      />
      {dialogOpen && proof && (
        <LiveProofDialog
          proof={proof}
          viewers={viewers}
          onClose={() => setDialogOpen(false)}
        />
      )}
    </ExplorerContext.Provider>
  )
}
