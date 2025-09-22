// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import "./Bonding.sol";
import "./XRouter.sol";
import "./IRewardPool.sol";
import "./TokenStructs.sol";
import "./WarfareManagerHelper.sol";

contract WarfareManager is
    Initializable,
    UUPSUpgradeable,
    AccessControlUpgradeable
{
    using SafeERC20 for IERC20;

    bytes32 public constant EXECUTOR_ROLE = keccak256("EXECUTOR_ROLE");

    IBonding public bonding;
    XRouter public xRouter;
    address public rewardPool;
    WarfareManagerHelper public helper;

    // Warfare period and timing management
    uint256 public warStartTime;
    uint256 public warPeriodUnit; // War period unit (seconds), configurable, default is one day (86400 seconds)

    event PrivilegedLiquidityAdjusted(
        address indexed attacker,
        uint256 attackerShare,
        address indexed attackTarget,
        uint256 attackTargetShare,
        address indexed defender,
        uint256 defenderShare,
        address largestHolder,
        uint256 largestHolderShare,
        address randomCountry,
        uint256 randomShare
    );

    /**
     * @dev Custom modifier that allows EXECUTOR_ROLE or DEFAULT_ADMIN_ROLE
     */
    modifier onlyExecutorOrAdmin() {
        require(
            hasRole(EXECUTOR_ROLE, msg.sender) ||
                hasRole(DEFAULT_ADMIN_ROLE, msg.sender),
            "AccessControl: caller is not executor or admin"
        );
        _;
    }

    function _authorizeUpgrade(
        address newImplementation
    ) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}

    function initialize(
        address bonding_,
        address xRouter_,
        address rewardPool_,
        uint256 warPeriodUnit_,
        uint256 warStartTime_,
        address helper_
    ) external initializer {
        __AccessControl_init();
        __UUPSUpgradeable_init();
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
        _grantRole(EXECUTOR_ROLE, msg.sender);

        bonding = IBonding(bonding_);
        xRouter = XRouter(payable(xRouter_));
        rewardPool = rewardPool_;
        warPeriodUnit = warPeriodUnit_;
        warStartTime = warStartTime_;
        helper = WarfareManagerHelper(helper_);
    }

    function initializeAccessControl() external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (!hasRole(DEFAULT_ADMIN_ROLE, msg.sender)) {
            _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
            _grantRole(EXECUTOR_ROLE, msg.sender);
        }
    }

    function setBonding(address bonding_) external onlyExecutorOrAdmin {
        bonding = IBonding(bonding_);
    }
    function setXRouter(address xRouter_) external onlyExecutorOrAdmin {
        xRouter = XRouter(payable(xRouter_));
    }
    function setRewardPool(address rewardPool_) external onlyExecutorOrAdmin {
        rewardPool = rewardPool_;
    }

    function setHelper(address helper_) external onlyExecutorOrAdmin {
        helper = WarfareManagerHelper(helper_);
    }

    function startWar(uint256 startTime) external onlyExecutorOrAdmin {
        warStartTime = startTime;
    }

    function setWarPeriodUnit(uint256 unit) external onlyExecutorOrAdmin {
        require(unit > 0, "unit must > 0");
        warPeriodUnit = unit;
    }

    function isSettlementPeriod() public view returns (bool) {
        if (warStartTime == 0) return false;
        uint256 elapsed = block.timestamp - warStartTime;
        uint256 currentCycle = elapsed / warPeriodUnit;
        uint256 cycleStartTime = warStartTime + (currentCycle * warPeriodUnit);
        uint256 cycleElapsed = block.timestamp - cycleStartTime;
        uint256 t23 = (warPeriodUnit * 23) / 24;
        uint256 t24 = warPeriodUnit;
        return cycleElapsed >= t23 && cycleElapsed < t24;
    }
    
    function adjustPrivilegedLiquidity(
        address attacker,
        address attackTarget,
        address defender,
        address defendTarget,
        address largestHolder
    ) external onlyExecutorOrAdmin {
        require(block.timestamp >= warStartTime, "War not started");
        require(isSettlementPeriod(), "Only in settlement period");
        require(
            attacker != address(0) && attackTarget != address(0),
            "Invalid addr"
        );
        require(!getTokenInfo(attackTarget).isEliminated, "Target eliminated");

        bool isEndGame = helper.getActiveCountryCount(bonding) <= 2;
        address assetToken = xRouter.assetToken();
        IXFactory factoryAddress = IXFactory(bonding.factory());

        uint256 actualAssetBalance = IXPair(
            factoryAddress.getPair(assetToken, attackTarget)
        ).assetBalance();
        {
            require(actualAssetBalance > 0, "No liquidity");
            require(
                actualAssetBalance ==
                    xRouter.removeAssetLiquidityOnly(attackTarget),
                "Balance mismatch"
            );

            require(
                IERC20(assetToken).balanceOf(address(this)) >=
                    actualAssetBalance,
                "Failed receive"
            );
        }

        bool defenseSuccessful = false;
        {
            bool defenseActivated = defender != address(0) &&
                defendTarget != address(0);
            if (
                defenseActivated && !isEndGame && defendTarget == attackTarget
            ) {
                defenseSuccessful = true;
            }
        }

        privilegedAdjustLiquidity(attackTarget);
        if (IRewardPool(rewardPool).nukeRewardBalance() > 0) {
            {
                address to = factoryAddress.getPair(assetToken, attacker);
                uint256 amount = IRewardPool(rewardPool).nukeRewardBalance();
                IRewardPool(rewardPool).transferFromPool(
                    IRewardPool.PoolType.Nuke,
                    to,
                    amount
                );
                privilegedAdjustLiquidity(attacker);
            }
        }
        if (defenseSuccessful) {
            DefenseParams memory dp = DefenseParams(
                defender,
                defendTarget,
                actualAssetBalance,
                attacker,
                assetToken,
                address(factoryAddress),
                attackTarget
            );
            _defenseSuccessful(dp);
        } else {
            DefenseUnParams memory dup = DefenseUnParams(
                actualAssetBalance,
                isEndGame,
                attacker,
                attackTarget,
                assetToken,
                largestHolder,
                address(factoryAddress)
            );
            _defenseUnsuccessful(dup);
        }
    }

    function privilegedAdjustLiquidity(
        address tokenAddress
    ) public onlyExecutorOrAdmin {
        address assetToken = xRouter.assetToken();
        address pairAddress = IXFactory(bonding.factory()).getPair(
            assetToken,
            tokenAddress
        );
        IXPair pair = IXPair(pairAddress);
        uint256 actualAssetBalance = pair.assetBalance();
        uint256 actualTokenBalance = pair.balance();
        uint256 A = pair.A();
        xRouter.updatePairLiquidity(
            pairAddress,
            actualAssetBalance + A,
            actualTokenBalance
        );
    }
    function getActiveCountryCount() public view returns (uint256) {
        return helper.getActiveCountryCount(bonding);
    }

    function selectRandomCountry(
        address exclude
    ) public view returns (address) {
        return helper.selectRandomCountry(bonding, exclude);
    }

    function selectRandomCountryExcluding(
        address exclude1,
        address exclude2
    ) public view returns (address) {
        return helper.selectRandomCountryExcluding(bonding, exclude1, exclude2);
    }

    function getCountryWithHighestMarketCap()
        external
        view
        returns (address tokenAddress, uint256 marketCap)
    {
        return helper.getCountryWithHighestMarketCap(bonding, xRouter);
    }

    function getUserBalances(
        address user
    )
        external
        view
        returns (address[] memory tokens, uint256[] memory balances)
    {
        return helper.getUserBalances(bonding, user);
    }

    function getUserTokenBalance(
        address user,
        address tokenAddress
    ) external view returns (uint256 balance) {
        return helper.getUserTokenBalance(user, tokenAddress);
    }

    function getTokenInfo(address token) internal view returns (Token memory) {
        return bonding.getTokenInfo(token);
    }

    struct DefenseParams {
        address defender;
        address defendTarget;
        uint256 actualAssetBalance;
        address attacker;
        address assetToken;
        address factoryAddress;
        address attackTarget;
    }

    function _defenseSuccessful(DefenseParams memory defenseParams) internal {
        (
            uint256 attackerShare,
            uint256 defenderShare,
            uint256 randomShare,
            uint256 attackTargetShare
        ) = helper.calculateDefenseShares(
                defenseParams.defender,
                defenseParams.defendTarget,
                defenseParams.actualAssetBalance
            );

        address randomCountry = address(0);
        {
            if (randomShare > 0) {
                randomCountry = selectRandomCountryExcluding(
                    defenseParams.attacker,
                    address(0)
                );
            }
        }

        // 先将资产转移到Helper合约
        IERC20(defenseParams.assetToken).safeTransfer(
            address(helper),
            defenseParams.actualAssetBalance
        );
        WarfareManagerHelper.AssetDistribution
            memory dist = WarfareManagerHelper.AssetDistribution({
                assetToken: defenseParams.assetToken,
                attacker: defenseParams.attacker,
                attackTarget: defenseParams.attackTarget,
                defender: defenseParams.defender,
                largestHolder: address(0),
                randomCountry: randomCountry,
                attackerShare: attackerShare,
                defenderShare: defenderShare,
                attackTargetShare: attackTargetShare,
                largestHolderShare: 0,
                randomShare: randomShare
            });

        address[] memory recipients = helper.distributeAssets(
            dist,
            defenseParams.factoryAddress
        );
        {
            for (uint256 i = 0; i < recipients.length; i++) {
                privilegedAdjustLiquidity(recipients[i]);
            }
        }
        uint256 ironCurtainPoolBalance = IRewardPool(rewardPool)
            .ironCurtainRewardBalance();
        if (ironCurtainPoolBalance > 0) {
            IRewardPool(rewardPool).transferFromPool(
                IRewardPool.PoolType.IronCurtain,
                IXFactory(defenseParams.factoryAddress).getPair(
                    defenseParams.assetToken,
                    defenseParams.defender
                ),
                ironCurtainPoolBalance
            );
            privilegedAdjustLiquidity(defenseParams.defender);
        }

        if (defenseParams.defender == defenseParams.defendTarget) {
            emit PrivilegedLiquidityAdjusted(
                defenseParams.attacker,
                attackerShare,
                defenseParams.attackTarget,
                attackTargetShare,
                defenseParams.defender,
                attackTargetShare,
                address(0),
                0,
                randomCountry,
                randomShare
            );
        } else {
            emit PrivilegedLiquidityAdjusted(
                defenseParams.attacker,
                attackerShare,
                defenseParams.attackTarget,
                attackTargetShare,
                defenseParams.defender,
                defenderShare,
                address(0),
                0,
                randomCountry,
                randomShare
            );
        }
    }

    struct DefenseUnParams {
        uint256 actualAssetBalance;
        bool isEndGame;
        address attacker;
        address attackTarget;
        address assetToken;
        address largestHolder;
        address factoryAddress;
    }

    function _defenseUnsuccessful(
        DefenseUnParams memory defenseUnParams
    ) internal {
        (
            uint256 attackerShare,
            uint256 largestHolderShare,
            uint256 randomShare
        ) = helper.calculateAttackShares(
                defenseUnParams.actualAssetBalance,
                defenseUnParams.isEndGame
            );

        address randomCountry = selectRandomCountryExcluding(
            defenseUnParams.attacker,
            defenseUnParams.attackTarget
        );

        // 先将资产转移到Helper合约
        IERC20(defenseUnParams.assetToken).safeTransfer(
            address(helper),
            defenseUnParams.actualAssetBalance
        );

        WarfareManagerHelper.AssetDistribution
            memory dist = WarfareManagerHelper.AssetDistribution({
                assetToken: defenseUnParams.assetToken,
                attacker: defenseUnParams.attacker,
                attackTarget: defenseUnParams.attackTarget,
                defender: address(0),
                largestHolder: defenseUnParams.largestHolder,
                randomCountry: randomCountry,
                attackerShare: attackerShare,
                defenderShare: 0,
                attackTargetShare: 0,
                largestHolderShare: largestHolderShare,
                randomShare: randomShare
            });

        address[] memory recipients = helper.distributeAssets(
            dist,
            defenseUnParams.factoryAddress
        );
        for (uint256 i = 0; i < recipients.length; i++) {
            privilegedAdjustLiquidity(recipients[i]);
        }

        bonding.eliminateCountry(
            defenseUnParams.attackTarget,
            defenseUnParams.attacker
        );
        emit PrivilegedLiquidityAdjusted(
            defenseUnParams.attacker,
            attackerShare,
            defenseUnParams.attackTarget,
            0,
            address(0),
            0,
            defenseUnParams.largestHolder,
            largestHolderShare,
            randomCountry,
            randomShare
        );
    }
}
