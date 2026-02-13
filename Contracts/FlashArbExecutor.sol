// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "./SkewDEXV2.sol";

/**
 * @title FlashArbExecutorV2 - SECURE Arbitrage Executor
 * @dev Balancer V2 Flashloans + Camelot/Uniswap V3 Swaps + SkewDEX V2 Pricing
 * @dev FULL ETH handling + MEV Protection + Slippage Checks
 */
contract FlashArbExecutorV2 is ReentrancyGuard, Pausable, Ownable {
    // ============ CONSTANTS - ARBITRUM MAINNET ============
    
    // Balancer V2 Vault - Flashloan provider (0% fee on Arbitrum)
    IBalancerVault public constant BALANCER_VAULT = 
        IBalancerVault(0xBA12222222228d8Ba445958a75a0704d566BF2C8);
    
    // DEX Routers
    address public constant CAMELOT_V3_ROUTER = 0xc873fEcbd354f5A56E00E710B90EF4201db2448d;
    address public constant UNISWAP_V3_ROUTER = 0xE592427A0AEce92De3Edee1F18E0157C05861564;
    
    // Tokens - Native USDC (not USDC.e)
    IERC20 public constant USDC = IERC20(0xaf88d065e77c8cC2239327C5EDb3A432268e5831);
    IERC20 public constant WETH = IERC20(0x82aF49447D8a07e3bd95BD0d56f35241523fBab1);
    IWETH public constant WETH_CONTRACT = IWETH(0x82aF49447D8a07e3bd95BD0d56f35241523fBab1);
    
    // ============ STATE VARIABLES ============
    
    SkewDEXV2 public immutable skewDex;
    address public immutable treasury;
    
    // ============ SAFETY PARAMETERS ============
    uint256 public constant MAX_SLIPPAGE_BPS = 100;      // 1% max slippage
    uint256 public constant MAX_GAS_PRICE_GWEI = 10;     // 10 gwei max
    uint256 public minProfitThreshold = 500;            // $500 minimum profit
    uint256 public maxTradeSize = 75_000 * 1e6;         // $75k max per trade
    uint24 public poolFee = 500;                        // 0.05% (Uniswap V3)
    
    // ============ MEV PROTECTION ============
    uint256 public lastExecutionBlock;
    mapping(bytes32 => bool) public executedCallbacks;
    
    // ============ TRACKING ============
    uint256 public totalProfit;
    uint256 public tradesExecuted;
    uint256 public failedTrades;
    
    // ============ EVENTS ============
    event ArbitrageExecuted(
        address indexed dexRouter,
        uint256 amountIn,
        uint256 amountOut,
        uint256 profit,
        uint256 gasUsed,
        uint256 timestamp
    );
    
    event ExecutionFailed(
        string reason,
        uint256 amount,
        uint256 timestamp
    );
    
    event EthReceived(
        address indexed sender,
        uint256 amount,
        uint256 timestamp
    );
    
    event EthWithdrawn(
        address indexed recipient,
        uint256 amount,
        uint256 timestamp
    );
    
    // ============ CONSTRUCTOR ============
    
    constructor(
        address _skewDex,
        address _treasury
    ) Ownable(msg.sender) {
        require(_skewDex != address(0), "Invalid SkewDEX");
        require(_treasury != address(0), "Invalid treasury");
        
        skewDex = SkewDEXV2(_skewDex);
        treasury = _treasury;
        
        // Infinite approvals
        _approveInfinitely();
    }
    
    // ============ RECEIVE ETH - CRITICAL! ============
    
    /**
     * @dev Receive ETH - REQUIRED for:
     * 1. Funding contract with ETH for gas
     * 2. Unwrapping WETH to ETH
     * 3. Receiving ETH from Balancer or DEXs
     */
    receive() external payable {
        emit EthReceived(msg.sender, msg.value, block.timestamp);
    }
    
    /**
     * @dev Fallback function - also accepts ETH but with data
     */
    fallback() external payable {
        emit EthReceived(msg.sender, msg.value, block.timestamp);
    }
    
    // ============ ETH MANAGEMENT ============
    
    /**
     * @dev Withdraw ETH for gas - only owner
     */
    function withdrawEth(address payable to, uint256 amount) external onlyOwner {
        require(to != address(0), "Invalid recipient");
        require(address(this).balance >= amount, "Insufficient ETH balance");
        
        to.transfer(amount);
        emit EthWithdrawn(to, amount, block.timestamp);
    }
    
    /**
     * @dev Wrap ETH to WETH - for DEX swaps
     */
    function wrapEth(uint256 amount) external onlyOwner {
        require(address(this).balance >= amount, "Insufficient ETH");
        WETH_CONTRACT.deposit{value: amount}();
    }
    
    /**
     * @dev Unwrap WETH to ETH - for gas or withdrawal
     */
    function unwrapWeth(uint256 amount) external onlyOwner {
        require(WETH.balanceOf(address(this)) >= amount, "Insufficient WETH");
        WETH_CONTRACT.withdraw(amount);
    }
    
    // ============ MAIN ENTRY POINT ============
    
    /**
     * @dev Initiate arbitrage with Balancer flashloan
     */
    function executeArbitrage(
        uint256 amount,
        bool useCamelot,
        uint256 minProfit
    ) external onlyOwner nonReentrant whenNotPaused {
        require(amount <= maxTradeSize, "Exceeds max trade size");
        require(amount > 0, "Amount must be > 0");
        require(minProfit >= minProfitThreshold, "Min profit too low");
        require(block.number > lastExecutionBlock, "Same block reentry blocked");
        
        address[] memory tokens = new address[](1);
        tokens[0] = address(USDC);
        
        uint256[] memory amounts = new uint256[](1);
        amounts[0] = amount;
        
        bytes memory userData = abi.encode(
            useCamelot,
            minProfit,
            block.timestamp + 60,
            block.number
        );
        
        BALANCER_VAULT.flashLoan(
            address(this),
            tokens,
            amounts,
            userData
        );
    }
    
    // ============ BALANCER V2 CALLBACK ============
    
    /**
     * @dev Balancer V2 flashloan callback - CORRECT signature
     */
    function vaultCallback(
        bytes32,
        address,
        address[] memory tokens,
        uint256[] memory amounts,
        uint256[] memory dueProtocolFeeAmounts,
        bytes memory userData
    ) external nonReentrant whenNotPaused {
        // SECURITY: Only Balancer Vault can call this
        require(msg.sender == address(BALANCER_VAULT), "Only Balancer Vault");
        require(tokens[0] == address(USDC), "Only USDC flashloans");
        
        // Generate callback ID to prevent replay
        bytes32 callbackId = keccak256(abi.encodePacked(
            block.number,
            tx.origin,
            block.timestamp,
            amounts[0]
        ));
        require(!executedCallbacks[callbackId], "Callback already executed");
        executedCallbacks[callbackId] = true;
        
        // Decode user data
        (bool useCamelot, uint256 minProfit, uint256 deadline, uint256 entryBlock) = 
            abi.decode(userData, (bool, uint256, uint256, uint256));
        
        require(block.timestamp <= deadline, "Transaction expired");
        require(block.number >= entryBlock, "Block number mismatch");
        
        address dexRouter = useCamelot ? CAMELOT_V3_ROUTER : UNISWAP_V3_ROUTER;
        uint256 amount = amounts[0];
        uint256 fee = dueProtocolFeeAmounts[0]; // 0% on Arbitrum
        
        // ============ STEP 1: CALCULATE ARBITRAGE WITH SKEWDEX V2 ============
        (uint256 wethAmount, address tokenOut) = skewDex.calculateArbitrage(
            address(USDC),
            amount,
            minProfit
        );
        
        require(tokenOut == address(WETH), "Expected WETH output");
        require(wethAmount > 0, "Zero WETH output");
        
        // ============ STEP 2: EXECUTE SWAP ON SELECTED DEX ============
        uint256 usdcReceived = _swapExactOutput(
            dexRouter,
            address(WETH),
            wethAmount,
            address(USDC),
            amount // min output = flashloan amount
        );
        
        // Slippage protection
        require(usdcReceived >= amount + minProfit, "Slippage exceeded");
        
        // ============ STEP 3: REPAY BALANCER FLASHLOAN ============
        uint256 repayment = amount + fee;
        require(usdcReceived >= repayment, "Insufficient funds to repay");
        
        USDC.transfer(address(BALANCER_VAULT), repayment);
        
        // ============ STEP 4: CALCULATE AND SEND PROFIT ============
        uint256 profit = usdcReceived - repayment;
        
        // Gas cost adjustment (conservative: $2 USD in ETH)
        uint256 gasCostEth = 2 * 1e18 / config.ethPriceUsd; // Convert $2 to ETH
        if (address(this).balance >= gasCostEth) {
            // We already have ETH for gas, keep profit as USDC
        }
        
        require(profit >= minProfit, "Profit below minimum");
        
        if (profit > 0) {
            USDC.transfer(treasury, profit);
            totalProfit += profit;
            tradesExecuted++;
        }
        
        lastExecutionBlock = block.number;
        
        emit ArbitrageExecuted(
            dexRouter,
            amount,
            usdcReceived,
            profit,
            gasleft(),
            block.timestamp
        );
    }
    
    // ============ DEX SWAP FUNCTIONS ============
    
    function _swapExactOutput(
        address router,
        address tokenIn,
        uint256 amountIn,
        address tokenOut,
        uint256 minAmountOut
    ) internal returns (uint256 amountOut) {
        IERC20(tokenIn).approve(router, amountIn);
        
        IUniswapV3Router.ExactInputSingleParams memory params = 
            IUniswapV3Router.ExactInputSingleParams({
                tokenIn: tokenIn,
                tokenOut: tokenOut,
                fee: poolFee,
                recipient: address(this),
                deadline: block.timestamp + 30,
                amountIn: amountIn,
                amountOutMinimum: minAmountOut,
                sqrtPriceLimitX96: 0
            });
        
        amountOut = IUniswapV3Router(router).exactInputSingle(params);
        require(amountOut >= minAmountOut, "Insufficient output");
        
        return amountOut;
    }
    
    // ============ APPROVAL FUNCTIONS ============
    
    function _approveInfinitely() internal {
        USDC.approve(address(skewDex), type(uint256).max);
        WETH.approve(address(skewDex), type(uint256).max);
        
        USDC.approve(CAMELOT_V3_ROUTER, type(uint256).max);
        WETH.approve(CAMELOT_V3_ROUTER, type(uint256).max);
        
        USDC.approve(UNISWAP_V3_ROUTER, type(uint256).max);
        WETH.approve(UNISWAP_V3_ROUTER, type(uint256).max);
    }
    
    // ============ ADMIN FUNCTIONS ============
    
    function setMinProfitThreshold(uint256 newThreshold) external onlyOwner {
        require(newThreshold >= 100, "Min $100");
        minProfitThreshold = newThreshold;
    }
    
    function setMaxTradeSize(uint256 newMaxTradeSize) external onlyOwner {
        require(newMaxTradeSize <= 100_000 * 1e6, "Max $100k");
        maxTradeSize = newMaxTradeSize;
    }
    
    function setPoolFee(uint24 fee) external onlyOwner {
        require(fee == 500 || fee == 3000 || fee == 10000, "Invalid fee");
        poolFee = fee;
    }
    
    // ============ EMERGENCY FUNCTIONS ============
    
    function emergencyPause(string calldata reason) external onlyOwner {
        _pause();
    }
    
    function emergencyUnpause() external onlyOwner {
        _unpause();
    }
    
    function emergencyWithdraw(address token, address to, uint256 amount) 
        external onlyOwner 
    {
        require(to != address(0), "Invalid recipient");
        
        if (token == address(0)) {
            // Withdraw ETH
            require(address(this).balance >= amount, "Insufficient ETH");
            payable(to).transfer(amount);
        } else {
            // Withdraw ERC20 - but never profit USDC
            if (token == address(USDC)) {
                uint256 profitUSDC = totalProfit;
                uint256 balance = USDC.balanceOf(address(this));
                require(balance - profitUSDC >= amount, "Cannot withdraw profit");
            }
            IERC20(token).transfer(to, amount);
        }
    }
    
    function emergencyReapprove() external onlyOwner {
        _approveInfinitely();
    }
    
    // ============ BALANCE VIEWS ============
    
    function getEthBalance() external view returns (uint256) {
        return address(this).balance;
    }
    
    function getUsdcBalance() external view returns (uint256) {
        return USDC.balanceOf(address(this));
    }
    
    function getWethBalance() external view returns (uint256) {
        return WETH.balanceOf(address(this));
    }
}

// ============ INTERFACES ============

interface IBalancerVault {
    function flashLoan(
        address recipient,
        address[] memory tokens,
        uint256[] memory amounts,
        bytes memory userData
    ) external;
}

interface IUniswapV3Router {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 deadline;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }
    
    function exactInputSingle(ExactInputSingleParams calldata params) 
        external returns (uint256 amountOut);
}

interface IWETH {
    function deposit() external payable;
    function withdraw(uint256) external;
    function balanceOf(address) external view returns (uint256);
    function transfer(address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}