import hre, { ethers } from "hardhat";
import { Color, colorize } from "../../lib/utils";
import { deployPreWarStaking, deployPumpStakingFactory } from "../../lib/deploy";
import { getTxOverridesForNetwork } from "../../lib/constant";
import { inputConfirm } from "../../lib/input";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();

  // 快速部署配置 - Sepolia
  // const periodUnit = 7200; // 2小时周期，便于测试
  // const periodUnit = 3600; // 1小时周期，便于测试
  const periodUnit = parseInt(process.env.warPeriodUnit || "86400"); // 战争周期单位 War period unit (seconds), configurable, default is one day (86400 seconds)

  const bondingAddress = process.env.bondingAddress;
  if (!bondingAddress) {
    throw new Error("bondingAddress not set");
  }
  if (!ethers.isAddress(bondingAddress)) {
    throw new Error("bondingAddress invalid");
  }
  const executorAddress = process.env.executorAddress;
  if (!executorAddress) {
    throw new Error("executorAddress not set");
  }
  if (!ethers.isAddress(executorAddress)) {
    throw new Error("invalid executorAddress");
  }

  const startTime = parseInt(process.env.startTime || "0");
  if (startTime == 0) {
    throw new Error("startTime not set");
  }
  // const startTime = Math.floor(Date.now() / 1000); // 当前时间戳

  console.info(colorize(Color.blue, `🚀 Quick Deploy PreWarStaking (Test Mode)`));
  console.info(colorize(Color.yellow, `Network: ${hre.network.name}`));
  console.info(colorize(Color.yellow, `Deployer: ${deployer.address}`));
  console.info(colorize(Color.yellow, `Period Unit: ${periodUnit} seconds (1 hour)`));
  console.info(colorize(Color.yellow, `Bonding Address: ${bondingAddress}`));
  console.info(colorize(Color.yellow, `Start Time: ${startTime} (${new Date(startTime * 1000).toISOString()})`));
  console.info(colorize(Color.cyan, `Phase 1: ${(periodUnit * 25) / 10 / 3600} hours`));
  console.info(colorize(Color.cyan, `Phase 2: ${(periodUnit * 0.5) / 3600} hours`));

  try {
    console.info(colorize(Color.blue, `\n📦 Deploying contract...`));

    // 增加超时时间
    const txOverrides = {
      ...getTxOverridesForNetwork(hre.network.name),
      timeout: 1200000, // 20分钟超时
      pollingInterval: 10000, // 10秒轮询间隔
    };

    const PreWarStaking = await deployPreWarStaking(periodUnit, bondingAddress, startTime, txOverrides);

    const address = await PreWarStaking.getAddress();

    console.info(colorize(Color.green, `\n✅ PreWarStaking deployed successfully!`));
    console.info(colorize(Color.cyan, `📋 Contract Details:`));
    console.info(colorize(Color.cyan, `   - Address: ${address}`));
    console.info(colorize(Color.cyan, `   - Period Unit: ${periodUnit} seconds`));
    console.info(colorize(Color.cyan, `   - Bonding Contract: ${bondingAddress}`));
    console.info(colorize(Color.cyan, `   - Start Time: ${startTime} (${new Date(startTime * 1000).toISOString()})`));
    console.info(colorize(Color.cyan, `   - Deployer: ${deployer.address}`));

    if (!inputConfirm("Confirm? ")) {
      console.warn("Abort");
      return;
    }

    // 部署 PumpStakingFactory
    console.info(colorize(Color.blue, `\n📦 Deploying PumpStakingFactory...`));
    const PumpStakingFactory = await deployPumpStakingFactory(txOverrides);
    const factoryAddress = await PumpStakingFactory.getAddress();

    console.info(colorize(Color.green, `✅ PumpStakingFactory deployed successfully!`));
    console.info(colorize(Color.cyan, `📋 Factory Details:`));
    console.info(colorize(Color.cyan, `   - Address: ${factoryAddress}`));

    // 设置 PumpStakingFactory 到 PreWarStaking 合约
    console.info(colorize(Color.blue, `\n🔗 Setting PumpStakingFactory in PreWarStaking contract...`));
    try {
      const setFactoryTx = await PreWarStaking.setPumpStakingFactory(factoryAddress);
      console.info(colorize(Color.blue, `   Transaction hash: ${setFactoryTx.hash}`));

      // 等待交易确认
      console.info(colorize(Color.blue, `   Waiting for transaction confirmation...`));
      const factoryReceipt = await setFactoryTx.wait();
      if (factoryReceipt) {
        console.info(colorize(Color.green, `✅ PumpStakingFactory set in PreWarStaking contract successfully!`));
        console.info(colorize(Color.cyan, `   Block number: ${factoryReceipt.blockNumber}`));
        console.info(colorize(Color.cyan, `   Gas used: ${factoryReceipt.gasUsed.toString()}`));
      }
    } catch (error) {
      console.warn(colorize(Color.yellow, `⚠️  Failed to set PumpStakingFactory in PreWarStaking contract: ${error}`));
      console.info(
        colorize(Color.cyan, `   You need to call preWarStaking.setPumpStakingFactory(${factoryAddress}) manually`)
      );
    }

    // 设置 PreWarStaking 合约地址到 Bonding 合约
    console.info(colorize(Color.blue, `\n🔗 Setting PreWarStaking address in Bonding contract...`));
    try {
      const bondingContract = await hre.ethers.getContractAt("Bonding", bondingAddress);

      // 尝试设置 PreWarStaking 地址 (Bonding 合约使用 onlyOwner 修饰符)
      const setTx = await bondingContract.setPreWarStakingContract(address);
      console.info(colorize(Color.blue, `   Transaction hash: ${setTx.hash}`));

      // 等待交易确认
      console.info(colorize(Color.blue, `   Waiting for transaction confirmation...`));
      const receipt = await setTx.wait();
      if (receipt) {
        console.info(colorize(Color.green, `✅ PreWarStaking address set in Bonding contract successfully!`));
        console.info(colorize(Color.cyan, `   Block number: ${receipt.blockNumber}`));
        console.info(colorize(Color.cyan, `   Gas used: ${receipt.gasUsed.toString()}`));
      }
    } catch (error) {
      console.warn(colorize(Color.yellow, `⚠️  Failed to set PreWarStaking address in Bonding contract: ${error}`));
      console.info(colorize(Color.cyan, `   You need to call bonding.setPreWarStakingContract(${address}) manually`));
      console.info(colorize(Color.cyan, `   Make sure the deployer is the owner of the Bonding contract`));
    }

    // 给指定地址设置 PreWarStaking 的 EXECUTOR_ROLE
    console.info(colorize(Color.blue, `\n🔐 Setting EXECUTOR_ROLE for PreWarStaking...`));
    try {
      console.info(colorize(Color.yellow, `   Setting EXECUTOR_ROLE for address: ${executorAddress}`));

      // 获取角色常量
      const EXECUTOR_ROLE = await PreWarStaking.EXECUTOR_ROLE();

      // 检查目标地址是否已有权限
      const targetHasExecutor = await PreWarStaking.hasRole(EXECUTOR_ROLE, executorAddress);

      if (targetHasExecutor) {
        console.info(colorize(Color.blue, `   ℹ️  Address ${executorAddress} already has EXECUTOR_ROLE`));
      } else {
        // 执行权限授予
        const tx = await PreWarStaking.grantRole(EXECUTOR_ROLE, executorAddress);
        console.info(colorize(Color.blue, `   Transaction hash: ${tx.hash}`));

        await tx.wait();
        console.info(
          colorize(Color.green, `   ✅ Address ${executorAddress} successfully granted PreWarStaking EXECUTOR_ROLE`)
        );

        // 验证权限授予结果
        const finalTargetHasExecutor = await PreWarStaking.hasRole(EXECUTOR_ROLE, executorAddress);
        if (finalTargetHasExecutor) {
          console.info(colorize(Color.green, `   ✅ Permission verification successful`));
        } else {
          console.warn(colorize(Color.yellow, `   ⚠️  Permission verification failed, please check manually`));
        }
      }
    } catch (error) {
      console.warn(colorize(Color.yellow, `   ⚠️  Failed to set EXECUTOR_ROLE: ${error}`));
      console.info(
        colorize(
          Color.cyan,
          `   You need to manually grant EXECUTOR_ROLE to address 0xf4ae736b14a7b5fdb803172b242074d6dfe655bb`
        )
      );
    }

    // 等待几个区块确认
    console.info(colorize(Color.blue, `\n⏳ Waiting for block confirmations...`));
    await new Promise((resolve) => setTimeout(resolve, 30000)); // 等待30秒

    // 验证合约
    console.info(colorize(Color.blue, `\n🔍 Verifying contract on Etherscan...`));
    try {
      await hre.run("verify:verify", {
        address: address,
        contract: "contracts/pump/PreWarStaking.sol:PreWarStaking",
        constructorArguments: [],
      });
      console.info(colorize(Color.green, `✅ Contract verified successfully!`));
    } catch (verifyError) {
      console.warn(colorize(Color.yellow, `⚠️  Verify failed: ${verifyError}`));
      console.info(colorize(Color.cyan, `   You can manually verify later using:`));
      console.info(colorize(Color.yellow, `   npx hardhat verify --network ${hre.network.name} ${address}`));
    }

    console.info(colorize(Color.blue, `\n🧪 To test the contract, run:`));
    console.info(colorize(Color.yellow, `export contractAddress="${address}"`));
    console.info(
      colorize(Color.yellow, `npx hardhat run scripts/interact/test-pre-war-staking.ts --network ${hre.network.name}`)
    );

    console.info(colorize(Color.blue, `\n🔧 To update parameters, run:`));
    console.info(colorize(Color.yellow, `export contractAddress="${address}"`));
    console.info(
      colorize(Color.yellow, `npx hardhat run scripts/interact/admin-pre-war-staking.ts --network ${hre.network.name}`)
    );

    console.info(colorize(Color.blue, `\n🏭 PumpStakingFactory deployed at:`));
    console.info(colorize(Color.yellow, `export factoryAddress="${factoryAddress}"`));
    console.info(
      colorize(Color.cyan, `   This factory is now set in PreWarStaking and ready to create PumpStaking contracts`)
    );
  } catch (error) {
    console.error(colorize(Color.red, `❌ Deployment failed: ${error}`));

    // 如果是超时错误，提供重试建议
    if (error instanceof Error && error.message.includes("Timed out")) {
      console.info(colorize(Color.yellow, `\n💡 Timeout detected. You can:`));
      console.info(colorize(Color.cyan, `   1. Check if the transaction was actually mined on Etherscan`));
      console.info(colorize(Color.cyan, `   2. Try running the script again to continue waiting`));
      console.info(colorize(Color.cyan, `   3. Check your network connection and gas settings`));
    }

    throw error;
  }
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
