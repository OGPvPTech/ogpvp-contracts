// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/token/ERC721/IERC721ReceiverUpgradeable.sol";

import "./XFactory.sol";
import "./IXPair.sol";
import "./XRouter.sol";
import "./XERC20.sol";
import "./libraries/FullMath.sol";
import "./TokenStructs.sol";

interface IBonding {
    function setTokenPumpStatus(address tokenAddress, bool status) external;
}

interface IUniswapV3Factory {
    function getPool(
        address tokenA,
        address tokenB,
        uint24 fee
    ) external view returns (address pool);

    function createPool(
        address tokenA,
        address tokenB,
        uint24 fee
    ) external returns (address pool);
}

interface IUniswapV3Pool {
    function initialize(uint160 sqrtPriceX96) external;

    function slot0()
        external
        view
        returns (
            uint160 sqrtPriceX96,
            int24 tick,
            uint16 observationIndex,
            uint16 observationCardinality,
            uint16 observationCardinalityNext,
            uint8 feeProtocol,
            bool unlocked
        );

    function tickSpacing() external view returns (int24);
}

interface INonfungiblePositionManager {
    function factory() external view returns (address);

    function WETH9() external view returns (address);

    struct MintParams {
        address token0;
        address token1;
        uint24 fee;
        int24 tickLower;
        int24 tickUpper;
        uint256 amount0Desired;
        uint256 amount1Desired;
        uint256 amount0Min;
        uint256 amount1Min;
        address recipient;
        uint256 deadline;
    }

    function mint(
        MintParams calldata params
    )
        external
        returns (
            uint256 tokenId,
            uint256 liquidity,
            uint256 amount0,
            uint256 amount1
        );
}

/**
 * @title BondingPumpManager
 * @dev Manages the pumping of tokens from the platform to Uniswap V3
 */
contract BondingPumpManager is
    Initializable,
    UUPSUpgradeable,
    ReentrancyGuardUpgradeable,
    OwnableUpgradeable,
    IERC721ReceiverUpgradeable
{
    using SafeERC20 for IERC20;

    XFactory public factory;
    XRouter internal router;
    address public bondingAddress; // 新增
    INonfungiblePositionManager internal positionManager;
    
    int24 internal constant MIN_TICK = -887272;
    int24 internal constant MAX_TICK = -MIN_TICK;

    // Mapping to track which tokens have been pumped
    mapping(address => bool) public pumpedTokens;
    
    // Mapping to store Uniswap V3 pool addresses for pumped tokens
    mapping(address => address) public tokenToUniswapPool;

    event TokenPumped(
        address indexed tokenAddress,
        address indexed uniswapPairAddress,
        uint256 assetBalance,
        uint256 tokenBalance,
        uint256 currentK,
        uint256 virtualA,
        uint256 effectiveAssetBalance,
        uint256 currentPrice,
        uint256 amount0,
        uint256 amount1
    );

    error TradingAlreadyOpen();
    error PoolCreateFailed();
    error OnlyAuthorizedContract();
    error TokenAlreadyPumped();
    error SqrtPriceX96Overflow();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @dev Initializes the contract with essential addresses
     * @param factory_ Address of the XFactory contract
     * @param router_ Address of the XRouter contract
     * @param positionManager_ Address of the Uniswap V3 NonfungiblePositionManager
     */
    function initialize(
        address factory_,
        address router_,
        address positionManager_,
        address bondingAddress_
    ) external initializer {
        __Ownable_init();
        __ReentrancyGuard_init();
        __UUPSUpgradeable_init();

        factory = XFactory(factory_);
        router = XRouter(payable(router_));
        positionManager = INonfungiblePositionManager(positionManager_);
        bondingAddress = bondingAddress_;
    }

    // UUPS upgrade authorization
    function _authorizeUpgrade(
        address newImplementation
    ) internal override onlyOwner {}

    /**
     * @dev Sets the position manager address
     * @param _positionManager Address of the new position manager
     */
    function setPositionManager(address _positionManager) public onlyOwner {
        positionManager = INonfungiblePositionManager(_positionManager);
    }

    function setBondingAddress(address _bondingAddress) public onlyOwner {
        bondingAddress = _bondingAddress;
    }

    /**
     * @dev Pumps a token to Uniswap V3 by moving liquidity
     * @param tokenAddress Address of the token to pump
     */
    function pump(address tokenAddress) public onlyOwner {
        if (pumpedTokens[tokenAddress]) {
            revert TokenAlreadyPumped();
        }

        // Check if token is still trading on the platform
        address assetToken = router.assetToken();
        address pairAddress = factory.getPair(assetToken, tokenAddress);
        
        if (pairAddress == address(0)) {
            revert PoolCreateFailed();
        }

        IXPair pair = IXPair(pairAddress);
        
        IBonding(bondingAddress).setTokenPumpStatus(tokenAddress, true);

        // Get current balances
        uint256 assetBalance = pair.assetBalance();
        uint256 tokenBalance = pair.balance();

        // Get current K value and calculate price with virtual liquidity before removing liquidity
        uint256 currentK = pair.kLast();
        
        // Calculate price using bonding curve formula with virtual liquidity
        // In bonding curve: K = (A + virtualA) * S
        // Where A = assetBalance, S = tokenBalance, virtualA = virtual asset liquidity
        // Price = S / (A + virtualA) = tokens per ETH
        
        // Get virtual asset liquidity parameter from the pair
        uint256 virtualA = pair.A(); // Virtual asset liquidity
        
        // Calculate effective asset balance with virtual liquidity
        uint256 effectiveAssetBalance = assetBalance + virtualA;
        
        // Calculate price based on effective asset balance and actual token balance
        uint256 currentPrice = (effectiveAssetBalance > 0 && tokenBalance > 0) 
            ? tokenBalance / effectiveAssetBalance  // tokens per ETH (both already have 18 decimals)
            : 1; // fallback to 1:1 if no liquidity

        // Remove liquidity from current platform
        router.removeLiquidity(tokenAddress);

        // Approve position manager to spend tokens
        IERC20(tokenAddress).approve(address(positionManager), tokenBalance); // TOKEN
        IERC20(assetToken).approve(address(positionManager), assetBalance); // WETH

        // Sort tokens by address to match Uniswap V3 requirements
        address token0 = tokenAddress;
        address token1 = assetToken;

        bool isToken0 = token0 < token1;
        if (!isToken0) {
            (token0, token1) = (token1, token0);
        }

        // Set desired amounts based on token order
        uint256 amount0Desired = isToken0 ? tokenBalance : assetBalance;
        uint256 amount1Desired = isToken0 ? assetBalance : tokenBalance;

        // Initialize Uniswap V3 pool
        IUniswapV3Factory uniswapV3Factory = IUniswapV3Factory(
            positionManager.factory()
        );

        uint24 poolFee = 3000; // 0.3% fee tier
        address poolAddress = uniswapV3Factory.getPool(token0, token1, poolFee);
        if (poolAddress == address(0)) {
            poolAddress = uniswapV3Factory.createPool(token0, token1, poolFee);
        }
        if (poolAddress == address(0)) {
            revert PoolCreateFailed();
        }

        // Calculate tick range for full range liquidity
        int24 tickLower;
        int24 tickUpper;
        {
            IUniswapV3Pool pool = IUniswapV3Pool(poolAddress);

            // Initialize pool with calculated sqrt price if needed
            (, int24 currentTick, , , , , ) = pool.slot0();
            if (currentTick == 0) {
                // Calculate sqrt price based on actual token balances
                uint160 sqrtPriceX96 = _encodeSqrtRatioX96(amount1Desired, amount0Desired);
                
                try pool.initialize(sqrtPriceX96) {
                    // Pool initialized successfully
                } catch Error(string memory reason) {
                    revert(string(abi.encodePacked("Pool initialization failed: ", reason)));
                } catch (bytes memory lowLevelData) {
                    revert(string(abi.encodePacked("Pool initialization failed with low level error: ", lowLevelData)));
                }
            }

            int24 tickSpacing = pool.tickSpacing();

            // Ensure ticks are on spacing boundaries
            tickLower = (MIN_TICK / tickSpacing) * tickSpacing;
            if (tickLower < MIN_TICK) {
                tickLower += tickSpacing;
            }

            tickUpper = (MAX_TICK / tickSpacing) * tickSpacing;
            if (tickUpper > MAX_TICK) {
                tickUpper -= tickSpacing;
            }
        }

        // Prepare mint parameters for full range position
        INonfungiblePositionManager.MintParams
            memory params = INonfungiblePositionManager.MintParams({
                token0: token0,
                token1: token1,
                fee: poolFee,
                tickLower: tickLower,
                tickUpper: tickUpper,
                amount0Desired: amount0Desired,
                amount1Desired: amount1Desired,
                amount0Min: 0,
                amount1Min: 0,
                recipient: address(this),
                deadline: block.timestamp + 12000
            });

        // Add liquidity to Uniswap V3 pool
        (, , uint256 amount0, uint256 amount1) = positionManager.mint(params);

        // Mark token as pumped and store pool address
        pumpedTokens[tokenAddress] = true;
        tokenToUniswapPool[tokenAddress] = poolAddress;

        // Emit event with price and virtual liquidity information
        emit TokenPumped(
            tokenAddress, 
            poolAddress, 
            assetBalance, 
            tokenBalance, 
            currentK, 
            virtualA, 
            effectiveAssetBalance, 
            currentPrice, 
            amount0, 
            amount1
        );
    }

    /**
     * @dev Batch pump multiple tokens
     * @param tokenAddresses Array of token addresses to pump
     */
    function batchPump(address[] calldata tokenAddresses) external onlyOwner {
        for (uint256 i = 0; i < tokenAddresses.length; i++) {
            if (!pumpedTokens[tokenAddresses[i]]) {
                pump(tokenAddresses[i]);
            }
        }
    }

    /**
     * @dev Check if a token has been pumped
     * @param tokenAddress Address of the token to check
     * @return True if the token has been pumped
     */
    function isTokenPumped(address tokenAddress) external view returns (bool) {
        return pumpedTokens[tokenAddress];
    }

    /**
     * @dev Get the Uniswap V3 pool address for a pumped token
     * @param tokenAddress Address of the token
     * @return Address of the Uniswap V3 pool
     */
    function getUniswapPool(address tokenAddress) external view returns (address) {
        return tokenToUniswapPool[tokenAddress];
    }

    function onERC721Received(
        address /* operator */,
        address /* from */,
        uint256 /* tokenId */,
        bytes calldata /* data */
    ) external pure override returns (bytes4) {
        return this.onERC721Received.selector;
    }

    /**
     * @dev Encodes a price as a sqrt ratio X96
     * @param amount1 Amount of token1
     * @param amount0 Amount of token0
     * @return sqrtPriceX96 Encoded sqrt price
     */
    function _encodeSqrtRatioX96(
        uint256 amount1,
        uint256 amount0
    ) internal pure returns (uint160 sqrtPriceX96) {
        // Performs (amount1 * 2^192) / amount0 using 512-bit arithmetic
        uint256 ratioX192 = FullMath.mulDiv(amount1, 1 << 192, amount0);

        // Then take the square root
        uint256 s = _sqrt(ratioX192);

        // Ensure it fits within 160 bits
        if (s > type(uint160).max) {
            revert SqrtPriceX96Overflow();
        }
        sqrtPriceX96 = uint160(s);
    }

    /**
     * @dev Calculates the square root of a number using the Babylonian method
     * @param n Number to calculate the square root of
     * @return result Square root of the number
     */
    function _sqrt(uint256 n) internal pure returns (uint256 result) {
        if (n == 0) {
            return 0;
        }

        // Set the initial guess to the closest power of two that is higher than n.
        uint256 xAux = uint256(n);
        result = 1;
        if (xAux >= 0x100000000000000000000000000000000) {
            xAux >>= 128;
            result <<= 64;
        }
        if (xAux >= 0x10000000000000000) {
            xAux >>= 64;
            result <<= 32;
        }
        if (xAux >= 0x100000000) {
            xAux >>= 32;
            result <<= 16;
        }
        if (xAux >= 0x10000) {
            xAux >>= 16;
            result <<= 8;
        }
        if (xAux >= 0x100) {
            xAux >>= 8;
            result <<= 4;
        }
        if (xAux >= 0x10) {
            xAux >>= 4;
            result <<= 2;
        }
        if (xAux >= 0x4) {
            result <<= 1;
        }

        // The operations can never overflow because the result is max 2^127 when it enters this block.
        result = (result + n / result) >> 1;
        result = (result + n / result) >> 1;
        result = (result + n / result) >> 1;
        result = (result + n / result) >> 1;
        result = (result + n / result) >> 1;
        result = (result + n / result) >> 1;
        result = (result + n / result) >> 1; // Seven iterations should be enough
        uint256 roundedDownResult = n / result;
        return result >= roundedDownResult ? roundedDownResult : result;
    }

    /**
     * @dev Calculates tick range for full range liquidity
     * @param poolAddress Address of the Uniswap V3 pool
     * @return tickLower Lower tick boundary
     * @return tickUpper Upper tick boundary
     */
    function calculateTickRange(
        address poolAddress
    ) external view returns (int24 tickLower, int24 tickUpper) {
        IUniswapV3Pool pool = IUniswapV3Pool(poolAddress);
        int24 tickSpacing = pool.tickSpacing();

        // Ensure ticks are on spacing boundaries
        tickLower = (MIN_TICK / tickSpacing) * tickSpacing;
        if (tickLower < MIN_TICK) {
            tickLower += tickSpacing;
        }

        tickUpper = (MAX_TICK / tickSpacing) * tickSpacing;
        if (tickUpper > MAX_TICK) {
            tickUpper -= tickSpacing;
        }
    }

    /**
     * @dev Calculates sqrt price X96 for pool initialization
     * @param amount1 Amount of token1
     * @param amount0 Amount of token0
     * @return sqrtPriceX96 Encoded sqrt price
     */
    function calculateSqrtPriceX96(
        uint256 amount1,
        uint256 amount0
    ) external pure returns (uint160 sqrtPriceX96) {
        return _encodeSqrtRatioX96(amount1, amount0);
    }

    /**
     * @dev Gets pool information for a token pair
     * @param tokenAddress Address of the token
     * @return poolAddress Address of the pool
     * @return reserveA Reserve of asset token
     * @return reserveB Reserve of token
     * @return currentPrice Current price
     * @return marketCap Market cap
     */
    function getPoolInfo(
        address tokenAddress
    ) external view returns (
        address poolAddress,
        uint256 reserveA,
        uint256 reserveB,
        uint256 currentPrice,
        uint256 marketCap
    ) {
        poolAddress = factory.getPair(
            router.assetToken(),
            tokenAddress
        );
        
        IXPair pair = IXPair(poolAddress);
        (reserveA, reserveB) = pair.getReserves();

        // Calculate price and market cap
        currentPrice = (reserveA > 0 && reserveB > 0)
            ? reserveB / reserveA
            : 0;
        marketCap = (reserveA > 0 && reserveB > 0)
            ? (reserveA * 2) // Simplified market cap calculation
            : 0;
    }
} 