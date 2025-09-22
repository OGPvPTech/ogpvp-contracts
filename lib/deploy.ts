import hre, { ethers } from "hardhat";
import { Bonding, XFactory, XRouter, RewardPool, WarfareManager, BondingHelper} from "../typechain-types";
import { AddressLike, Overrides, BigNumberish } from "ethers";
import { NonPayableOverrides } from "../typechain-types/common";
import { DeployProxyOptions } from "@openzeppelin/hardhat-upgrades/dist/utils";

export const deployXFactory = async (
  taxVault: AddressLike,
  buyTax: BigNumberish,
  sellTax: BigNumberish,
  txOverrides?: NonPayableOverrides & { from?: string }
) => {
  const Contract = await hre.ethers.getContractFactory("XFactory");
  const deployOptions: DeployProxyOptions = {
    kind: "uups" as const,
    txOverrides: txOverrides || {},
  };
  const contract = (await hre.upgrades.deployProxy(
    Contract,
    [taxVault, buyTax, sellTax],
    deployOptions
  )) as unknown as XFactory;
  await contract.waitForDeployment();
  return contract;
};

export const deployXRouter = async (
  factory: AddressLike,
  assetToken: AddressLike,
  rewardPool: AddressLike,
  WETH: AddressLike,
  txOverrides?: NonPayableOverrides & { from?: string }
) => {
  const Contract = await hre.ethers.getContractFactory("XRouter");
  const deployOptions: DeployProxyOptions = {
    kind: "uups" as const,
    txOverrides: txOverrides || {},
  };
  const contract = (await hre.upgrades.deployProxy(
    Contract,
    [factory, assetToken, rewardPool, WETH],
    deployOptions
  )) as unknown as XRouter;
  await contract.waitForDeployment();
  return contract;
};

export const deployBonding = async (
  factory: AddressLike,
  router: AddressLike,
  feeTo: AddressLike,
  fee: BigNumberish,
  initialSupply: BigNumberish,
  initialOffset: BigNumberish,
  maxTx: BigNumberish,
  warfareManager: AddressLike,
  bondingPumpManager: AddressLike,
  txOverrides?: NonPayableOverrides & { from?: string }
) => {
  const Contract = await hre.ethers.getContractFactory("Bonding");
  const deployOptions: DeployProxyOptions = {
    kind: "uups" as const,
    txOverrides: txOverrides || {},
  };
  const contract = (await hre.upgrades.deployProxy(
    Contract,
    [factory, router, feeTo, fee, initialSupply, initialOffset, maxTx, warfareManager, bondingPumpManager],
    deployOptions
  )) as unknown as Bonding;
  await contract.waitForDeployment();
  return contract;
};

export const deployRewardPool = async (
  router: AddressLike,
  warfareManager: AddressLike,
  assetToken: AddressLike,
  txOverrides?: NonPayableOverrides & { from?: string }
) => {
  const Contract = await hre.ethers.getContractFactory("RewardPool");
  const deployOptions: DeployProxyOptions = {
    kind: "uups" as const,
    txOverrides: txOverrides || {},
  };
  const contract = (await hre.upgrades.deployProxy(
    Contract,
    [router, warfareManager, assetToken],
    deployOptions
  )) as unknown as RewardPool;
  await contract.waitForDeployment();
  return contract;
};

export const deployWarfareManagerHelper = async (
  txOverrides?: NonPayableOverrides & { from?: string }
) => {
  const Contract = await hre.ethers.getContractFactory("WarfareManagerHelper");
  const contract = await Contract.deploy(txOverrides || {});
  await contract.waitForDeployment();
  return contract;
};

export const deployWarfareManager = async (
  bonding: AddressLike,
  xRouter: AddressLike,
  rewardPool: AddressLike,
  warPeriodUnit: BigNumberish,
  warStartTime: BigNumberish,
  helper: AddressLike,
  txOverrides?: NonPayableOverrides & { from?: string }
) => {
  const Contract = await hre.ethers.getContractFactory("WarfareManager");

  const deployOptions: DeployProxyOptions = {
    kind: "uups" as const,
    txOverrides: txOverrides || {},
  };
  const contract = (await hre.upgrades.deployProxy(
    Contract,
    [bonding, xRouter, rewardPool, warPeriodUnit, warStartTime, helper],
    deployOptions
  )) as unknown as WarfareManager;
  await contract.waitForDeployment();
  return contract;
};

/**
 * @dev 完整部署 WarfareManager 和 Helper，并设置授权关系
 */
export const deployWarfareManagerComplete = async (
  bonding: AddressLike,
  xRouter: AddressLike,
  rewardPool: AddressLike,
  warPeriodUnit: BigNumberish,
  warStartTime: BigNumberish,
  txOverrides?: NonPayableOverrides & { from?: string }
) => {
  // console.log("🚀 开始部署 WarfareManagerHelper...");
  // 1. 部署 WarfareManagerHelper 合约
  const helper = await deployWarfareManagerHelper(txOverrides);
  const helperAddress = await helper.getAddress();
  // console.log(`✅ WarfareManagerHelper 部署完成: ${helperAddress}`);

  // console.log("🚀 开始部署 WarfareManager...");
  // 2. 部署 WarfareManager 合约，传入 helper 地址
  const warfareManager = await deployWarfareManager(
    bonding,
    xRouter,
    rewardPool,
    warPeriodUnit,
    warStartTime,
    helperAddress,
    txOverrides
  );
  const warfareManagerAddress = await warfareManager.getAddress();
  // console.log(`✅ WarfareManager 部署完成: ${warfareManagerAddress}`);

  // console.log("🔐 设置 Helper 授权...");
  // 3. 设置 helper 的授权调用者为 WarfareManager
  const setAuthTx = await (helper as any).setAuthorizedCaller(warfareManagerAddress);
  await setAuthTx.wait();
  // console.log("✅ Helper 授权设置完成");

  // console.log("🎉 WarfareManager 完整部署流程完成!");
  return {
    warfareManager,
    helper,
    warfareManagerAddress,
    helperAddress
  };
};

export const deployBondingHelper = async (
  bonding: AddressLike,
  router: AddressLike,
  txOverrides?: NonPayableOverrides & { from?: string }
) => {
  const Contract = await hre.ethers.getContractFactory("BondingHelper");
  const deployOptions: DeployProxyOptions = {
    kind: "uups" as const,
    txOverrides: txOverrides || {},
  };
  const contract = (await hre.upgrades.deployProxy(
    Contract,
    [bonding, router],
    deployOptions
  )) as unknown as BondingHelper; // BondingHelper type not available yet
  await contract.waitForDeployment();
  return contract;
};

export const deployBondingPumpManager = async (
  factory: AddressLike,
  router: AddressLike,
  positionManager: AddressLike,
  bondingAddress: AddressLike,
  txOverrides?: NonPayableOverrides & { from?: string }
) => {
  const Contract = await hre.ethers.getContractFactory("BondingPumpManager");
  const deployOptions: DeployProxyOptions = {
    kind: "uups" as const,
    txOverrides: txOverrides || {},
  };
  const contract = (await hre.upgrades.deployProxy(
    Contract,
    [factory, router, positionManager, bondingAddress], deployOptions)) as unknown as any;
  await contract.waitForDeployment();
  return contract;
};

export const deployPumpStaking = async (
  owner: AddressLike,
  stakeToken: AddressLike,
  erc20RewardToken: AddressLike,
  startTime: number,
  withdrawTime: number,
  erc20RewardDuration: number,
  erc20RewardAmount: BigNumberish,
  secondsPerCycle: number,
  rewardPool: AddressLike,
  rewardUpdater: AddressLike,
  txOverrides?: NonPayableOverrides & { from?: string }
) => {
  const Contract = await hre.ethers.getContractFactory("PumpStaking");
  const contract = await Contract.deploy(owner, stakeToken, erc20RewardToken, startTime, withdrawTime, erc20RewardDuration, erc20RewardAmount, secondsPerCycle, rewardPool, rewardUpdater, txOverrides || {});
  await contract.waitForDeployment();
  return contract;
};
export const deployPumpStakingForTest = async (
  owner: AddressLike,
  stakeToken: AddressLike,
  erc20RewardToken: AddressLike,
  startTime: number,
  withdrawTime: number,
  erc20RewardDuration: number,
  erc20RewardAmount: BigNumberish,
  secondsPerCycle: number,
  rewardPool: AddressLike,
  rewardUpdater: AddressLike,
  txOverrides?: NonPayableOverrides & { from?: string }
) => {
  const Contract = await hre.ethers.getContractFactory("PumpStakingForTest");
  const contract = await Contract.deploy(owner, stakeToken, erc20RewardToken, startTime, withdrawTime, erc20RewardDuration, erc20RewardAmount, secondsPerCycle, rewardPool, rewardUpdater, txOverrides || {});
  await contract.waitForDeployment();
  return contract;
};

export const deployPumpStakingFactory = async (
  txOverrides?: NonPayableOverrides & { from?: string }
) => {
  const Contract = await hre.ethers.getContractFactory("PumpStakingFactory");
  const contract = await Contract.deploy(txOverrides || {});
  await contract.waitForDeployment();
  return contract;
};

export const deployPreWarStaking = async (
  periodUnit: number,
  bondingAddress: string,
  startTime: number,
  txOverrides?: any
) => {
  const { ethers, upgrades } = await import("hardhat");
  const PreWarStaking = await ethers.getContractFactory("PreWarStaking");
  const instance = await upgrades.deployProxy(
    PreWarStaking,
    [periodUnit, bondingAddress, startTime],
    { initializer: "initialize", ...txOverrides }
  );
  await instance.waitForDeployment?.();
  return instance;
};