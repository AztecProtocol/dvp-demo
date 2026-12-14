import { createProofObserver } from './proof-observer.mjs';
import { PreparationWallet, withCheckpointWallet } from './preparation.mjs';
import { createPublicClient, http } from 'viem';
import { actors } from './actors/protocol.mjs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { createAztecNodeClient, waitForTx } from '@aztec-labs/aztec.js/node';
import { generateSchnorrAccounts } from '@aztec-labs/accounts/testing';
import { loadContractArtifact } from '@aztec-labs/aztec.js/abi';
import { SponsoredFeePaymentMethod } from '@aztec-labs/aztec.js/fee';
import { Tx, TxHash } from '@aztec-labs/aztec.js/tx';
import { SortedTxStatuses, TxStatus } from '@aztec-labs/stdlib/tx';
import { Fr, Fq } from '@aztec-labs/aztec.js/fields';
import { registerDeployedSponsoredFPCInWalletAndGetAddress } from './node_modules/@aztec-labs/aztec/dest/local-network/sponsored_fpc.js';

export const json = (value) =>
  JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
export const node = createAztecNodeClient('http://127.0.0.1:18080');
const info = await node.getNodeInfo();
if (info.nodeVersion !== '6.0.0' || info.l1ChainId !== 31337)
  throw Error('Expected local Aztec 6.0.0 and Anvil chain ID 31337');
if (!info.realProofs) throw Error('Live mode requires real client proofs');
export const actor = process.env.DVP_ACTOR;
if (!actors.includes(actor)) throw Error('Unknown actor');
export const { l1RpcUrl } = JSON.parse(await readFile(new URL('./.state/network.json', import.meta.url), 'utf8'));
async function networkIdentity() {
  const rollup = String(info.l1ContractAddresses.rollupAddress);
  const l1 = createPublicClient({ transport: http(l1RpcUrl) });
  const genesis = await l1.getBlock({ blockNumber: 0n });
  return rollup + '/' + genesis.hash;
}
export const deployment = await networkIdentity();
const directory = fileURLToPath(
  new URL('./.state/' + deployment + '/actors/' + actor + '/', import.meta.url),
);
await mkdir(directory, { recursive: true, mode: 0o700 });
const lockAgainstOtherProcessesOnTheseWallets = new DatabaseSync(
  directory + 'owner.sqlite',
);
lockAgainstOtherProcessesOnTheseWallets.exec('BEGIN EXCLUSIVE');
const db = new DatabaseSync(directory + 'runs.sqlite');
db.exec(
  'PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS settings (id TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS jobs (id TEXT PRIMARY KEY, digest TEXT, tx BLOB, hash TEXT, elapsed INTEGER, receipt TEXT)',
);
export async function verifyHistory() {
  for (const row of db
    .prepare('SELECT hash,receipt FROM jobs WHERE receipt IS NOT NULL')
    .all()) {
    const canonical = await node.getTxReceipt(TxHash.fromString(row.hash));
    if (
      !canonical.hasExecutionSucceeded() ||
      String(canonical.blockHash) !== JSON.parse(row.receipt).blockHash
    )
      throw Error('Lost canonical receipt ' + row.hash);
  }
}
export const get = (key) =>
  JSON.parse(
    db.prepare('SELECT value FROM settings WHERE id=?').get(key)?.value ??
      'null',
  );
export const screens = () =>
  db.prepare("SELECT value FROM settings WHERE id GLOB 'screen/*'").all()
    .map(row => JSON.parse(row.value));
export const save = (key, v) =>
  db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(key, json(v));
export const job = (id) =>
  db.prepare('SELECT digest,hash,elapsed,receipt FROM jobs WHERE id=?').get(id);
const active = new AsyncLocalStorage();
export const stages = new Map();
class DvpWallet extends PreparationWallet {
  async syncedAnchor() {
    await this.pxe.sync();
    const header = await this.pxe.getSyncedBlockHeader();
    return {
      block: header.getBlockNumber(),
      hash: String(await header.hash()),
      timestamp: Number(header.globalVariables.timestamp),
    };
  }
  constructor(pxe, ...rest) {
    const owner = {};
    const observed = new Proxy(pxe, {
      get(target, key) {
        if (key === 'proveTx')
          return async (...args) => {
            const wallet = owner.wallet;
            const current = active.getStore();
            if (!current) return target.proveTx(...args);
            console.log('[' + actor + '] Proving ' + current.id);
            stages.set(current.id, 'Proving');
            const start = performance.now();
            const prove = () => target.proveTx(...args);
            const result = wallet.observer && current.id.startsWith('checkpoint/')
              ? await wallet.observer.observe(prove, (status, details) => {
                  stages.set(current.id, status);
                  const preparation = wallet.lastProof?.id === current.id
                    ? wallet.lastProof.details.preparation : undefined;
                  wallet.lastProof = { id: current.id, details: { ...details, preparation } };
                })
              : await prove();
            if (wallet.lastProof?.id === current.id)
              save('circuits/' + current.id, wallet.lastProof.details);
            save('proof/' + current.id, Math.round(performance.now() - start));
            stages.set(current.id, 'Verifying');
            return result;
          };
        const value = target[key];
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    super(observed, ...rest);
    owner.wallet = this;
  }
}
const reached = (status, level) =>
  SortedTxStatuses.indexOf(status) >= SortedTxStatuses.indexOf(level);
const statusOrDroppedOnNodeFailure = (hash) =>
  node.getTxReceipt(hash).then(
    (receipt) => receipt.status,
    () => TxStatus.DROPPED,
  );
async function watchInclusion(hash, attempt) {
  const since = () => Math.round(performance.now() - attempt.submitted);
  while (!attempt.settled && attempt.network.checkpointMs == null) {
    const status = await statusOrDroppedOnNodeFailure(hash);
    if (attempt.settled) return;
    if (reached(status, TxStatus.PROPOSED) && attempt.network.acceptMs == null) {
      attempt.network.acceptMs = since();
      stages.set(attempt.id, 'Accepted');
    }
    if (reached(status, TxStatus.CHECKPOINTED)) {
      attempt.network.checkpointMs = since();
      stages.set(attempt.id, 'Checkpointed');
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}
const wrappedNode = new Proxy(node, {
  get(target, key) {
    if (key !== 'sendTx') return target[key];
    return async (tx) => {
      const current = active.getStore();
      if (!current) throw Error('Unjournaled transaction');
      if (!tx.data.feePayer.equals(current.payer))
        throw Error('Unexpected public fee payer');
      const verification = await node.isValidTx(tx);
      if (verification.result !== 'valid') throw Error(json(verification));
      db.prepare('UPDATE jobs SET tx=?,hash=?,elapsed=? WHERE id=?').run(
        tx.toBuffer(),
        tx.getTxHash().toString(),
        Math.round(performance.now() - current.start),
        current.id,
      );
      stages.set(current.id, 'Submitting');
      const sending = performance.now();
      await node.sendTx(tx);
      current.submitted = performance.now();
      current.network = { submitMs: Math.round(current.submitted - sending) };
      stages.set(current.id, 'Submitted');
      current.watch = watchInclusion(tx.getTxHash(), current);
    };
  },
});
export const artifacts = {};
for (const [name, file] of Object.entries({
  ccb: 'ccb-CCB',
  money: 'stablecoin-Stablecoin',
  settlement: 'settlement-Settlement',
  lending: 'lending-Lending',
  product: 'demo_product-DemoProduct',
})) {
  const location = new URL(
    './.state/artifacts/' + file + '.json',
    import.meta.url,
  );
  artifacts[name] = loadContractArtifact(JSON.parse(await readFile(location)));
}
let account = get('adminAccounts')?.[0];
if (!account) {
  const [generated] = await generateSchnorrAccounts(1);
  account = [generated.secret, generated.salt, generated.signingKey].map(String);
  save('adminAccounts', [account]);
}
const observer = createProofObserver(actor);
const wallet = await DvpWallet.create(wrappedNode, {
  pxeOptions: { loggers: { prover: observer.logger } },
  pxeConfig: { dataDirectory: directory + actor, proverEnabled: true },
});
wallet.observer = observer;
wallet.setMinFeePadding(30);
const manager = await wallet.createSchnorrInitializerlessAccount(
  Fr.fromString(account[0]),
  Fr.fromString(account[1]),
  Fq.fromString(account[2]),
  actor,
);
const sponsor = await registerDeployedSponsoredFPCInWalletAndGetAddress(wallet);
await wallet.registerContract(manager.getInstance());
await wallet.registerSender(manager.address, actor);
export const roles = {
  [actor]: {
    wallet,
    address: manager.address,
    manager,
    payer: sponsor,
    paymentMethod: new SponsoredFeePaymentMethod(sponsor),
  },
};
export async function mineBlock() {
  const r = await fetch('http://127.0.0.1:18080', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      id: 1,
      jsonrpc: '2.0',
      method: 'aztecDebug_mineBlock',
      params: [],
    }),
  });
  const reply = await r.json();
  if (reply.error) throw Error(reply.error.message);
}
const running = new Map();
export function send(id, role, inputs, execute) {
  const step = /^checkpoint\/\d+\/([124689])$/.exec(id);
  if (step) {
    if (!role.wrapper) throw Error('Private fee credit is not ready');
    role = {
      ...role,
      payer: role.wrapper.payer,
      paymentMethod: role.wrapper.paymentMethod,
      scopes: [role.wrapper.payer],
    };
  }
  const digest = createHash('sha256')
    .update(json([role.address, role.payer, inputs]))
    .digest('hex');
  const existing = job(id);
  if (existing && existing.digest !== digest)
    throw Error('Input mismatch for ' + id);
  if (running.has(id)) return running.get(id);
  const work = async () => {
    if (existing?.receipt) {
      const cached = JSON.parse(existing.receipt);
      const canonical = await node.getTxReceipt(TxHash.fromString(cached.hash));
      if (
        !canonical.isMined() ||
        String(canonical.blockHash) !== cached.blockHash
      )
        throw Error('Cached block is no longer canonical');
      console.log('[' + actor + '] Reusing confirmed receipt for ' + id);
      return cached;
    }
    db.prepare('INSERT OR IGNORE INTO jobs(id,digest) VALUES(?,?)').run(
      id,
      digest,
    );
    if (existing?.hash) {
      const hash = TxHash.fromString(existing.hash);
      const status = await node.getTxReceipt(hash);
      if (!status.isMined() && status.status === 'dropped') {
        const bytes = db.prepare('SELECT tx FROM jobs WHERE id=?').get(id).tx;
        await node.sendTx(Tx.fromBuffer(Buffer.from(bytes)));
      }
      console.log(
        '[' + actor + '] Resuming ' + id + ' with its recorded transaction',
      );
      stages.set(id, 'Submitted');
      await waitForTx(node, hash);
    } else {
      const opts = {
        from: role.address,
        fee: { paymentMethod: role.paymentMethod },
        additionalScopes: role.scopes ?? [],
        wait: { timeout: 600, interval: 0.5 },
      };
      await mineBlock();
      const attempt = {
        id,
        payer: role.payer,
        start: performance.now(),
      };
      try {
        await active.run(attempt, () =>
          step ? withCheckpointWallet(() => execute(opts)) : execute(opts),
        );
      } finally {
        attempt.settled = true;
      }
      if (attempt.network) {
        const waited = Math.round(performance.now() - attempt.submitted);
        attempt.network.checkpointMs ??= waited;
        attempt.network.acceptMs ??= attempt.network.checkpointMs;
        save('network/' + id, attempt.network);
      }
    }
    const { hash, elapsed } = job(id);
    const receipt = await node.getTxReceipt(TxHash.fromString(hash));
    if (!receipt.isMined() || receipt.executionResult !== 'success')
      throw Error('Transaction failed: ' + json(receipt));
    const tx = Tx.fromBuffer(
      Buffer.from(db.prepare('SELECT tx FROM jobs WHERE id=?').get(id).tx),
    );
    const gas = tx.data.constants.txContext.gasSettings;
    stages.set(id, 'Syncing wallets');
    const summary = {
      hash,
      proofMs: get('proof/' + id),
      ...(get('network/' + id) ?? {}),
      proving: get('circuits/' + id) ?? undefined,
      cap: gas.getFeeLimit().toBigInt().toString(),
      gasSettings: gas.toBuffer().toString('hex'),
      block: Number(receipt.blockNumber),
      blockHash: String(receipt.blockHash),
      fee: String(receipt.transactionFee),
      payer: String(role.payer),
      elapsed,
    };
    db.prepare('UPDATE jobs SET receipt=? WHERE id=?').run(json(summary), id);
    console.log(
      '[' + actor + '] Confirmed ' + id + ' in block ' + summary.block,
      hash,
    );
    return summary;
  };
  const promise = work().finally(() => running.delete(id));
  running.set(id, promise);
  return promise;
}
