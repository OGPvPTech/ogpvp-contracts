// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./PumpStaking.sol";

/**
 * @title PumpStakingFactory
 * @dev Factory contract for deploying PumpStaking contracts using CREATE2
 */
contract PumpStakingFactory {
    event PumpStakingDeployed(
        address indexed pumpStakingAddress,
        address indexed owner,
        address indexed tokenAddress
    );

    /**
     * @dev Deploy a new PumpStaking contract using CREATE2
     * @param owner The owner of the PumpStaking contract
     * @param tokenAddress The token address for the PumpStaking contract
     * @param erc20RewardToken The ERC20 reward token address
     * @param withdrawTime Withdraw time for the PumpStaking contract
     * @param duration Duration for the PumpStaking contract
     * @param amount Amount for the PumpStaking contract
     * @param secondsPerCycle Seconds per cycle for the PumpStaking contract
     * @return pumpStakingAddress The deployed PumpStaking contract address
     */
    function createPumpStaking(
        address owner,
        address tokenAddress,
        address erc20RewardToken,
        uint48 withdrawTime,
        uint48 duration,
        uint256 amount,
        uint256 secondsPerCycle,
        address rewardPool,
        address rewardUpdater,
        address erc20RewardVaultAddress
    ) external returns (address pumpStakingAddress) {
        // Generate salt using owner and tokenAddress for deterministic deployment
        bytes32 salt = keccak256(abi.encodePacked(owner, tokenAddress));

        // Deploy new PumpStaking contract using CREATE2
        pumpStakingAddress = address(
            new PumpStaking{salt: salt}(
                owner,
                tokenAddress,
                erc20RewardToken,
                withdrawTime,
                duration,
                amount,
                secondsPerCycle,
                rewardPool,
                rewardUpdater,
                erc20RewardVaultAddress
            )
        );

        emit PumpStakingDeployed(pumpStakingAddress, owner, tokenAddress);
    }

    /**
     * @dev Calculate the address where a PumpStaking contract will be deployed
     * @param owner The owner of the contract
     * @param tokenAddress The token address for the contract
     * @return The address where the contract will be deployed
     */
    function computePumpStakingAddress(
        address owner,
        address tokenAddress
    ) external view returns (address) {
        bytes32 salt = keccak256(abi.encodePacked(owner, tokenAddress));

        // Get the PumpStaking contract bytecode
        bytes memory bytecode = type(PumpStaking).creationCode;

        // Calculate CREATE2 address
        bytes32 hash = keccak256(
            abi.encodePacked(hex"ff", address(this), salt, keccak256(bytecode))
        );

        return address(uint160(uint256(hash)));
    }
}
