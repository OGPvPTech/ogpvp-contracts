// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "./TokenStructs.sol";
import "./IXPair.sol";
import "./XRouter.sol";

using SafeERC20 for IERC20;

interface IBonding {
    function allTokens(uint256) external view returns (address);
    function allTokensLength() external view returns (uint256);
    function getTokenInfo(address) external view returns (Token memory);
    function factory() external view returns (address);
    function eliminateCountry(address tokenAddress, address eliminator) external;
}

interface IXFactory {
    function getPair(address tokenA, address tokenB) external view returns (address);
}

interface IWarfareManager {
    function privilegedAdjustLiquidity(address tokenAddress) external;
}

contract WarfareManagerHelper {
    address public owner;
    address public authorizedCaller;
    
    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner");
        _;
    }
    
    modifier onlyAuthorized() {
        require(msg.sender == authorizedCaller, "Not authorized");
        _;
    }
    
    constructor() {
        owner = msg.sender;
    }
    
    /**
     * @dev 设置授权调用者地址（只有owner可以调用）
     */
    function setAuthorizedCaller(address _authorizedCaller) external onlyOwner {
        authorizedCaller = _authorizedCaller;
    }

    /**
     * @dev Gets the count of active (non-eliminated) countries
     */
    function getActiveCountryCount(IBonding bonding) external view returns (uint256) {
        uint256 count = 0;
        uint256 length = bonding.allTokensLength();
        for (uint256 i = 0; i < length; i++) {
            address token = bonding.allTokens(i);
            if (!bonding.getTokenInfo(token).isEliminated) {
                count++;
            }
        }
        return count;
    }

    /**
     * @dev Selects a random active country, excluding specified address
     */
    function selectRandomCountry(
        IBonding bonding,
        address exclude
    ) external view returns (address) {
        uint256 length = bonding.allTokensLength();
        uint256 activeCount = 0;
        address[] memory activeCountries = new address[](length);
        for (uint256 i = 0; i < length; i++) {
            address country = bonding.allTokens(i);
            if (!bonding.getTokenInfo(country).isEliminated && country != exclude) {
                activeCountries[activeCount] = country;
                activeCount++;
            }
        }
        if (activeCount == 0) {
            return address(0);
        }
        uint256 randomIndex = uint256(
            keccak256(
                abi.encodePacked(
                    blockhash(block.number - 1),
                    block.timestamp,
                    activeCount
                )
            )
        ) % activeCount;
        return activeCountries[randomIndex];
    }

    /**
     * @dev Selects a random active country, excluding specified addresses
     */
    function selectRandomCountryExcluding(
        IBonding bonding,
        address exclude1,
        address exclude2
    ) external view returns (address) {
        uint256 length = bonding.allTokensLength();
        uint256 activeCount = 0;
        address[] memory activeCountries = new address[](length);
        for (uint256 i = 0; i < length; i++) {
            address country = bonding.allTokens(i);
            if (!bonding.getTokenInfo(country).isEliminated && 
                country != exclude1 && 
                country != exclude2) {
                activeCountries[activeCount] = country;
                activeCount++;
            }
        }
        if (activeCount == 0) {
            return address(0);
        }
        uint256 randomIndex = uint256(
            keccak256(
                abi.encodePacked(
                    blockhash(block.number - 1),
                    block.timestamp,
                    activeCount
                )
            )
        ) % activeCount;
        return activeCountries[randomIndex];
    }

    /**
     * @dev Returns the country with the highest market cap
     */
    function getCountryWithHighestMarketCap(
        IBonding bonding,
        XRouter xRouter
    ) external view returns (address tokenAddress, uint256 marketCap) {
        address highestMarketCapToken = address(0);
        uint256 highestMarketCap = 0;
        uint256 length = bonding.allTokensLength();
        for (uint256 i = 0; i < length; i++) {
            address token = bonding.allTokens(i);
            Token memory info = bonding.getTokenInfo(token);
            if (info.isEliminated || !info.trading) {
                continue;
            }
            address pairAddress = IXFactory(bonding.factory()).getPair(
                token,
                xRouter.assetToken()
            );
            IXPair pair = IXPair(pairAddress);
            (uint256 reserveA, uint256 reserveB) = pair.getReserves();
            if (reserveA == 0) {
                continue;
            }
            uint256 currentMarketCap = (info.data.supply * reserveA) / reserveB;
            if (currentMarketCap > highestMarketCap) {
                highestMarketCap = currentMarketCap;
                highestMarketCapToken = token;
            }
        }
        return (highestMarketCapToken, highestMarketCap);
    }

    /**
     * @dev Returns the balances of a user for all tokens
     */
    function getUserBalances(
        IBonding bonding,
        address user
    ) external view returns (address[] memory tokens, uint256[] memory balances) {
        uint256 length = bonding.allTokensLength();
        tokens = new address[](length);
        balances = new uint256[](length);
        for (uint256 i = 0; i < length; i++) {
            address token = bonding.allTokens(i);
            tokens[i] = token;
            balances[i] = IERC20(token).balanceOf(user);
        }
        return (tokens, balances);
    }

    /**
     * @dev Returns the balance of a specific token for a specific user
     */
    function getUserTokenBalance(
        address user,
        address tokenAddress
    ) external view returns (uint256 balance) {
        return IERC20(tokenAddress).balanceOf(user);
    }

    /**
     * @dev Helper function to calculate defense asset distribution
     */
    function calculateDefenseShares(
        address defender,
        address defendTarget,
        uint256 actualAssetBalance
    ) external pure returns (
        uint256 attackerShare,
        uint256 defenderShare, 
        uint256 randomShare,
        uint256 attackTargetShare
    ) {
        if (defender == defendTarget) {
            attackerShare = (actualAssetBalance * 15) / 100;
            randomShare = (actualAssetBalance * 10) / 100;
            attackTargetShare = actualAssetBalance - attackerShare - randomShare;   
            defenderShare = 0;
        } else {
            attackerShare = (actualAssetBalance * 5) / 100;
            defenderShare = (actualAssetBalance * 20) / 100;
            attackTargetShare = actualAssetBalance - attackerShare - defenderShare;
            randomShare = 0;
        }
    }

    /**
     * @dev Helper function to calculate attack asset distribution  
     */
    function calculateAttackShares(
        uint256 actualAssetBalance,
        bool isEndGame
    ) external pure returns (
        uint256 attackerShare,
        uint256 largestHolderShare,
        uint256 randomShare
    ) {
        attackerShare = isEndGame ? actualAssetBalance : (actualAssetBalance * 51) / 100;
        largestHolderShare = isEndGame ? 0 : (actualAssetBalance * 19) / 100;
        randomShare = isEndGame ? 0 : (actualAssetBalance * 30) / 100;
    }

    struct AssetDistribution {
        address assetToken;
        address attacker;
        address attackTarget;
        address defender;
        address largestHolder;
        address randomCountry;
        uint256 attackerShare;
        uint256 defenderShare;
        uint256 attackTargetShare;
        uint256 largestHolderShare;
        uint256 randomShare;
    }

    /**
     * @dev 安全的资产分发函数，只能通过授权的调用者调用
     * @param dist 资产分发参数
     * @param factory Factory合约地址
     */
    function distributeAssets(
        AssetDistribution memory dist,
        address factory
    ) external onlyAuthorized returns (address[] memory recipients) {
        
        uint256 recipientCount = 0;
        address[] memory tempRecipients = new address[](5);

        if (dist.attackerShare > 0) {
            address attackerPair = IXFactory(factory).getPair(dist.assetToken, dist.attacker);
            IERC20(dist.assetToken).safeTransfer(attackerPair, dist.attackerShare);
            tempRecipients[recipientCount] = dist.attacker;
            recipientCount++;
        }

        if (dist.defenderShare > 0) {
            address defenderPair = IXFactory(factory).getPair(dist.assetToken, dist.defender);
            IERC20(dist.assetToken).safeTransfer(defenderPair, dist.defenderShare);
            tempRecipients[recipientCount] = dist.defender;
            recipientCount++;
        }

        if (dist.attackTargetShare > 0) {
            address attackTargetPair = IXFactory(factory).getPair(dist.assetToken, dist.attackTarget);
            IERC20(dist.assetToken).safeTransfer(attackTargetPair, dist.attackTargetShare);
            tempRecipients[recipientCount] = dist.attackTarget;
            recipientCount++;
        }

        if (dist.largestHolderShare > 0 && dist.largestHolder != address(0)) {
            address largestHolderPair = IXFactory(factory).getPair(dist.assetToken, dist.largestHolder);
            IERC20(dist.assetToken).safeTransfer(largestHolderPair, dist.largestHolderShare);
            tempRecipients[recipientCount] = dist.largestHolder;
            recipientCount++;
        }

        if (dist.randomShare > 0 && dist.randomCountry != address(0)) {
            address randomPair = IXFactory(factory).getPair(dist.assetToken, dist.randomCountry);
            IERC20(dist.assetToken).safeTransfer(randomPair, dist.randomShare);
            tempRecipients[recipientCount] = dist.randomCountry;
            recipientCount++;
        }

        recipients = new address[](recipientCount);
        for (uint256 i = 0; i < recipientCount; i++) {
            recipients[i] = tempRecipients[i];
        }
    }
} 