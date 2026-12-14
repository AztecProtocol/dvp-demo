import { initialState, reduce } from '../../app/src/domain/index.ts';
import { present } from '../presentation.mjs';
import { ports, signers, title } from './protocol.mjs';

const START_PHASE_2 = 3;
const SHOW_THE_REDEEM = 5;
const MATURE = 7;
const owners = [
  null,
  'debtor',
  'scd',
  'fidc',
  'fidc',
  'fidc',
  'fidc',
  'fidc',
  'debtor',
  'fidc',
];
const actions = [
  null,
  'ApproveMint',
  'SettleOrigination',
  null,
  'Pledge',
  null,
  'Redeem',
  'Mature',
  'MakeRepayment',
  'SettleMaturity',
];
const STAGES_WITHOUT_A_TRANSACTION = [START_PHASE_2, SHOW_THE_REDEEM, MATURE];
const CHECKPOINTS_OF_A_COMPLETE_LOAN = owners.length;
const ADVANCE_PERCENT = 80n;
function integer(value) {
  const n = Number(value);
  if (value == null || !Number.isSafeInteger(n))
    throw Error('Product value outside the supported display range.');
  return n;
}
function loanView(actors, id, viewers) {
  const { deployment, product } = actors.debtor;
  if (!product || !signers.every((who) => actors[who].ready))
    throw Error(
      'Finish runner/deploy, runner/off-chain-prepare and runner/fund, then reload.',
    );
  if (!signers.every((who) => actors[who].deployment === deployment))
    throw Error('Actors are connected to different deployments.');
  const advance = (BigInt(product.face) * ADVANCE_PERCENT) / 100n;
  const amounts = {
    L: integer(product.principal),
    F: integer(product.face),
    P: integer((BigInt(product.face) * 100n) / 109n),
    C: integer(product.commitment),
    D0: integer(product.debtor_funding),
    S0: integer(product.scd_funding),
    F0: integer(product.fidc_funding),
    A: integer(advance),
    R: integer(advance) + integer(product.loan_fee),
    LC: integer(product.lender_commitment),
  };
  const runs = integer(product.runs);
  const records = signers.flatMap((who) =>
    actors[who].screens.filter((row) => owners[row.stage] === who),
  );
  const active = Math.max(
    actors.debtor.active,
    ...records.map((row) => row.loan),
  );
  id ??= active;
  if (!Number.isSafeInteger(id) || id < 1 || id > active || id > runs)
    throw Error('Unknown loan.');
  const screens = new Map(
    records.map((row) => [row.loan + '/' + row.stage, row]),
  );
  let state = initialState(amounts);
  let checkpoints;
  for (let loan = 1; loan <= id; loan++) {
    state = {
      ...initialState(amounts),
      bal: state.bal,
      allowance: state.allowance,
      credit: state.credit,
      tokenId: null,
    };
    checkpoints = [present({ state }, 0, viewers)];
    for (let stage = 1; stage < owners.length; stage++) {
      const row = screens.get(loan + '/' + stage);
      if (!row) break;
      if (actions[stage])
        state = reduce(state, { type: actions[stage] }, amounts);
      state = {
        ...state,
        tokenId: row.tokenId ?? state.tokenId,
        bal: { ...state.bal, [title[owners[stage]]]: integer(row.balance) },
      };
      checkpoints.push(
        present(
          {
            state,
            receipt: STAGES_WITHOUT_A_TRANSACTION.includes(stage)
              ? undefined
              : row.receipt,
          },
          stage,
          viewers,
        ),
      );
    }
    if (loan < id && checkpoints.length !== CHECKPOINTS_OF_A_COMPLETE_LOAN)
      throw Error('Previous loan has incomplete checkpoints.');
  }
  return { deployment, amounts, runs, id, active, checkpoints };
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
export function fromThePageItself(req, publicHosts = []) {
  const host = req.headers.host;
  const hostname = new URL('http://' + host).hostname;
  const site = LOCAL_HOSTS.includes(hostname)
    ? 'http://' + host
    : publicHosts.includes(hostname)
      ? 'https://' + host
      : undefined;
  return Boolean(site) && (!req.headers.origin || req.headers.origin === site);
}
export function actorFrontend(keys, publicHosts = []) {
  let pending;
  async function request(who, path, payload, deployment) {
    const response = await fetch(
      'http://127.0.0.1:' + ports[who] + '/api/' + path,
      {
        method: payload ? 'POST' : 'GET',
        redirect: 'error',
        headers: {
          authorization: 'Bearer ' + keys[who],
          ...(payload && {
            'content-type': 'application/json',
            'x-dvp-deployment': deployment,
          }),
        },
        body: payload && JSON.stringify(payload),
        signal: AbortSignal.timeout(payload ? 900000 : 30000),
      },
    );
    if (!response.ok)
      throw Error(
        title[who] + ' could not complete the request. Check the actor log.',
      );
    return response.json();
  }
  async function snapshot() {
    return Object.fromEntries(
      await Promise.all(
        signers.map(async (who) => [who, await request(who, 'flow')]),
      ),
    );
  }
  return async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!fromThePageItself(req, publicHosts))
        throw Error('Requests must come from the demo page.');
      const origin = 'http://' + req.headers.host;
      const url = new URL(req.url, origin);
      const viewers = (url.searchParams.get('view') ?? 'Outsider').split(',');
      if (url.pathname === '/progress' && req.method === 'GET') {
        if (
          !pending ||
          pending.id !== Number(url.searchParams.get('loan')) ||
          pending.stage !== Number(url.searchParams.get('stage')) ||
          pending.deployment !== req.headers['x-dvp-deployment']
        )
          return res.end(JSON.stringify({ status: 'Idle' }));
        const { who, stage, id } = pending;
        const { progress, proving } = await request(
          who,
          'flow?loan=' + id + '&stage=' + stage,
        );
        const detailsVisible =
          viewers.includes(title[who]);
        return res.end(
          JSON.stringify({
            status: progress ?? 'Preparing',
            proving: detailsVisible ? proving : undefined,
          }),
        );
      }
      if (url.pathname === '/' && req.method === 'GET') {
        const id = url.searchParams.has('loan')
          ? Number(url.searchParams.get('loan'))
          : undefined;
        return res.end(JSON.stringify(loanView(await snapshot(), id, viewers)));
      }
      const match = /^\/(\d+)\/(next|[1-9])$/.exec(url.pathname);
      if (
        !match ||
        req.method !== 'POST' ||
        req.headers['x-dvp-action'] !== '1'
      )
        throw Error('Unknown action.');
      const id = Number(match[1]);
      const current = loanView(await snapshot(), id, viewers);
      if (req.headers['x-dvp-deployment'] !== current.deployment)
        throw Error('Deployment changed. Reload the page.');
      if (match[2] === 'next') {
        if (
          current.checkpoints.length !== CHECKPOINTS_OF_A_COMPLETE_LOAN ||
          id >= current.runs
        )
          throw Error('No next loan is available.');
        if (id === current.active)
          await request('debtor', 'open', { id: id + 1 }, current.deployment);
        return res.end(
          JSON.stringify(loanView(await snapshot(), id + 1, viewers)),
        );
      }
      const stage = Number(match[2]);
      if (current.checkpoints[stage]) return res.end(JSON.stringify(current));
      if (current.active !== id || stage !== current.checkpoints.length)
        throw Error('Complete the preceding step first.');
      if (pending && (pending.stage !== stage || pending.id !== id))
        throw Error('Another action is in progress.');
      if (!pending) {
        const who = owners[stage];
        pending = {
          id,
          stage,
          who,
          deployment: current.deployment,
          work: request(who, 'step', { id, stage }, current.deployment).finally(
            () => {
              pending = undefined;
            },
          ),
        };
      }
      await pending.work;
      res.end(JSON.stringify(loanView(await snapshot(), id, viewers)));
    } catch (error) {
      res.statusCode = 409;
      res.end(JSON.stringify({ error: error.message }));
    }
  };
}
