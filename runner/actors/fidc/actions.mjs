import { get, node, save, send } from '../../context.mjs';
import {
  account,
  address,
  contract,
  lendingLock,
  pin,
  read,
  role,
} from '../wallet.mjs';
import {
  checkpoint,
  loanKey,
  timestamp,
  token,
  validateRun,
  witness,
} from '../loans.mjs';
export async function receiveAssignment(id, { debtor, maturity, salt }) {
  const p = await validateRun(id);
  const loan = {
    debtor,
    maturity,
    salt,
    money: String(address('money')),
    repayment_amount: String(p.face),
  };
  if (
    !get(loanKey(id)) &&
    (await read(
      'ccb',
      'balance_of_private',
      role.address,
      await token(loan),
    )) !== p.face
  )
    throw Error('No matching assigned CCB in holder PXE');
  pin(loanKey(id), loan);
}
async function debug(method, params = []) {
  const res = await fetch('http://127.0.0.1:18080', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'aztecDebug_' + method,
      params,
    }),
  });
  const reply = await res.json();
  if (reply.error || !res.ok)
    throw Error('Sandbox clock operation failed: ' + method);
}
export async function noTransaction() {
  return {};
}
// The sandbox drops blocks that are not proven in time. So the blocks until now must be final before the clock
// moves far ahead.
async function moveTheClockTo(time) {
  const target = await node.getBlockNumber();
  await debug('prove');
  for (let i = 0; (await node.getBlockNumber('finalized')) < target; i++) {
    if (i >= 128) throw Error('Blocks have not finalized before the clock moves');
    await debug('mineBlock');
  }
  await debug('warpL2TimeAtLeastTo', [time]);
  await debug('mineBlock');
}
async function openLoan(terms) {
  const loan = await read(
    'lending',
    'loan_of',
    role.address,
    terms.ccb,
    await token(terms.loan),
  );
  if (!loan.open) throw Error('No open loan for this CCB');
  return loan;
}
function pledgeTerms(id) {
  const loan = get(loanKey(id));
  if (!loan) throw Error('Assignment required');
  return { loan, ccb: address('ccb'), lender: account('lender') };
}
export async function pledge(id) {
  const p = await validateRun(id),
    terms = pledgeTerms(id),
    key = checkpoint(id, 4),
    nonce = id * 10 + 4;
  if (!get(key + '/remaining')) {
    const left = await read(
      'money',
      'allowance_left',
      terms.lender,
      role.address,
      await lendingLock(p),
    );
    if (left < (await read('lending', 'advance_for', p.face)))
      throw Error('Lending commitment is insufficient');
    save(key + '/remaining', String(left));
  }
  const remaining = get(key + '/remaining'),
    fee = p.loan_fee,
    pledgeHash = await read('lending', 'pledge_hash', terms.loan, terms.lender, fee);
  return send(key, role, [terms, fee, remaining, nonce], async (opts) => {
    const auth = await witness(
      contract('ccb').methods.hold(
        role.address,
        await token(terms.loan),
        terms.loan.repayment_amount,
        pledgeHash,
        terms.lender,
        nonce,
      ),
      'lending',
    );
    return contract('lending')
      .methods.pledge(terms, fee, remaining, nonce)
      .with({ authWitnesses: [auth] })
      .send(opts);
  });
}
export async function redeem(id) {
  await validateRun(id);
  const terms = pledgeTerms(id),
    key = checkpoint(id, 6),
    nonce = id * 10 + 6;
  if (!get(key + '/owed')) {
    const loan = await openLoan(terms);
    save(key + '/owed', String(loan.principal + loan.fee));
  }
  const redemption = BigInt(get(key + '/owed'));
  return send(key, role, [terms, nonce], async (opts) => {
    const auth = await witness(
      contract('money').methods.transfer_private_to_private(
        role.address,
        terms.lender,
        redemption,
        nonce,
      ),
      'lending',
    );
    return contract('lending')
      .methods.redeem(terms, nonce)
      .with({ authWitnesses: [auth] })
      .send(opts);
  });
}
export async function mature(id) {
  const loan = get(loanKey(id));
  if (!loan) throw Error('Assignment required');
  if ((await timestamp()) < loan.maturity) await moveTheClockTo(loan.maturity);
  const anchor = await role.wallet.syncedAnchor();
  if (anchor.timestamp < loan.maturity) throw Error('Mature anchor required');
  return anchor;
}
export async function claim(id) {
  const loan = get(loanKey(id));
  if (!loan) throw Error('Assignment required');
  const amount = loan.repayment_amount,
    nonce = id * 10 + 9,
    tokenId = await token(loan);
  return send(checkpoint(id, 9), role, [loan, nonce], async (opts) => {
    const auth = await witness(
      contract('ccb').methods.burn_private(
        role.address,
        tokenId,
        amount,
        nonce,
      ),
    );
    return contract('settlement')
      .methods.settle_maturity(
        { loan, ccb: address('ccb'), ccb_amount: amount },
        nonce,
      )
      .with({ authWitnesses: [auth] })
      .send(opts);
  });
}
