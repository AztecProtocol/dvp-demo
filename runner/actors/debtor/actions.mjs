import { Fr } from '@aztec-labs/aztec.js/fields';
import { poseidon2HashWithSeparator } from '@aztec-labs/foundation/crypto/poseidon';
import { get, job, save } from '../../context.mjs';
import {
  DOM_SEP__CCB_MINTED,
  DOM_SEP__DEPOSIT_CLAIMED,
  DOM_SEP__DEPOSIT_MARKER,
} from '../../separators.mjs';
import { account, address, call, peer, read, role } from '../wallet.mjs';
import {
  checkpoint,
  loanKey,
  marked,
  repaymentLock,
  timestamp,
  token,
  validateRun,
} from '../loans.mjs';
export async function approve(id) {
  const p = await validateRun(id);
  if (id > 1) {
    const prior = get(loanKey(id - 1));
    if (!prior) throw Error('Prior loan unavailable');
    const deposit = await poseidon2HashWithSeparator(
      [await repaymentLock(prior), p.face],
      DOM_SEP__DEPOSIT_MARKER,
    );
    if (
      !(await marked(
        'money',
        await poseidon2HashWithSeparator([deposit], DOM_SEP__DEPOSIT_CLAIMED),
      ))
    )
      throw Error('Finish prior loan first');
  }
  const key = checkpoint(id, 1);
  let loan = get(loanKey(id));
  if (
    !loan ||
    (!job(key) && loan.maturity < (await timestamp()) + 31536000 - 3600)
  ) {
    loan = {
      debtor: String(role.address),
      money: String(address('money')),
      repayment_amount: String(p.face),
      maturity: (await timestamp()) + 31536000,
      salt: Fr.random().toString(),
    };
    save(loanKey(id), loan);
  }
  const hash = await read(
    'settlement',
    'debtor_deal_hash',
    address('money'),
    p.principal,
    role.address,
  );
  const receipt = await call(
    key,
    'ccb',
    'approve_mint',
    loan.money,
    p.face,
    loan.maturity,
    loan.salt,
    account('scd'),
    address('settlement'),
    hash,
  );
  await peer('scd', 'approval', { id, hash: receipt.hash });
  return receipt;
}
export async function repay(id) {
  const loan = get(loanKey(id));
  if (!loan || (await timestamp()) < loan.maturity)
    throw Error('Mature loan required');
  if (
    !(await marked(
      'ccb',
      await poseidon2HashWithSeparator([await token(loan)], DOM_SEP__CCB_MINTED),
    ))
  )
    throw Error('Origination required');
  return call(
    checkpoint(id, 8),
    'money',
    'make_repayment',
    loan.repayment_amount,
    await repaymentLock(loan),
  );
}
