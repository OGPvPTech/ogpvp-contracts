import hre, { ethers } from "hardhat";
import { colorize, Color, infoAboutDeployer } from "../../lib/utils";
import { inputConfirm } from "../../lib/input";
import {
  deployBonding,
  deployBondingHelper,
  deployBondingPumpManager,
  deployMajorToken,
  deployRewardPool,
  deployWarfareManagerComplete,
  deployXFactory,
  deployXRouter,
} from "../../lib/deploy";
import { ContractOrAddrName, getAddressForNetwork, getTxOverridesForNetwork } from "../../lib/constant";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  let skipVerify = process.env.skipVerify || false;
  let verifyAddress = process.env.verifyAddress;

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
  // const warPeriodUnit = 86400; // 600 * 24 = 14400 // War period unit (seconds), configurable, default is one day (86400 seconds)
  // const warStartTime = 1754910010; // 2025-08-11 19:00:10
  const warPeriodUnit = process.env.warPeriodUnit || 86400; // 战争周期单位 War period unit (seconds), configurable, default is one day (86400 seconds)

  if (!process.env.warStartTime) {
    throw new Error("warStartTime not set");
  }
  const warStartTime = parseInt(process.env.warStartTime);

  const initialSupply = 100000; // 10B tokens
  // const initialSupply = 1000000000; // 10B tokens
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

  if (!verifyAddress) {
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

    console.info(colorize(Color.blue, `Deploy Bonding (${deployMode} Mode)`));
    await infoAboutDeployer(hre, deployer);
    console.info(colorize(Color.yellow, `Deploy Mode: ${deployMode}`));
    console.info(colorize(Color.yellow, `Treasury: ${treasury}`));
    console.info(colorize(Color.yellow, `Asset Token: ${assetToken}`));
    console.info(colorize(Color.yellow, `WETH Address: ${wethAddress}`));
    console.info(colorize(Color.yellow, `Fee: ${fee} ${isETHMode ? "ETH" : "XTER"}`));
    console.info(colorize(Color.yellow, `initialSupply: ${initialSupply}`));
    console.info(colorize(Color.yellow, `initialOffset: ${initialOffset} ${isETHMode ? "ETH" : "XTER"}`));
    console.info(colorize(Color.yellow, `Max Transaction: ${maxTx}`));
    console.info(colorize(Color.yellow, `War Period Unit: ${warPeriodUnit}`));
    console.info(colorize(Color.yellow, `War Start Time: ${warStartTime}, ${new Date(warStartTime * 1000)}`));
    console.info(colorize(Color.yellow, `Nonfungible Position Manager: ${nonfungiblePositionManager}`));
    if (!inputConfirm("Confirm? ")) {
      console.warn("Abort");
      return;
    }

    console.info(`============================================================`);
    console.info(`=================== Deploy XFactory ========================`);
    console.info(`============================================================`);
    const xFactory = await deployXFactory(treasury, 4, 4); // 部署 XFactory，设置买卖税为4%
    const xFactoryProxyAddress = await xFactory.getAddress();
    console.info(`xFactory proxy @ ${xFactoryProxyAddress}`);
    const xFactoryImplAddress = await hre.upgrades.erc1967.getImplementationAddress(xFactoryProxyAddress);
    console.info(`xFactory implementation @ ${xFactoryImplAddress}`);

    console.info(`============================================================`);
    console.info(`=================== Deploy RewardPool ======================`);
    console.info(`============================================================`);
    // 部署 RewardPool，使用正确的assetToken地址
    const rewardPool = await deployRewardPool(hre.ethers.ZeroAddress, hre.ethers.ZeroAddress, assetToken);
    const rewardPoolProxyAddress = await rewardPool.getAddress();
    console.info(`RewardPool proxy @ ${rewardPoolProxyAddress}`);
    const rewardPoolImplAddress = await hre.upgrades.erc1967.getImplementationAddress(rewardPoolProxyAddress);
    console.info(`RewardPool implementation @ ${rewardPoolImplAddress}`);

    console.info(`============================================================`);
    console.info(`=================== Deploy XRouter =========================`);
    console.info(`============================================================`);
    const xRouter = await deployXRouter(xFactory.target, assetToken, rewardPool.target, wethAddress);
    const xRouterProxyAddress = await xRouter.getAddress();
    console.info(`xRouter proxy @ ${xRouterProxyAddress}`);
    const xRouterImplAddress = await hre.upgrades.erc1967.getImplementationAddress(xRouterProxyAddress);
    console.info(`xRouter implementation @ ${xRouterImplAddress}`);

    console.info(`============================================================`);
    console.info(`=================== Deploy WarfareManager ==================`);
    console.info(`============================================================`);
    const deployResult = await deployWarfareManagerComplete(
      treasury, // 使用 treasury 作为临时 bonding 地址
      xRouter.target,
      rewardPool.target,
      warPeriodUnit,
      warStartTime
    );
    const { warfareManager, helper, warfareManagerAddress, helperAddress } = deployResult;
    const warfareManagerProxyAddress = warfareManagerAddress;
    console.info(`WarfareManager proxy @ ${warfareManagerProxyAddress}`);
    const warfareManagerImplAddress = await hre.upgrades.erc1967.getImplementationAddress(warfareManagerProxyAddress);
    console.info(`WarfareManager implementation @ ${warfareManagerImplAddress}`);
    console.info(`WarfareManagerHelper @ ${helperAddress}`);

    console.info(`============================================================`);
    console.info(`=================== Deploy BondingPumpManager ==============`);
    console.info(`============================================================`);
    // 先部署 BondingPumpManager，使用临时地址作为 bonding 参数
    const bondingPumpManager = await deployBondingPumpManager(
      xFactory.target,
      xRouter.target,
      nonfungiblePositionManager,
      ethers.ZeroAddress, // bonding (临时设为零地址)
      getTxOverridesForNetwork(hre.network.name)
    );
    const bondingPumpManagerProxyAddress = await bondingPumpManager.getAddress();
    console.info(`BondingPumpManager proxy @ ${bondingPumpManagerProxyAddress}`);
    const bondingPumpManagerImplAddress = await hre.upgrades.erc1967.getImplementationAddress(
      bondingPumpManagerProxyAddress
    );
    console.info(`BondingPumpManager implementation @ ${bondingPumpManagerImplAddress}`);

    console.info(`============================================================`);
    console.info(`=================== Deploy Bonding =========================`);
    console.info(`============================================================`);
    // 部署 Bonding，使用真实的 bondingPumpManager 地址
    const bonding = await deployBonding(
      xFactory.target,
      xRouter.target,
      treasury,
      fee,
      initialSupply,
      initialOffset,
      maxTx,
      warfareManager.target,
      bondingPumpManager.target, // 使用真实的 bondingPumpManager 地址
      getTxOverridesForNetwork(hre.network.name)
    );
    const bondingProxyAddress = await bonding.getAddress();
    console.info(`Bonding proxy @ ${bondingProxyAddress}`);
    const bondingImplAddress = await hre.upgrades.erc1967.getImplementationAddress(bondingProxyAddress);
    console.info(`Bonding implementation @ ${bondingImplAddress}`);

    console.info(`============================================================`);
    console.info(`=================== Deploy BondingHelper ===================`);
    console.info(`============================================================`);
    // 部署 BondingHelper，使用正确的 bonding 地址
    const bondingHelper = await deployBondingHelper(
      bonding.target, // 使用真实的 bonding 地址
      xRouter.target,
      getTxOverridesForNetwork(hre.network.name)
    );
    const bondingHelperProxyAddress = await bondingHelper.getAddress();
    console.info(`BondingHelper proxy @ ${bondingHelperProxyAddress}`);
    const bondingHelperImplAddress = await hre.upgrades.erc1967.getImplementationAddress(bondingHelperProxyAddress);
    console.info(`BondingHelper implementation @ ${bondingHelperImplAddress}`);

    // 设置合约间的关联关系
    console.info(`============================================================`);
    console.info(`=================== 设置合约关联关系 =======================`);
    console.info(`============================================================`);

    // 先检查 deployer 是否已经是 ADMIN_ROLE
    const adminRole = await xFactory.ADMIN_ROLE();
    const hasAdminRole = await xFactory.hasRole(adminRole, deployer.address);
    console.info(colorize(Color.yellow, `检查 deployer ${deployer.address} 是否已有 ADMIN_ROLE: ${hasAdminRole}`));

    if (!hasAdminRole) {
      await xFactory.grantRole(adminRole, deployer.address);
      console.info(colorize(Color.green, `✅ XFactory 已授权 ${deployer.address} 为 ADMIN_ROLE`));
    } else {
      console.info(colorize(Color.blue, `ℹ️ deployer 已有 ADMIN_ROLE 权限`));
    }

    // 检查权限是否设置成功
    const hasAdminRoleAfter = await xFactory.hasRole(adminRole, deployer.address);
    if (!hasAdminRoleAfter) {
      throw new Error(`Failed to grant ADMIN_ROLE to deployer ${deployer.address}`);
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

    // 更新 BondingHelper 的 bonding 地址
    await bondingHelper.setBonding(bonding.target);
    console.info(colorize(Color.green, `✅ BondingHelper 已设置 Bonding: ${bonding.target}`));

    // 设置 BondingPumpManager 的 bonding 地址
    await bondingPumpManager.setBondingAddress(bonding.target);
    console.info(colorize(Color.green, `✅ BondingPumpManager 已设置 Bonding: ${bonding.target}`));

    // 验证Helper权限设置
    const helperOwner = await helper.owner();
    const helperAuthorizedCaller = await helper.authorizedCaller();
    console.info(colorize(Color.blue, `📋 Helper 权限验证:`));
    console.info(colorize(Color.green, `  Helper 所有者: ${helperOwner}`));
    console.info(colorize(Color.green, `  Helper 授权调用者: ${helperAuthorizedCaller}`));
    console.info(
      colorize(
        Color.green,
        `  权限验证: ${helperAuthorizedCaller === warfareManagerProxyAddress ? "✅ 正确" : "❌ 错误"}`
      )
    );

    console.info(colorize(Color.blue, `🎉 所有合约关联关系设置完成！`));
    console.info(`============================================================`);

    // 给指定地址设置 WARFARE_MANAGER 的 EXECUTOR_ROLE
    console.info(`============================================================`);
    console.info(`=================== 设置执行者权限 ========================`);
    console.info(`============================================================`);

    console.info(colorize(Color.yellow, `正在给地址 ${executorAddress} 设置 WARFARE_MANAGER 的 EXECUTOR_ROLE...`));

    try {
      // 获取角色常量
      const EXECUTOR_ROLE = await warfareManager.EXECUTOR_ROLE();

      // 检查目标地址是否已有权限
      const targetHasExecutor = await warfareManager.hasRole(EXECUTOR_ROLE, executorAddress);

      if (targetHasExecutor) {
        console.info(colorize(Color.blue, `ℹ️ 地址 ${executorAddress} 已有 EXECUTOR_ROLE，无需重复授予`));
      } else {
        // 执行权限授予
        const tx = await warfareManager.grantRole(EXECUTOR_ROLE, executorAddress);
        console.info(colorize(Color.blue, `交易哈希: ${tx.hash}`));

        await tx.wait();
        console.info(colorize(Color.green, `✅ 地址 ${executorAddress} 已成功获得 WARFARE_MANAGER 的 EXECUTOR_ROLE`));

        // 验证权限授予结果
        const finalTargetHasExecutor = await warfareManager.hasRole(EXECUTOR_ROLE, executorAddress);
        if (finalTargetHasExecutor) {
          console.info(colorize(Color.green, `✅ 权限验证成功`));
        } else {
          console.warn(colorize(Color.yellow, `⚠️ 权限验证失败，请手动检查`));
        }
      }
    } catch (error) {
      console.warn(colorize(Color.yellow, `⚠️ 设置 EXECUTOR_ROLE 失败: ${error}`));
      console.info(colorize(Color.cyan, `请手动运行以下命令设置权限:`));
      console.info(
        colorize(
          Color.yellow,
          `npx hardhat run scripts/interact/pump/grant-executor-role.ts --network ${hre.network.name}`
        )
      );
    }

    console.info(`============================================================`);

    // 统一打印所有合约地址
    console.info(`============================================================`);
    console.info(`=================== 部署完成 - 合约地址汇总 =================`);
    console.info(`============================================================`);
    console.info(colorize(Color.green, `XFactory Proxy: ${xFactoryProxyAddress}`));
    console.info(colorize(Color.green, `XFactory Implementation: ${xFactoryImplAddress}`));
    console.info(colorize(Color.green, `RewardPool Proxy: ${rewardPoolProxyAddress}`));
    console.info(colorize(Color.green, `RewardPool Implementation: ${rewardPoolImplAddress}`));
    console.info(colorize(Color.green, `XRouter Proxy: ${xRouterProxyAddress}`));
    console.info(colorize(Color.green, `XRouter Implementation: ${xRouterImplAddress}`));
    console.info(colorize(Color.green, `WarfareManager Proxy: ${warfareManagerProxyAddress}`));
    console.info(colorize(Color.green, `WarfareManager Implementation: ${warfareManagerImplAddress}`));
    console.info(colorize(Color.green, `WarfareManagerHelper: ${helperAddress}`));
    console.info(colorize(Color.green, `BondingHelper Proxy: ${bondingHelperProxyAddress}`));
    console.info(colorize(Color.green, `BondingHelper Implementation: ${bondingHelperImplAddress}`));
    console.info(colorize(Color.green, `BondingPumpManager Proxy: ${bondingPumpManagerProxyAddress}`));
    console.info(colorize(Color.green, `BondingPumpManager Implementation: ${bondingPumpManagerImplAddress}`));
    console.info(colorize(Color.green, `Bonding Proxy: ${bondingProxyAddress}`));
    console.info(colorize(Color.green, `Bonding Implementation: ${bondingImplAddress}`));
    console.info(`============================================================`);
    console.info(`=================== 部署参数汇总 ===========================`);
    console.info(`============================================================`);
    console.info(colorize(Color.blue, `Deploy Mode: ${deployMode}`));
    console.info(colorize(Color.blue, `Treasury: ${treasury}`));
    console.info(colorize(Color.blue, `Asset Token: ${assetToken}`));
    console.info(colorize(Color.blue, `WETH Address: ${wethAddress}`));
    console.info(colorize(Color.blue, `Nonfungible Position Manager: ${nonfungiblePositionManager}`));
    console.info(colorize(Color.blue, `Fee: ${fee} ${isETHMode ? "ETH" : "XTER"}`));
    console.info(colorize(Color.blue, `Initial Supply: ${initialSupply}`));
    console.info(colorize(Color.blue, `Initial Offset: ${initialOffset} ${isETHMode ? "ETH" : "XTER"}`));
    console.info(colorize(Color.blue, `Max Transaction: ${maxTx}`));
    console.info(colorize(Color.blue, `War Period Unit: ${warPeriodUnit}`));
    console.info(colorize(Color.blue, `War Start Time: ${warStartTime}`));
    console.info(`============================================================`);

    if (!skipVerify) {
      try {
        await hre.run("verify:verify", {
          address: xFactoryProxyAddress,
          contract: "contracts/pump/XFactory.sol:XFactory",
        });
      } catch (e) {
        console.warn(`Verify XFactory failed: ${e}`);
      }

      try {
        await hre.run("verify:verify", {
          address: rewardPoolProxyAddress,
          contract: "contracts/pump/RewardPool.sol:RewardPool",
        });
      } catch (e) {
        console.warn(`Verify RewardPool failed: ${e}`);
      }

      try {
        await hre.run("verify:verify", {
          address: xRouterProxyAddress,
          contract: "contracts/pump/XRouter.sol:XRouter",
        });
      } catch (e) {
        console.warn(`Verify XRouter failed: ${e}`);
      }

      try {
        await hre.run("verify:verify", {
          address: warfareManagerProxyAddress,
          contract: "contracts/pump/WarfareManager.sol:WarfareManager",
        });
      } catch (e) {
        console.warn(`Verify WarfareManager failed: ${e}`);
      }

      try {
        await hre.run("verify:verify", {
          address: helperAddress,
          contract: "contracts/pump/WarfareManagerHelper.sol:WarfareManagerHelper",
        });
      } catch (e) {
        console.warn(`Verify WarfareManagerHelper failed: ${e}`);
      }

      try {
        await hre.run("verify:verify", {
          address: bondingHelperProxyAddress,
          contract: "contracts/pump/BondingHelper.sol:BondingHelper",
        });
      } catch (e) {
        console.warn(`Verify BondingHelper failed: ${e}`);
      }

      try {
        await hre.run("verify:verify", {
          address: bondingPumpManagerProxyAddress,
          contract: "contracts/pump/BondingPumpManager.sol:BondingPumpManager",
        });
      } catch (e) {
        console.warn(`Verify BondingPumpManager failed: ${e}`);
      }

      try {
        await hre.run("verify:verify", {
          address: bondingProxyAddress,
          contract: "contracts/pump/Bonding.sol:Bonding",
        });
      } catch (e) {
        console.warn(`Verify Bonding failed: ${e}`);
      }
    }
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
