// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IRewardPool {
    enum PoolType {
        Nuke,
        IronCurtain,
        ProjectIncome,
        Stake
    }
    function routerAddress() external view returns (address);
    function warfareManagerAddress() external view returns (address);
    function assetToken() external view returns (address);

    function nukeRewardBalance() external view returns (uint256);
    function ironCurtainRewardBalance() external view returns (uint256);
    function projectIncomeBalance() external view returns (uint256);
    function stakeIncomeBalance() external view returns (uint256);

    function distributeTax(address tokenAddress, uint256 taxAmount) external;
    function transferFromPool(
        PoolType poolType,
        address to,
        uint256 amount
    ) external returns (bool);
    function withdrawFromPool(PoolType poolType, address to) external;
    function emergencyWithdraw(address to) external;
    function setRouter(address newRouter) external;
    function setWarfareManager(address newWarfareManager) external;
    function setAssetToken(address newAssetToken) external;

    // Functions used by PumpStaking
    function getTotalFeeAmountByTokenAddress(
        address _tokenAddress
    ) external view returns (uint256);
    function claimReward(address _tokenAddress, uint256 _rewardAmount) external;
}
