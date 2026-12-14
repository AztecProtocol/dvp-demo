import { siloNullifier } from '@aztec-labs/stdlib/hash';
import { node } from '../context.mjs';
import { address, product, read, role } from './wallet.mjs';

export const timestamp = async () =>
  Number((await node.getBlockData('latest')).header.globalVariables.timestamp);
export const loanKey = (id) => 'loan/' + id;
export const checkpoint = (id, stage) => 'checkpoint/' + id + '/' + stage;
export const token = (loan) => read('ccb', 'token_id_of', loan);
export async function repaymentLock(loan) {
  const criteria = await read(
    'settlement',
    'repaid_ccb_hash',
    address('ccb'),
    loan,
  );
  return read('money', 'lock_for', address('settlement'), criteria);
}
export async function marked(asset, marker) {
  return !!(await node.getNullifierMembershipWitness(
    'latest',
    await siloNullifier(address(asset), marker),
  ));
}
export async function validateRun(id) {
  const p = await product();
  if (!Number.isSafeInteger(id) || id < 1 || BigInt(id) > p.runs)
    throw Error('Run outside funded batch');
  return p;
}
export async function witness(interaction, caller = 'settlement') {
  return role.wallet.createAuthWit(role.address, {
    caller: address(caller),
    call: await interaction.getFunctionCall(),
  });
}
