import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  
  // 配置项
  const WARFARE_MANAGER_ADDRESS = "0x204fa8ddF478082168BfeA7D5c665230Ba553e0F"; // Sepolia 上的 WarfareManager 地址
  
  console.info(colorize(Color.blue, "=== 验证战争管理器设置 ==="));
  console.info(colorize(Color.green, `网络: ${hre.network.name}`));
  console.info(colorize(Color.green, `WarfareManager: ${WARFARE_MANAGER_ADDRESS}`));
  
  try {
    // 获取合约实例
    const warfareManager = await hre.ethers.getContractAt("WarfareManager", WARFARE_MANAGER_ADDRESS);
    
    console.info(colorize(Color.blue, "\n📊 当前战争设置:"));
    
    // 获取基本设置
    const warStartTime = await warfareManager.warStartTime();
    const warPeriodUnit = await warfareManager.warPeriodUnit();
    const currentTimestamp = Math.floor(Date.now() / 1000);
    
    console.info(colorize(Color.green, `✅ 战争开始时间: ${warStartTime}`));
    if (warStartTime > 0n) {
      console.info(colorize(Color.green, `   转换时间: ${new Date(Number(warStartTime) * 1000).toLocaleString()}`));
    }
    
    console.info(colorize(Color.green, `✅ 战争周期单位: ${warPeriodUnit} 秒`));
    console.info(colorize(Color.green, `   转换时间: ${Number(warPeriodUnit) / 60} 分钟`));
    console.info(colorize(Color.green, `   转换时间: ${Number(warPeriodUnit) / 3600} 小时`));
    
    console.info(colorize(Color.green, `✅ 当前时间: ${currentTimestamp}`));
    console.info(colorize(Color.green, `   转换时间: ${new Date(currentTimestamp * 1000).toLocaleString()}`));
    
    // 计算周期结构
    if (warPeriodUnit > 0n) {
      const phaseUnit = Number(warPeriodUnit) / 24;
      const settlementStart = (Number(warPeriodUnit) * 23) / 24;
      const settlementDuration = Number(warPeriodUnit) - settlementStart;
      
      console.info(colorize(Color.blue, "\n🎯 周期结构分析:"));
      console.info(colorize(Color.green, `✅ 每个阶段时长: ${phaseUnit} 秒 (${phaseUnit / 60} 分钟)`));
      console.info(colorize(Color.green, `✅ 结算期开始: ${settlementStart} 秒 (${settlementStart / 60} 分钟)`));
      console.info(colorize(Color.green, `✅ 结算期时长: ${settlementDuration} 秒 (${settlementDuration / 60} 分钟)`));

      // 新增：当前周期和下一个结算期的开始和结束时间
      if (warStartTime > 0n) {
        const elapsed = currentTimestamp - Number(warStartTime);
        const currentCycle = Math.floor(elapsed / Number(warPeriodUnit));
        const cycleStartTime = Number(warStartTime) + currentCycle * Number(warPeriodUnit);
        const cycleElapsed = currentTimestamp - cycleStartTime;
        const nextSettlementStart = cycleStartTime + settlementStart;
        const nextSettlementEnd = cycleStartTime + Number(warPeriodUnit);
        
        console.info(colorize(Color.cyan, `\n📊 当前周期信息:`));
        console.info(colorize(Color.cyan, `🔄 当前周期: ${currentCycle}`));
        console.info(colorize(Color.cyan, `⏱️ 周期开始时间: ${cycleStartTime} (${new Date(cycleStartTime * 1000).toLocaleString()})`));
        console.info(colorize(Color.cyan, `⏱️ 周期内已过时间: ${cycleElapsed} 秒`));
        
        // 检查是否在结算期
        const isInSettlement = cycleElapsed >= settlementStart && cycleElapsed < Number(warPeriodUnit);
        console.info(colorize(Color.magenta, `🎯 是否在结算期: ${isInSettlement ? '是' : '否'}`));
        
        console.info(colorize(Color.yellow, `\n⏰ 当前周期结算期:`));
        console.info(colorize(Color.yellow, `⏰ 结算期开始: ${nextSettlementStart} (${new Date(nextSettlementStart * 1000).toLocaleString()})`));
        console.info(colorize(Color.yellow, `⏰ 结算期结束: ${nextSettlementEnd} (${new Date(nextSettlementEnd * 1000).toLocaleString()})`));
      }
    }
    
    // 计算当前状态
    if (warStartTime > 0n) {
      const elapsed = currentTimestamp - Number(warStartTime);
      
      console.info(colorize(Color.blue, "\n⏰ 当前战争状态:"));
      console.info(colorize(Color.green, `✅ 已进行时间: ${elapsed} 秒 (${elapsed / 60} 分钟)`));
      
      if (warPeriodUnit > 0n) {
        const currentCycle = Math.floor(elapsed / Number(warPeriodUnit));
        const cycleProgress = elapsed % Number(warPeriodUnit);
        const phaseUnit = Number(warPeriodUnit) / 24;
        const currentPhase = Math.floor(cycleProgress / phaseUnit);
        
        console.info(colorize(Color.green, `✅ 当前第 ${currentCycle + 1} 个战争周期`));
        console.info(colorize(Color.green, `✅ 本周期进度: ${cycleProgress}/${warPeriodUnit} 秒`));
        console.info(colorize(Color.green, `✅ 本周期进度: ${(cycleProgress / Number(warPeriodUnit) * 100).toFixed(2)}%`));
        console.info(colorize(Color.green, `✅ 当前阶段: t${currentPhase} / t24`));
        
        // 检查结算期间
        const isSettlement = await warfareManager.isSettlementPeriod();
        console.info(colorize(isSettlement ? Color.red : Color.green, 
          `${isSettlement ? "🚫" : "✅"} 结算期间: ${isSettlement ? "是" : "否"}`));
        
        if (isSettlement) {
          console.info(colorize(Color.red, "   ⚠️ 当前禁止交易"));
        } else {
          console.info(colorize(Color.green, "   ✅ 当前可以正常交易"));
        }
      }
    } else {
      console.info(colorize(Color.yellow, "⚠️ 战争尚未开始"));
    }
    
    // 验证设置是否符合预期
    console.info(colorize(Color.blue, "\n🔍 设置验证:"));
    
    if (warPeriodUnit === 60n) {
      console.info(colorize(Color.green, "🎉 ✅ 战争周期单位已成功设置为 60 秒 (1 分钟)"));
    } else if (warPeriodUnit === 600n) {
      console.info(colorize(Color.yellow, "⚠️ 战争周期单位仍为 600 秒 (10 分钟) - 设置可能未生效"));
    } else {
      console.info(colorize(Color.yellow, `⚠️ 战争周期单位为 ${warPeriodUnit} 秒 - 请确认是否符合预期`));
    }
    
    console.info(colorize(Color.blue, "\n📝 提示:"));
    console.info(colorize(Color.green, "• 如果设置未生效，请检查上一个交易的状态"));
    console.info(colorize(Color.green, "• 可以重新运行设置脚本"));
    console.info(colorize(Color.green, "• 新设置会立即影响当前和未来的周期"));
    
  } catch (error) {
    console.error(colorize(Color.red, `❌ 验证失败: ${error}`));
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