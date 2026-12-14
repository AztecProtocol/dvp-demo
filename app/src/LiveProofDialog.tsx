import { CircuitProofPanel, type CircuitRow } from './CircuitProofPanel'
import type { LiveReceipt, ProofDetails } from './LiveStatus'
import { canSee, type Viewer } from './domain'
import { LIVE_PROOF_STEPS } from './proveCircuits'

export interface LiveProof {
  stage: number
  status: string
  proving?: ProofDetails
  receipt?: LiveReceipt
  error?: string
  cached?: boolean
}

const NETWORK_STAGES = ['Verifying', 'Submitting', 'Submitted', 'Accepted', 'Checkpointed', 'Syncing wallets', 'Confirmed']

function networkRows(proof: LiveProof): CircuitRow[] {
  const reached = NETWORK_STAGES.indexOf(proof.status)
  const receipt = proof.receipt
  const timed = (ms: number | undefined, text: string) => (ms != null ? `${text} · ${duration(ms)}` : text)
  const row = (name: string, doneFrom: string, runningFrom: string, detail: string): CircuitRow => {
    const done = reached >= NETWORK_STAGES.indexOf(doneFrom)
    const running = !done && reached >= NETWORK_STAGES.indexOf(runningFrom)
    return {
      group: 'Submission',
      name,
      status: done ? 'proven' : running ? (proof.error ? 'failed' : 'proving') : 'queued',
      detail: done ? detail : running ? (proof.error ? 'Interrupted' : 'Waiting…') : 'Queued',
    }
  }
  return [
    row('Submitted to the node', 'Submitted', 'Submitting', timed(receipt?.submitMs, 'Submitted')),
    row(
      'Accepted into a block',
      'Accepted',
      'Submitted',
      timed(receipt?.acceptMs, receipt ? `Block ${receipt.block}` : 'Accepted'),
    ),
    row('Added to a checkpoint', 'Checkpointed', 'Accepted', timed(receipt?.checkpointMs, 'Checkpointed')),
  ]
}

type Circuit = ProofDetails['circuits'][number]

function duration(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`
}

function isKernel(circuit: Circuit): boolean {
  return circuit.kind
    ? circuit.kind === 'kernel'
    : /^(?:private[-_]kernel|hiding[-_]kernel)(?:[-_]|$)/.test(circuit.name)
}

const KERNEL_RUN_NAME = 'Private kernel circuits'

function runName(circuit: Circuit): string {
  return isKernel(circuit) ? KERNEL_RUN_NAME : circuit.name
}

function consecutiveRuns(circuits: Circuit[]): { name: string; kernel: boolean; count: number; ms: number }[] {
  const runs: { name: string; kernel: boolean; count: number; ms: number }[] = []
  for (const circuit of circuits) {
    const last = runs.at(-1)
    if (last && last.name === runName(circuit)) {
      last.count += 1
      last.ms += circuit.ms
    } else {
      runs.push({ name: runName(circuit), kernel: isKernel(circuit), count: 1, ms: circuit.ms })
    }
  }
  return runs
}

function prepareRow(proof: LiveProof): CircuitRow {
  const preparing = proof.status.startsWith('Preparing')
  const entries = proof.proving?.preparation ?? []
  const ms = entries.reduce((total, entry) => (entry.key !== 'auth' && entry.ms != null ? total + entry.ms : total), 0)
  const row = { group: 'Prepare', name: 'Prepare and build inputs' } as const
  if (preparing && proof.error) return { ...row, status: 'failed', detail: 'Interrupted' }
  if (preparing) return { ...row, status: 'proving', detail: 'Running…' }
  return { ...row, status: 'proven', detail: ms > 0 ? `Done · ${duration(ms)}` : 'Done' }
}

export default function LiveProofDialog({
  proof,
  viewers,
  onClose,
}: {
  proof: LiveProof
  viewers: Viewer[]
  onClose(): void
}) {
  const step = LIVE_PROOF_STEPS[proof.stage]
  const visibleCall = canSee(viewers, step.visibility)
  const traceVisible = viewers.some((v) => v === step.prover)
  const confirmed = proof.status === 'Confirmed'
  const preparing = proof.status.startsWith('Preparing')
  const generating = proof.status === 'Generating ClientIVC proof'
  const submitted = NETWORK_STAGES.includes(proof.status) && !confirmed
  const provingMs = proof.proving?.provingMs ?? proof.receipt?.proofMs
  const witnessesComplete = confirmed || generating || submitted || proof.proving?.provingMs != null
  const circuits = traceVisible ? (proof.proving?.circuits ?? []) : []

  const rows: CircuitRow[] = [prepareRow(proof)]
  rows.push(
    ...consecutiveRuns(circuits).map(
      ({ name, kernel, count, ms }): CircuitRow => ({
        group: 'Proving',
        name: count > 1 ? `${name} ×${count}` : name,
        status: 'proven',
        detail: `${kernel ? 'Kernel circuit' : 'App circuit'} · ${duration(ms)}`,
      }),
    ),
  )
  if (traceVisible && proof.proving?.activeKernel && !witnessesComplete)
    rows.push({
      group: 'Proving',
      name: proof.proving.activeKernel,
      status: proof.error ? 'failed' : 'proving',
      detail: proof.error ? 'Interrupted' : 'Kernel circuit · running…',
    })
  if (!circuits.length) {
    const name = !traceVisible
      ? 'Private functions and kernel circuits'
      : visibleCall
        ? step.call
        : 'Private transaction'
    rows.push({
      group: 'Proving',
      name,
      status: witnessesComplete ? 'proven' : proof.error ? 'failed' : preparing ? 'queued' : 'proving',
      detail: witnessesComplete
        ? !traceVisible
          ? 'Ran in the prover’s PXE'
          : confirmed
            ? 'Confirmed call'
            : 'Ran'
        : proof.error
          ? 'Interrupted'
          : preparing
            ? 'Waiting'
            : 'Running…',
    })
  }

  const proofDone = provingMs != null || confirmed || submitted
  if (traceVisible || proofDone)
    rows.push({
      group: 'Proving',
      name: 'Generate ClientIVC proof',
      status: proofDone ? 'proven' : generating ? 'proving' : proof.error ? 'failed' : 'queued',
      detail: proofDone
        ? provingMs != null
          ? `Proof · ${duration(provingMs)}`
          : 'Proof generated'
        : generating
          ? 'Generating…'
          : proof.error
            ? 'Interrupted'
            : 'Queued',
    })
  rows.push(...networkRows(proof))

  return (
    <CircuitProofPanel
      native
      step={proof.stage}
      call={visibleCall ? step.call : 'Private transaction'}
      prover={visibleCall ? `Prover: ${step.prover}'s PXE` : undefined}
      rows={rows}
      progress={circuits.length && witnessesComplete ? { completed: circuits.length, total: circuits.length } : undefined}
      indeterminate={!witnessesComplete && !proof.error}
      footer={
        <>
          {circuits.length > 0 && (
            <span data-proof-line>
              {circuits.length} {circuits.length === 1 ? 'circuit' : 'circuits'} ran
              {provingMs != null && ` · proof in ${(provingMs / 1000).toFixed(2)} s`}
            </span>
          )}
          <span role="status" style={{ color: proof.error ? '#ffb4ae' : confirmed ? '#4cd38a' : undefined, fontWeight: confirmed ? 600 : undefined }}>
            {proof.error ?? (proof.cached ? 'Previously confirmed' : proof.status)}
          </span>
          {proof.receipt && (
            <details style={{ fontSize: 12 }}>
              <summary style={{ cursor: 'pointer' }}>Included in block {proof.receipt.block}</summary>
              <code style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: 11 }}>{proof.receipt.hash}</code>
            </details>
          )}
        </>
      }
      onClose={onClose}
    />
  )
}
