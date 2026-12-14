import { useEffect, useState } from 'react'
import {
  PROVE_SPECS,
  PROVE_TICK_MS,
  type ProveActionType,
} from './proveCircuits'

import { CircuitProofPanel, type CircuitStatus } from './CircuitProofPanel'

function rowStatus(index: number, provingRowIndex: number): CircuitStatus {
  if (index < provingRowIndex) return 'proven'
  if (index === provingRowIndex) return 'proving'
  return 'queued'
}

export interface ProveModalProps {
  action: ProveActionType
  onClose: () => void
}

export default function ProveModal({ action, onClose }: ProveModalProps) {
  const spec = PROVE_SPECS[action]
  const total = spec.rows.length
  const [provingRowIndex, setProvingRowIndex] = useState(0)
  useEffect(() => {
    if (provingRowIndex >= total) {
      return
    }
    const id = setTimeout(() => {
      setProvingRowIndex((i) => Math.min(i + 1, total))
    }, PROVE_TICK_MS)
    return () => clearTimeout(id)
  }, [provingRowIndex, total])

  const proven = Math.min(provingRowIndex, total)
  const done = proven >= total
  return (
    <CircuitProofPanel
      step={spec.step}
      call={spec.call}
      prover={`Prover: ${spec.prover}'s PXE, client-side`}
      rows={spec.rows.map((row, i) => ({
        ...row,
        status: rowStatus(i, provingRowIndex),
      }))}
      progress={{ completed: proven, total }}
      footer={
        done ? (
          <span style={{ color: '#4cd38a', fontWeight: 600 }}>
            All proofs generated and verified · transaction included
          </span>
        ) : (
          `Proving ${proven} of ${total}…`
        )
      }
      onClose={onClose}
    />
  )
}
