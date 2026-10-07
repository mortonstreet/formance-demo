// Base Sepolia adapter (viem). The platform wallet holds the Formance Demo USD (fUSDC) test token:
// customer deposits mint into it, payouts transfer out of it. Every hash is a real testnet transaction.
//
// Env: CHAIN_PRIVATE_KEY (testnet-only key), CHAIN_RPC_URL (default https://sepolia.base.org),
//      CHAIN_TOKEN_ADDRESS (optional; otherwise read from app_config after /api/chain setup).

import { createPublicClient, createWalletClient, formatEther, formatUnits, http, type Hex } from "viem";
import { nonceManager, privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import type { ChainAdapter } from "@/lib/sim";
import { DEMO_USD_ABI, DEMO_USD_BYTECODE } from "./demo-usd";
import { getStore } from "./store";

const KEY = process.env.CHAIN_PRIVATE_KEY as Hex | undefined;
const RPC = process.env.CHAIN_RPC_URL ?? "https://sepolia.base.org";
const EXPLORER = "https://sepolia.basescan.org";
// keccak256("Transfer(address,address,uint256)")
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const account = KEY ? privateKeyToAccount(KEY, { nonceManager }) : null;
const pub = createPublicClient({ chain: baseSepolia, transport: http(RPC) });
const wallet = account ? createWalletClient({ account, chain: baseSepolia, transport: http(RPC) }) : null;

export const chainConfigured = () => Boolean(account);

export async function tokenAddress(): Promise<Hex | null> {
  if (process.env.CHAIN_TOKEN_ADDRESS) return process.env.CHAIN_TOKEN_ADDRESS as Hex;
  return (await getStore().config<string>("chain.token")) as Hex | null;
}

export async function chainStatus() {
  if (!account) return { configured: false as const };
  const token = await tokenAddress();
  const [eth, block, bal] = await Promise.all([
    pub.getBalance({ address: account.address }),
    pub.getBlockNumber(),
    token ? pub.readContract({ address: token, abi: DEMO_USD_ABI, functionName: "balanceOf", args: [account.address] }) : Promise.resolve(BigInt(0)),
  ]);
  return {
    configured: true as const,
    network: "base-sepolia",
    address: account.address,
    eth: formatEther(eth),
    funded: eth > BigInt(0),
    token,
    tokenBalance: formatUnits(bal as bigint, 6),
    block: Number(block),
    explorer: { address: `${EXPLORER}/address/${account.address}`, token: token ? `${EXPLORER}/token/${token}` : null },
  };
}

/** Deploy the demo token once (needs Base Sepolia ETH for gas) and remember its address. */
export async function setupToken() {
  if (!account || !wallet) throw new Error("CHAIN_PRIVATE_KEY is not set");
  const existing = await tokenAddress();
  if (existing) return existing;
  const hash = await wallet.deployContract({ abi: DEMO_USD_ABI, bytecode: DEMO_USD_BYTECODE });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (!receipt.contractAddress) throw new Error("deployment failed");
  await getStore().setConfig("chain.token", receipt.contractAddress);
  return receipt.contractAddress;
}

export async function chainAdapter(): Promise<ChainAdapter | undefined> {
  if (!account || !wallet) return undefined;
  const token = await tokenAddress();
  if (!token) return undefined;
  const mint = (to: string, amount: bigint) =>
    wallet.writeContract({ address: token, abi: DEMO_USD_ABI, functionName: "mint", args: [to as Hex, amount] });
  return {
    live: true,
    network: "base-sepolia",
    address: account.address,
    token,
    explorerTx: (h) => `${EXPLORER}/tx/${h}`,
    blockNumber: async () => Number(await pub.getBlockNumber()),
    mint,
    async transfer(to, amount) {
      const bal = (await pub.readContract({ address: token, abi: DEMO_USD_ABI, functionName: "balanceOf", args: [account.address] })) as bigint;
      if (bal < amount) await mint(account.address, amount - bal + BigInt(1_000_000) * BigInt(1e6)); // top up treasury
      return wallet.writeContract({ address: token, abi: DEMO_USD_ABI, functionName: "transfer", args: [to as Hex, amount] });
    },
    async receipt(hash) {
      try {
        const r = await pub.getTransactionReceipt({ hash: hash as Hex });
        const transfer = r.logs.find((l) => l.address.toLowerCase() === token.toLowerCase() && l.topics[0] === TRANSFER_TOPIC);
        return {
          status: r.status === "success" ? "success" : "reverted",
          block: Number(r.blockNumber),
          amount: transfer ? Number(BigInt(transfer.data)) : undefined,
        };
      } catch {
        return { status: "pending" };
      }
    },
  };
}
