import { readFile } from 'node:fs/promises';
import { reportStep } from './progress.mjs';
import {
  actors,
  assetAuthorities,
  counterpartyCapsuleDeliveries,
  post,
  signers,
  title,
} from './protocol.mjs';

const keys = JSON.parse(
  await readFile(new URL('../.state/actor-control.json', import.meta.url)),
);
const command = (who, action, description, data) =>
  reportStep('[' + title[who] + '] ' + description, () =>
    post(who, 'admin/' + action, keys[who], data),
  );
const assetName = { money: 'BRLx', ccb: 'CCB' };
const together = (items, run) => Promise.all(items.map(run));

const started = performance.now();
const total = () =>
  ' Total ' + ((performance.now() - started) / 1000).toFixed(1) + 's.';
switch (process.argv[2]) {
  case 'deploy': {
    const product = JSON.parse(
      await readFile(
        process.argv[3] ?? new URL('../product.json', import.meta.url),
      ),
    );
    await together(actors, (who) =>
      command(who, 'discover', 'Discover counterparty wallets'),
    );
    const manifest = await command(
      assetAuthorities.money,
      'deploy',
      'Ensure the product, CCB, BRLx, Settlement and Lending contracts are deployed',
      { product },
    );
    await together(actors, (who) =>
      command(who, 'attach', 'Attach the deployed contracts to the PXE', {
        manifest,
      }),
    );
    await together(Object.entries(assetAuthorities), ([asset, who]) =>
      command(
        who,
        'publish',
        'Ensure regulatory keys are published for ' + assetName[asset],
        { asset },
      ),
    );
    const requests = await together(actors, (who) =>
      command(who, 'request', 'Request registration on CCB and BRLx'),
    );
    await together(Object.entries(assetAuthorities), ([asset, who]) =>
      command(who, 'admit', 'Register the seven actors on ' + assetName[asset], {
        asset,
        registrants: actors.map((owner, i) => ({
          owner,
          id: requests[i].ids[asset],
        })),
      }),
    );
    await command(
      assetAuthorities.ccb,
      'custodian',
      'Ensure the Lending contract is an approved custodian of the CCB',
    );
    await together(actors, (who) =>
      command(who, 'verify', 'Check registration on CCB and BRLx'),
    );
    console.log(
      'Deployed contracts, registered seven actors and approved the Lending contract as a custodian.' + total(),
      manifest,
    );
    break;
  }
  case 'off-chain-prepare':
    await together(counterpartyCapsuleDeliveries, ([owner, to, asset]) =>
      command(
        owner,
        'prepare',
        'Prepare the ' + assetName[asset] + ' registration ID for ' + title[to],
      ),
    );
    console.log('Recipients confirmed the registration IDs.' + total());
    break;
  case 'fund': {
    const depositsOneAtATimeFromTheSharedTreasury = async () => {
      for (const who of signers)
        await command(who, 'fees', 'Deposit Fee Juice on L1', {
          depositOnly: true,
        });
    };
    await Promise.all([
      command(
        assetAuthorities.money,
        'fund',
        'Mint opening BRLx for Debtor, SCD, FIDC and Lender in one transaction',
      ),
      depositsOneAtATimeFromTheSharedTreasury(),
    ]);
    const credit = (who) =>
      command(who, 'fees', 'Claim and mint private Fee Juice credit');
    const commitmentsBeforeTheFeeCreditsMoveTheChainTime = () =>
      together(
        [
          ['fidc', 'Ensure the forward allowance is committed'],
          ['lender', 'Ensure the lending commitment is committed'],
        ],
        ([who, description]) => command(who, 'fund', description),
      );
    await commitmentsBeforeTheFeeCreditsMoveTheChainTime();
    await together(signers, async (who) => {
      await credit(who);
      await command(
        who,
        'handshakes',
        'Establish message handshakes with the loan counterparties',
      );
    });
    console.log(
      'Funding complete for BRLx, the FIDC allowance, the lending commitment, the three private fee accounts and the handshakes.' +
        total(),
    );
    break;
  }
  default:
    throw Error('Unknown command');
}
