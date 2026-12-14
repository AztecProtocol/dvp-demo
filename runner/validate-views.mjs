import { readFile } from 'node:fs/promises';
import { canSee } from '../app/src/domain/index.ts';
import { actors, post, title } from './actors/protocol.mjs';

const loan = Number(process.argv[2] ?? 1);
const keys = JSON.parse(
  await readFile(new URL('.state/actor-control.json', import.meta.url)),
);
const held = Object.fromEntries(
  await Promise.all(
    actors.map(async (who) => [
      who,
      await post(who, 'admin/holdings', keys[who], { id: loan }),
    ]),
  ),
);
const signer = { 1: 'debtor', 2: 'scd', 4: 'fidc', 6: 'fidc', 8: 'debtor', 9: 'fidc' };
const tx = Object.fromEntries(
  Object.entries(signer).map(([stage, who]) => [stage, held[who].signed[stage]]),
);
const missing = Object.keys(signer).filter((stage) => !tx[stage]);
if (missing.length)
  throw Error(
    'Loan ' + loan + ' has no confirmed step ' + missing.join(', ') + '. Run the loan to the end first.',
  );
const NOBODY = 0n;
const account = (who) => BigInt(held[who].address);
const party = { Debtor: 'debtor', SCD: 'scd', FIDC: 'fidc', Lender: 'lender' };

function evidenceOf(who) {
  const mine = held[who];
  const signed = (stage) => signer[stage] === who;
  const event = (asset, type, stage, matches = () => true) =>
    mine.events.some(
      (e) =>
        e.asset === asset &&
        e.type === type &&
        (stage === undefined || e.txHash === tx[stage]) &&
        matches(Object.fromEntries(Object.entries(e.values).map(([k, v]) => [k, BigInt(v)]))),
    );
  const note = (asset, kind, stage, owner) =>
    mine.notes.some(
      (n) =>
        n.asset === asset &&
        n.kind === kind &&
        (stage === undefined || n.txHash === tx[stage]) &&
        (owner === undefined || BigInt(n.owner) === account(owner)),
    );
  const spentNote = (asset, kind, stage) =>
    mine.notes.some(
      (n) => n.asset === asset && n.kind === kind && n.txHash === tx[stage] && !n.active,
    );
  const receivesEveryCcbTransfer = event('ccb', 'TransferSingle');
  const holdsThePledge = note('ccb', 'pledge', 4) || event('ccb', 'Pledged', 4);
  const knowsTheLoan =
    mine.holdsLoanTerms || event('ccb', 'MintApproved', 1) || event('ccb', 'Pledged', 4);
  const evidence = {
    f1: signed(1) || event('ccb', 'MintApproved', 1),
    f2: signed(2),
    f3: signed(2) || event('ccb', 'TransferSingle', 2, (v) => v.from === NOBODY),
    f4:
      signed(2) ||
      note('money', 'allowance', 2) ||
      event('money', 'Transfer', 2, (v) => v.from === account('fidc')),
    f5:
      signed(2) ||
      note('money', 'balance', 2, 'debtor') ||
      event('money', 'Transfer', 2, (v) => v.to === account('debtor')),
    f6:
      signed(2) ||
      note('ccb', 'balance', 2, 'fidc') ||
      event('ccb', 'TransferSingle', 2, (v) => v.to === account('fidc')),
    h1: signed(4),
    h2: signed(4) || holdsThePledge,
    h3:
      signed(4) ||
      note('money', 'allowance', 4) ||
      event('money', 'Transfer', 4, (v) => v.from === account('lender')),
    h4: signed(6),
    h5:
      signed(6) ||
      note('money', 'balance', 6, 'lender') ||
      event('money', 'Transfer', 6, (v) => v.to === account('lender')),
    h6: signed(6) || spentNote('ccb', 'pledge', 4) || event('ccb', 'PledgeReleased', 6),
    g7: signed(8) || event('money', 'Deposit', 8),
    g8: signed(9),
    g9: signed(9) || event('ccb', 'TransferSingle', 9, (v) => v.to === NOBODY),
    g10:
      signed(9) ||
      event('money', 'DepositReleased', 9) ||
      note('money', 'balance', 9, 'fidc'),
    'ccbState:tokenId': knowsTheLoan,
    'ccbState:nullifiers': knowsTheLoan,
    'ccbState:pledged': signed(4) || holdsThePledge,
    'lendingState:loan': signed(4) || note('lending', 'loan', 4),
    'stablecoinState:heldForBearer':
      signed(8) || signed(9) || event('money', 'Deposit', 8) || event('money', 'DepositReleased', 9),
    'stablecoinState:nullifiers': signed(9) || event('money', 'DepositReleased', 9),
  };
  for (const [name, owner] of Object.entries(party)) {
    evidence['ccbState:holder:' + name] = who === owner || receivesEveryCcbTransfer;
    evidence['stablecoinState:row:' + name] =
      who === owner || note('money', 'balance', undefined, owner);
  }
  return evidence;
}

const SHOWN_AND_HELD = 'yes';
const HIDDEN_AND_NOT_HELD = ' . ';
const SHOWN_BUT_NOT_HELD = 'LEAK';
const HIDDEN_BUT_HELD = 'hid';
const evidence = Object.fromEntries(actors.map((who) => [who, evidenceOf(who)]));
const items = Object.keys(evidence.debtor);
const leaks = [];
const overHidden = [];
const width = Math.max(...items.map((item) => item.length));
console.log(
  'Loan ' + loan + '. Each cell compares the page rule for one viewer with what that actor PXE holds.',
);
console.log(
  SHOWN_AND_HELD + ' shown and held, ' + HIDDEN_AND_NOT_HELD.trim() + ' hidden and not held, ' +
    HIDDEN_BUT_HELD + ' hidden although held, ' + SHOWN_BUT_NOT_HELD + ' shown although not held.\n',
);
console.log(''.padEnd(width) + actors.map((who) => ('  ' + title[who]).padEnd(22)).join(''));
for (const item of items) {
  let row = item.padEnd(width);
  for (const who of actors) {
    const shown = canSee([title[who]], item);
    const holds = evidence[who][item];
    const cell =
      shown && holds ? SHOWN_AND_HELD
      : !shown && !holds ? HIDDEN_AND_NOT_HELD
      : shown ? SHOWN_BUT_NOT_HELD
      : HIDDEN_BUT_HELD;
    if (cell === SHOWN_BUT_NOT_HELD) leaks.push(title[who] + ' ' + item);
    if (cell === HIDDEN_BUT_HELD) overHidden.push(title[who] + ' ' + item);
    row += ('  ' + cell).padEnd(22);
  }
  console.log(row);
}
console.log('\nShown although the PXE does not hold it: ' + (leaks.join(', ') || 'none'));
console.log('Hidden although the PXE holds it: ' + (overHidden.join(', ') || 'none'));
process.exit(leaks.length ? 1 : 0);
