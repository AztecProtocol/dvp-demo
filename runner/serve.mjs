import { execFile, spawn } from 'node:child_process';
import { createReadStream, existsSync } from 'node:fs';
import { open, readdir, readFile, rm, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { actorFrontend, fromThePageItself } from './actors/frontend.mjs';

const run = promisify(execFile);
const port = Number(process.env.DVP_PORT ?? 8090);
const publicHosts = (process.env.DVP_PUBLIC_HOST ?? '').split(',').filter(Boolean);
const pageRoot = new URL('../app/dist/', import.meta.url).pathname;
const PAGE_KEYS = '.state/page-keys.json';
const LOG = '.state/serve.log';
const READY = 'Ready';
const afterChainStart = process.env.DVP_AFTER_CHAIN_START;
const explorer = process.env.DVP_EXPLORER_URL;
const setupSteps = [
  ['./deploy', 'Deploying the contracts and registering the seven actors'],
  ['./off-chain-prepare', 'Exchanging the registration IDs off chain'],
  ['./fund', 'Funding the actors and committing the allowance'],
];
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
};

let phase = 'Starting';
let stack;
let liveApi;
let bringingUp;
let shuttingDown = false;

async function stackExited() {
  if (!stack || stack.exitCode !== null || stack.signalCode !== null) return;
  await new Promise((resolve) => stack.once('exit', resolve));
}
async function stopStack() {
  liveApi = undefined;
  if (!stack) return;
  if (stack.exitCode === null && stack.signalCode === null) stack.kill('SIGINT');
  await stackExited();
  stack = undefined;
}
async function deleteWalletsOfEarlierChains() {
  for (const name of await readdir('.state'))
    if (name.startsWith('0x'))
      await rm('.state/' + name, { recursive: true, force: true });
}
async function startStack(log) {
  await rm(PAGE_KEYS, { force: true });
  const started = spawn(process.execPath, ['actors/start.mjs'], {
    stdio: ['ignore', log.fd, log.fd],
    env: { ...process.env, DVP_FRONTEND: 'served' },
  });
  stack = started;
  started.once('exit', () => {
    if (stack === started && !shuttingDown && phase === READY) {
      liveApi = undefined;
      phase = 'Failed: the stack stopped. See runner/.state/serve.log';
    }
  });
  while (!existsSync(PAGE_KEYS)) {
    if (started.exitCode !== null || started.signalCode !== null)
      throw Error('the stack did not start');
    await delay(500);
  }
}
async function bringUp() {
  const log = await open(LOG, 'a', 0o600);
  try {
    phase = 'Stopping the previous chain and actors';
    await stopStack();
    await deleteWalletsOfEarlierChains();
    phase = 'Starting a new chain and the seven actors';
    await startStack(log);
    if (afterChainStart) {
      phase = 'Pointing the block explorer at the new chain';
      await run(afterChainStart, { maxBuffer: 64 * 1024 * 1024 }).then(
        ({ stdout }) => log.appendFile(stdout),
        (error) => log.appendFile('Explorer: ' + error.message + '\n'),
      );
    }
    for (const [command, description] of setupSteps) {
      phase = description;
      await run(command, { maxBuffer: 64 * 1024 * 1024 }).then(
        ({ stdout }) => log.appendFile(stdout),
        async (error) => {
          await log.appendFile((error.stdout ?? '') + (error.stderr ?? ''));
          throw Error(command + ' failed');
        },
      );
    }
    liveApi = actorFrontend(JSON.parse(await readFile(PAGE_KEYS)), publicHosts);
    phase = READY;
  } catch (error) {
    phase = 'Failed: ' + error.message + '. See runner/.state/serve.log';
  } finally {
    await log.close();
  }
}
function reset() {
  if (!bringingUp)
    bringingUp = bringUp().finally(() => {
      bringingUp = undefined;
    });
  return bringingUp;
}

function json(res, status, value) {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(value));
}
async function page(req, res, pathname) {
  const requested = normalize(join(pageRoot, decodeURIComponent(pathname)));
  const inside = requested.startsWith(pageRoot.endsWith(sep) ? pageRoot : pageRoot + sep);
  const file =
    inside && (await stat(requested).then((s) => s.isFile(), () => false))
      ? requested
      : join(pageRoot, 'index.html');
  res.writeHead(200, {
    'content-type': contentTypes[extname(file)] ?? 'application/octet-stream',
    'cache-control': file.includes(sep + 'assets' + sep)
      ? 'public, max-age=31536000, immutable'
      : 'no-store',
  });
  createReadStream(file).pipe(res);
}
const server = createServer(async (req, res) => {
  try {
    const { pathname, search } = new URL(req.url, 'http://localhost');
    if (pathname === '/api/demo/status' && req.method === 'GET')
      return json(res, 200, { ready: phase === READY, phase, explorer });
    if (pathname === '/api/demo/reset' && req.method === 'POST') {
      if (
        !fromThePageItself(req, publicHosts) ||
        req.headers['content-type'] !== 'application/json'
      )
        return json(res, 403, { error: 'Requests must come from the demo page.' });
      if (bringingUp) return json(res, 409, { error: 'A reset is already running.' });
      void reset();
      return json(res, 202, { ready: false, phase });
    }
    if (pathname === '/api/live' || pathname.startsWith('/api/live/')) {
      if (!liveApi) return json(res, 503, { error: 'The demo is not ready: ' + phase });
      req.url = (pathname.slice('/api/live'.length) || '/') + search;
      return liveApi(req, res);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD')
      return json(res, 405, { error: 'Unknown route' });
    return await page(req, res, pathname);
  } catch (error) {
    console.error(req.method, req.url, error.message);
    if (!res.headersSent) json(res, 500, { error: 'Request failed' });
    else res.end();
  }
});
server.requestTimeout = 0;

async function shutDown() {
  if (shuttingDown) return;
  shuttingDown = true;
  server.close();
  await stopStack();
  process.exit(0);
}
process.on('SIGTERM', shutDown);
process.on('SIGINT', shutDown);

if (!existsSync(join(pageRoot, 'index.html')))
  throw Error('Build the page first: npm --prefix ../app run build:demo');
server.listen(port, '127.0.0.1', () => {
  console.log('Demo page http://127.0.0.1:' + port + '/');
  void reset();
});
