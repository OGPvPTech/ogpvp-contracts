import hre, { ethers } from "hardhat";
import { colorize, Color, infoAboutDeployer } from "../../lib/utils";
import { inputConfirm } from "../../lib/input";
import {
  deployBonding,
  deployBondingHelper,
  deployBondingPumpManager,
  deployRewardPool,
  deployWarfareManagerComplete,
  deployXFactory,
  deployXRouter,
  deployPreWarStaking,
  deployPumpStakingFactory,
} from "../../lib/deploy";
import { ContractOrAddrName, getAddressForNetwork, getTxOverridesForNetwork } from "../../lib/constant";
import { DeploymentStateManager, checkForIncompleteDeployment } from "../../lib/cc-deployment-state";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  let skipVerify = process.env.skipVerify || false;
  const forceRestart = process.env.forceRestart === 'true';

  // 部署模式选择
  const deployMode = process.env.deployMode || "ETH"; // "XTER" 或 "ETH"
  const isETHMode = deployMode === "ETH";

  const treasury = process.env.treasury || getAddressForNetwork(ContractOrAddrName.SafeManager, hre.network.name);
  const fee = process.env.fee || (isETHMode ? hre.ethers.parseEther("0.01") : hre.ethers.parseEther("100"));
  const maxTx = process.env.maxTx || 100; // 最大交易
  const nonfungiblePositionManager =
    process.env.nonfungiblePositionManager ||
    getAddressForNetwork(ContractOrAddrName.NonfungiblePositionManager, hre.network.name);
  const assetTokenXTER = process.env.assetTokenXTER || (isETHMode ? hre.ethers.ZeroAddress : undefined);
  const warPeriodUnit = parseInt(process.env.warPeriodUnit || "86400"); // 战争周期单位 War period unit (seconds), configurable, default is one day (86400 seconds)

  if (!process.env.warStartTime) {
    throw new Error("warStartTime not set");
  }
  const warStartTime = parseInt(process.env.warStartTime);

  // PreWarStaking 相关参数
  const preWarStartTime = parseInt(process.env.preWarStartTime || "0");
  if (preWarStartTime == 0) {
    throw new Error("preWarStartTime not set");
  }

  // PumpStaking 参数设置
  const pumpStakingStartTime = parseInt(process.env.pumpStakingStartTime || "0");
  const pumpStakingWithdrawTime = parseInt(process.env.pumpStakingWithdrawTime || "600"); // 10分钟
  const pumpStakingDuration = parseInt(process.env.pumpStakingDuration || "432000"); // 5天
  const pumpStakingAmount = process.env.pumpStakingAmount || "4320"; // 4320个代币
  const pumpStakingSecondsPerCycle = parseInt(process.env.pumpStakingSecondsPerCycle || "3600"); // 1小时
  const pumpStakingRewardUpdater = process.env.pumpStakingRewardUpdater || "0xF4Ae736B14a7B5FDb803172B242074D6DFe655bb";

  const initialSupply = 100000; // 10B tokens
  const initialOffset = isETHMode ? 2 : 3000; // 2 ETH or 3000 XTER

  const executorAddress = process.env.executorAddress;
  if (!executorAddress) {
    throw new Error("executorAddress not set");
  }
  if (!ethers.isAddress(executorAddress)) {
    throw new Error("invalid executorAddress");
  }

  // 提前定义 wethAddress 和 assetToken
  let wethAddress: string;
  let assetToken: string;

  if (!treasury) {
    throw new Error("treasury not set");
  }
  if (!isETHMode && !assetTokenXTER) {
    throw new Error("assetTokenXTER not set for XTER mode");
  }
  if (!nonfungiblePositionManager) {
    throw new Error("nonfungiblePositionManager not set");
  }

  // 根据部署模式设置不同的WETH地址和assetToken
  if (isETHMode) {
    // ETH模式：使用配置的WETH地址，如果没有配置则使用assetTokenXTER
    try {
      wethAddress = getAddressForNetwork(ContractOrAddrName.WETH, hre.network.name);
      assetToken = wethAddress; // 在ETH模式下，assetToken应该是WETH地址
    } catch (error) {
      wethAddress = assetTokenXTER || hre.ethers.ZeroAddress;
      assetToken = assetTokenXTER || hre.ethers.ZeroAddress;
    }
  } else {
    // XTER模式：使用ZeroAddress和XTER地址
    wethAddress = hre.ethers.ZeroAddress;
    assetToken = assetTokenXTER || hre.ethers.ZeroAddress; // 在XTER模式下，assetToken是XTER地址
  }

  // 创建部署状态管理器
  const stateManager = new DeploymentStateManager(hre.network.name, deployMode);

  // 检查是否有未完成的部署
  const incompleteDeployment = checkForIncompleteDeployment(hre.network.name, deployMode);
  let isResuming = false;

  if (incompleteDeployment && !forceRestart) {
    console.info(colorize(Color.yellow, `\n⚠️ 发现未完成的部署！`));
    stateManager.printStatusDetails();
    
    if (inputConfirm("是否继续之前的部署？(y) 或重新开始？(n): ")) {
      isResuming = true;
      console.info(colorize(Color.blue, `🔄 继续之前的部署...`));
    } else {
      console.info(colorize(Color.blue, `🔄 重新开始部署...`));
      stateManager.clearState();
    }
  }

  // 如果强制重启，清理状态
  if (forceRestart) {
    console.info(colorize(Color.blue, `🔄 强制重启部署...`));
    stateManager.clearState();
  }

  // 初始化或加载部署状态
  if (!isResuming) {
    stateManager.initializeState({
      network: hre.network.name,
      deployMode,
      treasury,
      assetToken,
      wethAddress,
      fee: fee.toString(),
      initialSupply,
      initialOffset,
      maxTx,
      warPeriodUnit,
      warStartTime,
      preWarStartTime,
      pumpStakingStartTime,
      pumpStakingWithdrawTime,
      pumpStakingDuration,
      pumpStakingAmount,
      pumpStakingSecondsPerCycle,
      pumpStakingRewardUpdater,
      executorAddress,
      nonfungiblePositionManager,
    });
  } else {
    stateManager.loadState();
  }

  console.info(colorize(Color.blue, `🚀 完整系统部署 (${deployMode} 模式)`));
  await infoAboutDeployer(hre, deployer);
  console.info(colorize(Color.yellow, `部署模式: ${deployMode}`));
  console.info(colorize(Color.yellow, `国库地址: ${treasury}`));
  console.info(colorize(Color.yellow, `资产代币: ${assetToken}`));
  console.info(colorize(Color.yellow, `WETH 地址: ${wethAddress}`));
  console.info(colorize(Color.yellow, `手续费: ${fee} ${isETHMode ? "ETH" : "XTER"}`));
  console.info(colorize(Color.yellow, `初始供应量: ${initialSupply}`));
  console.info(colorize(Color.yellow, `初始偏移: ${initialOffset} ${isETHMode ? "ETH" : "XTER"}`));
  console.info(colorize(Color.yellow, `最大交易: ${maxTx}`));
  console.info(colorize(Color.yellow, `战争周期单位: ${warPeriodUnit}`));
  console.info(colorize(Color.yellow, `战争开始时间: ${warStartTime}, ${new Date(warStartTime * 1000)}`));
  console.info(colorize(Color.yellow, `PreWar 开始时间: ${preWarStartTime}, ${new Date(preWarStartTime * 1000)}`));
  console.info(colorize(Color.yellow, `PumpStaking 开始时间: ${pumpStakingStartTime}, ${new Date(pumpStakingStartTime * 1000)}`));
  console.info(colorize(Color.yellow, `Nonfungible Position Manager: ${nonfungiblePositionManager}`));
  console.info(colorize(Color.yellow, `执行者地址: ${executorAddress}`));

  if (isResuming) {
    console.info(colorize(Color.blue, `\n📊 当前状态: ${stateManager.getStatusSummary()}`));
  }

  if (!inputConfirm("确认开始部署? ")) {
    console.warn("部署已取消");
    return;
  }

  try {
    // ============================================================
    // 第一步：部署 Bonding 系统
    // ============================================================
    if (!stateManager.isStepCompleted(1)) {
      console.info(`============================================================`);
      console.info(`=================== 第一步：部署 Bonding 系统 ===============`);
      console.info(`============================================================`);
      stateManager.updateStep(1, "部署 Bonding 系统");

      // 获取已部署的合约地址（如果存在）
      const existingXFactory = stateManager.getDeployedContract('xFactory');
      const existingRewardPool = stateManager.getDeployedContract('rewardPool');
      const existingXRouter = stateManager.getDeployedContract('xRouter');
      const existingWarfareManager = stateManager.getDeployedContract('warfareManager');
      const existingBondingPumpManager = stateManager.getDeployedContract('bondingPumpManager');
      const existingBonding = stateManager.getDeployedContract('bonding');
      const existingBondingHelper = stateManager.getDeployedContract('bondingHelper');

      let xFactory, rewardPool, xRouter, warfareManager, bondingPumpManager, bonding, bondingHelper;
      let xFactoryProxyAddress, rewardPoolProxyAddress, xRouterProxyAddress, warfareManagerAddress, bondingPumpManagerProxyAddress, bondingProxyAddress, bondingHelperProxyAddress;

      // 部署或获取 XFactory
      if (existingXFactory) {
        console.info(colorize(Color.blue, `📦 使用已部署的 XFactory: ${existingXFactory}`));
        xFactory = await hre.ethers.getContractAt("XFactory", existingXFactory);
        xFactoryProxyAddress = existingXFactory;
      } else {
        console.info(`=================== 部署 XFactory ========================`);
        xFactory = await deployXFactory(treasury, 4, 4);
        xFactoryProxyAddress = await xFactory.getAddress();
        stateManager.recordDeployedContract('xFactory', xFactoryProxyAddress);
      }

      // 部署或获取 RewardPool
      if (existingRewardPool) {
        console.info(colorize(Color.blue, `📦 使用已部署的 RewardPool: ${existingRewardPool}`));
        rewardPool = await hre.ethers.getContractAt("RewardPool", existingRewardPool);
        rewardPoolProxyAddress = existingRewardPool;
      } else {
        console.info(`=================== 部署 RewardPool ======================`);
        rewardPool = await deployRewardPool(hre.ethers.ZeroAddress, hre.ethers.ZeroAddress, assetToken);
        rewardPoolProxyAddress = await rewardPool.getAddress();
        stateManager.recordDeployedContract('rewardPool', rewardPoolProxyAddress);
      }

      // 部署或获取 XRouter
      if (existingXRouter) {
        console.info(colorize(Color.blue, `📦 使用已部署的 XRouter: ${existingXRouter}`));
        xRouter = await hre.ethers.getContractAt("XRouter", existingXRouter);
        xRouterProxyAddress = existingXRouter;
      } else {
        console.info(`=================== 部署 XRouter =========================`);
        xRouter = await deployXRouter(xFactory.target, assetToken, rewardPool.target, wethAddress);
        xRouterProxyAddress = await xRouter.getAddress();
        stateManager.recordDeployedContract('xRouter', xRouterProxyAddress);
      }

      // 部署或获取 WarfareManager
      if (existingWarfareManager) {
        console.info(colorize(Color.blue, `📦 使用已部署的 WarfareManager: ${existingWarfareManager}`));
        warfareManager = await hre.ethers.getContractAt("WarfareManager", existingWarfareManager);
        warfareManagerAddress = existingWarfareManager;
      } else {
        console.info(`=================== 部署 WarfareManager ==================`);
        const deployResult = await deployWarfareManagerComplete(
          treasury,
          xRouter.target,
          rewardPool.target,
          warPeriodUnit,
          warStartTime
        );
        warfareManager = deployResult.warfareManager;
        warfareManagerAddress = deployResult.warfareManagerAddress;
        stateManager.recordDeployedContract('warfareManager', warfareManagerAddress);
        stateManager.recordDeployedContract('warfareManagerHelper', deployResult.helperAddress);
      }

      // 部署或获取 BondingPumpManager
      if (existingBondingPumpManager) {
        console.info(colorize(Color.blue, `📦 使用已部署的 BondingPumpManager: ${existingBondingPumpManager}`));
        bondingPumpManager = await hre.ethers.getContractAt("BondingPumpManager", existingBondingPumpManager);
        bondingPumpManagerProxyAddress = existingBondingPumpManager;
      } else {
        console.info(`=================== 部署 BondingPumpManager ==============`);
        bondingPumpManager = await deployBondingPumpManager(
          xFactory.target,
          xRouter.target,
          nonfungiblePositionManager,
          ethers.ZeroAddress,
          getTxOverridesForNetwork(hre.network.name)
        );
        bondingPumpManagerProxyAddress = await bondingPumpManager.getAddress();
        stateManager.recordDeployedContract('bondingPumpManager', bondingPumpManagerProxyAddress);
      }

      // 部署或获取 Bonding
      if (existingBonding) {
        console.info(colorize(Color.blue, `📦 使用已部署的 Bonding: ${existingBonding}`));
        bonding = await hre.ethers.getContractAt("Bonding", existingBonding);
        bondingProxyAddress = existingBonding;
      } else {
        console.info(`=================== 部署 Bonding =========================`);
        bonding = await deployBonding(
          xFactory.target,
          xRouter.target,
          treasury,
          fee,
          initialSupply,
          initialOffset,
          maxTx,
          warfareManager.target,
          bondingPumpManager.target,
          getTxOverridesForNetwork(hre.network.name)
        );
        bondingProxyAddress = await bonding.getAddress();
        stateManager.recordDeployedContract('bonding', bondingProxyAddress);
      }

      // 部署或获取 BondingHelper
      if (existingBondingHelper) {
        console.info(colorize(Color.blue, `📦 使用已部署的 BondingHelper: ${existingBondingHelper}`));
        bondingHelper = await hre.ethers.getContractAt("BondingHelper", existingBondingHelper);
        bondingHelperProxyAddress = existingBondingHelper;
      } else {
        console.info(`=================== 部署 BondingHelper ===================`);
        bondingHelper = await deployBondingHelper(
          bonding.target,
          xRouter.target,
          getTxOverridesForNetwork(hre.network.name)
        );
        bondingHelperProxyAddress = await bondingHelper.getAddress();
        stateManager.recordDeployedContract('bondingHelper', bondingHelperProxyAddress);
      }

      // 设置 Bonding 系统合约间的关联关系
      console.info(`=================== 设置 Bonding 系统关联关系 ===========`);
      
      // 先检查 deployer 是否已经是 ADMIN_ROLE
      const adminRole = await xFactory.ADMIN_ROLE();
      const deployerHasAdminRole = await xFactory.hasRole(adminRole, deployer.address);
      console.info(colorize(Color.yellow, `检查 deployer ${deployer.address} 是否已有 ADMIN_ROLE: ${deployerHasAdminRole}`));

      if (!deployerHasAdminRole) {
        await xFactory.grantRole(adminRole, deployer.address);
        console.info(colorize(Color.green, `✅ XFactory 已授权 ${deployer.address} 为 ADMIN_ROLE`));
      } else {
        console.info(colorize(Color.blue, `ℹ️ deployer 已有 ADMIN_ROLE 权限`));
      }

      await xFactory.grantRole(await xFactory.CREATOR_ROLE(), bonding.target);
      console.info(colorize(Color.green, `✅ XFactory 已授权 Bonding 为 CREATOR_ROLE`));

      await xRouter.grantRole(await xRouter.EXECUTOR_ROLE(), bonding.target);
      console.info(colorize(Color.green, `✅ XRouter 已授权 Bonding 为 EXECUTOR_ROLE`));

      await xRouter.grantRole(await xRouter.EXECUTOR_ROLE(), bondingPumpManager.target);
      console.info(colorize(Color.green, `✅ XRouter 已授权 BondingPumpManager 为 EXECUTOR_ROLE`));

      await xRouter.grantRole(await xRouter.EXECUTOR_ROLE(), warfareManager.target);
      console.info(colorize(Color.green, `✅ XRouter 已授权 WarfareManager 为 EXECUTOR_ROLE`));

      await xFactory.setRouter(xRouter.target);
      console.info(colorize(Color.green, `✅ XFactory 已设置 Router: ${xRouter.target}`));

      await rewardPool.setRouter(xRouter.target);
      console.info(colorize(Color.green, `✅ RewardPool 已设置 Router: ${xRouter.target}`));

      await rewardPool.setWarfareManager(warfareManager.target);
      console.info(colorize(Color.green, `✅ RewardPool 已设置 WarfareManager: ${warfareManager.target}`));

      await warfareManager.setBonding(bonding.target);
      console.info(colorize(Color.green, `✅ WarfareManager 已设置 Bonding: ${bonding.target}`));

      await bondingHelper.setBonding(bonding.target);
      console.info(colorize(Color.green, `✅ BondingHelper 已设置 Bonding: ${bonding.target}`));

      await bondingPumpManager.setBondingAddress(bonding.target);
      console.info(colorize(Color.green, `✅ BondingPumpManager 已设置 Bonding: ${bonding.target}`));

      // 给指定地址设置 WARFARE_MANAGER 的 EXECUTOR_ROLE
      console.info(`=================== 设置执行者权限 ========================`);
      console.info(colorize(Color.yellow, `正在给地址 ${executorAddress} 设置 WARFARE_MANAGER 的 EXECUTOR_ROLE...`));

      try {
        const EXECUTOR_ROLE = await warfareManager.EXECUTOR_ROLE();
        const targetHasExecutor = await warfareManager.hasRole(EXECUTOR_ROLE, executorAddress);

        if (targetHasExecutor) {
          console.info(colorize(Color.blue, `ℹ️ 地址 ${executorAddress} 已有 EXECUTOR_ROLE，无需重复授予`));
        } else {
          const tx = await warfareManager.grantRole(EXECUTOR_ROLE, executorAddress);
          console.info(colorize(Color.blue, `交易哈希: ${tx.hash}`));
          await tx.wait();
          console.info(colorize(Color.green, `✅ 地址 ${executorAddress} 已成功获得 WARFARE_MANAGER 的 EXECUTOR_ROLE`));
        }
      } catch (error) {
        console.warn(colorize(Color.yellow, `⚠️ 设置 EXECUTOR_ROLE 失败: ${error}`));
      }

      console.info(colorize(Color.green, `✅ Bonding 系统部署完成！`));
    } else {
      console.info(colorize(Color.blue, `✅ 第一步已完成，跳过 Bonding 系统部署`));
    }

    // ============================================================
    // 第二步：部署 PreWarStaking 系统
    // ============================================================
    if (!stateManager.isStepCompleted(2)) {
      console.info(`============================================================`);
      console.info(`=================== 第二步：部署 PreWarStaking 系统 ========`);
      console.info(`============================================================`);
      stateManager.updateStep(2, "部署 PreWarStaking 系统");

      // 获取已部署的合约地址
      const existingPreWarStaking = stateManager.getDeployedContract('preWarStaking');
      const existingPumpStakingFactory = stateManager.getDeployedContract('pumpStakingFactory');
      const bondingAddress = stateManager.getDeployedContract('bonding');

      if (!bondingAddress) {
        throw new Error("Bonding 合约未部署，无法继续");
      }

      let PreWarStaking, PumpStakingFactory;
      let preWarStakingAddress, factoryAddress;

      // 部署或获取 PreWarStaking
      if (existingPreWarStaking) {
        console.info(colorize(Color.blue, `📦 使用已部署的 PreWarStaking: ${existingPreWarStaking}`));
        PreWarStaking = await hre.ethers.getContractAt("PreWarStaking", existingPreWarStaking);
        preWarStakingAddress = existingPreWarStaking;
      } else {
        console.info(`=================== 部署 PreWarStaking ====================`);
        const txOverrides = {
          ...getTxOverridesForNetwork(hre.network.name),
          timeout: 1200000, // 20分钟超时
          pollingInterval: 10000, // 10秒轮询间隔
        };

        PreWarStaking = await deployPreWarStaking(warPeriodUnit, bondingAddress, preWarStartTime, txOverrides);
        preWarStakingAddress = await PreWarStaking.getAddress();
        stateManager.recordDeployedContract('preWarStaking', preWarStakingAddress);
      }

      // 部署或获取 PumpStakingFactory
      if (existingPumpStakingFactory) {
        console.info(colorize(Color.blue, `📦 使用已部署的 PumpStakingFactory: ${existingPumpStakingFactory}`));
        PumpStakingFactory = await hre.ethers.getContractAt("PumpStakingFactory", existingPumpStakingFactory);
        factoryAddress = existingPumpStakingFactory;
      } else {
        console.info(`=================== 部署 PumpStakingFactory ===============`);
        const txOverrides = {
          ...getTxOverridesForNetwork(hre.network.name),
          timeout: 1200000, // 20分钟超时
          pollingInterval: 10000, // 10秒轮询间隔
        };

        PumpStakingFactory = await deployPumpStakingFactory(txOverrides);
        factoryAddress = await PumpStakingFactory.getAddress();
        stateManager.recordDeployedContract('pumpStakingFactory', factoryAddress);
      }

      // 设置 PumpStakingFactory 到 PreWarStaking 合约
      console.info(`=================== 设置 PumpStakingFactory ===============`);
      try {
        const setFactoryTx = await PreWarStaking.setPumpStakingFactory(factoryAddress);
        console.info(colorize(Color.blue, `交易哈希: ${setFactoryTx.hash}`));
        console.info(colorize(Color.blue, `等待交易确认...`));
        const factoryReceipt = await setFactoryTx.wait();
        if (factoryReceipt) {
          console.info(colorize(Color.green, `✅ PumpStakingFactory 设置成功！`));
          console.info(colorize(Color.cyan, `区块号: ${factoryReceipt.blockNumber}`));
          console.info(colorize(Color.cyan, `Gas 使用量: ${factoryReceipt.gasUsed.toString()}`));
        }
      } catch (error) {
        console.warn(colorize(Color.yellow, `⚠️ 设置 PumpStakingFactory 失败: ${error}`));
        console.info(colorize(Color.cyan, `请手动调用: preWarStaking.setPumpStakingFactory(${factoryAddress})`));
      }

      // 设置 PreWarStaking 合约地址到 Bonding 合约
      console.info(`=================== 设置 PreWarStaking 到 Bonding =========`);
      try {
        const bonding = await hre.ethers.getContractAt("Bonding", bondingAddress);
        const setTx = await bonding.setPreWarStakingContract(preWarStakingAddress);
        console.info(colorize(Color.blue, `交易哈希: ${setTx.hash}`));
        console.info(colorize(Color.blue, `等待交易确认...`));
        const receipt = await setTx.wait();
        if (receipt) {
          console.info(colorize(Color.green, `✅ PreWarStaking 地址设置到 Bonding 成功！`));
          console.info(colorize(Color.cyan, `区块号: ${receipt.blockNumber}`));
          console.info(colorize(Color.cyan, `Gas 使用量: ${receipt.gasUsed.toString()}`));
        }
      } catch (error) {
        console.warn(colorize(Color.yellow, `⚠️ 设置 PreWarStaking 到 Bonding 失败: ${error}`));
        console.info(colorize(Color.cyan, `请手动调用: bonding.setPreWarStakingContract(${preWarStakingAddress})`));
      }

      // 给指定地址设置 PreWarStaking 的 EXECUTOR_ROLE
      console.info(`=================== 设置 PreWarStaking 执行者权限 =========`);
      try {
        console.info(colorize(Color.yellow, `正在给地址 ${executorAddress} 设置 PreWarStaking 的 EXECUTOR_ROLE...`));
        const EXECUTOR_ROLE = await PreWarStaking.EXECUTOR_ROLE();
        const targetHasExecutor = await PreWarStaking.hasRole(EXECUTOR_ROLE, executorAddress);

        if (targetHasExecutor) {
          console.info(colorize(Color.blue, `ℹ️ 地址 ${executorAddress} 已有 EXECUTOR_ROLE，无需重复授予`));
        } else {
          const tx = await PreWarStaking.grantRole(EXECUTOR_ROLE, executorAddress);
          console.info(colorize(Color.blue, `交易哈希: ${tx.hash}`));
          await tx.wait();
          console.info(colorize(Color.green, `✅ 地址 ${executorAddress} 已成功获得 PreWarStaking 的 EXECUTOR_ROLE`));
        }
      } catch (error) {
        console.warn(colorize(Color.yellow, `⚠️ 设置 PreWarStaking EXECUTOR_ROLE 失败: ${error}`));
      }

      console.info(colorize(Color.green, `✅ PreWarStaking 系统部署完成！`));
    } else {
      console.info(colorize(Color.blue, `✅ 第二步已完成，跳过 PreWarStaking 系统部署`));
    }

    // ============================================================
    // 第三步：设置 PumpStaking 参数
    // ============================================================
    if (!stateManager.isStepCompleted(3)) {
      console.info(`============================================================`);
      console.info(`=================== 第三步：设置 PumpStaking 参数 ==========`);
      console.info(`============================================================`);
      stateManager.updateStep(3, "设置 PumpStaking 参数");

      const preWarStakingAddress = stateManager.getDeployedContract('preWarStaking');
      if (!preWarStakingAddress) {
        throw new Error("PreWarStaking 合约未部署，无法继续");
      }

      const PreWarStaking = await hre.ethers.getContractAt("PreWarStaking", preWarStakingAddress);

      // 检查调用者是否有权限
      console.info(`调用者地址: ${deployer.address}`);
      
      // 检查账户余额
      const balance = await ethers.provider.getBalance(deployer.address);
      console.info(`账户余额: ${ethers.formatEther(balance)} ETH`);

      // 检查是否为管理员
      const DEFAULT_ADMIN_ROLE = "0x0000000000000000000000000000000000000000000000000000000000000000";
      const deployerIsAdmin = await PreWarStaking.hasRole(DEFAULT_ADMIN_ROLE, deployer.address);
      console.info(`是否为管理员: ${deployerIsAdmin}`);

      if (!deployerIsAdmin) {
        console.log("❌ 错误: 当前账户没有管理员权限");
        console.log("请使用具有管理员权限的账户来执行此操作");
        return;
      }

      console.info("✅ 权限验证通过，开始设置 PumpStaking 参数...");

      // 准备 PumpStaking 参数
      const amount = BigInt(pumpStakingAmount) * 10n ** 18n;
      const pumpStakingRewardPool = stateManager.getDeployedContract('rewardPool');
      if (!pumpStakingRewardPool) {
        throw new Error("RewardPool 合约未部署，无法继续");
      }

      console.info("PumpStaking 参数详情:");
      console.info("- withdrawTime (最小质押时间):", pumpStakingWithdrawTime, "秒 (", pumpStakingWithdrawTime / 60, "分钟)");
      console.info("- duration (质押总时长):", pumpStakingDuration, "秒 (", pumpStakingDuration / 86400, "天)");
      console.info("- amount (质押总奖励):", amount.toString(), "wei (", ethers.formatEther(amount), "个代币)");
      console.info("- secondsPerCycle (结算周期):", pumpStakingSecondsPerCycle, "秒 (", pumpStakingSecondsPerCycle / 3600, "小时)");
      console.info("- rewardPool (奖励池地址):", pumpStakingRewardPool);
      console.info("- rewardUpdater (奖励更新者):", pumpStakingRewardUpdater);

      // 调用 setPumpStakingParameters 函数
      const tx = await PreWarStaking.setPumpStakingParameters(
        pumpStakingWithdrawTime,
        pumpStakingDuration,
        amount,
        pumpStakingSecondsPerCycle,
        pumpStakingRewardPool,
        pumpStakingRewardUpdater
      );

      console.info("交易已发送，交易哈希:", tx.hash);
      console.info("等待交易确认...");

      // 等待交易确认
      const receipt = await tx.wait();
      if (!receipt) {
        throw new Error("交易收据为空");
      }
      console.info("✅ PumpStaking 参数设置成功！");
      console.info("区块号:", receipt.blockNumber);
      console.info("Gas 使用量:", receipt.gasUsed.toString());
      console.info("Gas 价格:", ethers.formatUnits(receipt.gasPrice || 0n, "gwei"), "Gwei");
      console.info("总费用:", ethers.formatEther((receipt.gasUsed * (receipt.gasPrice || 0n))), "ETH");

      // 验证参数是否设置成功
      console.info("\n验证 PumpStaking 参数设置结果:");
      const actualWithdrawTime = await PreWarStaking.pumpStakingWithdrawTime();
      const actualDuration = await PreWarStaking.pumpStakingDuration();
      const actualAmount = await PreWarStaking.pumpStakingAmount();
      const actualSecondsPerCycle = await PreWarStaking.pumpStakingSecondsPerCycle();
      const actualRewardPool = await PreWarStaking.pumpStakingRewardPool();
      const actualRewardUpdater = await PreWarStaking.pumpStakingRewardUpdater();

      console.info("实际设置的参数:");
      console.info("- withdrawTime:", actualWithdrawTime.toString());
      console.info("- duration:", actualDuration.toString());
      console.info("- amount:", actualAmount.toString());
      console.info("- secondsPerCycle:", actualSecondsPerCycle.toString());
      console.info("- rewardPool:", actualRewardPool);
      console.info("- rewardUpdater:", actualRewardUpdater);

      // 检查参数是否匹配
      const isWithdrawTimeMatch = actualWithdrawTime.toString() === pumpStakingWithdrawTime.toString();
      const isDurationMatch = actualDuration.toString() === pumpStakingDuration.toString();
      const isAmountMatch = actualAmount.toString() === amount.toString();
      const isSecondsPerCycleMatch = actualSecondsPerCycle.toString() === pumpStakingSecondsPerCycle.toString();
      const isRewardPoolMatch = actualRewardPool === pumpStakingRewardPool;
      const isRewardUpdaterMatch = actualRewardUpdater === pumpStakingRewardUpdater;

      if (isWithdrawTimeMatch && isDurationMatch && 
          isAmountMatch && isSecondsPerCycleMatch && isRewardPoolMatch && isRewardUpdaterMatch) {
        console.info("✅ 所有 PumpStaking 参数设置成功！");
      } else {
        console.info("❌ 部分 PumpStaking 参数设置失败，请检查:");
        if (!isWithdrawTimeMatch) console.info("- withdrawTime 不匹配");
        if (!isDurationMatch) console.info("- duration 不匹配");
        if (!isAmountMatch) console.info("- amount 不匹配");
        if (!isSecondsPerCycleMatch) console.info("- secondsPerCycle 不匹配");
        if (!isRewardPoolMatch) console.info("- rewardPool 不匹配");
        if (!isRewardUpdaterMatch) console.info("- rewardUpdater 不匹配");
      }

      console.info(colorize(Color.green, `✅ PumpStaking 参数设置完成！`));
    } else {
      console.info(colorize(Color.blue, `✅ 第三步已完成，跳过 PumpStaking 参数设置`));
    }

    // 标记部署完成
    stateManager.markCompleted();

    // ============================================================
    // 等待几个区块确认
    // ============================================================
    console.info(`============================================================`);
    console.info(`=================== 等待区块确认 ===========================`);
    console.info(`============================================================`);
    console.info(colorize(Color.blue, `⏳ 等待区块确认...`));
    await new Promise((resolve) => setTimeout(resolve, 30000)); // 等待30秒

    // ============================================================
    // 合约验证
    // ============================================================
    if (!skipVerify) {
      console.info(`============================================================`);
      console.info(`=================== 合约验证 ===============================`);
      console.info(`============================================================`);
      
      const contractsToVerify = [
        { name: "XFactory", address: stateManager.getDeployedContract('xFactory'), contract: "contracts/pump/XFactory.sol:XFactory" },
        { name: "RewardPool", address: stateManager.getDeployedContract('rewardPool'), contract: "contracts/pump/RewardPool.sol:RewardPool" },
        { name: "XRouter", address: stateManager.getDeployedContract('xRouter'), contract: "contracts/pump/XRouter.sol:XRouter" },
        { name: "WarfareManager", address: stateManager.getDeployedContract('warfareManager'), contract: "contracts/pump/WarfareManager.sol:WarfareManager" },
        { name: "WarfareManagerHelper", address: stateManager.getDeployedContract('warfareManagerHelper'), contract: "contracts/pump/WarfareManagerHelper.sol:WarfareManagerHelper" },
        { name: "BondingHelper", address: stateManager.getDeployedContract('bondingHelper'), contract: "contracts/pump/BondingHelper.sol:BondingHelper" },
        { name: "BondingPumpManager", address: stateManager.getDeployedContract('bondingPumpManager'), contract: "contracts/pump/BondingPumpManager.sol:BondingPumpManager" },
        { name: "Bonding", address: stateManager.getDeployedContract('bonding'), contract: "contracts/pump/Bonding.sol:Bonding" },
        { name: "PreWarStaking", address: stateManager.getDeployedContract('preWarStaking'), contract: "contracts/pump/PreWarStaking.sol:PreWarStaking" },
      ];

      for (const contract of contractsToVerify) {
        if (contract.address) {
          try {
            console.info(colorize(Color.blue, `🔍 验证 ${contract.name}...`));
            await hre.run("verify:verify", {
              address: contract.address,
              contract: contract.contract,
              constructorArguments: [],
            });
            console.info(colorize(Color.green, `✅ ${contract.name} 验证成功！`));
          } catch (verifyError) {
            console.warn(colorize(Color.yellow, `⚠️ ${contract.name} 验证失败: ${verifyError}`));
          }
        }
      }
    }

    // ============================================================
    // 部署完成汇总
    // ============================================================
    console.info(`============================================================`);
    console.info(`=================== 部署完成 - 合约地址汇总 =================`);
    console.info(`============================================================`);
    
    const allContracts = stateManager.getAllDeployedContracts();
    for (const [name, address] of Object.entries(allContracts)) {
      console.info(colorize(Color.green, `${name}: ${address}`));
    }

    console.info(`============================================================`);
    console.info(`=================== 部署参数汇总 ===========================`);
    console.info(`============================================================`);
    console.info(colorize(Color.blue, `部署模式: ${deployMode}`));
    console.info(colorize(Color.blue, `国库地址: ${treasury}`));
    console.info(colorize(Color.blue, `资产代币: ${assetToken}`));
    console.info(colorize(Color.blue, `WETH 地址: ${wethAddress}`));
    console.info(colorize(Color.blue, `Nonfungible Position Manager: ${nonfungiblePositionManager}`));
    console.info(colorize(Color.blue, `手续费: ${fee} ${isETHMode ? "ETH" : "XTER"}`));
    console.info(colorize(Color.blue, `初始供应量: ${initialSupply}`));
    console.info(colorize(Color.blue, `初始偏移: ${initialOffset} ${isETHMode ? "ETH" : "XTER"}`));
    console.info(colorize(Color.blue, `最大交易: ${maxTx}`));
    console.info(colorize(Color.blue, `战争周期单位: ${warPeriodUnit}`));
    console.info(colorize(Color.blue, `战争开始时间: ${warStartTime}`));
    console.info(colorize(Color.blue, `PreWar 开始时间: ${preWarStartTime}`));
    console.info(colorize(Color.blue, `PumpStaking 开始时间: ${pumpStakingStartTime}`));
    console.info(colorize(Color.blue, `PumpStaking 最小质押时间: ${pumpStakingWithdrawTime} 秒`));
    console.info(colorize(Color.blue, `PumpStaking 质押总时长: ${pumpStakingDuration} 秒`));
    console.info(colorize(Color.blue, `PumpStaking 质押总奖励: ${pumpStakingAmount} 个代币`));
    console.info(colorize(Color.blue, `PumpStaking 结算周期: ${pumpStakingSecondsPerCycle} 秒`));
    console.info(colorize(Color.blue, `PumpStaking 奖励更新者: ${pumpStakingRewardUpdater}`));
    console.info(`============================================================`);

    console.info(colorize(Color.green, `🎉 完整系统部署成功！`));
    console.info(colorize(Color.blue, `\n🧪 测试合约，运行:`));
    console.info(colorize(Color.yellow, `export contractAddress="${stateManager.getDeployedContract('preWarStaking')}"`));
    console.info(colorize(Color.yellow, `npx hardhat run scripts/interact/test-pre-war-staking.ts --network ${hre.network.name}`));

  } catch (error) {
    console.error(colorize(Color.red, `❌ 部署失败: ${error}`));

    // 记录错误到状态文件
    stateManager.recordError(stateManager.getNextStep() - 1, error instanceof Error ? error.message : String(error));

    // 如果是超时错误，提供重试建议
    if (error instanceof Error && error.message.includes("Timed out")) {
      console.info(colorize(Color.yellow, `\n💡 检测到超时。您可以:`));
      console.info(colorize(Color.cyan, `   1. 在 Etherscan 上检查交易是否实际被挖出`));
      console.info(colorize(Color.cyan, `   2. 重新运行脚本继续等待`));
      console.info(colorize(Color.cyan, `   3. 检查网络连接和 Gas 设置`));
    }

    console.info(colorize(Color.blue, `\n🔄 要恢复部署，请运行:`));
    console.info(colorize(Color.yellow, `npx hardhat run scripts/deploy/deploy-complete-system-with-resume.ts --network ${hre.network.name}`));

    throw error;
  }
};

// We recommend this pattern to be able to use async/await everywhere
// and properly handle errors.
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
