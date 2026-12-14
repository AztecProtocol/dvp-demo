import assert from 'node:assert/strict';
import test from 'node:test';
import { actorFrontend, fromThePageItself } from './frontend.mjs';
import { ports } from './protocol.mjs';

const everyViewer = ['Debtor', 'SCD', 'FIDC', 'Lender', 'CCB Authority', 'Stablecoin Authority']
  .map(encodeURIComponent)
  .join(',');
test('actor routing, replay and balances across loans with non-default product terms', async (t) => {
  const product = {
    principal: '1000',
    face: '1090',
    commitment: '3000',
    debtor_funding: '480',
    scd_funding: '200',
    fidc_funding: '100',
    lender_commitment: '2000',
    loan_fee: '8',
    runs: 2,
  };
  const advance = 872;
  const redemption = advance + Number(product.loan_fee);
  const balanceOfTheSignerAfterStage = [
    0,
    480,
    200,
    100,
    100 + advance,
    100 + advance,
    100 + advance - redemption,
    100 + advance - redemption,
    390,
    100 + advance - redemption + 1090,
  ];
  const journals = Object.fromEntries(
    ['debtor', 'scd', 'fidc'].map((who) => [
      who,
      {
        deployment: 'test',
        active: 1,
        ready: true,
        screens: [],
      },
    ]),
  );
  journals.debtor.product = product;
  const submissions = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { port, pathname } = new URL(url);
    const who = Object.keys(ports).find(
      (actor) => ports[actor] === Number(port),
    );
    const journal = journals[who];
    assert.equal(options.headers.authorization, 'Bearer ' + who);
    if (pathname === '/api/flow') return Response.json(journal);
    assert.equal(options.headers['x-dvp-deployment'], 'test');
    const { id, stage } = JSON.parse(options.body);
    if (pathname === '/api/open') {
      assert.equal(who, 'debtor');
      journal.active = id;
    } else {
      assert.equal(pathname, '/api/step');
      submissions.push(who);
      await new Promise((resolve) => setImmediate(resolve));
      journal.screens.push({
        loan: id,
        stage,
        tokenId: 'token',
        balance: balanceOfTheSignerAfterStage[stage],
        receipt: { hash: 'confirmed-' + stage },
      });
    }
    return Response.json({});
  });
  const api = actorFrontend({ debtor: 'debtor', scd: 'scd', fidc: 'fidc' });
  function call(url, method = 'GET', deployment = 'test') {
    return new Promise((resolve) => {
      const req = {
        url,
        method,
        headers: {
          host: 'localhost:5173',
          'x-dvp-action': '1',
          'x-dvp-deployment': deployment,
        },
      };
      api(req, {
        setHeader() {},
        end(value) {
          resolve(JSON.parse(value));
        },
      });
    });
  }
  assert.match((await call('/1/2', 'POST')).error, /preceding/);
  assert.match(
    (await call('/1/1', 'POST', 'stale')).error,
    /Deployment changed/,
  );
  const [payer, outsider] = await Promise.all([
    call('/1/1?view=Debtor', 'POST'),
    call('/1/1?view=Outsider', 'POST'),
  ]);
  assert.equal(payer.checkpoints[1].receipt.hash, 'confirmed-1');
  assert.equal(outsider.checkpoints[1].receipt, undefined);
  await call('/1/1', 'POST');
  for (const stage of [2, 3]) await call('/1/' + stage, 'POST');
  assert.match((await call('/1/5', 'POST')).error, /preceding/);
  const pledged = await call('/1/4?view=' + everyViewer, 'POST');
  assert.equal(pledged.checkpoints[4].state.ccb, 'Pledged');
  assert.equal(pledged.checkpoints[4].state.credit, 2000 - advance);
  assert.equal(pledged.checkpoints[4].state.bal.FIDC, 100 + advance);
  assert.equal(pledged.checkpoints[4].receipt.hash, 'confirmed-4');
  assert.equal(pledged.checkpoints[3].receipt, undefined);
  const pledgedForTheDebtor = await call('/?loan=1&view=Debtor');
  assert.equal(pledgedForTheDebtor.checkpoints[4].state.ccb, 'None');
  assert.equal(pledgedForTheDebtor.checkpoints[4].state.credit, 0);
  assert.equal(pledgedForTheDebtor.checkpoints[4].receipt, undefined);
  const pledgedForTheLender = await call('/?loan=1&view=Lender');
  assert.equal(pledgedForTheLender.checkpoints[4].state.ccb, 'Pledged');
  assert.equal(pledgedForTheLender.checkpoints[4].state.tokenId, 'token');
  assert.equal(pledgedForTheLender.checkpoints[3].state.tokenId, null);
  assert.equal(pledgedForTheLender.checkpoints[4].receipt, undefined);
  for (const stage of [5, 6]) await call('/1/' + stage, 'POST');
  const redeemed = await call('/?loan=1&view=' + everyViewer);
  assert.equal(redeemed.checkpoints[5].receipt, undefined);
  assert.equal(redeemed.checkpoints[6].state.ccb, 'FIDC');
  assert.equal(redeemed.checkpoints[6].state.bal.Lender, redemption);
  assert.equal(redeemed.checkpoints[6].state.matured, false);
  for (const stage of [7, 8, 9]) await call('/1/' + stage, 'POST');
  const next = await call('/1/next?view=' + everyViewer, 'POST');
  assert.equal(next.id, 2);
  assert.equal(next.runs, 2);
  assert.equal(next.checkpoints[0].state.allowance, 2000);
  assert.equal(next.checkpoints[0].state.credit, 2000 - advance);
  assert.deepEqual(next.checkpoints[0].state.bal, {
    Debtor: 390,
    SCD: 200,
    FIDC: 100 + advance - redemption + 1090,
    Lender: redemption,
  });
  const complete = await call('/?loan=1&view=' + everyViewer);
  assert.equal(complete.checkpoints.length, 10);
  assert.equal(complete.checkpoints[7].state.matured, true);
  assert.equal(complete.checkpoints[7].receipt, undefined);
  assert.equal(complete.checkpoints[9].state.pc, 'Closed');
  assert.deepEqual(submissions, [
    'debtor',
    'scd',
    'fidc',
    'fidc',
    'fidc',
    'fidc',
    'fidc',
    'debtor',
    'fidc',
  ]);
});

test('progress belongs to the requested deployment, loan and step', async (t) => {
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const proving = { circuits: [{ name: 'private_kernel_init', ms: 19 }] };
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (new URL(url).pathname === '/api/step') {
      started.resolve();
      await finish.promise;
    }
    return Response.json({
      deployment: 'current',
      ready: true,
      active: 1,
      screens: [],
      product: {
        principal: 100,
        face: 109,
        commitment: 1000,
        debtor_funding: 40,
        scd_funding: 10,
        fidc_funding: 5,
        lender_commitment: 100,
        loan_fee: 1,
        runs: 1,
      },
      progress: 'Generating ClientIVC proof',
      proving,
    });
  });
  const handler = actorFrontend({ debtor: 'page', scd: 'page', fidc: 'page' });
  const call = (path, method = 'GET', deployment = 'current') =>
    new Promise((resolve) =>
      handler(
        {
          url: path,
          method,
          headers: {
            host: 'localhost',
            'x-dvp-action': '1',
            'x-dvp-deployment': deployment,
          },
        },
        {
          setHeader() {},
          end(body) {
            resolve(JSON.parse(body));
          },
        },
      ),
    );
  const action = call('/1/1?view=' + everyViewer, 'POST');
  try {
    await started.promise;
    const path = '/progress?loan=1&stage=1&view=';
    assert.deepEqual((await call(path + 'Debtor')).proving, proving);
    assert.equal((await call(path + 'Outsider')).proving, undefined);
    assert.equal(
      (await call(path + everyViewer, 'GET', 'previous')).status,
      'Idle',
    );
    assert.equal(
      (await call('/progress?loan=1&stage=2&view=' + everyViewer)).status,
      'Idle',
    );
  } finally {
    finish.resolve();
    await action;
  }
});
test('the API accepts a request only from the page that it serves', () => {
  const request = (host, origin) => ({ headers: { host, origin } });
  const publicHosts = ['dvp.example.com'];

  assert.equal(fromThePageItself(request('localhost:5173')), true);
  assert.equal(fromThePageItself(request('localhost:5173', 'http://localhost:5173')), true);
  assert.equal(fromThePageItself(request('127.0.0.1:8090', 'http://127.0.0.1:8090')), true);
  assert.equal(fromThePageItself(request('[::1]:8090', 'http://[::1]:8090')), true);
  assert.equal(fromThePageItself(request('localhost:5173', 'http://localhost:4173')), false);
  assert.equal(fromThePageItself(request('localhost:5173', 'https://attacker.example')), false);

  assert.equal(fromThePageItself(request('dvp.example.com', 'https://dvp.example.com'), publicHosts), true);
  assert.equal(fromThePageItself(request('dvp.example.com'), publicHosts), true);
  assert.equal(fromThePageItself(request('dvp.example.com', 'http://dvp.example.com'), publicHosts), false);
  assert.equal(fromThePageItself(request('dvp.example.com', 'https://attacker.example'), publicHosts), false);

  assert.equal(fromThePageItself(request('dvp.example.com', 'https://dvp.example.com')), false);
  assert.equal(fromThePageItself(request('attacker.example', 'https://attacker.example'), publicHosts), false);
  assert.equal(fromThePageItself(request('localhost.attacker.example', 'http://localhost.attacker.example')), false);
  assert.equal(fromThePageItself(request(undefined), publicHosts), false);
});
