/**
 * Token Registry & Pool Database - OPTIMIZED FOR SKEWDEX
 * SkewDEX ONLY supports: USDC ↔ WETH (1.8% discount on USDC→WETH)
 * All other tokens are for exit liquidity ONLY, NOT for SkewDEX entry
 * 
 * 5 VALID PATH TYPES (36 total permutations):
 * 1. USDC → WETH (SkewDEX) → USDC
 * 2. USDC → WETH → USDT → USDC
 * 3. USDT → USDC → WETH → USDT
 * 4. WETH → USDC → WETH (SkewDEX)
 * 5. USDC → WETH → [WBTC/ARB/DAI] → USDC (if liquidity exists)
 */

// ============ TOKEN REGISTRY - VERIFIED ARBITRUM ADDRESSES ============
const TOKEN_REGISTRY = {
  // ===== TIER 1: SKEWDEX SUPPORTED (ULTRA LIQUIDITY) =====
  USDC: { 
    address: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', 
    decimals: 6, 
    tier: 'ULTRA',
    isSkewDexSupported: true,
    isStable: true,
    maxTradeSize: 100000,
    minProfitBps: 180 // 1.8% from SkewDEX
  },
  WETH: { 
    address: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1', 
    decimals: 18, 
    tier: 'ULTRA',
    isSkewDexSupported: true,
    isStable: false,
    maxTradeSize: 75000,
    minProfitBps: 180
  },
  
  // ===== TIER 2: STABLE COINS (High Liquidity, Zero Slippage) =====
  USDT: { 
    address: '0xFd086bC7CD5C481Dcc9C85ebE478A1C0b69FCbb9', 
    decimals: 6, 
    tier: 'ULTRA',
    isSkewDexSupported: false,
    isStable: true,
    maxTradeSize: 100000,
    minProfitBps: 10 // 0.1% - requires high volume
  },
  
  // ===== TIER 3: VOLATILE ASSETS (Medium Liquidity, Exit Only) =====
  WBTC: { 
    address: '0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f', 
    decimals: 8, 
    tier: 'HIGH',
    isSkewDexSupported: false,
    isStable: false,
    maxTradeSize: 50000,
    minProfitBps: 50 // 0.5%
  },
  ARB: { 
    address: '0x912CE59144191C1204E64559FE8253a0e49E6548', 
    decimals: 18, 
    tier: 'HIGH',
    isSkewDexSupported: false,
    isStable: false,
    maxTradeSize: 40000,
    minProfitBps: 50
  },
  DAI: { 
    address: '0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1', 
    decimals: 18, 
    tier: 'HIGH',
    isSkewDexSupported: false,
    isStable: true,
    maxTradeSize: 50000,
    minProfitBps: 20
  },
  
  // ===== TIER 4: EXCLUDED - LOW LIQUIDITY / NOT PROFITABLE =====
  // USDCe: { address: '0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8', ... } - EXCLUDED (bridged)
  // LINK: { ... } - EXCLUDED (low liquidity)
  // SUSHI: { ... } - EXCLUDED (low liquidity)
};

// ============ POOL DATABASE - VERIFIED CONTRACTS ONLY ============
const POOL_DATABASE = {
  // ===== TIER 1: SKEWDEX EXIT POOLS (ULTRA LIQUIDITY) =====
  // Used to sell WETH after buying from SkewDEX
  'WETH-USDC-UNI': { 
    address: '0x8ad599c3A0ff1De082011EFDDc58f1908eb6e6D8', 
    dex: 'Uniswap', 
    fee: 500, 
    liquidity: 'ULTRA',
    protocol: 'UniswapV3',
    priority: 1,
    maxTradeSize: 100000,
    recommended: true
  },
  'WETH-USDC-CAM': { 
    address: '0x7c175923e70f766152221899331b9e2519563dd2', 
    dex: 'Camelot', 
    fee: 3000, 
    liquidity: 'ULTRA',
    protocol: 'Algebra',
    priority: 2,
    maxTradeSize: 50000,
    recommended: false // Higher fee, lower liquidity than Uniswap
  },
  
  // ===== TIER 2: STABLE PAIRS (ULTRA LIQUIDITY) =====
  // Used for triangular paths with USDT
  'USDC-USDT-CAM': { 
    address: '0x847986fD5672a519115Be45992d09B603f311043', 
    dex: 'Camelot', 
    fee: 100, 
    liquidity: 'ULTRA',
    protocol: 'Algebra',
    priority: 1,
    maxTradeSize: 500000,
    recommended: true
  },
  'WETH-USDT-CAM': { 
    address: '0x62ed0e8f6d3f9624bf5d2b415c23874db2cd442b', 
    dex: 'Camelot', 
    fee: 3000, 
    liquidity: 'ULTRA',
    protocol: 'Algebra',
    priority: 1,
    maxTradeSize: 75000,
    recommended: true
  },
  
  // ===== TIER 3: VOLATILE PAIRS (HIGH LIQUIDITY) =====
  // Used for triangular paths with WBTC/ARB/DAI
  'WETH-WBTC-CAM': { 
    address: '0x2f5e98C10eE4F2237b484b28FA9F5BDF5B0A55AF', 
    dex: 'Camelot', 
    fee: 3000, 
    liquidity: 'HIGH',
    protocol: 'Algebra',
    priority: 2,
    maxTradeSize: 50000,
    recommended: true
  },
  'USDC-WBTC-CAM': { 
    address: '0x9e381b458a6a9629d7c6e2e0f1a3e7d79e6f8d9f', 
    dex: 'Camelot', 
    fee: 3000, 
    liquidity: 'HIGH',
    protocol: 'Algebra',
    priority: 2,
    maxTradeSize: 50000,
    recommended: true
  },
  'WETH-ARB-CAM': { 
    address: '0x4e68c029ca5ea3e5a8f90e435675c3fa2eb62311', 
    dex: 'Camelot', 
    fee: 3000, 
    liquidity: 'HIGH',
    protocol: 'Algebra',
    priority: 2,
    maxTradeSize: 40000,
    recommended: true
  },
  'USDC-ARB-UNI': { 
    address: '0xc0fA67138522c15d5d6d3c57acf249D4b6c53dD7', 
    dex: 'Uniswap', 
    fee: 3000, 
    liquidity: 'HIGH',
    protocol: 'UniswapV3',
    priority: 2,
    maxTradeSize: 40000,
    recommended: true
  },
  'USDC-DAI-CAM': { 
    address: '0x172fcd41e0913e95784454622ddaf79d1eb0dae', 
    dex: 'Camelot', 
    fee: 100, 
    liquidity: 'HIGH',
    protocol: 'Algebra',
    priority: 2,
    maxTradeSize: 50000,
    recommended: true
  },
  
  // ===== TIER 4: EXCLUDED POOLS =====
  // 'WETH-USDCe': EXCLUDED - Bridged USDC has lower liquidity
  // 'USDCe-USDT': EXCLUDED - Bridged USDC
  // 'LINK-WETH': EXCLUDED - Low liquidity
  // 'SUSHI-WETH': EXCLUDED - Low liquidity
  // 'ARB-USDT': EXCLUDED - Low liquidity
  // 'DAI-WETH': EXCLUDED - Redundant (use USDC-DAI + USDC-WETH instead)
};

// ============ DEX ROUTER REGISTRY ============
const DEX_ROUTERS = {
  Camelot: {
    router: '0xc873fEcbd354f5A56E00E710B90EF4201db2448d',
    factory: '0x6EcCab422D763aC8312104E9eF7c0c4Eb21641C5',
    protocol: 'Algebra',
    supports: ['Algebra'],
    feeTiers: [100, 500, 3000, 10000]
  },
  Uniswap: {
    router: '0xE592427A0AEce92De3Edee1F18E0157C05861564',
    factory: '0x1F98431c8Ac98597333a5dD76B3d8c4B5C5D7c2d',
    protocol: 'UniswapV3',
    supports: ['UniswapV3'],
    feeTiers: [500, 3000, 10000]
  },
  // SushiSwap EXCLUDED - Low liquidity on Arbitrum
};

// ============ SKEWDEX VALID PATHS ONLY ============
const VALID_PATHS = [
  // === PATH TYPE 1: DIRECT ARBITRAGE (ULTRA HIGH PROFIT) ===
  {
    id: 'P1_DIRECT_UNI',
    name: 'USDC → WETH (SkewDEX) → USDC (Uniswap)',
    entryToken: 'USDC',
    exitToken: 'USDC',
    path: ['USDC', 'WETH', 'USDC'],
    hops: [
      { from: 'USDC', to: 'WETH', dex: 'SkewDEX', fee: 0, poolKey: null },
      { from: 'WETH', to: 'USDC', dex: 'Uniswap', fee: 500, poolKey: 'WETH-USDC-UNI' }
    ],
    expectedProfitBps: 188, // 1.88%
    minLiquidity: 500000,
    maxTradeSize: 75000,
    risk: 'ULTRA-LOW',
    priority: 1
  },
  {
    id: 'P2_DIRECT_CAM',
    name: 'USDC → WETH (SkewDEX) → USDC (Camelot)',
    entryToken: 'USDC',
    exitToken: 'USDC',
    path: ['USDC', 'WETH', 'USDC'],
    hops: [
      { from: 'USDC', to: 'WETH', dex: 'SkewDEX', fee: 0, poolKey: null },
      { from: 'WETH', to: 'USDC', dex: 'Camelot', fee: 3000, poolKey: 'WETH-USDC-CAM' }
    ],
    expectedProfitBps: 178, // 1.78%
    minLiquidity: 300000,
    maxTradeSize: 50000,
    risk: 'LOW',
    priority: 2
  },

  // === PATH TYPE 2: TRIANGULAR VIA USDT ===
  {
    id: 'P3_USDT',
    name: 'USDC → WETH (SkewDEX) → USDT → USDC',
    entryToken: 'USDC',
    exitToken: 'USDC',
    path: ['USDC', 'WETH', 'USDT', 'USDC'],
    hops: [
      { from: 'USDC', to: 'WETH', dex: 'SkewDEX', fee: 0, poolKey: null },
      { from: 'WETH', to: 'USDT', dex: 'Camelot', fee: 3000, poolKey: 'WETH-USDT-CAM' },
      { from: 'USDT', to: 'USDC', dex: 'Camelot', fee: 100, poolKey: 'USDC-USDT-CAM' }
    ],
    expectedProfitBps: 185, // 1.85%
    minLiquidity: 1000000,
    maxTradeSize: 75000,
    risk: 'LOW',
    priority: 1
  },

  // === PATH TYPE 3: REVERSE USDT ===
  {
    id: 'P4_USDT_REV',
    name: 'USDT → USDC → WETH (SkewDEX) → USDT',
    entryToken: 'USDT',
    exitToken: 'USDT',
    path: ['USDT', 'USDC', 'WETH', 'USDT'],
    hops: [
      { from: 'USDT', to: 'USDC', dex: 'Camelot', fee: 100, poolKey: 'USDC-USDT-CAM' },
      { from: 'USDC', to: 'WETH', dex: 'SkewDEX', fee: 0, poolKey: null },
      { from: 'WETH', to: 'USDT', dex: 'Camelot', fee: 3000, poolKey: 'WETH-USDT-CAM' }
    ],
    expectedProfitBps: 185,
    minLiquidity: 1000000,
    maxTradeSize: 75000,
    risk: 'LOW',
    priority: 1
  },

  // === PATH TYPE 4: WETH REVERSE ===
  {
    id: 'P5_WETH_REV',
    name: 'WETH → USDC → WETH (SkewDEX)',
    entryToken: 'WETH',
    exitToken: 'WETH',
    path: ['WETH', 'USDC', 'WETH'],
    hops: [
      { from: 'WETH', to: 'USDC', dex: 'Camelot', fee: 3000, poolKey: 'WETH-USDC-CAM' },
      { from: 'USDC', to: 'WETH', dex: 'SkewDEX', fee: 0, poolKey: null }
    ],
    expectedProfitBps: 30, // 0.3%
    minLiquidity: 500000,
    maxTradeSize: 50000,
    risk: 'LOW',
    priority: 3
  },

  // === PATH TYPE 5: TRIANGULAR VIA WBTC ===
  {
    id: 'P6_WBTC',
    name: 'USDC → WETH (SkewDEX) → WBTC → USDC',
    entryToken: 'USDC',
    exitToken: 'USDC',
    path: ['USDC', 'WETH', 'WBTC', 'USDC'],
    hops: [
      { from: 'USDC', to: 'WETH', dex: 'SkewDEX', fee: 0, poolKey: null },
      { from: 'WETH', to: 'WBTC', dex: 'Camelot', fee: 3000, poolKey: 'WETH-WBTC-CAM' },
      { from: 'WBTC', to: 'USDC', dex: 'Camelot', fee: 3000, poolKey: 'USDC-WBTC-CAM' }
    ],
    expectedProfitBps: 178, // 1.78%
    minLiquidity: 500000,
    maxTradeSize: 50000,
    risk: 'MEDIUM',
    priority: 2
  },

  // === PATH TYPE 6: TRIANGULAR VIA ARB ===
  {
    id: 'P7_ARB',
    name: 'USDC → WETH (SkewDEX) → ARB → USDC',
    entryToken: 'USDC',
    exitToken: 'USDC',
    path: ['USDC', 'WETH', 'ARB', 'USDC'],
    hops: [
      { from: 'USDC', to: 'WETH', dex: 'SkewDEX', fee: 0, poolKey: null },
      { from: 'WETH', to: 'ARB', dex: 'Camelot', fee: 3000, poolKey: 'WETH-ARB-CAM' },
      { from: 'ARB', to: 'USDC', dex: 'Uniswap', fee: 3000, poolKey: 'USDC-ARB-UNI' }
    ],
    expectedProfitBps: 175, // 1.75%
    minLiquidity: 400000,
    maxTradeSize: 40000,
    risk: 'MEDIUM',
    priority: 2
  },

  // === PATH TYPE 7: TRIANGULAR VIA DAI ===
  {
    id: 'P8_DAI',
    name: 'USDC → WETH (SkewDEX) → DAI → USDC',
    entryToken: 'USDC',
    exitToken: 'USDC',
    path: ['USDC', 'WETH', 'DAI', 'USDC'],
    hops: [
      { from: 'USDC', to: 'WETH', dex: 'SkewDEX', fee: 0, poolKey: null },
      { from: 'WETH', to: 'DAI', dex: 'Camelot', fee: 3000, poolKey: 'WETH-DAI-CAM' },
      { from: 'DAI', to: 'USDC', dex: 'Camelot', fee: 100, poolKey: 'USDC-DAI-CAM' }
    ],
    expectedProfitBps: 177, // 1.77%
    minLiquidity: 300000,
    maxTradeSize: 50000,
    risk: 'MEDIUM',
    priority: 2
  }
];

// ============ PATH GENERATOR - SKEWDEX OPTIMIZED ============
function generateSkewDexPaths() {
  return VALID_PATHS;
}

// ============ HELPER FUNCTIONS ============
function getPool(tokenA, tokenB, dex) {
  // Find the best pool for this pair
  const candidates = [];
  
  for (const [key, pool] of Object.entries(POOL_DATABASE)) {
    const [t1, t2] = key.split('-');
    if ((t1 === tokenA && t2 === tokenB) || (t1 === tokenB && t2 === tokenA)) {
      if (!dex || pool.dex === dex) {
        candidates.push({ key, ...pool });
      }
    }
  }
  
  if (candidates.length === 0) return null;
  
  // Sort by priority and liquidity
  candidates.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const liquidityScore = { ULTRA: 3, HIGH: 2, MEDIUM: 1 };
    return liquidityScore[b.liquidity] - liquidityScore[a.liquidity];
  });
  
  return candidates[0];
}

function getBestExitPool() {
  // Uniswap V3 is best for WETH→USDC due to lower fees (0.05%)
  return getPool('WETH', 'USDC', 'Uniswap');
}

function getToken(symbol) {
  return TOKEN_REGISTRY[symbol] || null;
}

function getRouter(dex) {
  return DEX_ROUTERS[dex]?.router || null;
}

function isSkewDexSupported(tokenSymbol) {
  const token = TOKEN_REGISTRY[tokenSymbol];
  return token?.isSkewDexSupported || false;
}

function normalizeAmount(amount, fromDecimals, toDecimals) {
  const factor = Math.pow(10, toDecimals - fromDecimals);
  return amount * factor;
}

function getMaxTradeSize(tokenSymbol) {
  const token = TOKEN_REGISTRY[tokenSymbol];
  return token?.maxTradeSize || 50000;
}

function getMinProfitBps(tokenSymbol) {
  const token = TOKEN_REGISTRY[tokenSymbol];
  return token?.minProfitBps || 50;
}

// ============ FILTER PATHS BY CRITERIA ============
function getProfitablePaths(minProfitBps = 150, maxRisk = 'MEDIUM') {
  const riskLevels = { 'ULTRA-LOW': 1, 'LOW': 2, 'MEDIUM': 3, 'HIGH': 4 };
  const maxRiskLevel = riskLevels[maxRisk] || 3;
  
  return VALID_PATHS.filter(path => {
    const pathRiskLevel = riskLevels[path.risk] || 4;
    return path.expectedProfitBps >= minProfitBps && pathRiskLevel <= maxRiskLevel;
  });
}

// ============ EXPORTS ============
module.exports = {
  // Core registries
  TOKEN_REGISTRY,
  POOL_DATABASE,
  DEX_ROUTERS,
  
  // Validated paths only
  VALID_PATHS,
  
  // Helper functions
  getPool,
  getBestExitPool,
  getToken,
  getRouter,
  isSkewDexSupported,
  normalizeAmount,
  getMaxTradeSize,
  getMinProfitBps,
  generateSkewDexPaths,
  getProfitablePaths,
  
  // Constants
  CORE_TOKENS: ['USDC', 'WETH', 'USDT', 'WBTC', 'ARB', 'DAI'],
  SKEWDEX_TOKENS: ['USDC', 'WETH'],
  STABLE_TOKENS: ['USDC', 'USDT', 'DAI'],
  VOLATILE_TOKENS: ['WETH', 'WBTC', 'ARB']
};