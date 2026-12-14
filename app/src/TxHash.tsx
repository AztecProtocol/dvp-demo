import { useContext } from 'react'
import { ExplorerContext } from './explorer'

export function TxHash({ hash }: { hash: string }) {
  const explorer = useContext(ExplorerContext)
  if (!explorer) return <>{hash}</>
  return (
    <a
      href={explorer + '/tx-effects/' + hash}
      target="_blank"
      rel="noreferrer"
      title="Open this transaction in the block explorer"
      style={{ color: '#134a44' }}
    >
      {hash}
    </a>
  )
}
