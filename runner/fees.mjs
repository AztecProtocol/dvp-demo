import {
  createPublicClient,
  http,
  encodeFunctionData,
  keccak256,
  parseEventLogs,
} from 'viem';
import { mnemonicToAccount } from 'viem/accounts';
import { foundry } from 'viem/chains';
import {
  FeeJuicePortalAbi,
  TestERC20Abi,
  FeeAssetHandlerAbi,
} from '@aztec-foundation/l1-artifacts';
import { Fr } from '@aztec-labs/aztec.js/fields';
import { computeSecretHash } from '@aztec-labs/aztec.js/crypto';
import { poseidon2HashWithSeparator } from '@aztec-labs/foundation/crypto/poseidon';
import { FeeJuiceContract } from '@aztec-labs/aztec.js/protocol';
import { Gas } from '@aztec-labs/stdlib/gas';
import {
  FPCFeePaymentMethod,
  registerPrivateContract,
} from './.state/wrapper/dist/src/ts/index.js';
import {
  actor,
  l1RpcUrl,
  mineBlock,
  roles,
  node,
  send,
  get,
  save,
} from './context.mjs';
import { title } from './actors/protocol.mjs';

const l1 = createPublicClient({
  chain: foundry,
  transport: http(l1RpcUrl),
});
const treasury = mnemonicToAccount(
  'test test test test test test test test test test test junk',
);
const info = await node.getNodeInfo();

async function signOnceThenBroadcastOnL1(key, to, abi, functionName, args) {
  let raw = get(key);
  if (!raw) {
    const data = encodeFunctionData({ abi, functionName, args });
    const gas = await l1.estimateGas({ account: treasury.address, to, data });
    const nonce = await l1.getTransactionCount({
      address: treasury.address,
      blockTag: 'pending',
    });
    raw = await treasury.signTransaction({
      chainId: foundry.id,
      type: 'legacy',
      to,
      data,
      nonce,
      gas: gas * 2n,
      gasPrice: await l1.getGasPrice(),
    });
    save(key, raw);
  }
  const hash = keccak256(raw);
  if (!(await l1.getTransaction({ hash }).catch(() => undefined)))
    await l1.sendRawTransaction({ serializedTransaction: raw });
  const receipt = await l1.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success')
    throw Error('L1 transaction reverted: ' + hash);
  return receipt;
}
const transactionsPerLoan = { debtor: 2, scd: 1, fidc: 3 };
export async function prepareFees(runs, { depositOnly = false } = {}) {
  if (!(actor in transactionsPerLoan)) throw Error('Business actor required');
  const name = title[actor];
  const role = roles[actor];
  const { feeJuicePortalAddress, feeJuiceAddress, feeAssetHandlerAddress } =
    info.l1ContractAddresses;
  const fpc = await registerPrivateContract(role.wallet, Fr.ONE, {
    assertCanonical: true,
  });
  const prior = get('bridge/' + name + '/amount');
  const amount = prior
    ? BigInt(prior)
    : Gas.from(info.txsLimits.gas)
        .computeFee((await node.getCurrentMinFees()).mul(31))
        .toBigInt() *
      BigInt(transactionsPerLoan[actor]) *
      (BigInt(runs) + 1n);
  if (!prior) save('bridge/' + name + '/amount', String(amount));
  const key = 'bridge/' + name;
  if (!get(key + '/ready')) {
    if (!get(key + '/salt')) save(key + '/salt', Fr.random().toString());
    const salt = Fr.fromString(get(key + '/salt'));
    const secret = await poseidon2HashWithSeparator(
      [salt, role.address.toField()],
      3952304070,
    );
    const secretHash = (await computeSecretHash(secret)).toString();
    const balance = await l1.readContract({
      address: String(feeJuiceAddress),
      abi: TestERC20Abi,
      functionName: 'balanceOf',
      args: [treasury.address],
    });
    if (balance < amount)
      await signOnceThenBroadcastOnL1(
        key + '/faucet',
        String(feeAssetHandlerAddress),
        FeeAssetHandlerAbi,
        'mint',
        [treasury.address],
      );
    await signOnceThenBroadcastOnL1(
      key + '/approve',
      String(feeJuiceAddress),
      TestERC20Abi,
      'approve',
      [String(feeJuicePortalAddress), amount],
    );
    const receipt = await signOnceThenBroadcastOnL1(
      key + '/deposit',
      String(feeJuicePortalAddress),
      FeeJuicePortalAbi,
      'depositToAztecPublic',
      [String(fpc.address), amount, secretHash],
    );
    const [event] = parseEventLogs({
      abi: FeeJuicePortalAbi,
      eventName: 'DepositToAztecPublic',
      logs: receipt.logs,
    });
    if (
      !event ||
      event.address.toLowerCase() !==
        String(feeJuicePortalAddress).toLowerCase()
    )
      throw Error('Missing portal event');
    if (depositOnly) return;
    const leaf = event.args.index;
    const message = new Fr(BigInt(event.args.key));
    for (
      let i = 0;
      !(await node.getL1ToL2MessageMembershipWitness('latest', message));
      i++
    ) {
      if (i >= 32) throw Error('Bridge message has not reached L2');
      await mineBlock();
    }
    const args = [fpc.address, amount, secret, leaf];
    await send(key + '/claim', role, args, (opts) =>
      FeeJuiceContract.withWallet(role.wallet)
        .methods.claim(...args)
        .send(opts),
    );
    await send(key + '/mint', role, [amount, salt, leaf], (opts) =>
      fpc.methods.mint(amount, salt, leaf).send(opts),
    );
    const credit = await fpc.methods
      .balance_of(role.address)
      .simulate({ from: role.address });
    if (BigInt(credit.result) !== amount)
      throw Error('Unexpected wrapped opening credit');
    save(key + '/ready', {
      amount: String(amount),
      payer: String(fpc.address),
    });
  }
  role.wrapper = {
    contract: fpc,
    payer: fpc.address,
    paymentMethod: new FPCFeePaymentMethod(fpc.address),
  };
}
