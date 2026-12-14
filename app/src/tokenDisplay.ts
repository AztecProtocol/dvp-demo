import type { DomainState } from './domain'

export const STATIC_TOKEN_ID = '0x7f2c91…4a38bd'

export function displayToken(state: DomainState): string {
  if (state.tokenId === null) return '—'
  return state.tokenId ? state.tokenId.slice(0, 8) + '…' + state.tokenId.slice(-6) : STATIC_TOKEN_ID
}
