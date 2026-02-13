/**
 * Risk Management for Flashloan Arbs
 * Only checks: gas price, slippage, min profit
 */

class Risk {
  constructor(config = {}) {
    this.config = {
      maxGasPriceGwei: config.maxGasPriceGwei || 0.5, // Arbitrum gas
      minProfitUsd: config.minProfitUsd || 100,
      maxSlippageBps: config.maxSlippageBps || 50, // 0.5%
      maxGasLimit: config.maxGasLimit || 25_000_000
    };
  }

  /**
   * Check if opportunity is worth executing
   */
  checkOpportunity(opportunity) {
    // Skip if gas too high
    if (opportunity.gasPriceGwei > this.config.maxGasPriceGwei) {
      return { approved: false, reason: 'Gas too high' };
    }
    
    // Skip if profit too low
    if (opportunity.profitUsd < this.config.minProfitUsd) {
      return { approved: false, reason: 'Profit too low' };
    }
    
    // Skip if slippage too high
    if (opportunity.slippageBps > this.config.maxSlippageBps) {
      return { approved: false, reason: 'Slippage too high' };
    }
    
    // Skip if gas limit exceeded
    if (opportunity.gasLimit > this.config.maxGasLimit) {
      return { approved: false, reason: 'Gas limit exceeded' };
    }
    
    return { approved: true };
  }

  /**
   * Record trade (minimal logging)
   */
  recordTrade(result) {
    if (result.profitUsd < 0) {
      console.error(`⚠️ Arb failed: ${result.error}`);
    } else {
      console.log(`✅ Profit: $${result.profitUsd}`);
    }
  }

  /**
   * Always allow execution (no pauses)
   */
  canExecute() {
    return true;
  }
}

module.exports = Risk;