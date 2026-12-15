import { canSee } from '../app/src/domain/index.ts';
const receiptArrows = { 1: 'f1', 2: 'f2', 4: 'h1', 6: 'h4', 8: 'g7', 9: 'g8' };
const prover = {
  1: 'Debtor',
  2: 'SCD',
  4: 'FIDC',
  6: 'FIDC',
  8: 'Debtor',
  9: 'FIDC',
};
const stageAtWhichTheViewerLearnsTheTokenId = {
  Debtor: 1,
  SCD: 1,
  'CCB Authority': 1,
  FIDC: 2,
  Lender: 4,
};
export function present({ state, receipt }, stage, viewers) {
  const visible = (item) => canSee(viewers, item);
  const bal = Object.fromEntries(
    Object.entries(state.bal).map(([who, value]) => [
      who,
      visible('stablecoinState:row:' + who) ? value : 0,
    ]),
  );
  const nullifiers = state.nullifiers.filter(
    (n) =>
      (n !== 'approved' || stage >= 2 || visible('f1')) &&
      visible(
        n === 'claimed'
          ? 'stablecoinState:nullifiers'
          : n === 'repayMarker'
            ? 'stablecoinState:heldForBearer'
            : 'ccbState:nullifiers',
      ),
  );
  const ccb = visible('ccbState:holder:FIDC')
    ? state.ccb
    : state.ccb === 'Pledged' &&
        (visible('ccbState:onHold') || visible('lendingState:loan'))
      ? 'Pledged'
      : 'None';
  return {
    state: {
      ...state,
      bal,
      nullifiers,
      allowance: visible('stablecoinState:row:FIDC') ? state.allowance : 0,
      credit: visible('stablecoinState:row:Lender') ? state.credit : 0,
      held: visible('stablecoinState:heldForBearer') ? state.held : 0,
      ccb,
      tokenId: viewers.some(
        (viewer) => stage >= stageAtWhichTheViewerLearnsTheTokenId[viewer],
      )
        ? state.tokenId
        : null,
    },
    receipt:
      receipt && visible(receiptArrows[stage])
        ? {
            hash: receipt.hash,
            block: receipt.block,
            fee: receipt.fee,
            payer: receipt.payer,
            elapsed: receipt.elapsed,
            proofMs: receipt.proofMs,
            ...(receipt.acceptMs != null
              ? {
                  submitMs: receipt.submitMs,
                  acceptMs: receipt.acceptMs,
                  checkpointMs: receipt.checkpointMs,
                }
              : {}),
            ...(receipt.proving && viewers.includes(prover[stage])
              ? { proving: receipt.proving }
              : {}),
          }
        : undefined,
  };
}
