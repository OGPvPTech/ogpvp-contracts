// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";

import "./XFactory.sol";
import "./IXPair.sol";
import "./XRouter.sol";
import "./TokenStructs.sol";

interface IBonding {
    function allTokens(uint256) external view returns (address);
    function allTokensLength() external view returns (uint256);
    function getTokenInfo(address) external view returns (Token memory);
    function factory() external view returns (address);
    function getRouter() external view returns (address);
    function getFee() external view returns (uint256);
}

/**
 * @title BondingHelper
 * @dev Helper contract for Bonding contract providing query and utility functions
 */
contract BondingHelper is
    Initializable,
    UUPSUpgradeable,
    OwnableUpgradeable
{
    using SafeERC20 for IERC20;

    IBonding public bonding;
    XRouter internal router;

    error TokenNotFound();
    error InvalidRange();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @dev Initializes the contract with essential addresses
     * @param bonding_ Address of the Bonding contract
     * @param router_ Address of the XRouter contract
     */
    function initialize(
        address bonding_,
        address router_
    ) external initializer {
        __Ownable_init();
        __UUPSUpgradeable_init();

        bonding = IBonding(bonding_);
        router = XRouter(payable(router_));
    }

    // UUPS upgrade authorization
    function _authorizeUpgrade(
        address newImplementation
    ) internal override onlyOwner {}

    /**
     * @dev Sets the bonding contract address
     * @param _bonding Address of the new bonding contract
     */
    function setBonding(address _bonding) public onlyOwner {
        bonding = IBonding(_bonding);
    }

    /**
     * @dev Sets the router address
     * @param _router Address of the new router contract
     */
    function setRouter(address _router) public onlyOwner {
        router = XRouter(payable(_router));
    }

    /**
     * @dev Retrieves comprehensive information about a token
     * @param tokenAddress Address of the token
     * @return FullToken structure containing all token details
     */
    function getFullToken(
        address tokenAddress
    ) public view returns (FullToken memory) {
        if (address(bonding) == address(0)) {
            revert TokenNotFound();
        }
        Token memory t = bonding.getTokenInfo(tokenAddress);
        if (t.token == address(0)) {
            revert TokenNotFound();
        }

        // Get real-time reserve amounts
        address pairAddress = XFactory(bonding.factory()).getPair(
            router.assetToken(),
            tokenAddress
        );
        IXPair pair = IXPair(pairAddress);
        (uint256 reserveA, uint256 reserveB) = pair.getReserves();

        // 如果国家已被消灭，所有市值、价格、流动性都为0
        uint256 currentPrice = 0;
        uint256 marketCap = 0;
        uint256 liquidity = 0;
        if (!t.isEliminated) {
            // Fix calculation logic and add division by zero protection
            // Price = reserveB / reserveA (tokens per ETH)
            currentPrice = (reserveA > 0 && reserveB > 0)
                ? reserveB / reserveA
                : 0;
            marketCap = (reserveA > 0 && reserveB > 0)
                ? (t.data.supply * reserveA) / reserveB
                : 0;
            liquidity = reserveA * 2;
        }

        Data memory data = Data({
            token: t.data.token,
            name: t.data.name,
            ticker: t.data.ticker,
            supply: t.data.supply,
            volume: t.data.volume,
            reserveA: reserveA,
            reserveB: reserveB,
            price: currentPrice,
            marketCap: marketCap,
            liquidity: liquidity
        });

        return
            FullToken({
                creator: t.creator,
                token: t.token,
                pair: t.pair,
                data: data,
                description: t.description,
                image: t.image,
                twitter: t.twitter,
                telegram: t.telegram,
                youtube: t.youtube,
                website: t.website,
                trading: t.trading,
                isEliminated: t.isEliminated
            });
    }

    /**
     * @dev Retrieves a list of token addresses within a specified range
     * @param start Starting index
     * @param end Ending index
     * @return Array of token addresses
     */
    function getTokens(
        uint256 start,
        uint256 end
    ) external view returns (address[] memory) {
        if (end < start || end > bonding.allTokensLength()) {
            revert InvalidRange();
        }

        uint256 length = end - start;
        address[] memory result = new address[](length);

        for (uint256 i = 0; i < length; i++) {
            result[i] = bonding.allTokens(start + i);
        }

        return result;
    }

    /**
     * @dev Returns the total number of launched tokens
     * @return Total number of tokens
     */
    function getAllTokensLength() external view returns (uint256) {
        if (address(bonding) == address(0)) {
            return 0;
        }
        return bonding.allTokensLength();
    }

    /**
     * @dev Getter for tokenInfo (returns only the struct, not the mapping)
     * @param token Address of the token
     * @return Token structure
     */
    function getTokenInfo(address token) external view returns (Token memory) {
        return bonding.getTokenInfo(token);
    }

    /**
     * @dev Getter for factory address
     * @return Factory address
     */
    function getFactory() external view returns (address) {
        if (address(bonding) == address(0)) {
            return address(0);
        }
        return bonding.factory();
    }

    /**
     * @dev Getter for router address
     * @return Router address
     */
    function getRouter() external view returns (address) {
        return address(router);
    }

    /**
     * @dev Getter for fee amount
     * @return Current fee in wei
     */
    function getFee() external view returns (uint256) {
        if (address(bonding) == address(0)) {
            return 0;
        }
        return bonding.getFee();
    }
} 