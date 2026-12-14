import { Fr } from '@aztec-labs/aztec.js/fields';
import { TxHash } from '@aztec-labs/aztec.js/tx';
import { CCBContract } from '../../.state/bindings/CCB.ts';
import { get, save, send } from '../../context.mjs';
import {
  account,
  address,
  allowanceLock,
  contract,
  peer,
  pin,
  read,
  role,
} from '../wallet.mjs';
import { checkpoint, loanKey, token, validateRun, witness } from '../loans.mjs';
export async function receiveApproval(id, hash) {
  await validateRun(id);
  const events = await role.wallet.getPrivateEvents(
    CCBContract.events.MintApproved,
    {
      contractAddress: address('ccb'),
      scopes: [role.address],
      txHash: TxHash.fromString(hash),
    },
  );
  const event = events[0]?.event;
  if (
    events.length !== 1 ||
    !event.debtor.equals(account('debtor')) ||
    !event.recipient.equals(role.address) ||
    !event.settlement.equals(address('settlement')) ||
    !event.money.equals(address('money'))
  )
    throw Error('Expected private mint approval');
  pin(loanKey(id), {
    debtor: String(event.debtor),
    money: String(event.money),
    repayment_amount: String(event.repayment_amount),
    maturity: Number(event.maturity),
    salt: new Fr(BigInt(event.salt)).toString(),
  });
}
export async function originate(id) {
  const p = await validateRun(id),
    loan = get(loanKey(id));
  if (!loan || BigInt(loan.repayment_amount) !== p.face)
    throw Error('Matching approval required');
  const key = checkpoint(id, 2),
    nonce = id * 10 + 2;
  const terms = {
    loan,
    ccb: address('ccb'),
    loan_amount: p.principal,
    fidc: account('fidc'),
    price: (p.face * 100n) / 109n,
  };
  if (!get(key + '/remaining')) {
    const left = await read(
      'money',
      'allowance_left',
      account('fidc'),
      role.address,
      await allowanceLock(p),
    );
    if (left < terms.price) throw Error('Forward allowance is insufficient');
    save(key + '/remaining', String(left));
  }
  const remaining = get(key + '/remaining'),
    tokenId = await token(loan);
  const receipt = await send(
    key,
    role,
    [terms, remaining, nonce],
    async (opts) => {
      const witnesses = await Promise.all([
        witness(
          contract('money').methods.transfer_private_to_private(
            role.address,
            loan.debtor,
            p.principal,
            nonce,
          ),
        ),
        witness(
          contract('ccb').methods.transfer_private_to_private(
            role.address,
            terms.fidc,
            tokenId,
            p.face,
            nonce,
          ),
        ),
      ]);
      return contract('settlement')
        .methods.settle_forward(terms, remaining, nonce)
        .with({ authWitnesses: witnesses })
        .send(opts);
    },
  );
  await sendClaimInputsToHolder(id, loan);
  return receipt;
}

async function sendClaimInputsToHolder(id, loan) {
  await peer('fidc', 'assignment', {
    id,
    debtor: loan.debtor,
    maturity: loan.maturity,
    salt: loan.salt,
  });
}
