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

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  let skipVerify = process.env.skipVerify || false;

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

  if (!inputConfirm("确认开始部署? ")) {
    console.warn("部署已取消");
    return;
  }

  // 存储部署的合约地址
  let deployedContracts: any = {};

  try {
    // ============================================================
    // 第一步：部署 Bonding 系统
    // ============================================================
    console.info(`============================================================`);
    console.info(`=================== 第一步：部署 Bonding 系统 ===============`);
    console.info(`============================================================`);

    console.info(`=================== 部署 XFactory ========================`);
    const xFactory = await deployXFactory(treasury, 4, 4); // 部署 XFactory，设置买卖税为4%
    const xFactoryProxyAddress = await xFactory.getAddress();
    deployedContracts.xFactory = xFactory;
    deployedContracts.xFactoryProxyAddress = xFactoryProxyAddress;
    console.info(`XFactory 代理地址: ${xFactoryProxyAddress}`);
    const xFactoryImplAddress = await hre.upgrades.erc1967.getImplementationAddress(xFactoryProxyAddress);
    console.info(`XFactory 实现地址: ${xFactoryImplAddress}`);

    console.info(`=================== 部署 RewardPool ======================`);
    const rewardPool = await deployRewardPool(hre.ethers.ZeroAddress, hre.ethers.ZeroAddress, assetToken);
    const rewardPoolProxyAddress = await rewardPool.getAddress();
    deployedContracts.rewardPool = rewardPool;
    deployedContracts.rewardPoolProxyAddress = rewardPoolProxyAddress;
    console.info(`RewardPool 代理地址: ${rewardPoolProxyAddress}`);
    const rewardPoolImplAddress = await hre.upgrades.erc1967.getImplementationAddress(rewardPoolProxyAddress);
    console.info(`RewardPool 实现地址: ${rewardPoolImplAddress}`);

    console.info(`=================== 部署 XRouter =========================`);
    const xRouter = await deployXRouter(xFactory.target, assetToken, rewardPool.target, wethAddress);
    const xRouterProxyAddress = await xRouter.getAddress();
    deployedContracts.xRouter = xRouter;
    deployedContracts.xRouterProxyAddress = xRouterProxyAddress;
    console.info(`XRouter 代理地址: ${xRouterProxyAddress}`);
    const xRouterImplAddress = await hre.upgrades.erc1967.getImplementationAddress(xRouterProxyAddress);
    console.info(`XRouter 实现地址: ${xRouterImplAddress}`);

    console.info(`=================== 部署 WarfareManager ==================`);
    const deployResult = await deployWarfareManagerComplete(
      treasury, // 使用 treasury 作为临时 bonding 地址
      xRouter.target,
      rewardPool.target,
      warPeriodUnit,
      warStartTime
    );
    const { warfareManager, helper, warfareManagerAddress, helperAddress } = deployResult;
    deployedContracts.warfareManager = warfareManager;
    deployedContracts.warfareManagerAddress = warfareManagerAddress;
    deployedContracts.helper = helper;
    deployedContracts.helperAddress = helperAddress;
    console.info(`WarfareManager 代理地址: ${warfareManagerAddress}`);
    const warfareManagerImplAddress = await hre.upgrades.erc1967.getImplementationAddress(warfareManagerAddress);
    console.info(`WarfareManager 实现地址: ${warfareManagerImplAddress}`);
    console.info(`WarfareManagerHelper 地址: ${helperAddress}`);

    console.info(`=================== 部署 BondingPumpManager ==============`);
    const bondingPumpManager = await deployBondingPumpManager(
      xFactory.target,
      xRouter.target,
      nonfungiblePositionManager,
      ethers.ZeroAddress, // bonding (临时设为零地址)
      getTxOverridesForNetwork(hre.network.name)
    );
    const bondingPumpManagerProxyAddress = await bondingPumpManager.getAddress();
    deployedContracts.bondingPumpManager = bondingPumpManager;
    deployedContracts.bondingPumpManagerProxyAddress = bondingPumpManagerProxyAddress;
    console.info(`BondingPumpManager 代理地址: ${bondingPumpManagerProxyAddress}`);
    const bondingPumpManagerImplAddress = await hre.upgrades.erc1967.getImplementationAddress(
      bondingPumpManagerProxyAddress
    );
    console.info(`BondingPumpManager 实现地址: ${bondingPumpManagerImplAddress}`);

    console.info(`=================== 部署 Bonding =========================`);
    const bonding = await deployBonding(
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
    const bondingProxyAddress = await bonding.getAddress();
    deployedContracts.bonding = bonding;
    deployedContracts.bondingProxyAddress = bondingProxyAddress;
    console.info(`Bonding 代理地址: ${bondingProxyAddress}`);
    const bondingImplAddress = await hre.upgrades.erc1967.getImplementationAddress(bondingProxyAddress);
    console.info(`Bonding 实现地址: ${bondingImplAddress}`);

    console.info(`=================== 部署 BondingHelper ===================`);
    const bondingHelper = await deployBondingHelper(
      bonding.target,
      xRouter.target,
      getTxOverridesForNetwork(hre.network.name)
    );
    const bondingHelperProxyAddress = await bondingHelper.getAddress();
    deployedContracts.bondingHelper = bondingHelper;
    deployedContracts.bondingHelperProxyAddress = bondingHelperProxyAddress;
    console.info(`BondingHelper 代理地址: ${bondingHelperProxyAddress}`);
    const bondingHelperImplAddress = await hre.upgrades.erc1967.getImplementationAddress(bondingHelperProxyAddress);
    console.info(`BondingHelper 实现地址: ${bondingHelperImplAddress}`);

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

    // ============================================================
    // 第二步：部署 PreWarStaking 系统
    // ============================================================
    console.info(`============================================================`);
    console.info(`=================== 第二步：部署 PreWarStaking 系统 ========`);
    console.info(`============================================================`);

    console.info(`=================== 部署 PreWarStaking ====================`);
    const txOverrides = {
      ...getTxOverridesForNetwork(hre.network.name),
      timeout: 1200000, // 20分钟超时
      pollingInterval: 10000, // 10秒轮询间隔
    };

    const PreWarStaking = await deployPreWarStaking(warPeriodUnit, await bonding.getAddress(), preWarStartTime, txOverrides);
    const preWarStakingAddress = await PreWarStaking.getAddress();
    deployedContracts.preWarStaking = PreWarStaking;
    deployedContracts.preWarStakingAddress = preWarStakingAddress;
    console.info(`PreWarStaking 地址: ${preWarStakingAddress}`);

    console.info(`=================== 部署 PumpStakingFactory ===============`);
    const PumpStakingFactory = await deployPumpStakingFactory(txOverrides);
    const factoryAddress = await PumpStakingFactory.getAddress();
    deployedContracts.pumpStakingFactory = PumpStakingFactory;
    deployedContracts.factoryAddress = factoryAddress;
    console.info(`PumpStakingFactory 地址: ${factoryAddress}`);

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

    // ============================================================
    // 第三步：设置 PumpStaking 参数
    // ============================================================
    console.info(`============================================================`);
    console.info(`=================== 第三步：设置 PumpStaking 参数 ==========`);
    console.info(`============================================================`);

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
    const pumpStakingRewardPool = deployedContracts.rewardPoolProxyAddress;

    console.info("PumpStaking 参数详情:");
    console.info("- startTime (质押开始时间):", pumpStakingStartTime, "(", new Date(pumpStakingStartTime * 1000).toLocaleString("zh-CN", {timeZone: "Asia/Shanghai"}), ")");
    console.info("- withdrawTime (最小质押时间):", pumpStakingWithdrawTime, "秒 (", pumpStakingWithdrawTime / 60, "分钟)");
    console.info("- duration (质押总时长):", pumpStakingDuration, "秒 (", pumpStakingDuration / 86400, "天)");
    console.info("- amount (质押总奖励):", amount.toString(), "wei (", ethers.formatEther(amount), "个代币)");
    console.info("- secondsPerCycle (结算周期):", pumpStakingSecondsPerCycle, "秒 (", pumpStakingSecondsPerCycle / 3600, "小时)");
    console.info("- rewardPool (奖励池地址):", pumpStakingRewardPool);
    console.info("- rewardUpdater (奖励更新者):", pumpStakingRewardUpdater);

    // 调用 setPumpStakingParameters 函数
    const tx = await PreWarStaking.setPumpStakingParameters(
      pumpStakingStartTime,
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
    const actualStartTime = await PreWarStaking.pumpStakingStartTime();
    const actualWithdrawTime = await PreWarStaking.pumpStakingWithdrawTime();
    const actualDuration = await PreWarStaking.pumpStakingDuration();
    const actualAmount = await PreWarStaking.pumpStakingAmount();
    const actualSecondsPerCycle = await PreWarStaking.pumpStakingSecondsPerCycle();
    const actualRewardPool = await PreWarStaking.pumpStakingRewardPool();
    const actualRewardUpdater = await PreWarStaking.pumpStakingRewardUpdater();

    console.info("实际设置的参数:");
    console.info("- startTime:", actualStartTime.toString());
    console.info("- withdrawTime:", actualWithdrawTime.toString());
    console.info("- duration:", actualDuration.toString());
    console.info("- amount:", actualAmount.toString());
    console.info("- secondsPerCycle:", actualSecondsPerCycle.toString());
    console.info("- rewardPool:", actualRewardPool);
    console.info("- rewardUpdater:", actualRewardUpdater);

    // 检查参数是否匹配
    const isStartTimeMatch = actualStartTime.toString() === pumpStakingStartTime.toString();
    const isWithdrawTimeMatch = actualWithdrawTime.toString() === pumpStakingWithdrawTime.toString();
    const isDurationMatch = actualDuration.toString() === pumpStakingDuration.toString();
    const isAmountMatch = actualAmount.toString() === amount.toString();
    const isSecondsPerCycleMatch = actualSecondsPerCycle.toString() === pumpStakingSecondsPerCycle.toString();
    const isRewardPoolMatch = actualRewardPool === pumpStakingRewardPool;
    const isRewardUpdaterMatch = actualRewardUpdater === pumpStakingRewardUpdater;

    if (isStartTimeMatch && isWithdrawTimeMatch && isDurationMatch && 
        isAmountMatch && isSecondsPerCycleMatch && isRewardPoolMatch && isRewardUpdaterMatch) {
      console.info("✅ 所有 PumpStaking 参数设置成功！");
    } else {
      console.info("❌ 部分 PumpStaking 参数设置失败，请检查:");
      if (!isStartTimeMatch) console.info("- startTime 不匹配");
      if (!isWithdrawTimeMatch) console.info("- withdrawTime 不匹配");
      if (!isDurationMatch) console.info("- duration 不匹配");
      if (!isAmountMatch) console.info("- amount 不匹配");
      if (!isSecondsPerCycleMatch) console.info("- secondsPerCycle 不匹配");
      if (!isRewardPoolMatch) console.info("- rewardPool 不匹配");
      if (!isRewardUpdaterMatch) console.info("- rewardUpdater 不匹配");
    }

    console.info(colorize(Color.green, `✅ PumpStaking 参数设置完成！`));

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
        { name: "XFactory", address: xFactoryProxyAddress, contract: "contracts/pump/XFactory.sol:XFactory" },
        { name: "RewardPool", address: rewardPoolProxyAddress, contract: "contracts/pump/RewardPool.sol:RewardPool" },
        { name: "XRouter", address: xRouterProxyAddress, contract: "contracts/pump/XRouter.sol:XRouter" },
        { name: "WarfareManager", address: warfareManagerAddress, contract: "contracts/pump/WarfareManager.sol:WarfareManager" },
        { name: "WarfareManagerHelper", address: helperAddress, contract: "contracts/pump/WarfareManagerHelper.sol:WarfareManagerHelper" },
        { name: "BondingHelper", address: bondingHelperProxyAddress, contract: "contracts/pump/BondingHelper.sol:BondingHelper" },
        { name: "BondingPumpManager", address: bondingPumpManagerProxyAddress, contract: "contracts/pump/BondingPumpManager.sol:BondingPumpManager" },
        { name: "Bonding", address: bondingProxyAddress, contract: "contracts/pump/Bonding.sol:Bonding" },
        { name: "PreWarStaking", address: preWarStakingAddress, contract: "contracts/pump/PreWarStaking.sol:PreWarStaking" },
      ];

      for (const contract of contractsToVerify) {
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

    // ============================================================
    // 部署完成汇总
    // ============================================================
    console.info(`============================================================`);
    console.info(`=================== 部署完成 - 合约地址汇总 =================`);
    console.info(`============================================================`);
    console.info(colorize(Color.green, `XFactory 代理地址: ${xFactoryProxyAddress}`));
    console.info(colorize(Color.green, `RewardPool 代理地址: ${rewardPoolProxyAddress}`));
    console.info(colorize(Color.green, `XRouter 代理地址: ${xRouterProxyAddress}`));
    console.info(colorize(Color.green, `WarfareManager 代理地址: ${warfareManagerAddress}`));
    console.info(colorize(Color.green, `WarfareManagerHelper 地址: ${helperAddress}`));
    console.info(colorize(Color.green, `BondingHelper 代理地址: ${bondingHelperProxyAddress}`));
    console.info(colorize(Color.green, `BondingPumpManager 代理地址: ${bondingPumpManagerProxyAddress}`));
    console.info(colorize(Color.green, `Bonding 代理地址: ${bondingProxyAddress}`));
    console.info(colorize(Color.green, `PreWarStaking 地址: ${preWarStakingAddress}`));
    console.info(colorize(Color.green, `PumpStakingFactory 地址: ${factoryAddress}`));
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
    console.info(colorize(Color.yellow, `export contractAddress="${preWarStakingAddress}"`));
    console.info(colorize(Color.yellow, `npx hardhat run scripts/interact/test-pre-war-staking.ts --network ${hre.network.name}`));

  } catch (error) {
    console.error(colorize(Color.red, `❌ 部署失败: ${error}`));

    // 如果是超时错误，提供重试建议
    if (error instanceof Error && error.message.includes("Timed out")) {
      console.info(colorize(Color.yellow, `\n💡 检测到超时。您可以:`));
      console.info(colorize(Color.cyan, `   1. 在 Etherscan 上检查交易是否实际被挖出`));
      console.info(colorize(Color.cyan, `   2. 重新运行脚本继续等待`));
      console.info(colorize(Color.cyan, `   3. 检查网络连接和 Gas 设置`));
    }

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
