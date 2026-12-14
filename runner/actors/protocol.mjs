import { createHmac } from 'node:crypto';
export function pageKey(control) {
  return createHmac('sha256', control).update('actor-page').digest('base64url');
}
export const ports = {
  debtor: 18101,
  scd: 18102,
  fidc: 18103,
  'ccb-authority': 18104,
  'stablecoin-authority': 18105,
  lender: 18106,
  'lending-authority': 18107,
};
export const title = {
  debtor: 'Debtor',
  scd: 'SCD',
  fidc: 'FIDC',
  'ccb-authority': 'CCB Authority',
  'stablecoin-authority': 'Stablecoin Authority',
  lender: 'Lender',
  'lending-authority': 'Lending Authority',
};
export const actors = Object.keys(ports);
export const assetAuthorities = {
  ccb: 'ccb-authority',
  money: 'stablecoin-authority',
};
export const lendingAuthority = 'lending-authority';

export const counterpartyCapsuleDeliveries = [
  ['debtor', 'scd', 'money'],
  ['scd', 'fidc', 'money'],
  ['fidc', 'scd', 'ccb'],
  ['fidc', 'lender', 'money'],
  ['lender', 'fidc', 'ccb'],
  ['lender', 'fidc', 'money'],
];
export const remembersItsOwnRegistrationIds = ['scd', 'fidc', 'lender'];
export const signers = ['debtor', 'scd', 'fidc'];
export function needsCapsule(owner, recipient, asset) {
  return counterpartyCapsuleDeliveries.some(
    ([a, b, c]) => a === owner && b === recipient && c === asset,
  );
}
export const handshakeRecipients = {
  debtor: ['debtor', 'scd', 'ccb-authority', 'stablecoin-authority'],
  scd: ['scd', 'debtor', 'fidc', 'ccb-authority', 'stablecoin-authority'],
  fidc: ['ccb-authority', 'lender', 'lending-authority'],
};
export function knowsPeer(actor, other) {
  const pair = (a, b) => [actor, other].includes(a) && [actor, other].includes(b);
  return (
    actor !== other &&
    !pair('debtor', 'fidc') &&
    !pair('debtor', 'lender') &&
    !pair('scd', 'lender') &&
    !pair('debtor', lendingAuthority) &&
    !pair('scd', lendingAuthority)
  );
}
export async function post(actor, path, token, body = {}) {
  const res = await fetch('http://127.0.0.1:' + ports[actor] + '/' + path, {
    method: 'POST',
    redirect: 'error',
    headers: {
      authorization: 'Bearer ' + token,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(900_000),
  });
  if (!res.ok)
    throw Error(
      actor +
        ' failed ' +
        path +
        ' (HTTP ' +
        res.status +
        '). See its terminal log.',
    );
  return res.json();
}
