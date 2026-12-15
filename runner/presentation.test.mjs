import assert from 'node:assert/strict';
import test from 'node:test';
import { present } from './presentation.mjs';
const checkpoint = {
  state: {
    tokenId: 'unique-loan',
    ccb: 'None',
    bal: { Debtor: 400000, SCD: 500000, FIDC: 150000, Lender: 888800 },
    allowance: 10000000,
    credit: 3120000,
    held: 1100000,
    nullifiers: ['approved', 'repayMarker', 'claimed'],
  },
  receipt: {
    hash: 'real-hash',
    fee: '300',
    block: 7,
    elapsed: 3000,
    proofMs: 1800,
    payer: 'public-fpc',
  },
};
test('outsider responses omit private balances, loan identifiers and linked receipts', () => {
  const output = present(checkpoint, 9, ['Outsider']);
  assert.deepEqual(output.state.bal, { Debtor: 0, SCD: 0, FIDC: 0, Lender: 0 });
  assert.deepEqual(output.state.nullifiers, []);
  assert.equal(output.state.tokenId, null);
  assert.equal(output.state.allowance, 0);
  assert.equal(output.state.credit, 0);
  assert.equal(output.receipt, undefined);
});
test('the Lender receives the token ID only from the pledge, and sees no money of another party', () => {
  assert.equal(present(checkpoint, 3, ['Lender']).state.tokenId, null);
  const atThePledge = present(checkpoint, 4, ['Lender']).state;
  assert.equal(atThePledge.tokenId, 'unique-loan');
  assert.deepEqual(atThePledge.bal, { Debtor: 0, SCD: 0, FIDC: 0, Lender: 888800 });
  assert.equal(atThePledge.credit, 3120000);
  assert.equal(atThePledge.allowance, 0);
});
test('an open loan shows to the FIDC, the Lender, the CCB Authority and the Lending Authority, and to no other viewer', () => {
  const pledged = { ...checkpoint, state: { ...checkpoint.state, ccb: 'Pledged' } };
  for (const viewer of ['FIDC', 'Lender', 'CCB Authority', 'Lending Authority'])
    assert.equal(present(pledged, 4, [viewer]).state.ccb, 'Pledged');
  for (const viewer of ['Debtor', 'SCD', 'Stablecoin Authority', 'Outsider'])
    assert.equal(present(pledged, 4, [viewer]).state.ccb, 'None');
  assert.equal(present(pledged, 4, ['Debtor', 'SCD']).state.ccb, 'None');
});
test('only the FIDC and the CCB Authority see that the FIDC holds the CCB', () => {
  const held = { ...checkpoint, state: { ...checkpoint.state, ccb: 'FIDC' } };
  for (const viewer of ['FIDC', 'CCB Authority'])
    assert.equal(present(held, 6, [viewer]).state.ccb, 'FIDC');
  for (const viewer of ['Debtor', 'SCD', 'Lender', 'Stablecoin Authority', 'Lending Authority'])
    assert.equal(present(held, 6, [viewer]).state.ccb, 'None');
});
test('the receipts of the pledge and the redeem show to the FIDC only', () => {
  for (const stage of [4, 6]) {
    assert.equal(present(checkpoint, stage, ['FIDC']).receipt.hash, 'real-hash');
    for (const viewer of ['Debtor', 'SCD', 'Lender', 'CCB Authority', 'Stablecoin Authority', 'Lending Authority'])
      assert.equal(present(checkpoint, stage, [viewer]).receipt, undefined);
  }
});
test('the FIDC receives its token ID only after assignment', () => {
  assert.equal(present(checkpoint, 1, ['FIDC']).state.tokenId, null);
  assert.ok(
    !present(checkpoint, 1, ['FIDC']).state.nullifiers.includes('approved'),
  );
  assert.equal(present(checkpoint, 2, ['FIDC']).state.tokenId, 'unique-loan');
});
const everyViewer = ['Debtor', 'SCD', 'FIDC', 'Lender', 'CCB Authority', 'Stablecoin Authority', 'Lending Authority'];
test('the full selection can inspect confirmed timings and the actual fee', () => {
  assert.deepEqual(present(checkpoint, 9, everyViewer).receipt, {
    hash: 'real-hash',
    payer: 'public-fpc',
    block: 7,
    fee: '300',
    elapsed: 3000,
    proofMs: 1800,
  });
  const accepted = {
    ...checkpoint,
    receipt: { ...checkpoint.receipt, submitMs: 40, acceptMs: 2400, checkpointMs: 2900 },
  };
  const shown = present(accepted, 9, everyViewer).receipt;
  assert.deepEqual(
    [shown.submitMs, shown.acceptMs, shown.checkpointMs],
    [40, 2400, 2900],
  );
  assert.equal(present(accepted, 9, ['Debtor']).receipt, undefined);
  assert.equal(
    present(accepted, 9, ['CCB Authority', 'Stablecoin Authority']).receipt,
    undefined,
  );
});

test('circuit timings are restricted to the signer', () => {
  const proving = { circuits: [{ name: 'private_kernel_init', ms: 17 }] };
  const cp = { ...checkpoint, receipt: { ...checkpoint.receipt, proving } };
  assert.equal(present(cp, 1, ['SCD']).receipt.proving, undefined);
  assert.deepEqual(present(cp, 1, ['Debtor']).receipt.proving, proving);
  assert.equal(present(cp, 1, ['CCB Authority']).receipt.proving, undefined);
  assert.deepEqual(present(cp, 1, everyViewer).receipt.proving, proving);
  assert.deepEqual(present(cp, 4, ['FIDC']).receipt.proving, proving);
  assert.deepEqual(present(cp, 6, ['FIDC']).receipt.proving, proving);
  assert.deepEqual(present(cp, 8, ['Debtor']).receipt.proving, proving);
  assert.equal(present(cp, 9, ['Debtor', 'SCD', 'Lender']).receipt, undefined);
});
