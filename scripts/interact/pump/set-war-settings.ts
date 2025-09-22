import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();

  // 配置项 - 支持命令行或环境变量
  const WARFARE_MANAGER_ADDRESS = process.env.WARFARE_MANAGER_ADDRESS || process.argv[2];
  const NEW_WAR_START_TIME = process.env.NEW_WAR_START_TIME || process.argv[3];
  const NEW_WAR_PERIOD_UNIT = process.env.NEW_WAR_PERIOD_UNIT || process.argv[4];

  if (!WARFARE_MANAGER_ADDRESS || !NEW_WAR_START_TIME || !NEW_WAR_PERIOD_UNIT) {
    console.error(colorize(Color.red, "❌ 参数不足！用法: npx hardhat run scripts/interact/pump/set-war-settings.ts --network sepolia <WarfareManager地址> <新startTime(秒)> <新periodUnit(秒)>") );
    console.error(colorize(Color.yellow, "或设置环境变量 WARFARE_MANAGER_ADDRESS, NEW_WAR_START_TIME, NEW_WAR_PERIOD_UNIT"));
    process.exit(1);
  }

  console.info(colorize(Color.blue, "=== 设置 WarfareManager 战争参数 ==="));
  console.info(colorize(Color.green, `网络: ${hre.network.name}`));
  console.info(colorize(Color.green, `操作者: ${deployer.address}`));
  console.info(colorize(Color.green, `WarfareManager: ${WARFARE_MANAGER_ADDRESS}`));
  console.info(colorize(Color.yellow, `新 warStartTime: ${NEW_WAR_START_TIME} (${new Date(Number(NEW_WAR_START_TIME) * 1000).toLocaleString()})`));
  console.info(colorize(Color.yellow, `新 warPeriodUnit: ${NEW_WAR_PERIOD_UNIT} 秒 (${(Number(NEW_WAR_PERIOD_UNIT)/60).toFixed(2)} 分钟)`));

  try {
    const warfareManager = await hre.ethers.getContractAt("WarfareManager", WARFARE_MANAGER_ADDRESS);

    // 检查 owner 权限
    const DEFAULT_ADMIN_ROLE = await warfareManager.DEFAULT_ADMIN_ROLE();
    const isAdmin = await warfareManager.hasRole(DEFAULT_ADMIN_ROLE, deployer.address);
    if (!isAdmin) {
      console.error("❌ 当前账户不是 admin，无法设置参数！");
      process.exit(1);
    }

    // 设置 warStartTime
    const tx1 = await warfareManager.startWar(NEW_WAR_START_TIME);
    console.info(colorize(Color.yellow, `设置 warStartTime 交易哈希: ${tx1.hash}`));
    await tx1.wait();
    console.info(colorize(Color.green, "✅ warStartTime 设置成功！"));

    // 设置 warPeriodUnit
    const tx2 = await warfareManager.setWarPeriodUnit(NEW_WAR_PERIOD_UNIT);
    console.info(colorize(Color.yellow, `设置 warPeriodUnit 交易哈希: ${tx2.hash}`));
    await tx2.wait();
    console.info(colorize(Color.green, "✅ warPeriodUnit 设置成功！"));

    // 验证
    const warStartTime = await warfareManager.warStartTime();
    const warPeriodUnit = await warfareManager.warPeriodUnit();
    console.info(colorize(Color.blue, "\n📊 新参数验证:"));
    console.info(colorize(Color.green, `warStartTime: ${warStartTime} (${new Date(Number(warStartTime) * 1000).toLocaleString()})`));
    console.info(colorize(Color.green, `warPeriodUnit: ${warPeriodUnit} 秒 (${(Number(warPeriodUnit)/60).toFixed(2)} 分钟)`));
    console.info(colorize(Color.green, "\n🎉 设置完成！"));
  } catch (error) {
    console.error(colorize(Color.red, `❌ 设置失败: ${error}`));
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