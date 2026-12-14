import { readFile } from 'node:fs/promises';
import { EventSelector } from '@aztec-labs/aztec.js/abi';
import { decodeFunctionSignature } from '@aztec-labs/stdlib/abi';
import { NoteStatus } from '@aztec-labs/stdlib/note';
import { actor, get, job } from '../context.mjs';
import { loanKey } from './loans.mjs';
import { address, role } from './wallet.mjs';

const artifactFiles = {
  money: 'stablecoin-Stablecoin',
  ccb: 'ccb-CCB',
  lending: 'lending-Lending',
};
const contractNames = { money: 'Stablecoin', ccb: 'CCB', lending: 'Lending' };
const REGISTRATION_NOTES_SLOT = 1788433134n;
const noteKinds = {
  private_balances: 'balance',
  freeze_status: 'freeze',
  frozen_accounts: 'freezeReceipt',
  pending_notes: 'pending',
  allowances: 'allowance',
  pledges: 'pledge',
  loans: 'loan',
  registrations: 'registration',
};
const slots = {};
const eventDefs = {};
for (const [asset, file] of Object.entries(artifactFiles)) {
  const raw = JSON.parse(
    await readFile(
      new URL('../.state/artifacts/' + file + '.json', import.meta.url),
      'utf8',
    ),
  );
  slots[asset] = { registrations: REGISTRATION_NOTES_SLOT };
  // An artifact also lists the storage of each contract that it calls, so the layout is found by name.
  const field = (layout, name) =>
    layout.value.fields.find((f) => f.name === name).value;
  const layout = field(
    raw.outputs.globals.storage.find(
      (s) => field(s, 'contract_name').value === contractNames[asset],
    ),
    'fields',
  ).fields;
  for (const variable of layout)
    slots[asset][variable.name] = BigInt(
      '0x' + variable.value.fields[0].value.value,
    );
  eventDefs[asset] = {};
  for (const abiType of raw.outputs.structs.events ?? []) {
    const name = abiType.path.split('::').at(-1);
    eventDefs[asset][name] = {
      abiType,
      eventSelector: await EventSelector.fromSignature(
        decodeFunctionSignature(name, abiType.fields),
      ),
      fieldNames: abiType.fields.map((field) => field.name),
    };
  }
}
const kindOf = (asset, slot) => {
  const name = Object.keys(slots[asset]).find(
    (n) => slots[asset][n] === BigInt(slot),
  );
  return noteKinds[name] ?? 'slot ' + slot;
};
const plain = (value) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? typeof value.toBigInt === 'function'
      ? value.toBigInt().toString()
      : String(value)
    : String(value);

async function notes(asset) {
  const filter = { contractAddress: address(asset), scopes: [role.address] };
  const debug = role.wallet.pxe.debug;
  const active = await debug.getNotes({ ...filter, status: NoteStatus.ACTIVE });
  const all = await debug.getNotes({
    ...filter,
    status: NoteStatus.ACTIVE_OR_NULLIFIED,
  });
  const id = (note) => String(note.noteHash) + String(note.noteNonce);
  const live = new Set(active.map(id));
  return all.map((note) => ({
    asset,
    kind: kindOf(asset, String(note.storageSlot)),
    owner: String(note.owner),
    fields: note.note.items.map((item) => item.toBigInt().toString()),
    active: live.has(id(note)),
    txHash: String(note.txHash),
  }));
}
async function events(asset) {
  const found = [];
  for (const [type, def] of Object.entries(eventDefs[asset])) {
    const list = await role.wallet.getPrivateEvents(def, {
      contractAddress: address(asset),
      scopes: [role.address],
    });
    for (const { event, metadata } of list) {
      const values = {};
      for (const field of def.fieldNames) values[field] = plain(event[field]);
      found.push({ asset, type, values, txHash: String(metadata.txHash) });
    }
  }
  return found;
}
export async function holdings(id) {
  await role.wallet.pxe.sync();
  const signed = {};
  for (const stage of [1, 2, 4, 6, 8, 9]) {
    const hash = job('checkpoint/' + id + '/' + stage)?.hash;
    if (hash) signed[stage] = hash;
  }
  const held = {
    actor,
    address: String(role.address),
    signed,
    holdsLoanTerms: Boolean(get(loanKey(id))),
    notes: [],
    events: [],
  };
  for (const asset of Object.keys(artifactFiles)) {
    held.notes.push(...(await notes(asset)));
    held.events.push(...(await events(asset)));
  }
  return held;
}
