import { AztecAddress } from '@aztec-labs/aztec.js/addresses';
import { BatchCall, Contract } from '@aztec-labs/aztec.js/contracts';
import { APP_MAX_CALLS } from '@aztec-labs/entrypoints/encoding';
import { Fr } from '@aztec-labs/aztec.js/fields';
import {
  SerializableContractInstance,
  computeContractAddressFromInstance,
} from '@aztec-labs/stdlib/contract';
import { poseidon2HashWithSeparator } from '@aztec-labs/foundation/crypto/poseidon';
import { siloNullifier } from '@aztec-labs/stdlib/hash';
import { HandshakeRegistryContract } from '@aztec-labs/noir-contracts.js/HandshakeRegistry';
import { STANDARD_HANDSHAKE_REGISTRY_ADDRESS } from '@aztec-labs/standard-contracts/handshake-registry/constants';
import {
  actor,
  artifacts,
  deployment,
  get,
  job,
  node,
  roles,
  save,
  send,
} from '../context.mjs';
import {
  actors,
  assetAuthorities,
  counterpartyCapsuleDeliveries,
  handshakeRecipients,
  knowsPeer,
  lendingAuthority,
  needsCapsule,
  post,
  remembersItsOwnRegistrationIds,
} from './protocol.mjs';

export const role = roles[actor];
const credentials = JSON.parse(process.env.DVP_CREDENTIALS);
export const peer = (to, action, data) =>
  post(to, 'peer/' + actor + '/' + action, credentials.out[to], {
    deployment,
    ...data,
  });
export function pin(key, value) {
  const previous = get(key);
  if (previous !== null && JSON.stringify(previous) !== JSON.stringify(value))
    throw Error('Conflicting ' + key);
  save(key, value);
}
export function account(who) {
  return who === actor
    ? role.address
    : AztecAddress.fromStringUnsafe(get('account/' + who));
}
export const address = (asset) =>
  AztecAddress.fromStringUnsafe(get('contract/' + asset));
export const contract = (asset) =>
  Contract.at(address(asset), artifacts[asset], role.wallet);
export const read = async (asset, method, ...args) =>
  (
    await contract(asset)
      .methods[method](...args)
      .simulate({ from: role.address })
  ).result;
export const call = (id, asset, method, ...args) =>
  send(id, role, [address(asset), method, args], (opts) =>
    contract(asset)
      .methods[method](...args)
      .send(opts),
  );
const FEE_PAYMENT_CALLS = 1;
const CALLS_PER_TRANSACTION = APP_MAX_CALLS - FEE_PAYMENT_CALLS;
async function sendBatchesOneAfterTheOther(id, calls) {
  const single = calls.length <= CALLS_PER_TRANSACTION;
  for (let i = 0; i < calls.length; i += CALLS_PER_TRANSACTION) {
    const group = calls.slice(i, i + CALLS_PER_TRANSACTION);
    await send(
      single ? id : id + '/' + (i / CALLS_PER_TRANSACTION + 1),
      role,
      group.map(([asset, method, args]) => [address(asset), method, args]),
      (opts) =>
        new BatchCall(
          role.wallet,
          group.map(([asset, method, args]) =>
            contract(asset).methods[method](...args),
          ),
        ).send(opts),
    );
  }
}
export async function establishHandshakes() {
  const recipients = handshakeRecipients[actor];
  if (!recipients) throw Error('Business actor required');
  const registry = HandshakeRegistryContract.at(
    STANDARD_HANDSHAKE_REGISTRY_ADDRESS,
    role.wallet,
  );
  for (let i = 0; i < recipients.length; i += CALLS_PER_TRANSACTION) {
    const group = recipients.slice(i, i + CALLS_PER_TRANSACTION);
    await send(
      'handshakes/' + (i / CALLS_PER_TRANSACTION + 1),
      role,
      [String(STANDARD_HANDSHAKE_REGISTRY_ADDRESS), group],
      (opts) =>
        new BatchCall(
          role.wallet,
          group.map((who) =>
            registry.methods.non_interactive_handshake(
              role.address,
              account(who),
            ),
          ),
        ).send(opts),
    );
  }
}
export function identity(other) {
  if (!knowsPeer(actor, other)) throw Error('Unknown counterparty');
  return {
    instance: new SerializableContractInstance(role.manager.getInstance())
      .toBuffer()
      .toString('hex'),
  };
}
export async function discover() {
  for (const who of actors.filter((who) => knowsPeer(actor, who))) {
    const { instance } = await peer(who, 'identity', {});
    const decoded = SerializableContractInstance.fromBuffer(
      Buffer.from(instance, 'hex'),
    );
    const addr = await computeContractAddressFromInstance(decoded);
    pin('account/' + who, String(addr));
    await role.wallet.registerContract(decoded.withAddress(addr));
    await role.wallet.registerSender(addr, who);
  }
}
export async function deployContracts(product) {
  if (actor !== assetAuthorities.money) throw Error('Deployment authority required');
  const tag = { value: 0x434342n };
  const args = {
    product: [product],
    ccb: [tag, tag, account(assetAuthorities.ccb)],
    money: [
      'BRLx'.padEnd(31),
      'BRLx'.padEnd(31),
      2,
      role.address,
      role.address,
    ],
    settlement: [],
    lending: [account(lendingAuthority)],
  };
  // A transaction can publish one contract class, so each contract has its own transaction.
  const deployOne = async ([name, inputs]) => {
    const builder = Contract.deploy(
      role.wallet,
      artifacts[name],
      inputs,
      undefined,
      { salt: Fr.ONE, universalDeploy: true },
    );
    const instance = await builder.getInstance();
    const step = 'deploy/' + name;
    const previous = get('contract/' + name);
    if (previous && previous !== String(instance.address))
      throw Error('Deployment inputs changed for ' + name);
    const published = await node.getContract(instance.address);
    if (
      published &&
      !published.currentContractClassId.equals(instance.currentContractClassId)
    )
      throw Error('Contract class changed for ' + name);
    if (job(step) || !published)
      await send(step, role, [instance.address], (opts) => builder.send(opts));
    return [name, String(instance.address)];
  };
  return Object.fromEntries(
    await Promise.all(Object.entries(args).map(deployOne)),
  );
}
export async function attach(manifest) {
  for (const name of Object.keys(artifacts)) {
    const addr = AztecAddress.fromStringUnsafe(manifest[name]);
    const instance = await node.getContract(addr);
    if (!instance) throw Error('Missing deployed ' + name);
    await role.wallet.registerContract(instance, artifacts[name]);
    pin('contract/' + name, String(addr));
  }
}
async function ownId(asset) {
  return new Fr(
    BigInt(await read(asset, 'get_registration_id', role.address)),
  ).toString();
}
const REGISTERED = 4010425549;
const REQUESTED = 2882167632;
async function hasRegistrationMarker(asset, owner, id, separator) {
  const marker = await poseidon2HashWithSeparator(
    [owner.toField(), Fr.fromString(id)],
    separator,
  );
  return !!(await node.getNullifierMembershipWitness(
    'latest',
    await siloNullifier(address(asset), marker),
  ));
}
export async function requestRegistration() {
  const ids = {};
  const missing = [];
  for (const asset of Object.keys(assetAuthorities)) {
    const id = (ids[asset] = await ownId(asset));
    if (
      !(await hasRegistrationMarker(asset, role.address, id, REGISTERED)) &&
      !(await hasRegistrationMarker(asset, role.address, id, REQUESTED))
    )
      missing.push(asset);
  }
  const key = 'request/all';
  const assets = get(key + '/assets') ?? missing;
  if (assets.length) {
    save(key + '/assets', assets);
    await sendBatchesOneAfterTheOther(
      key,
      assets.map((asset) => [asset, 'request_registration', []]),
    );
  }
  return { ids };
}
export async function admitAll(asset, registrants) {
  if (assetAuthorities[asset] !== actor) throw Error('Wrong asset authority');
  const key = 'register/' + asset + '/all';
  let pending = get(key + '/registrants');
  if (!pending) {
    pending = [];
    for (const { owner, id } of registrants) {
      if (!actors.includes(owner)) throw Error('Unknown registrant');
      if (!(await hasRegistrationMarker(asset, account(owner), id, REGISTERED)))
        pending.push({ owner, id });
    }
    if (pending.length) save(key + '/registrants', pending);
  }
  if (pending.length)
    await sendBatchesOneAfterTheOther(
      key,
      pending.map(({ owner, id }) => [asset, 'register', [account(owner), id]]),
    );
}
export async function verifyRegistration() {
  for (const asset of Object.keys(assetAuthorities))
    if (await read(asset, 'is_frozen', role.address))
      throw Error('Registration incomplete');
}
export async function receiveCapsule(owner, asset, id) {
  if (
    !(
      owner === actor &&
      remembersItsOwnRegistrationIds.includes(actor) &&
      asset in assetAuthorities
    ) &&
    !needsCapsule(owner, actor, asset)
  )
    throw Error('Unexpected registration handoff');
  const addr = account(owner);
  if (!(await hasRegistrationMarker(asset, addr, id, REGISTERED)))
    throw Error('Registration marker missing');
  await read(asset, 'remember_registration_id', addr, id);
}
export async function prepare() {
  if (remembersItsOwnRegistrationIds.includes(actor)) {
    for (const asset of Object.keys(assetAuthorities))
      await receiveCapsule(actor, asset, await ownId(asset));
  }
  for (const [owner, to, asset] of counterpartyCapsuleDeliveries) {
    if (owner === actor)
      await peer(to, 'capsule', { asset, id: await ownId(asset) });
  }
}
export const product = () => read('product', 'get_product');
export async function allowanceLock(p) {
  const criteria = await read(
    'settlement',
    'forward_criteria',
    address('ccb'),
    address('money'),
    p.principal,
    p.face,
  );
  return read('money', 'lock_for', address('settlement'), criteria);
}
export async function lendingLock(p) {
  const criteria = await read(
    'lending',
    'lending_criteria',
    address('ccb'),
    address('money'),
    p.face,
    p.loan_fee,
  );
  return read('money', 'lock_for', address('lending'), criteria);
}
export async function fund() {
  const p = await product();
  if (actor === assetAuthorities.money) {
    await sendBatchesOneAfterTheOther(
      'fund/all',
      [
        ['debtor', p.debtor_funding],
        ['scd', p.scd_funding],
        ['fidc', p.commitment + p.fidc_funding],
        ['lender', p.lender_commitment],
      ].map(([who, value]) => ['money', 'mint_to_private', [account(who), value]]),
    );
  } else if (actor === 'fidc') {
    await call(
      'commit',
      'money',
      'set_allowance',
      account('scd'),
      p.commitment,
      await allowanceLock(p),
    );
  } else if (actor === 'lender') {
    await call(
      'commit',
      'money',
      'set_allowance',
      account('fidc'),
      p.lender_commitment,
      await lendingLock(p),
    );
  } else throw Error('Unknown funding role');
}
