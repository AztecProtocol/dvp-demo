export interface PreparationEntry {
  key: 'inputs' | 'sync' | 'estimateFees' | 'simulate' | 'auth' | 'finalFees' | 'request'
  state: 'running' | 'done' | 'failed'
  ms?: number
}
