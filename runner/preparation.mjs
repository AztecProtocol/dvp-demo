import { AsyncLocalStorage } from 'node:async_hooks';
import { EmbeddedWallet } from '@aztec-labs/wallets/embedded';

const checkpoints = new AsyncLocalStorage();

function begin(trace, key) {
  const entry = { key, state: 'running' };
  const start = performance.now();
  trace.entries.push(entry);
  trace.publish();
  return (state) => {
    if (entry.state !== 'running') return;
    entry.state = state;
    entry.ms = Math.round(performance.now() - start);
    trace.publish();
  };
}

export function withPreparation(update, work) {
  const entries = [];
  const trace = { entries, publish: () => update(entries.map(e => ({ ...e }))) };
  return checkpoints.run(trace, async () => {
    trace.finishInputs = begin(trace, 'inputs');
    try {
      return await work();
    } catch (error) {
      trace.finishInputs('failed');
      throw error;
    }
  });
}

export function withCheckpointWallet(work) {
  const trace = checkpoints.getStore();
  return trace ? checkpoints.run({ ...trace, wallet: true }, work) : work();
}

async function measurePreparation(key, work) {
  const trace = checkpoints.getStore();
  if (!trace?.wallet) return work();
  const finish = begin(trace, key);
  try {
    const result = await work();
    finish('done');
    return result;
  } catch (error) {
    finish('failed');
    throw error;
  }
}

export class PreparationWallet extends EmbeddedWallet {
  constructor(pxe, ...rest) {
    const observed = new Proxy(pxe, {
      get(target, key) {
        if (key === 'sync')
          return (...args) => measurePreparation('sync', () => target.sync(...args));
        const value = target[key];
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    super(observed, ...rest);
  }
  sendTx(...args) {
    const trace = checkpoints.getStore();
    if (trace?.wallet) trace.finishInputs('done');
    return super.sendTx(...args);
  }
  completeFeeOptions(config) {
    const key = config.forEstimation ? 'estimateFees' : 'finalFees';
    return measurePreparation(key, () => super.completeFeeOptions(config));
  }
  simulateViaEntrypoint(...args) {
    return measurePreparation('simulate', () => super.simulateViaEntrypoint(...args));
  }
  createAuthWit(...args) {
    return measurePreparation('auth', () => super.createAuthWit(...args));
  }
  createTxExecutionRequestFromPayloadAndFee(...args) {
    return measurePreparation('request', () => super.createTxExecutionRequestFromPayloadAndFee(...args));
  }
}
