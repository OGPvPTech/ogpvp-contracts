// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";

import "./XFactory.sol";
import "./IXPair.sol";
import "./IRewardPool.sol";
import "./IWETH.sol";

contract XRouter is
    Initializable,
    UUPSUpgradeable,
    AccessControlUpgradeable,
    ReentrancyGuardUpgradeable
{
    using SafeERC20 for IERC20;

    bytes32 public constant ADMIN_ROLE = keccak256("ADMIN_ROLE");
    bytes32 public constant EXECUTOR_ROLE = keccak256("EXECUTOR_ROLE");

    XFactory public factory;
    address public assetToken; // WETH or XTER
    address public rewardPool; // Reward pool address
    address public WETH; // WETH address

    // Receive function, only receive ETH from WETH
    receive() external payable {
        require(msg.sender == WETH, "XRouter: ETH_RECEIVE_ONLY_FROM_WETH");
    }

    // Fallback function, only receive ETH from WETH
    fallback() external payable {
        require(msg.sender == WETH, "XRouter: ETH_RECEIVE_ONLY_FROM_WETH");
    }

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @dev Initializes the contract with factory, asset token, and reward pool addresses
     * @param factory_ Address of the factory contract
     * @param assetToken_ Address of the asset token (WETH)
     * @param rewardPool_ Address of the reward pool contract
     */
    function initialize(
        address factory_,
        address assetToken_,
        address rewardPool_,
        address weth_
    ) external initializer {
        __ReentrancyGuard_init();
        __AccessControl_init();
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);

        require(factory_ != address(0), "Zero addresses are not allowed.");
        require(assetToken_ != address(0), "Zero addresses are not allowed.");
        require(
            rewardPool_ != address(0),
            "Reward pool address cannot be zero"
        );

        factory = XFactory(factory_);
        assetToken = assetToken_;
        rewardPool = rewardPool_;
        WETH = weth_;
    }

    /**
     * @dev Authorizes contract upgrade (only callable by admin)
     * @param newImplementation Address of the new implementation contract
     */
    function _authorizeUpgrade(
        address newImplementation
    ) internal override onlyRole(ADMIN_ROLE) {}

    /**
     * @dev Calculates the output amount for a given input amount
     * @param token Address of the token being traded
     * @param assetToken_ Address of the asset token
     * @param amountIn Input amount
     * @return _amountOut Output amount
     */
    function getAmountsOut(
        address token,
        address assetToken_,
        uint256 amountIn
    ) public view returns (uint256 _amountOut) {
        require(token != address(0), "Zero addresses are not allowed.");

        address pairAddress = factory.getPair(token, assetToken);

        IXPair pair = IXPair(pairAddress);

        (uint256 reserveA, uint256 reserveB) = pair.getReserves();

        uint256 k = pair.kLast();

        uint256 amountOut;

        if (assetToken_ == assetToken) {
            // buy Token with WETH
            uint256 newReserveA = reserveA + amountIn;

            uint256 newReserveB = k / newReserveA;

            amountOut = reserveB - newReserveB;
        } else {
            // sell Token to WETH
            uint256 newReserveB = reserveB + amountIn;

            uint256 newReserveA = k / newReserveB;

            amountOut = reserveA - newReserveA;
        }

        return amountOut;
    }

    /**
     * @dev Adds initial liquidity to a pair
     * @param token_ Address of the token
     * @param initialOffset_ Initial WETH reserve
     * @param initialSupply_ Initial token supply
     * @return The initial WETH and token amounts
     */
    function addInitialLiquidity(
        address token_,
        uint256 initialOffset_, // A reserve0 WETH
        uint256 initialSupply_ // S reserve1 TOKEN
    ) public onlyRole(EXECUTOR_ROLE) returns (uint256, uint256) {
        require(token_ != address(0), "Zero addresses are not allowed.");

        address pairAddress = factory.getPair(token_, assetToken);

        IXPair pair = IXPair(pairAddress);

        IERC20 token = IERC20(token_);

        token.safeTransferFrom(msg.sender, pairAddress, initialSupply_);

        // mint with params A, S
        pair.mint(initialOffset_, initialSupply_);

        return (initialOffset_, initialSupply_);
    }

    /**
     * @dev Internal function to handle token selling logic
     * @param amountIn Amount of tokens to sell
     * @param tokenAddress Address of the token to sell
     * @param to Recipient address
     * @param assetToken_ Address of the asset token to receive (WETH, XTER, etc.)
     * @param forETH Whether to convert asset token to ETH
     * @param minOutputAmount Minimum output amount for slippage protection
     * @return The input and output amounts
     */
    function _sell(
        uint256 amountIn,
        address tokenAddress,
        address to,
        address assetToken_,
        bool forETH,
        uint256 minOutputAmount
    ) internal returns (uint256, uint256) {
        require(tokenAddress != address(0), "Zero addresses are not allowed.");
        require(to != address(0), "Zero addresses are not allowed.");

        IXPair pair = IXPair(factory.getPair(tokenAddress, assetToken_));

        uint256 amountOut = getAmountsOut(tokenAddress, address(0), amountIn);

        IERC20(tokenAddress).safeTransferFrom(to, address(pair), amountIn);

        // Calculate total tax
        uint256 txFee = (factory.sellTax() * amountOut) / 100;

        uint256 amount = amountOut - txFee;

        {
            // Transfer assets to recipient
            if (forETH) {
                // Transfer WETH to router first
                pair.transferAsset(address(this), amount);
                // Unwrap WETH to ETH
                IWETH(WETH).withdraw(amount);
                // Send ETH to user
                payable(to).transfer(amount);
            } else {
                pair.transferAsset(to, amount);
            }
        }

        // Transfer tax to reward pool
        pair.transferAsset(rewardPool, txFee);

        // Notify reward pool to distribute tax
        IRewardPool(rewardPool).distributeTax(tokenAddress, txFee);

        IXPair(pair).swap(0, amountOut, amountIn, 0);

        require(
            amountOut >= minOutputAmount,
            "Output amount is less than minOutputAmount"
        );

        return (amountIn, amountOut); // TOKEN amountIn, Asset token amountOut
    }

    /**
     * @dev Sells tokens, collects taxes, and distributes them to reward pools
     * @param amountIn Amount of tokens to sell
     * @param tokenAddress Address of the token
     * @param to Recipient address
     * @param minOutputAmount Minimum output amount for slippage protection
     * @return The input and output amounts
     */
    function sell(
        uint256 amountIn,
        address tokenAddress,
        address to,
        uint256 minOutputAmount
    ) public nonReentrant onlyRole(EXECUTOR_ROLE) returns (uint256, uint256) {
        return
            _sell(
                amountIn,
                tokenAddress,
                to,
                assetToken,
                false,
                minOutputAmount
            );
    }

    /**
     * @dev Sells tokens for ETH directly
     * @param amountIn Amount of tokens to sell
     * @param tokenAddress Address of the token to sell
     * @param to Recipient address
     * @param minOutputAmount Minimum output amount for slippage protection
     * @return The input and output amounts
     */
    function sellForETH(
        uint256 amountIn,
        address tokenAddress,
        address to,
        uint256 minOutputAmount
    ) public nonReentrant returns (uint256, uint256) {
        return _sell(amountIn, tokenAddress, to, WETH, true, minOutputAmount);
    }

    /**
     * @dev Internal function to handle token buying logic
     * @param amountIn Amount of asset tokens to buy with
     * @param tokenAddress Address of the token to buy
     * @param to Recipient address
     * @param assetToken_ Address of the asset token (WETH, XTER, etc.)
     * @param from Address to transfer asset tokens from
     * @param minOutputAmount Minimum output amount for slippage protection
     * @return The input and output amounts
     */
    function _buy(
        uint256 amountIn,
        address tokenAddress,
        address to,
        address assetToken_,
        address from,
        uint256 minOutputAmount
    ) internal returns (uint256, uint256) {
        require(tokenAddress != address(0), "Zero addresses are not allowed.");
        require(to != address(0), "Zero addresses are not allowed.");
        require(amountIn > 0, "amountIn must be greater than 0");

        address pair = factory.getPair(tokenAddress, assetToken_);

        // Calculate total tax
        uint256 fee = factory.buyTax();
        uint256 txFee = (fee * amountIn) / 100;

        uint256 amount = amountIn - txFee; // Asset token amount

        // Transfer assets to liquidity pool
        IERC20(assetToken_).safeTransferFrom(from, pair, amount);

        // Transfer tax to reward pool
        IERC20(assetToken_).safeTransferFrom(from, rewardPool, txFee);

        uint256 amountOut = getAmountsOut(tokenAddress, assetToken_, amount); // TOKEN amountOut

        IXPair(pair).transferTo(to, amountOut);

        IXPair(pair).swap(amount, 0, 0, amountOut);

        // Notify reward pool to distribute tax
        IRewardPool(rewardPool).distributeTax(tokenAddress, txFee);

        require(
            amountOut >= minOutputAmount,
            "Output amount is less than minOutputAmount"
        );

        return (amount, amountOut);
    }

    /**
     * @dev Buys tokens, collects taxes, and distributes them to reward pools
     * @param amountIn Amount of asset tokens to buy with
     * @param tokenAddress Address of the token to buy
     * @param to Recipient address
     * @param minOutputAmount Minimum output amount for slippage protection
     * @return The input and output amounts
     */
    function buy(
        uint256 amountIn,
        address tokenAddress,
        address to,
        uint256 minOutputAmount
    ) public onlyRole(EXECUTOR_ROLE) nonReentrant returns (uint256, uint256) {
        return
            _buy(amountIn, tokenAddress, to, assetToken, to, minOutputAmount);
    }

    /**
     * @dev Buys tokens with ETH directly
     * @param tokenAddress Address of the token to buy
     * @param to Recipient address
     * @param minOutputAmount Minimum output amount for slippage protection
     * @return The input and output amounts
     */
    function buyWithETH(
        address tokenAddress,
        address to,
        uint256 minOutputAmount
    ) external payable nonReentrant returns (uint256, uint256) {
        require(msg.value > 0, "Must send ETH");
        IWETH(WETH).deposit{value: msg.value}();
        return
            _buy(
                msg.value,
                tokenAddress,
                to,
                WETH,
                address(this),
                minOutputAmount
            );
    }

    /**
     * @dev Removes liquidity from a pair
     * @param tokenAddress Address of the token
     * @return amountAsset The amount of asset WETH
     * @return amountToken The amount of token
     */
    function removeLiquidity(
        address tokenAddress
    )
        public
        onlyRole(EXECUTOR_ROLE)
        nonReentrant
        returns (uint256 amountAsset, uint256 amountToken)
    {
        address pair = factory.getPair(tokenAddress, assetToken);
        amountAsset = IXPair(pair).assetBalance();
        amountToken = IXPair(pair).balance();

        IXPair(pair).transferAsset(msg.sender, amountAsset);
        IXPair(pair).transferTo(msg.sender, amountToken);

        return (amountAsset, amountToken);
    }

    /**
     * @dev Removes only asset liquidity from a pair, keeps meme token unchanged
     * @param tokenAddress Address of the token
     * @return amountAsset The amount of asset WETH removed
     */
    function removeAssetLiquidityOnly(
        address tokenAddress
    )
        public
        onlyRole(EXECUTOR_ROLE)
        nonReentrant
        returns (uint256 amountAsset)
    {
        address pair = factory.getPair(tokenAddress, assetToken);
        amountAsset = IXPair(pair).assetBalance();

        IXPair(pair).transferAsset(msg.sender, amountAsset);

        return amountAsset;
    }

    /**
     * @dev Approves a spender to transfer assets
     * @param pair Address of the pair
     * @param asset Address of the asset
     * @param spender Address of the spender
     * @param amount Amount to approve
     */
    function approval(
        address pair,
        address asset,
        address spender,
        uint256 amount
    ) public onlyRole(EXECUTOR_ROLE) nonReentrant {
        require(spender != address(0), "Zero addresses are not allowed.");

        IXPair(pair).approval(spender, asset, amount);
    }

    /**
     * @dev Updates the reward pool contract address
     * @param newRewardPool Address of the new reward pool contract
     */
    function setRewardPool(address newRewardPool) public onlyRole(ADMIN_ROLE) {
        require(
            newRewardPool != address(0),
            "Reward pool address cannot be zero"
        );
        rewardPool = newRewardPool;
    }

    /**
     * @dev Updates liquidity pool parameters
     * @param pairAddress Address of the pair
     * @param newReserveA New value for reserve A
     * @param newReserveB New value for reserve B
     */
    function updatePairLiquidity(
        address pairAddress,
        uint256 newReserveA,
        uint256 newReserveB
    ) external onlyRole(EXECUTOR_ROLE) nonReentrant {
        IXPair(pairAddress).updateReservesAndParams(newReserveA, newReserveB);
    }
}
