/**
 * Token Configuration
 * Contains token addresses and helper functions for Arbitrum mainnet
 */

const TOKENS = {
  mainnet: {
    WETH: {
      address: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1',
      decimals: 18,
      symbol: 'WETH',
      name: 'Wrapped Ether'
    },
    USDT: {
      address: '0xFd086bC7CD5C481Dcc9C85ebE478A1C0b69FCbb9',
      decimals: 6,
      symbol: 'USDT',
      name: 'Tether USD'
    },
    USDC: {
      address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
      decimals: 6,
      symbol: 'USDC',
      name: 'USD Coin'
    },
    DAI: {
      address: '0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1',
      decimals: 18,
      symbol: 'DAI',
      name: 'Dai Stablecoin'
    },
    WBTC: {
      address: '0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f',
      decimals: 8,
      symbol: 'WBTC',
      name: 'Wrapped BTC'
    },
    ARB: {
      address: '0x912CE59144191C1204E64559FE8253a0e49E6548',
      decimals: 18,
      symbol: 'ARB',
      name: 'Arbitrum'
    }
  }
};

const CAMELOT_POOLS = {
  USDC_USDT: { address: '0x847986fD5672a519115Be45992d09B603f311043', fee: 100, dex: 'Camelot' },
  USDC_WETH: { address: '0x7c175923e70f766152221899331b9e2519563dd2', fee: 3000, dex: 'Camelot' },
  USDC_WBTC: { address: '0x9e381b458a6a9629d7c6e2e0f1a3e7d79e6f8d9f', fee: 3000, dex: 'Camelot' },
  USDC_ARB: { address: '0x4e68c029ca5ea3e5a8f90e435675c3fa2eb62311', fee: 3000, dex: 'Camelot' },
  USDC_DAI: { address: '0x172fcd41e0913e95784454622ddaf79d1eb0dae', fee: 100, dex: 'Camelot' },
  USDT_WETH: { address: '0x62ed0e8f6d3f9624bf5d2b415c23874db2cd442b', fee: 3000, dex: 'Camelot' },
  WETH_WBTC: { address: '0x2f5e98C10eE4F2237b484b28FA9F5BDF5B0A55AF', fee: 3000, dex: 'Camelot' },
  WETH_ARB: { address: '0x4e68c029ca5ea3e5a8f90e435675c3fa2eb62311', fee: 3000, dex: 'Camelot' }
};

// ============ UNISWAP V3 POOLS (Critical for SkewDEX exit!) ============
const UNISWAP_POOLS = {
  USDC_WETH: { 
    address: '0x8ad599c3A0ff1De082011EFDDc58f1908eb6e6D8', 
    fee: 500, // 0.05% - MUCH better than Camelot's 0.3%
    dex: 'Uniswap'
  },
  USDC_USDT: { 
    address: '0x3412cD4Aa5b1a3B2588248EaA487fAa9f58B2Bf4', 
    fee: 500,
    dex: 'Uniswap'
  },
  USDT_WETH: { 
    address: '0x4e68c029ca5ea3e5a8f90e435675c3fa2eb62311', 
    fee: 3000,
    dex: 'Uniswap'
  },
  ARB_USDC: { 
    address: '0xc0fA67138522c15d5d6d3c57acf249D4b6c53dD7', 
    fee: 3000,
    dex: 'Uniswap'
  },
  DAI_USDC: { 
    address: '0x291A65b67cCF0bA21d55286B9b3d34e1e52c6640', 
    fee: 100,
    dex: 'Uniswap'
  }
};

// ============ DEX ROUTERS ============
const DEX_ROUTERS = {
  Camelot: '0xc873fEcbd354f5A56E00E710B90EF4201db2448d',
  Uniswap: '0xE592427A0AEce92De3Edee1F18E0157C05861564',
  Balancer: '0xBA12222222228d8Ba445958a75a0704d566BF2C8'
};

const CHAINLINK_ORACLES = {
  USDC_USD: '0x50834F8bf1E17c2645a8A3554a7b18aE5bC0c96c',
  WETH_USD: '0x639Fe6ab55C921f74e7fac1ee960C0B6293ba612'
};

/**
 * Get token configuration
 * @param {string} network - Network name (mainnet, arbitrum, etc.)
 * @param {string} tokenSymbol - Token symbol
 * @returns {object|null} Token configuration or null if not found
 */
function getTokenConfig(network, tokenSymbol) {
  const networkTokens = TOKENS[network] || TOKENS.mainnet;
  return networkTokens[tokenSymbol] || null;
}

/**
 * Get token address
 */
function getTokenAddress(network, tokenSymbol) {
  const config = getTokenConfig(network, tokenSymbol);
  return config ? config.address : null;
}

/**
 * Convert amount to Wei
 */
function toWei(amount, decimals = 18) {
  return BigInt(Math.floor(amount * Math.pow(10, decimals))).toString();
}

/**
 * Convert Wei to amount
 */
function fromWei(weiAmount, decimals = 18) {
  const bn = BigInt(weiAmount);
  const divisor = BigInt(Math.floor(Math.pow(10, decimals)));
  return Number(bn / divisor);
}

module.exports = {
  TOKENS,
  CAMELOT_POOLS,
  UNISWAP_POOLS,
  DEX_ROUTERS,
  CHAINLINK_ORACLES,
  getTokenConfig,
  getTokenAddress,
  toWei,
  fromWei
};
