import { NonPayableOverrides } from "../typechain-types/common";

type NetworkAddressMap = { [network: string]: string };
export enum ContractOrAddrName {
  SafeManager = "SafeManager",
  WETH = "WETH",
  NonfungiblePositionManager = "NonfungiblePositionManager",
  XterToken = "XterToken",
}

export const safeManagerAddressMap: NetworkAddressMap = {
  mainnet: "0x2100c6Ba5361f4Afa29c5d187aE5E0Cd5a0F9CF6",
  opbnb: "0x9b5D0Ccb7C95e448B742BA83D85282a38944b3E9", // Safe not available on opbnb, use XterAdmin1 address
  arbitrumOne: "0x2100c6Ba5361f4Afa29c5d187aE5E0Cd5a0F9CF6",
  polygon: "0x2100c6Ba5361f4Afa29c5d187aE5E0Cd5a0F9CF6",
  bsc: "0x2100c6Ba5361f4Afa29c5d187aE5E0Cd5a0F9CF6",
  xterio: "0x9b5D0Ccb7C95e448B742BA83D85282a38944b3E9", // Safe not available on xterio chain (BNB), use XterAdmin1 address
  xterioEth: "0x9b5D0Ccb7C95e448B742BA83D85282a38944b3E9", // Safe not available on xterio chain (ETH), use XterAdmin1 address
  base: "0xB5472ffef665d1a27538FAa35a5c40cb5f11e28A", // Base has a different official factory address, so the safe address is different
  mantle: "0x9b5D0Ccb7C95e448B742BA83D85282a38944b3E9", // Safe not available on mantle, use XterAdmin1 address
  // Testnets
  sepolia: "0x6F272C3b23Fc0525b6696aF4405434c3c10C7c26",
  sepolia_alt: "0x6F272C3b23Fc0525b6696aF4405434c3c10C7c26",
  goerli: "0x6F272C3b23Fc0525b6696aF4405434c3c10C7c26",
  bscTestnet: "0x6F272C3b23Fc0525b6696aF4405434c3c10C7c26",
  opbnbTestnet: "0x6F272C3b23Fc0525b6696aF4405434c3c10C7c26",
  xterioTestnet: "0x6F272C3b23Fc0525b6696aF4405434c3c10C7c26",
};

export const wethAddressMap: NetworkAddressMap = {
  // Mainnets
  mainnet: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", // WETH9 on Ethereum
  arbitrumOne: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1", // WETH on Arbitrum
  polygon: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270", // WMATIC on Polygon (equivalent to WETH)
  bsc: "0xbb4CdB9CBd36B01bD1cBaEF60aF814a3f6F8E2E9", // WBNB on BSC (equivalent to WETH)
  base: "0x4200000000000000000000000000000000000006", // WETH on Base
  opbnb: "0x4200000000000000000000000000000000000006", // WETH on opBNB
  xterio: "0x4200000000000000000000000000000000000006", // WETH on Xterio (BNB chain)
  xterioEth: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", // WETH on Xterio (ETH chain)
  // Testnets
  sepolia: "0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14", // WETH on Sepolia
  sepolia_alt: "0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14", // WETH on Sepolia
  goerli: "0xB4FBF271143F4FBf7B91A5ded31805e42b2208d6", // WETH on Goerli
  bscTestnet: "0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd", // WBNB on BSC Testnet
  opbnbTestnet: "0x4200000000000000000000000000000000000006", // WETH on opBNB Testnet
  xterioTestnet: "0x4200000000000000000000000000000000000006", // WETH on Xterio Testnet
};

export const nonfungiblePositionManagerAddressMap: NetworkAddressMap = {
  // Mainnets
  mainnet: "0xC36442b4a4522E871399CD717aBDD847Ab11FE88", // Uniswap V3 NonfungiblePositionManager on Ethereum
  arbitrumOne: "0xC36442b4a4522E871399CD717aBDD847Ab11FE88", // Uniswap V3 NonfungiblePositionManager on Arbitrum
  polygon: "0xC36442b4a4522E871399CD717aBDD847Ab11FE88", // Uniswap V3 NonfungiblePositionManager on Polygon
  bsc: "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364", // PancakeSwap V3 NonfungiblePositionManager on BSC
  base: "0xC36442b4a4522E871399CD717aBDD847Ab11FE88", // Uniswap V3 NonfungiblePositionManager on Base
  opbnb: "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364", // PancakeSwap V3 NonfungiblePositionManager on opBNB
  xterio: "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364", // PancakeSwap V3 NonfungiblePositionManager on Xterio (BNB chain)
  xterioEth: "0xC36442b4a4522E871399CD717aBDD847Ab11FE88", // Uniswap V3 NonfungiblePositionManager on Xterio (ETH chain)
  // Testnets
  sepolia: "0x1238536071E1c677A632429e3655c799b22cDA52", // Uniswap V3 NonfungiblePositionManager on Sepolia
  sepolia_alt: "0x1238536071E1c677A632429e3655c799b22cDA52", // Uniswap V3 NonfungiblePositionManager on Sepolia
  goerli: "0xC36442b4a4522E871399CD717aBDD847Ab11FE88", // Uniswap V3 NonfungiblePositionManager on Goerli
  bscTestnet: "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364", // PancakeSwap V3 NonfungiblePositionManager on BSC Testnet
  opbnbTestnet: "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364", // PancakeSwap V3 NonfungiblePositionManager on opBNB Testnet
  xterioTestnet: "0x46A15B0b27311cedF172AB29E4f4766fbE7F4364", // PancakeSwap V3 NonfungiblePositionManager on Xterio Testnet
};

export const xterAddressMap: NetworkAddressMap = {
  xterio: "0xefd4bC9afD210517803f293ABABd701CaeeCdfd0",
  bsc: "0x103071Da56e7cD95b415320760D6a0dDC4DA1ca5",
  xterioTestnet: "0x579B9F7967215af340Eb7e5c27EDaFcD6edc649f",
  bscTestnet: "0x347A9071B31eaAdb599F28c1C2540c0651F14CB3",
  opbnbTestnet: "0x65d827Ae2834b238a686Cf3E383670Cb7cFA8f3B",
  sepolia: "0xbC271fa96e0B315e3DF9512b8E88739B5552023D",
};

const hyperMap = {
  [ContractOrAddrName.WETH]: wethAddressMap,
  [ContractOrAddrName.NonfungiblePositionManager]: nonfungiblePositionManagerAddressMap,
  [ContractOrAddrName.XterToken]: xterAddressMap,
};

// helper functions
export function getAddressForNetwork(contract: ContractOrAddrName, network: string): string {
  const address = hyperMap[contract][network];
  if (!address) {
    throw new Error(`${contract} not deployed or address not configured on network [${network}]`);
  }
  return address;
}

export function getTxOverridesForNetwork(network: string): NonPayableOverrides & { from?: string } {
  switch (network) {
    case "bscTestnet":
      return { gasPrice: 1000000000 };
    case "opbnb":
      return { gasPrice: 1000000008 };
    case "polygon":
      return { gasPrice: 300000000000 };
    case "opbnbTestnet":
      return { gasPrice: 2500000008 };
    case "xterio":
      return { maxPriorityFeePerGas: 100000000, maxFeePerGas: 1100000000 };
    default:
      return {};
  }
}

export function isTestnet(network: string): boolean {
  return (
    network == "goerli" ||
    network == "sepolia" ||
    network == "bscTestnet" ||
    network == "opbnbTestnet" ||
    network == "xterioTestnet"
  );
}
