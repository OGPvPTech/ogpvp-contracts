import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";

// 辅助函数：动态格式化时间显示
const formatTimeDisplay = (seconds: number): string => {
  if (seconds >= 3600) {
    return `${(seconds / 3600).toFixed(2)} 小时`;
  } else if (seconds >= 60) {
    return `${(seconds / 60).toFixed(2)} 分钟`;
  } else {
    return `${seconds} 秒`;
  }
};

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  
  // 配置项 - 请根据实际情况修改
  const BONDING_ADDRESS = "0x19aaC7b09720De8B31eEE397172b02e8329Db539"; // Sepolia 上的 Bonding 合约地址
  const WARFARE_MANAGER_ADDRESS = "0x204fa8ddF478082168BfeA7D5c665230Ba553e0F"; // Sepolia 上的 WarfareManager 合约地址
  
  console.info(colorize(Color.blue, "=== 检查战争阶段状态 ==="));
  console.info(colorize(Color.green, `网络: ${hre.network.name}`));
  console.info(colorize(Color.green, `操作者: ${deployer.address}`));
  console.info(colorize(Color.green, `Bonding 合约: ${BONDING_ADDRESS}`));
  console.info(colorize(Color.green, `WarfareManager 合约: ${WARFARE_MANAGER_ADDRESS}`));
  
  try {
    // 验证配置
    if (!BONDING_ADDRESS || !WARFARE_MANAGER_ADDRESS) {
      console.error(colorize(Color.red, "❌ 请先配置正确的合约地址"));
      return;
    }
    
    // 获取合约实例
    const bonding = await hre.ethers.getContractAt("Bonding", BONDING_ADDRESS);
    const warfareManager = await hre.ethers.getContractAt("WarfareManager", WARFARE_MANAGER_ADDRESS);
    
    console.info(colorize(Color.blue, "\n📊 获取战争状态信息:"));
    
    // 获取基本战争信息
    const warStartTime = await warfareManager.warStartTime();
    const warPeriodUnit = await warfareManager.warPeriodUnit();
    const currentTimestamp = Math.floor(Date.now() / 1000);
    const blockTimestamp = (await hre.ethers.provider.getBlock('latest'))?.timestamp || currentTimestamp;
    
    console.info(colorize(Color.green, `✅ 战争开始时间: ${warStartTime} (${new Date(Number(warStartTime) * 1000).toLocaleString()})`));
    
    // 动态选择时间单位显示
    const periodSeconds = Number(warPeriodUnit);
    let periodDisplay = "";
    if (periodSeconds >= 3600) {
      periodDisplay = `${periodSeconds / 3600} 小时`;
    } else if (periodSeconds >= 60) {
      periodDisplay = `${periodSeconds / 60} 分钟`;
    } else {
      periodDisplay = `${periodSeconds} 秒`;
    }
    console.info(colorize(Color.green, `✅ 战争周期单位: ${warPeriodUnit} 秒 (${periodDisplay})`));
    console.info(colorize(Color.green, `✅ 当前区块时间: ${blockTimestamp} (${new Date(blockTimestamp * 1000).toLocaleString()})`));
    
    // 检查战争是否已开始
    if (warStartTime === 0n) {
      console.info(colorize(Color.yellow, "⚠️ 战争尚未开始 (warStartTime = 0)"));
      return;
    }
    
    // 计算时间进度
    const elapsed = BigInt(blockTimestamp) - warStartTime;
    console.info(colorize(Color.green, `✅ 已经过时间: ${elapsed} 秒 (${formatTimeDisplay(Number(elapsed))})`));
    
    // 计算当前在第几个周期中
    const currentCycle = elapsed / warPeriodUnit;
    const cycleProgress = elapsed % warPeriodUnit;
    
    console.info(colorize(Color.blue, "\n📈 周期分析:"));
    console.info(colorize(Color.green, `✅ 当前第 ${currentCycle + 1n} 个战争周期`));
    console.info(colorize(Color.green, `✅ 本周期已进行: ${cycleProgress} 秒 (${Number(cycleProgress) / Number(warPeriodUnit) * 100}%)`));
    
    // 计算当前处于 t0-t24 中的哪个阶段
    const phaseUnit = warPeriodUnit / 24n; // 每个阶段的时间长度
    const currentPhase = cycleProgress / phaseUnit;
    const phaseProgress = cycleProgress % phaseUnit;
    
    console.info(colorize(Color.blue, "\n🎯 详细阶段分析:"));
    console.info(colorize(Color.green, `✅ 当前阶段: t${currentPhase} / t24`));
    console.info(colorize(Color.green, `✅ 阶段单位时长: ${phaseUnit} 秒 (${formatTimeDisplay(Number(phaseUnit))})`));
    console.info(colorize(Color.green, `✅ 本阶段已进行: ${phaseProgress} 秒 (${Number(phaseProgress) / Number(phaseUnit) * 100}%)`));
    
    // 计算关键时间点
    const t23Start = (warPeriodUnit * 23n) / 24n;
    const t24End = warPeriodUnit;
    
    console.info(colorize(Color.blue, "\n⏰ 关键时间点:"));
    console.info(colorize(Color.green, `✅ 结算期开始 (t23): ${t23Start} 秒 (${formatTimeDisplay(Number(t23Start))})`));
    console.info(colorize(Color.green, `✅ 周期结束 (t24): ${t24End} 秒 (${formatTimeDisplay(Number(t24End))})`));
    
    // 检查是否在结算期间
    const isSettlement = await warfareManager.isSettlementPeriod();
    console.info(colorize(Color.blue, "\n🔒 交易状态:"));
    console.info(colorize(isSettlement ? Color.red : Color.green, 
      `${isSettlement ? "🚫" : "✅"} 结算期间: ${isSettlement ? "是 - 禁止交易" : "否 - 可以交易"}`));
    
    // 计算距离下个关键时间点的时间
    if (isSettlement) {
      const timeToNextCycle = t24End - cycleProgress;
      console.info(colorize(Color.yellow, `⏳ 距离结算期结束: ${timeToNextCycle} 秒 (${formatTimeDisplay(Number(timeToNextCycle))})`));
    } else {
      const timeToSettlement = t23Start - cycleProgress;
      if (timeToSettlement > 0) {
        console.info(colorize(Color.yellow, `⏳ 距离结算期开始: ${timeToSettlement} 秒 (${formatTimeDisplay(Number(timeToSettlement))})`));
      } else {
        console.info(colorize(Color.yellow, `⏳ 结算期间异常检测 - 可能正在周期边界`));
      }
    }
    
    // 获取活跃国家数量
    try {
      const activeCountryCount = await warfareManager.getActiveCountryCount();
      console.info(colorize(Color.blue, "\n🌍 游戏状态:"));
      console.info(colorize(Color.green, `✅ 活跃国家数量: ${activeCountryCount}`));
      
      if (activeCountryCount <= 2n) {
        console.info(colorize(Color.red, `🏆 进入终局阶段！仅剩 ${activeCountryCount} 个国家`));
      }
    } catch (error) {
      console.warn(colorize(Color.yellow, "⚠️ 无法获取活跃国家数量"));
    }
    
    // 显示时间线
    console.info(colorize(Color.blue, "\n📅 当前周期时间线:"));
    const cycleStartTime = warStartTime + (currentCycle * warPeriodUnit);
    const phaseStartTime = cycleStartTime + (currentPhase * phaseUnit);
    const phaseEndTime = phaseStartTime + phaseUnit;
    const settlementStartTime = cycleStartTime + t23Start;
    const cycleEndTime = cycleStartTime + t24End;
    
    console.info(colorize(Color.green, `📍 周期开始: ${new Date(Number(cycleStartTime) * 1000).toLocaleString()}`));
    console.info(colorize(Color.green, `📍 当前阶段 t${currentPhase} 开始: ${new Date(Number(phaseStartTime) * 1000).toLocaleString()}`));
    console.info(colorize(Color.green, `📍 当前阶段 t${currentPhase} 结束: ${new Date(Number(phaseEndTime) * 1000).toLocaleString()}`));
    console.info(colorize(Color.yellow, `📍 结算期开始 (t23): ${new Date(Number(settlementStartTime) * 1000).toLocaleString()}`));
    console.info(colorize(Color.red, `📍 周期结束 (t24): ${new Date(Number(cycleEndTime) * 1000).toLocaleString()}`));
    
  } catch (error) {
    console.error(colorize(Color.red, `❌ 检查失败: ${error}`));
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