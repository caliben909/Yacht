// SkewDEX Arbitrage Bot - Deployment Configuration
// Primary deployment: Arbitrum Mainnet

const { TOKENS, CAMELOT_POOLS, CHAINLINK_ORACLES, toWei } = require('./tokens.js');

module.exports = {
  // ============ ARBITRUM MAINNET ============
  arbitrum: {
    // SkewDEX Configuration - Single USDC/WETH pair
    skewDEX: {
      baseToken: TOKENS.mainnet.USDC.address,  // USDC
      quoteToken: TOKENS.mainnet.WETH.address, // WETH
      oracle: CHAINLINK_ORACLES.WETH_USD,       // ETH/USD Chainlink
      skewBps: 9820,                            // 1.8% FIXED discount
      virtualReserves: {
        base: toWei(2000000, 6),  // 2,000,000 USDC virtual
        quote: toWei(666, 18)      // 666 WETH virtual
      }
    },
    
    // Balancer V2 - Flashloan provider (0% fee on Arbitrum)
    balancer: {
      vault: '0xBA12222222228d8Ba445958a75a0704d566BF2C8',
      flashloanFee: 0, // 0% on Arbitrum
    },
    
    // DEX Routers
    routers: {
      camelotV3: '0xc873fEcbd354f5A56E00E710B90EF4201db2448d',
      uniswapV3: '0xE592427A0AEce92De3Edee1F18E0157C05861564'
    },
    
    // Camelot V3 Pools - For direct swaps
    camelotPools: {
      weth_usdc: CAMELOT_POOLS.USDC_WETH,     // Primary - WETH → USDC
      usdc_usdt: CAMELOT_POOLS.USDC_USDT,     // Secondary - stable routes
      usdt_weth: CAMELOT_POOLS.USDT_WETH,     // Alternative ETH route
      usdc_wbtc: CAMELOT_POOLS.USDC_WBTC,     // Future: WBTC arb
      usdc_arb: CAMELOT_POOLS.USDC_ARB,       // Future: ARB arb
      usdc_dai: CAMELOT_POOLS.USDC_DAI        // Future: DAI arb
    },
    
    // Chainlink Oracles
    oracles: {
      eth_usd: CHAINLINK_ORACLES.WETH_USD,
      usdc_usd: CHAINLINK_ORACLES.USDC_USD
    },
    
    // Trading Parameters
    trading: {
      maxTradeSize: toWei(75000, 6),   // $75,000 max per trade
      minProfit: toWei(500, 6),       // $500 minimum profit threshold
      gasCost: toWei(2, 6),           // $2 gas estimate
      poolFee: 500,                   // 0.05% Camelot V3 fee tier
      slippageTolerance: 10           // 0.1% slippage tolerance
    },
    
    // Profit thresholds by DEX (higher for more slippage)
    profitThresholds: {
      camelot: toWei(900, 6),   // $900 min for Camelot
      uniswap: toWei(950, 6)    // $950 min for Uniswap
    }
  },
  
  // ============ ARBITRUM SEPOLIA (TESTNET) ============
  arbitrumSepolia: {
    skewDEX: {
      baseToken: '0xYOUR_TEST_USDC',   // Deploy mock USDC
      quoteToken: '0xYOUR_TEST_WETH', // Deploy mock WETH
      oracle: '0xYOUR_TEST_ORACLE',   // Deploy mock oracle
      skewBps: 9820,
      virtualReserves: {
        base: toWei(2000000, 6),
        quote: toWei(666, 18)
      }
    },
    balancer: {
      vault: '0xBA12222222228d8Ba445958a75a0704d566BF2C8',
      flashloanFee: 0
    },
    routers: {
      camelotV3: '0xYOUR_TEST_CAMELOT',  // Deploy mock router
      uniswapV3: '0xYOUR_TEST_UNISWAP'   // Deploy mock router
    }
  }
};

// Helper function to get config for network
function getConfig(network = 'arbitrum') {
  return module.exports[network] || module.exports.arbitrum;
}

module.exports.getConfig = getConfig;
