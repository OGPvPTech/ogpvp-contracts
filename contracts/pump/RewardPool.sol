// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "./IRewardPool.sol";

interface IWETH {
    function withdraw(uint) external;
}

contract RewardPool is
    Initializable,
    UUPSUpgradeable,
    OwnableUpgradeable,
    IRewardPool
{
    using SafeERC20 for IERC20;

    // Balances of each reward pool (in WETH)
    uint256 public nukeRewardBalance; // Balance for nuclear attack rewards
    uint256 public ironCurtainRewardBalance; // Balance for iron curtain defense rewards
    uint256 public projectIncomeBalance; // Balance for project income
    uint256 public stakeIncomeBalance; // Balance for staking income
    mapping(address tokenAddress => uint256 feeAmount)
        public tokenAddressToFeeAmount;
    mapping(address tokenAddress => uint256 feeAmount)
        public tokenAddressToFeeClaimedAmount;
    mapping(address => bool) public claimStakingRewardWhitelist;

    // Reward pool allocation rates (in basis points, 1% = 100)
    uint256 public constant NUKE_REWARD_RATE = 100; // 1%
    uint256 public constant IRON_CURTAIN_RATE = 150; // 1.5%
    uint256 public constant PROJECT_INCOME_RATE = 100; // 1%
    uint256 public constant STAKING_REWARD_RATE = 50; // 0.5%

    // Total tax rate in basis points (4%)
    uint256 public constant TOTAL_TAX_RATE = 400;

    // Dependent contracts addresses
    address public routerAddress;
    address public warfareManagerAddress;
    address public assetToken; // WETH

    event TaxDistributed(uint256 amount);
    event RewardsTransferred(
        PoolType indexed poolType,
        address indexed to,
        uint256 amount
    );
    event RewardsClaimed(address indexed recipient, uint256 amount);

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    receive() external payable {}

    /**
     * @dev Initializes the contract with router, bonding contract, and asset token addresses
     * @param router_ Address of the router contract
     * @param warfareManager_ Address of the warfare manager contract
     * @param assetToken_ Address of the asset token (WETH)
     */
    function initialize(
        address router_,
        address warfareManager_,
        address assetToken_
    ) external initializer {
        __Ownable_init();
        __UUPSUpgradeable_init();

        routerAddress = router_;
        warfareManagerAddress = warfareManager_;
        assetToken = assetToken_;
    }

    /**
     * @dev Authorizes contract upgrade (only callable by owner)
     * @param newImplementation Address of the new implementation contract
     */
    function _authorizeUpgrade(
        address newImplementation
    ) internal override onlyOwner {}

    modifier onlyWarfareManager() {
        require(
            msg.sender == warfareManagerAddress,
            "Only warfare manager can call this"
        );
        _;
    }

    /**
     * @dev Distributes transaction tax to various reward pools (accounting only)
     * @param taxAmount Total tax amount collected
     */

    function distributeTax(address tokenAddress, uint256 taxAmount) external {
        // TODO: only router can call this
        require(msg.sender == routerAddress, "Only router can call this");
        require(taxAmount > 0, "Tax amount must be greater than 0");
        // Calculate allocations for each pool
        uint256 nukeAmount = (taxAmount * NUKE_REWARD_RATE) / TOTAL_TAX_RATE;
        uint256 ironCurtainAmount = (taxAmount * IRON_CURTAIN_RATE) /
            TOTAL_TAX_RATE;
        uint256 projectIncomeAmount = (taxAmount * PROJECT_INCOME_RATE) /
            TOTAL_TAX_RATE;
        uint256 stakeIncomeAmount = (taxAmount * STAKING_REWARD_RATE) /
            TOTAL_TAX_RATE;
        // Increase respective pool balances (accounting only)
        nukeRewardBalance += nukeAmount;
        ironCurtainRewardBalance += ironCurtainAmount;
        projectIncomeBalance += projectIncomeAmount;
        stakeIncomeBalance += stakeIncomeAmount;
        tokenAddressToFeeAmount[tokenAddress] += stakeIncomeAmount;
        emit TaxDistributed(taxAmount);
    }

    /**
     * @dev Transfers funds from a reward pool to a recipient (callable by WarfareManager contract)
     * @param poolType Type of reward pool to transfer from
     * @param to Address of the recipient
     * @param amount Amount to transfer
     */
    function transferFromPool(
        PoolType poolType,
        address to,
        uint256 amount
    ) external onlyWarfareManager returns (bool) {
        require(
            msg.sender == warfareManagerAddress,
            "Only warfare manager can call this"
        );
        require(to != address(0), "Invalid recipient address");
        require(amount > 0, "Amount must be greater than 0");

        if (poolType == PoolType.Nuke) {
            // Transfer from nuclear attack reward pool
            require(
                nukeRewardBalance >= amount,
                "Insufficient nuke reward balance"
            );
            nukeRewardBalance -= amount;
        } else if (poolType == PoolType.IronCurtain) {
            // Transfer from iron curtain defense reward pool
            require(
                ironCurtainRewardBalance >= amount,
                "Insufficient iron curtain reward balance"
            );
            ironCurtainRewardBalance -= amount;
        } else {
            revert("Invalid pool type");
        }

        // Transfer the asset
        IERC20(assetToken).safeTransfer(to, amount);

        emit RewardsTransferred(poolType, to, amount);
        return true;
    }

    /**
     * @dev Owner can withdraw the specified reward pool balance only
     * @param poolType Type of reward pool to withdraw from
     * @param to Address to receive the withdrawn funds
     */
    function withdrawFromPool(
        PoolType poolType,
        address to
    ) external onlyOwner {
        require(to != address(0), "Invalid recipient address");
        uint256 amount;
        if (poolType == PoolType.Nuke) {
            amount = nukeRewardBalance;
            require(amount > 0, "No nuke reward to withdraw");
            nukeRewardBalance = 0;
        } else if (poolType == PoolType.IronCurtain) {
            amount = ironCurtainRewardBalance;
            require(amount > 0, "No iron curtain reward to withdraw");
            ironCurtainRewardBalance = 0;
        } else if (poolType == PoolType.ProjectIncome) {
            amount = projectIncomeBalance;
            require(amount > 0, "No project income to withdraw");
            projectIncomeBalance = 0;
        } else if (poolType == PoolType.Stake) {
            amount = stakeIncomeBalance;
            require(amount > 0, "No stake income to withdraw");
            stakeIncomeBalance = 0;
        } else {
            revert("Invalid pool type");
        }
        IERC20(assetToken).safeTransfer(to, amount);
        emit RewardsClaimed(to, amount);
    }

    /**
     * @dev Owner can withdraw all assetToken balance in the contract and reset all reward pool balances to zero (emergency use)
     * @param to Address to receive the withdrawn funds
     */
    function emergencyWithdraw(address to) external onlyOwner {
        require(to != address(0), "Invalid recipient address");
        uint256 balance = IERC20(assetToken).balanceOf(address(this));
        require(balance > 0, "No assetToken to withdraw");
        nukeRewardBalance = 0;
        ironCurtainRewardBalance = 0;
        projectIncomeBalance = 0;
        stakeIncomeBalance = 0;
        IERC20(assetToken).safeTransfer(to, balance);
        emit RewardsClaimed(to, balance);
    }

    function setRouter(address newRouter) external onlyOwner {
        routerAddress = newRouter;
    }

    function setWarfareManager(address newWarfareManager) external onlyOwner {
        warfareManagerAddress = newWarfareManager;
    }

    function setAssetToken(address newAssetToken) external onlyOwner {
        assetToken = newAssetToken;
    }

    function setClaimStakingRewardWhitelist(
        address[] memory pumpStakingAddresses,
        bool canClaim
    ) external onlyOwner {
        for (uint256 i = 0; i < pumpStakingAddresses.length; i++) {
            claimStakingRewardWhitelist[pumpStakingAddresses[i]] = canClaim;
        }
    }

    // Functions for PumpStaking
    function getTotalFeeAmountByTokenAddress(
        address _tokenAddress
    ) external view returns (uint256) {
        return tokenAddressToFeeAmount[_tokenAddress];
    }

    function claimReward(
        address _tokenAddress,
        uint256 _rewardAmount
    ) external {
        require(
            claimStakingRewardWhitelist[msg.sender],
            "Only whitelist can claim"
        );

        uint256 leftFeeAmount = tokenAddressToFeeAmount[_tokenAddress] -
            tokenAddressToFeeClaimedAmount[_tokenAddress];
        require(_rewardAmount <= leftFeeAmount, "Invalid rewardAmount");

        tokenAddressToFeeClaimedAmount[_tokenAddress] += _rewardAmount;

        IWETH(assetToken).withdraw(_rewardAmount);
        (bool success, ) = msg.sender.call{value: _rewardAmount}("");
        require(success, "Failed to send eth reward");

        emit RewardsClaimed(msg.sender, _rewardAmount);
    }
}
