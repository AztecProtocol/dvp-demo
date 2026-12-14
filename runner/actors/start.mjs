import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { open, writeFile, rename } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { reportStep } from './progress.mjs';
import { actors, pageKey, ports, signers, title } from './protocol.mjs';

const proverThreads = String(Math.min(16, availableParallelism()));
const children = [];
let stopping = false;
function stop(code) {
  if (stopping) return;
  stopping = true;
  function signalChildren(signal) {
    for (const child of children) {
      if (!child.pid || child.exitCode !== null || child.signalCode !== null) continue;
      try {
        process.kill(-child.pid, signal);
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
  }
  signalChildren('SIGTERM');
  setTimeout(() => signalChildren('SIGKILL'), 30000).unref();
  process.exitCode = code;
}
process.on('SIGTERM', () => stop(0));
process.on('SIGINT', () => stop(0));
function launch(bin, args, extra = {}, logFile) {
  const child = spawn(bin, args, {
    stdio: logFile ? ['ignore', logFile.fd, logFile.fd] : 'inherit',
    detached: true,
    env: {
      ...process.env,
      HARDWARE_CONCURRENCY: process.env.HARDWARE_CONCURRENCY ?? proverThreads,
      LOG_LEVEL: process.env.LOG_LEVEL ?? 'warn',
      ...extra,
    },
  });
  children.push(child);
  child.on('error', (err) => {
    console.error(err.message);
    stop(1);
  });
  child.on('exit', (code) => {
    if (!stopping) {
      console.error(
        (extra.DVP_ACTOR ?? (logFile ? 'Sandbox' : 'Vite')) +
          ' exited unexpectedly.' +
          (logFile ? ' See runner/.state/sandbox.log.' : ''),
      );
      stop(code || 1);
    }
  });
}
async function wait(url, network = false) {
  for (let i = 0; i < 300 && !stopping; i++) {
    try {
      const options = network
        ? {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              method: 'node_getNodeInfo',
              params: [],
            }),
          }
        : {};
      const res = await fetch(url, {
        ...options,
        signal: AbortSignal.timeout(1000),
      });
      if (res.ok && (!network || (await res.json()).result)) return;
    } catch {}
    await delay(500);
  }
  throw Error('Service unavailable at ' + url);
}
try {
  const required = [
    'node_modules',
    '.state/bindings/CCB.ts',
    '.state/wrapper/dist/src/ts/index.js',
    ...[
      'demo_product-DemoProduct',
      'ccb-CCB',
      'stablecoin-Stablecoin',
      'settlement-Settlement',
      'lending-Lending',
    ].map((name) => '.state/artifacts/' + name + '.json'),
  ];
  if (!required.every((file) => existsSync(file))) {
    console.log('Preparing contracts, bindings and the private fee wrapper');
    execFileSync('./prepare.sh', { stdio: 'inherit' });
  } else {
    console.log('Using the prepared contracts and fee wrapper');
  }
  if (!existsSync('../app/node_modules/vite/bin/vite.js')) {
    console.log('Installing the frontend dependencies');
    execFileSync('npm', ['ci', '--prefix', '../app'], { stdio: 'inherit' });
  }
  console.log('Sandbox diagnostics go to runner/.state/sandbox.log');
  const logFile = await open('.state/sandbox.log', 'a', 0o600);
  try {
    launch('./demo.sh', ['network'], {}, logFile);
  } finally {
    await logFile.close();
  }
  await reportStep(
    'Starting the sandbox L1 and waiting for Aztec on port 18080',
    () => wait('http://127.0.0.1:18080', true),
  );
  const key = () => randomBytes(32).toString('hex');
  const controls = {},
    links = {};
  for (const a of actors) {
    controls[a] = key();
    links[a] = Object.fromEntries(
      actors.filter((b) => b !== a).map((b) => [b, key()]),
    );
  }
  console.log('Starting the seven actor services and their PXEs');
  for (const actor of actors) {
    const incoming = Object.fromEntries(
      actors.filter((b) => b !== actor).map((b) => [b, links[b][actor]]),
    );
    launch(process.execPath, ['actors/' + actor + '/service.mjs'], {
      DVP_ACTOR: actor,
      DVP_CREDENTIALS: JSON.stringify({
        admin: controls[actor],
        out: links[actor],
        in: incoming,
      }),
    });
  }
  for (const who of actors)
    await reportStep(
      'Waiting for ' + title[who] + ' on port ' + ports[who],
      () => wait('http://127.0.0.1:' + ports[who] + '/health'),
    );
  await writeFile('.state/actor-control.tmp', JSON.stringify(controls), {
    mode: 0o600,
  });
  await rename('.state/actor-control.tmp', '.state/actor-control.json');
  const pageKeys = Object.fromEntries(
    signers.map((who) => [who, pageKey(controls[who])]),
  );
  if (process.env.DVP_FRONTEND === 'served') {
    await writeFile('.state/page-keys.tmp', JSON.stringify(pageKeys), {
      mode: 0o600,
    });
    await rename('.state/page-keys.tmp', '.state/page-keys.json');
    console.log('Actors ready. The page is served by runner/serve.');
  } else {
    launch(
      process.execPath,
      [
        '../app/node_modules/vite/bin/vite.js',
        '../app',
        '--mode',
        'actors',
        '--host',
        'localhost',
        '--port',
        '5173',
        '--strictPort',
      ],
      {
        DVP_PAGE_KEYS: JSON.stringify(pageKeys),
      },
    );
    await reportStep('Waiting for the Vite frontend', () =>
      wait('http://localhost:5173/'),
    );
    console.log(
      'Actors ready. Run runner/deploy, runner/off-chain-prepare, then runner/fund.',
    );
    console.log('Open http://localhost:5173/');
  }
} catch (err) {
  if (!stopping) console.error(err);
  stop(1);
}
