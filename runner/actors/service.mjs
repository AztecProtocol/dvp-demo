import { createServer } from 'node:http';
import { loanKey, token, validateRun } from './loans.mjs';
import {
  actor,
  deployment,
  get,
  job,
  json,
  save,
  screens,
  stages,
  verifyHistory,
} from '../context.mjs';
import { assetAuthorities, pageKey, ports, signers, title } from './protocol.mjs';
import {
  address,
  admitAll,
  attach,
  call,
  deployContracts,
  discover,
  establishHandshakes,
  fund,
  identity,
  prepare,
  product,
  read,
  receiveCapsule,
  requestRegistration,
  role,
  verifyRegistration,
} from './wallet.mjs';
import { holdings } from './holdings.mjs';
import { prepareFees } from '../fees.mjs';
import { withPreparation } from '../preparation.mjs';

const credentials = JSON.parse(process.env.DVP_CREDENTIALS);
const STAGES_WITHOUT_A_TRANSACTION = [3, 5, 7];
const fees = async () => prepareFees((await product()).runs);
const admin = {
  discover,
  deploy: ({ product }) => deployContracts(product),
  attach: ({ manifest }) => attach(manifest),
  publish: ({ asset }) => {
    if (assetAuthorities[asset] !== actor) throw Error('Wrong authority');
    return call('keys/' + asset, asset, 'publish_regulator_keys');
  },
  custodian: () => {
    if (assetAuthorities.ccb !== actor) throw Error('Wrong authority');
    return call('custodian/ccb/lending', 'ccb', 'approve_custodian', address('lending'));
  },
  request: requestRegistration,
  admit: ({ asset, registrants }) => admitAll(asset, registrants),
  verify: verifyRegistration,
  prepare,
  fund,
  handshakes: establishHandshakes,
  holdings: ({ id }) => holdings(id),
  fees: async ({ depositOnly }) => {
    if (!signers.includes(actor)) throw Error('Business actor required');
    await prepareFees((await product()).runs, { depositOnly });
  },
};
async function fromPeer(source, action, body, handlers) {
  if (body.deployment !== deployment) throw Error('Wrong network');
  if (action === 'identity') return identity(source);
  if (action === 'capsule') return receiveCapsule(source, body.asset, body.id);
  const route = source + '/' + action;
  if (Object.hasOwn(handlers, route)) return handlers[route](body);
  throw Error('Unknown handoff');
}
export async function serve(name, steps, handlers = {}) {
  if (name !== actor) throw Error('Actor configuration mismatch');
  await verifyHistory();
  let terms;
  let busy;
  async function exclusive(key, work) {
    if (busy && busy.key !== key) throw Error('Actor is busy');
    if (!busy)
      busy = {
        key,
        result: Promise.resolve()
          .then(work)
          .finally(() => {
            busy = undefined;
          }),
      };
    return busy.result;
  }
  async function execute(id, stage) {
    if (!Number.isSafeInteger(id) || id < 1 || !steps[stage])
      throw Error('Unknown actor action');
    const key = 'screen/' + id + '/' + stage;
    if (get(key)) return get(key);
    if (!get('bridge/' + title[actor] + '/ready'))
      throw Error('Run fund first');
    const checkpoint = 'checkpoint/' + id + '/' + stage;
    const run = async () => {
      if (!role.wrapper) await fees();
      return steps[stage](id);
    };
    const receipt = STAGES_WITHOUT_A_TRANSACTION.includes(stage) || job(checkpoint)?.hash ? await run()
      : await withPreparation(preparation => {
        stages.set(checkpoint, 'Preparing transaction');
        role.wallet.lastProof = { id: checkpoint, details: { preparation, circuits: [] } };
      }, run);
    const result = {
      loan: id,
      stage,
      receipt,
      tokenId: String(await token(get(loanKey(id)))),
      balance: String(await read('money', 'balance_of_private', role.address)),
    };
    save(key, result);
    return result;
  }
  const server = createServer(async (req, res) => {
    const end = (status, value) => {
      res.writeHead(status, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      });
      res.end(json(value ?? { ok: true }));
    };
    const origin = 'http://127.0.0.1:' + ports[actor];
    try {
      if (
        req.headers.host !== '127.0.0.1:' + ports[actor] ||
        (req.headers.origin && req.headers.origin !== origin)
      )
        return end(403, { error: 'Local actor origin required' });
      const url = new URL(req.url, origin);
      if (
        url.pathname.startsWith('/api/') &&
        req.headers.authorization !== 'Bearer ' + pageKey(credentials.admin)
      )
        return end(403, {
          error: 'Frontend credential required.',
        });
      if (req.method === 'GET') {
        if (url.pathname === '/health') return end(200, { actor });
        if (url.pathname === '/api/flow') {
          const step =
            'checkpoint/' +
            url.searchParams.get('loan') +
            '/' +
            url.searchParams.get('stage');
          if (actor === 'debtor' && get('contract/product'))
            terms ??= await product();
          return end(200, {
            deployment,
            product: terms,
            active: get('active-loan') ?? 1,
            ready: Boolean(get('bridge/' + title[actor] + '/ready')),
            screens: screens(),
            progress: stages.get(step),
            proving:
              role.wallet.lastProof?.id === step
                ? role.wallet.lastProof.details
                : undefined,
          });
        }
        if (url.pathname === '/api/status') {
          const p = get('contract/product') && (await product());
          const balance =
            p && (await read('money', 'balance_of_private', role.address));
          const asset = Object.keys(assetAuthorities).find(
            (k) => assetAuthorities[k] === actor,
          );
          return end(200, {
            actor,
            address: String(role.address),
            product: p,
            balance,
            authorityFor: asset && p ? String(address(asset)) : undefined,
            result: get(
              'screen/' +
                Number(url.searchParams.get('loan')) +
                '/' +
                Number(url.searchParams.get('stage')),
            ),
          });
        }
        return end(404, { error: 'Unknown route' });
      }
      if (
        req.method !== 'POST' ||
        req.headers['content-type'] !== 'application/json'
      )
        return end(405, { error: 'JSON POST required' });
      let input = '';
      for await (const chunk of req) {
        input += chunk;
        if (input.length > 8192)
          return end(413, { error: 'Request too large' });
      }
      const body = JSON.parse(input);
      const [, kind, source, action] = url.pathname.split('/');
      const bearer = req.headers.authorization;
      if (
        kind === 'peer' &&
        credentials.in[source] &&
        bearer === 'Bearer ' + credentials.in[source]
      )
        return end(200, await fromPeer(source, action, body, handlers));
      if (
        kind === 'admin' &&
        Object.hasOwn(admin, source) &&
        bearer === 'Bearer ' + credentials.admin
      )
        return end(
          200,
          await exclusive('admin/' + source + '/' + input, () =>
            admin[source](body),
          ),
        );
      if (
        url.pathname === '/api/open' &&
        actor === 'debtor' &&
        req.headers['x-dvp-deployment'] === deployment
      ) {
        await validateRun(body.id);
        save('active-loan', Math.max(get('active-loan') ?? 1, body.id));
        return end(200);
      }
      if (
        url.pathname === '/api/step' &&
        req.headers['x-dvp-deployment'] === deployment
      )
        return end(
          200,
          await exclusive('step/' + body.id + '/' + body.stage, () =>
            execute(body.id, body.stage),
          ),
        );
      return end(403, { error: 'Unauthorized request' });
    } catch (err) {
      console.error(actor, req.method, req.url, err.message);
      return end(409, {
        error: 'Action incomplete. Check the actor terminal and retry.',
      });
    }
  });
  server.requestTimeout = 0;
  server.listen(ports[actor], '127.0.0.1', () =>
    console.log(title[actor], 'http://127.0.0.1:' + ports[actor]),
  );
}
