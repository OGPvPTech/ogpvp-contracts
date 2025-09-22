import hre, { ethers } from "hardhat";
import { colorize, Color, infoAboutDeployer } from "../../../lib/utils";
import { inputConfirm } from "../../../lib/input";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  
  // 合约地址
  const XROUTER_ADDRESS = "0xa0566227F7434b3e4A8125ada3A0a934D5eb7A3a";
  const BONDING_PUMP_MANAGER_ADDRESS = "0xE4cb74720a1F8Aa15Fc8d42f497Defa060393f40";

  console.info(colorize(Color.blue, `授予 BondingPumpManager EXECUTOR_ROLE 权限`));
  await infoAboutDeployer(hre, deployer);
  console.info(colorize(Color.yellow, `XRouter 地址: ${XROUTER_ADDRESS}`));
  console.info(colorize(Color.yellow, `BondingPumpManager 地址: ${BONDING_PUMP_MANAGER_ADDRESS}`));
  console.info(colorize(Color.yellow, `网络: ${hre.network.name}`));
  
  if (!inputConfirm("确认执行? ")) {
    console.warn("已取消");
    return;
  }

  try {
    // 获取 XRouter 合约实例
    const xRouter = await hre.ethers.getContractAt("XRouter", XROUTER_ADDRESS);
    console.info(colorize(Color.green, `✅ 成功获取 XRouter 合约实例`));

    // 获取 EXECUTOR_ROLE
    const EXECUTOR_ROLE = await xRouter.EXECUTOR_ROLE();
    console.info(colorize(Color.blue, `EXECUTOR_ROLE: ${EXECUTOR_ROLE}`));

    // 检查 deployer 是否有权限授予角色
    const hasRole = await xRouter.hasRole(EXECUTOR_ROLE, deployer.address);
    console.info(colorize(Color.blue, `Deployer 是否有 EXECUTOR_ROLE: ${hasRole}`));

    // 检查目标地址是否已有权限
    const targetHasRole = await xRouter.hasRole(EXECUTOR_ROLE, BONDING_PUMP_MANAGER_ADDRESS);
    console.info(colorize(Color.blue, `BondingPumpManager 是否已有 EXECUTOR_ROLE: ${targetHasRole}`));

    if (targetHasRole) {
      console.info(colorize(Color.blue, `ℹ️ BondingPumpManager 已有 EXECUTOR_ROLE，无需重复授予`));
      return;
    }

    // 授予权限
    console.info(colorize(Color.yellow, `正在授予 EXECUTOR_ROLE 给 BondingPumpManager...`));
    const tx = await xRouter.grantRole(EXECUTOR_ROLE, BONDING_PUMP_MANAGER_ADDRESS);
    console.info(colorize(Color.blue, `交易哈希: ${tx.hash}`));
    
    // 等待交易确认
    console.info(colorize(Color.yellow, `等待交易确认...`));
    await tx.wait();
    console.info(colorize(Color.green, `✅ 交易已确认`));

    // 验证权限授予结果
    const finalTargetHasRole = await xRouter.hasRole(EXECUTOR_ROLE, BONDING_PUMP_MANAGER_ADDRESS);
    if (finalTargetHasRole) {
      console.info(colorize(Color.green, `✅ 权限验证成功！BondingPumpManager 现在拥有 EXECUTOR_ROLE`));
    } else {
      console.warn(colorize(Color.yellow, `⚠️ 权限验证失败，请手动检查`));
    }

  } catch (error) {
    console.error(colorize(Color.red, `❌ 执行失败: ${error}`));
    
    // 提供手动执行的命令
    console.info(colorize(Color.cyan, `\n请手动执行以下命令:`));
    console.info(colorize(Color.yellow, `npx hardhat console --network ${hre.network.name}`));
    console.info(colorize(Color.cyan, `然后在控制台中执行:`));
    console.info(colorize(Color.yellow, `const xRouter = await ethers.getContractAt("XRouter", "${XROUTER_ADDRESS}")`));
    console.info(colorize(Color.yellow, `const EXECUTOR_ROLE = await xRouter.EXECUTOR_ROLE()`));
    console.info(colorize(Color.yellow, `await xRouter.grantRole(EXECUTOR_ROLE, "${BONDING_PUMP_MANAGER_ADDRESS}")`));
  }
};

// 执行主函数
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  }); 