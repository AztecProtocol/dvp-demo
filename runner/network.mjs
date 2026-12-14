import { createServer } from 'node:http';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { setupLocalNetwork } from '@aztec-labs/aztec/testing';
import { getInitialTestAccountsData } from '@aztec-labs/accounts/testing';
import { EmbeddedWallet } from '@aztec-labs/wallets/embedded';
import { createFundedInitializerlessAccounts } from '@aztec-labs/wallets/testing';
import { TxStatus } from '@aztec-labs/stdlib/tx';
import { registerAztecNodeRpcHandlers } from '@aztec-labs/aztec-node';
import { createNamespacedSafeJsonRpcServer } from '@aztec-labs/foundation/json-rpc/server';
import { getSponsoredFPCAddress } from './node_modules/@aztec-labs/aztec/dest/local-network/sponsored_fpc.js';
import { publishStandardAuthRegistry } from './node_modules/@aztec-labs/aztec/dest/local-network/auth_registry.js';

const state = new URL('./.state/', import.meta.url);
await mkdir(state, { recursive: true });
const port = 18080;
let handle;
const server = createServer((req, res) => {
  if (handle) return handle(req, res);
  res.writeHead(503).end('Starting Aztec');
});
await new Promise((resolve, reject) =>
  server.once('error', reject).listen(port, '127.0.0.1', resolve),
);
const accounts = await getInitialTestAccountsData();
const network = await setupLocalNetwork({
  fundedAddresses: [
    ...accounts.map((a) => a.address),
    await getSponsoredFPCAddress(),
  ],
  config: {
    realProofs: true,
    bbWorkingDirectory: new URL('bb', state).pathname,
  },
});
async function close() {
  server.close();
  await network.stop();
}
try {
  const wallet = await EmbeddedWallet.create(network.node, {
    ephemeral: true,
    pxeConfig: { proverEnabled: true },
  });
  try {
    await createFundedInitializerlessAccounts(wallet, [accounts[0]]);
    await publishStandardAuthRegistry(wallet, accounts[0].address, {
      waitForStatus: TxStatus.CHECKPOINTED,
    });
  } finally {
    await wallet.stop();
  }
  const handlers = {};
  registerAztecNodeRpcHandlers(network.node, handlers, {}, { debug: true });
  const handler = createNamespacedSafeJsonRpcServer(handlers)
    .getApp()
    .callback();
  await writeFile(
    new URL('network.tmp', state),
    JSON.stringify({ l1RpcUrl: network.l1RpcUrl }),
    { mode: 0o600 },
  );
  await rename(new URL('network.tmp', state), new URL('network.json', state));
  handle = handler;
  console.log(
    'Aztec on port',
    port,
    'with sandbox-owned L1 at',
    network.l1RpcUrl,
  );
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => close().then(() => process.exit(0)));
} catch (error) {
  await close();
  throw error;
}
