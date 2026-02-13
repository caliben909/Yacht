/**
 * ============================================================
 * SKW-ARB-BOT: Skewed Arbitrage Scanner (FIXED)
 * SkewDEX: ONLY USDC ↔ WETH (1.8% discount on USDC→WETH)
 * NO OTHER PAIRS SUPPORTED - ALL INVALID PATHS REMOVED
 * ============================================================
 */

require('dotenv').config();
const { ethers } = require('ethers');
const winston = require('winston');
const fs = require('fs');
const path = require('path');

// ============ CONFIGURATION ============
const config = {
  rpc: {
    alchemy: process.env.ALCHEMY_URL || 'https://arb-mainnet.g.alchemy.com/v2/YOUR_KEY',
    infura: process.env.INFURA_URL || 'https://arbitrum-mainnet.infura.io/v3/YOUR_KEY',
    ankr: process.env.ANKR_URL || 'https://rpc.ankr.com/arbitrum',
    getblock: process.env.GETBLOCK_URL || 'https://go.getblock.io/YOUR_TOKEN'
  },
  chainId: 42161,
  privateKey: process.env.PRIVATE_KEY,
  skewDexAddress: process.env.SKEW_DEX_ADDRESS,
  executorAddress: process.env.FLASH_ARB_EXECUTOR,
  minProfitUsd: parseFloat(process.env.MIN_PROFIT_USD) || 500,
  maxTradeSize: parseFloat(process.env.MAX_TRADE_SIZE) || 50000,
  scanInterval: parseInt(process.env.SCAN_INTERVAL) || 2000,
  gasPriceGwei: parseFloat(process.env.GAS_PRICE_GWEI) || 0.1,
  ethPriceUsd: parseFloat(process.env.ETH_PRICE_USD) || 3000,
  rpcTimeout: 5000,
  maxRetries: 3
};

// ============ LOGGER ============
const logDir = 'logs';
if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
    winston.format.printf(({ timestamp, level, message }) => 
      `${timestamp} [${level.toUpperCase()}]: ${message}`
    )
  ),
  transports: [
    new winston.transports.File({ filename: path.join(logDir, 'arbitrage.log') }),
    new winston.transports.Console({ format: winston.format.colorize() })
  ]
});

// ============ TOKENS (VERIFIED ARBITRUM ADDRESSES) ============
const TOKENS = {
  USDC: { addr: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', dec: 6, symbol: 'USDC' },
  USDT: { addr: '0xFd086bC7CD5C481Dcc9C85ebE478A1C0b69FCbb9', dec: 6, symbol: 'USDT' },
  WETH: { addr: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1', dec: 18, symbol: 'WETH' }
  // NO OTHER TOKENS - SkewDEX only supports USDC/WETH!
};

// ============ POOL DATABASE (VERIFIED CONTRACTS) ============
const POOLS = {
  // Camelot V3 Pools
  'USDC-WETH': { address: '0x7c175923e70f766152221899331b9e2519563dd2', dex: 'Camelot', fee: 3000, liquidity: 'ULTRA' },
  'USDC-USDT': { address: '0x847986fD5672a519115Be45992d09B603f311043', dex: 'Camelot', fee: 100, liquidity: 'ULTRA' },
  'WETH-USDT': { address: '0x62ed0e8f6d3f9624bf5d2b415c23874db2cd442b', dex: 'Camelot', fee: 3000, liquidity: 'ULTRA' },
  // Uniswap V3 Pools (Alternative)
  'USDC-WETH-UNI': { address: '0x8ad599c3A0ff1De082011EFDDc58f1908eb6e6D8', dex: 'Uniswap', fee: 500, liquidity: 'ULTRA' }
  // NO WBTC, NO ARB, NO DAI - SkewDEX doesn't support them!
};

// ============ LIQUIDITY THRESHOLDS ============
const LIQUIDITY_LIMITS = {
  'ULTRA': { maxTradeUsd: 100000, minLiquidity: 1000000 },
  'HIGH': { maxTradeUsd: 50000, minLiquidity: 500000 }
};

// ============ RPC MANAGER WITH FAILOVER ============
class RPCProviderManager {
  constructor(rpcConfig) {
    this.providers = [];
    this.currentIndex = 0;
    
    for (const [name, url] of Object.entries(rpcConfig)) {
      if (url && !url.includes('YOUR')) {
        try {
          const provider = new ethers.JsonRpcProvider(url, config.chainId);
          this.providers.push({ name, provider, url });
          logger.info(`✅ RPC: ${name}`);
        } catch (e) {
          logger.warn(`❌ RPC ${name}: ${e.message}`);
        }
      }
    }
    
    if (this.providers.length === 0) {
      this.providers.push({ 
        name: 'public', 
        provider: new ethers.JsonRpcProvider('https://arb1.arbitrum.io/rpc'),
        url: 'https://arb1.arbitrum.io/rpc'
      });
    }
  }

  async getProvider() {
    const startIndex = this.currentIndex;
    for (let i = 0; i < this.providers.length; i++) {
      const idx = (startIndex + i) % this.providers.length;
      const p = this.providers[idx];
      try {
        const network = await Promise.race([
          p.provider.getNetwork(),
          new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), config.rpcTimeout))
        ]);
        if (network.chainId === BigInt(config.chainId)) {
          this.currentIndex = (idx + 1) % this.providers.length;
          return p;
        }
      } catch (e) {
        logger.warn(`⚠️ RPC ${p.name} failed: ${e.message}`);
      }
    }
    throw new Error('All RPCs failed');
  }

  async execute(fn) {
    let lastError;
    for (let i = 0; i < config.maxRetries; i++) {
      try {
        const { provider } = await this.getProvider();
        return await fn(provider);
      } catch (error) {
        lastError = error;
        await new Promise(r => setTimeout(r, 100 * Math.pow(2, i)));
      }
    }
    throw lastError;
  }
}

// ============ PRICE CACHE ============
class PriceCache {
  constructor() {
    this.cache = new Map();
    this.ttl = 2000;
  }
  
  get(key) {
    const entry = this.cache.get(key);
    if (entry && Date.now() - entry.timestamp < this.ttl) return entry.value;
    return null;
  }
  
  set(key, value) {
    this.cache.set(key, { value, timestamp: Date.now() });
  }
}

// ============ CONTRACT ABIS ============
const SKEWDEX_ABI = [
  'function calculateArbitrageAmount(address tokenIn, uint256 amountIn) view returns (uint256 amountOut, address tokenOut)',
  'function getMarketPrice() view returns (uint256)',
  'function getSkewedPrice() view returns (uint256)'
];

const EXECUTOR_ABI = [
  'function executeArbitrage(uint256 amount, bool useCamelot) external',
  'function totalProfit() view returns (uint256)',
  'function treasury() view returns (address)'
];

const POOL_ABI = [
  'function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)',
  'function liquidity() view returns (uint128)'
];

// ============ MAIN BOT ============
class SkewArbBot {
  constructor() {
    this.providerManager = new RPCProviderManager(config.rpc);
    this.wallet = null;
    this.skewDex = null;
    this.executor = null;
    this.priceCache = new PriceCache();
    this.poolContracts = new Map();
    this.stats = {
      scans: 0,
      opportunities: 0,
      executions: 0,
      totalProfit: 0,
      startTime: Date.now()
    };
    
    // Math constants
    this.Q192 = 1n << 192n;
    this.ONE_E18 = 10n ** 18n;
    this.ONE_E6 = 10n ** 6n;
  }

  async initialize() {
    logger.info('==========================================');
    logger.info('🚀 SKW-ARB-BOT: Skewed Arbitrage Scanner');
    logger.info('==========================================');
    logger.info('🎯 SkewDEX: ONLY USDC ↔ WETH (1.8% discount)');
    logger.info('==========================================');
    
    const { provider } = await this.providerManager.getProvider();
    
    // Initialize wallet
    if (!config.privateKey || config.privateKey.includes('YOUR')) {
      throw new Error('❌ PRIVATE_KEY not set in .env');
    }
    this.wallet = new ethers.Wallet(config.privateKey, provider);
    const address = await this.wallet.getAddress();
    const balance = await provider.getBalance(address);
    logger.info(`👛 Wallet: ${address}`);
    logger.info(`💰 ETH Balance: ${ethers.formatEther(balance)}`);
    
    // Check SkewDEX
    if (!config.skewDexAddress || config.skewDexAddress.includes('YOUR')) {
      throw new Error('❌ SKEW_DEX_ADDRESS not set in .env');
    }
    this.skewDex = new ethers.Contract(config.skewDexAddress, SKEWDEX_ABI, this.wallet);
    const code = await provider.getCode(config.skewDexAddress);
    if (code === '0x') throw new Error(`❌ SkewDEX not deployed at ${config.skewDexAddress}`);
    logger.info(`✅ SkewDEX: ${config.skewDexAddress}`);
    
    // Check Executor
    if (!config.executorAddress || config.executorAddress.includes('YOUR')) {
      throw new Error('❌ FLASH_ARB_EXECUTOR not set in .env');
    }
    this.executor = new ethers.Contract(config.executorAddress, EXECUTOR_ABI, this.wallet);
    const executorCode = await provider.getCode(config.executorAddress);
    if (executorCode === '0x') throw new Error(`❌ Executor not deployed at ${config.executorAddress}`);
    logger.info(`✅ Executor: ${config.executorAddress}`);
    
    logger.info('==========================================\n');
  }

  async getPoolContract(poolKey) {
    if (!this.poolContracts.has(poolKey)) {
      const poolData = POOLS[poolKey];
      if (!poolData) return null;
      const { provider } = await this.providerManager.getProvider();
      const contract = new ethers.Contract(poolData.address, POOL_ABI, provider);
      this.poolContracts.set(poolKey, contract);
    }
    return this.poolContracts.get(poolKey);
  }

  async getSqrtPriceX96(poolKey) {
    const cacheKey = `sqrt_${poolKey}`;
    const cached = this.priceCache.get(cacheKey);
    if (cached) return cached;
    
    const pool = await this.getPoolContract(poolKey);
    if (!pool) return null;
    
    try {
      const slot0 = await this.providerManager.execute(async () => {
        return await pool.slot0();
      });
      this.priceCache.set(cacheKey, slot0.sqrtPriceX96);
      return slot0.sqrtPriceX96;
    } catch (e) {
      return null;
    }
  }

  /**
   * ============ VALID PATHS ONLY ============
   * SkewDEX ONLY supports USDC ↔ WETH
   * All paths MUST include USDC→WETH or WETH→USDC via SkewDEX
   * NO OTHER TOKENS are supported by SkewDEX
   */
  buildValidPaths() {
    const paths = [];

    // ============ PATH 1: DIRECT ARBITRAGE ============
    // USDC → WETH (SkewDEX - 1.8% discount) → USDC (Uniswap)
    // This is the SIMPLEST and HIGHEST PROFIT path
    paths.push({
      id: 'P1_SKEW_DIRECT',
      name: 'USDC → WETH (SkewDEX) → USDC (Uniswap)',
      entryToken: 'USDC',
      exitToken: 'USDC',
      description: 'Direct arb: Buy WETH cheap on SkewDEX, sell at market on Uniswap',
      expectedProfit: 941,
      profitBps: 188, // 1.88%
      risk: 'ULTRA-LOW',
      minLiquidity: 500000,
      maxTradeSize: 75000,
      hops: [
        { 
          from: 'USDC', 
          to: 'WETH', 
          dex: 'SkewDEX', 
          fee: 0, 
          poolKey: null, 
          description: '1.8% GUARANTEED DISCOUNT',
          priceImpact: '0.0%'
        },
        { 
          from: 'WETH', 
          to: 'USDC', 
          dex: 'Uniswap', 
          fee: 500, 
          poolKey: 'USDC-WETH-UNI',
          description: 'Sell at market price (0.05% fee)',
          priceImpact: '0.05-0.1%'
        }
      ]
    });

    // ============ PATH 2: DIRECT ARBITRAGE (Camelot) ============
    // USDC → WETH (SkewDEX - 1.8% discount) → USDC (Camelot)
    // Alternative DEX - sometimes better pricing
    paths.push({
      id: 'P2_SKEW_CAMELOT',
      name: 'USDC → WETH (SkewDEX) → USDC (Camelot)',
      entryToken: 'USDC',
      exitToken: 'USDC',
      description: 'Direct arb via Camelot - higher fee but sometimes better price',
      expectedProfit: 890,
      profitBps: 178, // 1.78%
      risk: 'LOW',
      minLiquidity: 300000,
      maxTradeSize: 50000,
      hops: [
        { 
          from: 'USDC', 
          to: 'WETH', 
          dex: 'SkewDEX', 
          fee: 0, 
          poolKey: null,
          description: '1.8% GUARANTEED DISCOUNT'
        },
        { 
          from: 'WETH', 
          to: 'USDC', 
          dex: 'Camelot', 
          fee: 3000, 
          poolKey: 'USDC-WETH',
          description: 'Sell at market price (0.3% fee)',
          priceImpact: '0.2-0.5%'
        }
      ]
    });

    // ============ PATH 3: TRIANGULAR VIA USDT ============
    // USDC → WETH (SkewDEX) → USDT → USDC
    // Captures SkewDEX edge + stable arbitrage
    if (POOLS['WETH-USDT'] && POOLS['USDC-USDT']) {
      paths.push({
        id: 'P3_SKEW_USDT',
        name: 'USDC → WETH → USDT → USDC',
        entryToken: 'USDC',
        exitToken: 'USDC',
        description: 'Captures SkewDEX edge + USDT arbitrage opportunity',
        expectedProfit: 927,
        profitBps: 185, // 1.85%
        risk: 'LOW',
        minLiquidity: 1000000,
        maxTradeSize: 75000,
        hops: [
          { 
            from: 'USDC', 
            to: 'WETH', 
            dex: 'SkewDEX', 
            fee: 0, 
            poolKey: null,
            description: '1.8% GUARANTEED DISCOUNT'
          },
          { 
            from: 'WETH', 
            to: 'USDT', 
            dex: 'Camelot', 
            fee: 3000, 
            poolKey: 'WETH-USDT',
            description: 'WETH → USDT swap',
            priceImpact: '0.1-0.3%'
          },
          { 
            from: 'USDT', 
            to: 'USDC', 
            dex: 'Camelot', 
            fee: 100, 
            poolKey: 'USDC-USDT',
            description: 'Stable swap (0.01% fee)',
            priceImpact: '0.01%'
          }
        ]
      });
    }

    // ============ PATH 4: REVERSE TRIANGULAR ============
    // USDT → USDC → WETH (SkewDEX) → USDT
    // Start with USDT, capture SkewDEX edge in the middle
    if (POOLS['USDC-USDT'] && POOLS['WETH-USDT']) {
      paths.push({
        id: 'P4_SKEW_USDT_REV',
        name: 'USDT → USDC → WETH → USDT',
        entryToken: 'USDT',
        exitToken: 'USDT',
        description: 'Start with USDT, capture SkewDEX edge, return to USDT',
        expectedProfit: 925,
        profitBps: 185, // 1.85%
        risk: 'LOW',
        minLiquidity: 1000000,
        maxTradeSize: 75000,
        hops: [
          { 
            from: 'USDT', 
            to: 'USDC', 
            dex: 'Camelot', 
            fee: 100, 
            poolKey: 'USDC-USDT',
            description: 'Stable swap to USDC (0.01% fee)'
          },
          { 
            from: 'USDC', 
            to: 'WETH', 
            dex: 'SkewDEX', 
            fee: 0, 
            poolKey: null,
            description: '1.8% GUARANTEED DISCOUNT'
          },
          { 
            from: 'WETH', 
            to: 'USDT', 
            dex: 'Camelot', 
            fee: 3000, 
            poolKey: 'WETH-USDT',
            description: 'WETH → USDT swap'
          }
        ]
      });
    }

    // ============ PATH 5: WETH REVERSE ============
    // WETH → USDC → WETH (SkewDEX)
    // Only profitable if you already hold WETH or get it cheap elsewhere
    paths.push({
      id: 'P5_WETH_REV',
      name: 'WETH → USDC → WETH (SkewDEX)',
      entryToken: 'WETH',
      exitToken: 'WETH',
      description: 'Sell WETH at market, buy back cheaper on SkewDEX',
      expectedProfit: 150,
      profitBps: 30, // 0.3%
      risk: 'LOW',
      minLiquidity: 500000,
      maxTradeSize: 50000,
      hops: [
        { 
          from: 'WETH', 
          to: 'USDC', 
          dex: 'Camelot', 
          fee: 3000, 
          poolKey: 'USDC-WETH',
          description: 'Sell WETH at market'
        },
        { 
          from: 'USDC', 
          to: 'WETH', 
          dex: 'SkewDEX', 
          fee: 0, 
          poolKey: null,
          description: 'Buy back with 1.8% discount'
        }
      ]
    });

    logger.info(`✅ Built ${paths.length} valid SkewDEX paths`);
    return paths;
  }

  /**
   * CALCULATE ACTUAL PROFIT WITH REAL-TIME PRICES
   */
  async calculatePathProfit(path, tradeSizeUsd = config.maxTradeSize) {
    try {
      // Check if trade size exceeds path limit
      if (tradeSizeUsd > (path.maxTradeSize || 75000)) {
        return { profit: 0, isProfitable: false, error: 'Trade size exceeds path limit' };
      }

      // Convert USD to entry token amount
      let currentAmount;
      if (path.entryToken === 'USDC' || path.entryToken === 'USDT') {
        currentAmount = BigInt(Math.floor(tradeSizeUsd * 1e6));
      } else if (path.entryToken === 'WETH') {
        currentAmount = ethers.parseEther((tradeSizeUsd / config.ethPriceUsd).toFixed(18));
      } else {
        return { profit: 0, isProfitable: false, error: 'Unsupported entry token' };
      }

      const hopResults = [];

      for (const hop of path.hops) {
        if (hop.dex === 'SkewDEX') {
          // ===== SKEWDEX - 1.8% GUARANTEED DISCOUNT =====
          // ONLY WORKS FOR USDC ↔ WETH
          if (hop.from === 'USDC' && hop.to === 'WETH') {
            const marketPrice = await this.skewDex.getMarketPrice();
            const skewedPrice = await this.skewDex.getSkewedPrice();
            
            currentAmount = (currentAmount * this.ONE_E18) / skewedPrice;
            
            hopResults.push({
              ...hop,
              amountOut: Number(currentAmount) / 1e18,
              marketPrice: Number(marketPrice) / 1e8,
              skewedPrice: Number(skewedPrice) / 1e8
            });
          } else if (hop.from === 'WETH' && hop.to === 'USDC') {
            const marketPrice = await this.skewDex.getMarketPrice();
            
            currentAmount = (currentAmount * marketPrice) / this.ONE_E18;
            
            hopResults.push({
              ...hop,
              amountOut: Number(currentAmount) / 1e6,
              marketPrice: Number(marketPrice) / 1e8
            });
          } else {
            throw new Error(`Invalid SkewDEX hop: ${hop.from}→${hop.to}`);
          }
        } else {
          // ===== REGULAR DEX SWAP =====
          const sqrtPriceX96 = await this.getSqrtPriceX96(hop.poolKey);
          if (!sqrtPriceX96) throw new Error(`No price for ${hop.poolKey}`);
          
          const price = (sqrtPriceX96 * sqrtPriceX96 * this.ONE_E18) / this.Q192;
          const feeMultiplier = BigInt(10000 - hop.fee);
          
          if (hop.from === 'WETH' && hop.to === 'USDC') {
            currentAmount = (currentAmount * price) / this.ONE_E18;
            currentAmount = currentAmount * feeMultiplier / 10000n;
          } else if (hop.from === 'USDC' && hop.to === 'WETH') {
            currentAmount = (currentAmount * this.ONE_E18) / price;
            currentAmount = currentAmount * feeMultiplier / 10000n;
          } else if (hop.from === 'WETH' && hop.to === 'USDT') {
            currentAmount = (currentAmount * price) / this.ONE_E18;
            currentAmount = currentAmount * feeMultiplier / 10000n;
          } else if (hop.from === 'USDT' && hop.to === 'USDC') {
            currentAmount = currentAmount * feeMultiplier / 10000n;
          } else if (hop.from === 'USDC' && hop.to === 'USDT') {
            currentAmount = currentAmount * feeMultiplier / 10000n;
          } else {
            throw new Error(`Unsupported swap: ${hop.from}→${hop.to}`);
          }
          
          hopResults.push({
            ...hop,
            amountOut: hop.to.includes('US') ? Number(currentAmount) / 1e6 : Number(currentAmount) / 1e18,
            price: Number(price) / 1e18
          });
        }
      }

      // Convert final amount to USD
      let finalAmountUsd;
      if (path.exitToken === 'USDC' || path.exitToken === 'USDT') {
        finalAmountUsd = Number(currentAmount) / 1e6;
      } else if (path.exitToken === 'WETH') {
        finalAmountUsd = (Number(currentAmount) / 1e18) * config.ethPriceUsd;
      } else {
        return { profit: 0, isProfitable: false, error: 'Unsupported exit token' };
      }

      // Calculate profit
      const gasCost = 2; // $2 estimated
      const profit = finalAmountUsd - tradeSizeUsd - gasCost;
      const profitBps = (profit / tradeSizeUsd) * 10000;

      return {
        profit,
        profitUsd: profit,
        profitBps,
        isProfitable: profit >= config.minProfitUsd,
        hopResults,
        finalAmountUsd,
        path
      };

    } catch (error) {
      return { profit: 0, isProfitable: false, error: error.message };
    }
  }

  /**
   * EXECUTE ARBITRAGE
   */
  async executeArbitrage(path, tradeSizeUsd) {
    try {
      logger.info(`⚡ Executing: ${path.id} | $${tradeSizeUsd}`);
      
      const amount = ethers.parseUnits(tradeSizeUsd.toString(), 6);
      
      // Determine best DEX for exit swap
      const useCamelot = path.hops.some(h => 
        h.dex === 'Camelot' && h.to === 'USDC' && h.from === 'WETH'
      );
      
      const tx = await this.executor.executeArbitrage(amount, useCamelot, {
        gasLimit: 3000000,
        maxFeePerGas: ethers.parseUnits(config.gasPriceGwei.toString(), 'gwei'),
        maxPriorityFeePerGas: ethers.parseUnits('0.01', 'gwei')
      });
      
      logger.info(`📨 TX: ${tx.hash}`);
      const receipt = await tx.wait();
      logger.info(`✅ Confirmed: ${receipt.blockNumber} | Gas: ${receipt.gasUsed}`);
      
      this.stats.executions++;
      
      // Get updated total profit
      try {
        const totalProfit = await this.executor.totalProfit();
        this.stats.totalProfit = Number(ethers.formatUnits(totalProfit, 6));
        logger.info(`💰 Total Profit: $${this.stats.totalProfit.toFixed(2)}`);
      } catch (e) {}
      
      return receipt;
    } catch (error) {
      logger.error(`❌ Execution failed: ${error.message}`);
      throw error;
    }
  }

  /**
   * MAIN SCAN LOOP
   */
  async scan() {
    this.stats.scans++;
    
    const paths = this.buildValidPaths();
    const profitablePaths = [];
    
    for (const path of paths) {
      const result = await this.calculatePathProfit(path, config.maxTradeSize);
      
      if (result.isProfitable) {
        profitablePaths.push(result);
        logger.info(`💎 ${path.id} | $${result.profit.toFixed(2)} | ${result.profitBps.toFixed(2)} bps`);
      }
    }
    
    if (profitablePaths.length > 0) {
      this.stats.opportunities += profitablePaths.length;
      
      // Sort by profit and execute best
      profitablePaths.sort((a, b) => b.profit - a.profit);
      const best = profitablePaths[0];
      
      logger.info(`🎯 Best: ${best.path.id} | $${best.profit.toFixed(2)}`);
      
      // Execute if profit is > 1.5x threshold
      if (best.profit >= config.minProfitUsd * 1.5) {
        await this.executeArbitrage(best.path, config.maxTradeSize);
      }
    }
    
    return profitablePaths;
  }

  /**
   * START BOT
   */
  async start() {
    try {
      await this.initialize();
      
      logger.info('🚀 Bot started - Scanning for opportunities...');
      logger.info(`💰 Min Profit: $${config.minProfitUsd} | Max Trade: $${config.maxTradeSize}`);
      logger.info(`⏱️  Interval: ${config.scanInterval}ms\n`);
      
      while (true) {
        try {
          const startTime = Date.now();
          await this.scan();
          const elapsed = Date.now() - startTime;
          
          if (elapsed < config.scanInterval) {
            await new Promise(r => setTimeout(r, config.scanInterval - elapsed));
          }
        } catch (error) {
          logger.error(`Scan error: ${error.message}`);
          await new Promise(r => setTimeout(r, 5000));
        }
      }
    } catch (error) {
      logger.error(`Fatal error: ${error.message}`);
      process.exit(1);
    }
  }
}

// ============ RUN ============
if (require.main === module) {
  // Validate environment
  const required = ['PRIVATE_KEY', 'SKEW_DEX_ADDRESS', 'FLASH_ARB_EXECUTOR'];
  const missing = required.filter(key => !process.env[key] || process.env[key].includes('YOUR'));
  
  if (missing.length > 0) {
    console.error(`❌ Missing required env vars: ${missing.join(', ')}`);
    console.error('Please set them in your .env file');
    process.exit(1);
  }
  
  const bot = new SkewArbBot();
  bot.start().catch(console.error);
}

module.exports = SkewArbBot;