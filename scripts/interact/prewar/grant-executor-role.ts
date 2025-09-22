import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  
  // 配置项 - 请根据实际情况修改
  const PREWAR_STAKING_ADDRESS = process.env.contractAddress || "0x..."; // 部署后的 PreWarStaking 地址
  const EXECUTOR_ADDRESS = "0xf4ae736b14a7b5fdb803172b242074d6dfe655bb"; // 要授予 EXECUTOR_ROLE 的地址
  
  console.info(colorize(Color.blue, "=== 授予 PreWarStaking EXECUTOR_ROLE 权限 ==="));
  console.info(colorize(Color.green, `网络: ${hre.network.name}`));
  console.info(colorize(Color.green, `操作者: ${deployer.address}`));
  console.info(colorize(Color.green, `PreWarStaking: ${PREWAR_STAKING_ADDRESS}`));
  console.info(colorize(Color.green, `目标地址: ${EXECUTOR_ADDRESS}`));
  
  if (PREWAR_STAKING_ADDRESS === "0x...") {
    console.error(colorize(Color.red, "❌ 请设置正确的 PreWarStaking 合约地址"));
    console.error(colorize(Color.yellow, "使用方法:"));
    console.error(colorize(Color.cyan, "export contractAddress=\"0x你的合约地址\""));
    console.error(colorize(Color.cyan, "npx hardhat run scripts/interact/prewar/grant-executor-role.ts --network <network>"));
    return;
  }
  
  try {
    // 获取合约实例
    const preWarStaking = await hre.ethers.getContractAt("PreWarStaking", PREWAR_STAKING_ADDRESS);
    
    // 获取角色常量
    const DEFAULT_ADMIN_ROLE = await preWarStaking.DEFAULT_ADMIN_ROLE();
    const EXECUTOR_ROLE = await preWarStaking.EXECUTOR_ROLE();
    
    console.info(colorize(Color.blue, "\n📋 权限检查:"));
    
    // 检查操作者权限
    const deployerHasAdmin = await preWarStaking.hasRole(DEFAULT_ADMIN_ROLE, deployer.address);
    console.info(colorize(Color.green, `✅ 操作者 DEFAULT_ADMIN_ROLE: ${deployerHasAdmin}`));
    
    if (!deployerHasAdmin) {
      console.error(colorize(Color.red, "❌ 操作者没有 DEFAULT_ADMIN_ROLE，无法授予权限"));
      console.error(colorize(Color.red, "请确保操作者拥有管理员权限"));
      return;
    }
    
    // 检查目标地址是否已有权限
    const targetHasExecutor = await preWarStaking.hasRole(EXECUTOR_ROLE, EXECUTOR_ADDRESS);
    console.info(colorize(Color.green, `✅ 目标地址 EXECUTOR_ROLE: ${targetHasExecutor}`));
    
    if (targetHasExecutor) {
      console.info(colorize(Color.yellow, "⚠️ 目标地址已有 EXECUTOR_ROLE，无需重复授予"));
      return;
    }
    
    // 执行权限授予
    console.info(colorize(Color.blue, "\n🔐 正在授予 EXECUTOR_ROLE..."));
    
    const tx = await preWarStaking.grantRole(EXECUTOR_ROLE, EXECUTOR_ADDRESS);
    console.info(colorize(Color.yellow, `交易哈希: ${tx.hash}`));
    
    await tx.wait();
    console.info(colorize(Color.green, "✅ 交易确认完成"));
    
    // 验证权限授予结果
    const finalTargetHasExecutor = await preWarStaking.hasRole(EXECUTOR_ROLE, EXECUTOR_ADDRESS);
    console.info(colorize(Color.green, `✅ 最终验证 - 目标地址 EXECUTOR_ROLE: ${finalTargetHasExecutor}`));
    
    if (finalTargetHasExecutor) {
      console.info(colorize(Color.green, "\n🎉 EXECUTOR_ROLE 授予成功！"));
      console.info(colorize(Color.green, `${EXECUTOR_ADDRESS} 现在可以执行 PreWarStaking 相关操作`));
    } else {
      console.error(colorize(Color.red, "❌ 权限授予失败，请检查交易状态"));
    }
    
    console.info(colorize(Color.blue, "\n📝 操作说明:"));
    console.info(colorize(Color.green, "• EXECUTOR_ROLE 可以调用 setStartTime, setPeriodUnit, adminBuyForFinalist 等函数"));
    console.info(colorize(Color.green, "• 可以通过 revokeRole 撤销权限"));
    console.info(colorize(Color.green, "• DEFAULT_ADMIN_ROLE 可以管理所有角色"));
    console.info(colorize(Color.green, "• EXECUTOR_ROLE 和 DEFAULT_ADMIN_ROLE 都可以执行管理员功能"));
    
  } catch (error) {
    console.error(colorize(Color.red, `❌ 权限授予失败: ${error}`));
    console.error(colorize(Color.red, `错误详情: ${error instanceof Error ? error.message : String(error)}`));
    throw error;
  }
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  }); 