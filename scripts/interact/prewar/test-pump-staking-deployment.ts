import { ethers } from "hardhat";

async function main() {
  console.log("🚀 开始测试 PumpStaking 部署功能...");
  
  // 配置
  const CONTRACT_ADDRESS = "0x68145A78F96146AE9d2696a223C843bb2aD85FEe";
  
  try {
    // 连接到合约
    const preWarStaking = await ethers.getContractAt("PreWarStaking", CONTRACT_ADDRESS);
    
    console.log(`📋 合约地址: ${CONTRACT_ADDRESS}`);
    
    // 检查合约是否已部署
    const code = await ethers.provider.getCode(CONTRACT_ADDRESS);
    if (code === "0x") {
      console.error("❌ 合约地址不存在或未部署");
      process.exit(1);
    }
    
    // 检查当前阶段
    const currentPhase = await preWarStaking.getCurrentPhase();
    console.log(`📅 当前阶段: ${currentPhase}`);
    
    // 检查 top10 是否已确定
    const top10Finalized = await preWarStaking.top10Finalized();
    console.log(`🏆 Top10 是否已确定: ${top10Finalized}`);
    
    if (!top10Finalized) {
      console.log("⚠️ Top10 尚未确定，无法测试 PumpStaking 部署");
      return;
    }
    
    // 获取 top10 国家列表
    const top10Countries = await preWarStaking.getTop10Countries();
    console.log(`🏆 Top10 国家: ${top10Countries.map(id => id.toString()).join(", ")}`);
    
    // 检查 PumpStaking 工厂是否已设置
    const pumpStakingFactory = await preWarStaking.pumpStakingFactory();
    console.log(`🏭 PumpStaking 工厂地址: ${pumpStakingFactory}`);
    
    if (pumpStakingFactory === ethers.ZeroAddress) {
      console.log("⚠️ PumpStaking 工厂未设置，无法部署 PumpStaking 合约");
      return;
    }
    
    // 检查 PumpStaking 参数
    const pumpStakingStartTime = await preWarStaking.pumpStakingStartTime();
    const pumpStakingWithdrawTime = await preWarStaking.pumpStakingWithdrawTime();
    const pumpStakingDuration = await preWarStaking.pumpStakingDuration();
    const pumpStakingAmount = await preWarStaking.pumpStakingAmount();
    const pumpStakingSecondsPerCycle = await preWarStaking.pumpStakingSecondsPerCycle();
    const pumpStakingRewardPool = await preWarStaking.pumpStakingRewardPool();
    const pumpStakingRewardUpdater = await preWarStaking.pumpStakingRewardUpdater();
    
    console.log(`\n📊 PumpStaking 参数:`);
    console.log(`- 开始时间: ${pumpStakingStartTime}`);
    console.log(`- 提取时间: ${pumpStakingWithdrawTime}`);
    console.log(`- 持续时间: ${pumpStakingDuration}`);
    console.log(`- 奖励数量: ${ethers.formatEther(pumpStakingAmount)}`);
    console.log(`- 每周期秒数: ${pumpStakingSecondsPerCycle}`);
    console.log(`- 奖励池地址: ${pumpStakingRewardPool}`);
    console.log(`- 奖励更新者: ${pumpStakingRewardUpdater}`);
    
    // 检查当前时间
    const currentTime = Math.floor(Date.now() / 1000);
    console.log(`\n⏰ 当前时间: ${currentTime}`);
    console.log(`⏰ PumpStaking 开始时间: ${pumpStakingStartTime}`);
    console.log(`⏰ 时间差: ${Number(pumpStakingStartTime) - currentTime} 秒`);
    
    // 检查已部署的 PumpStaking 合约
    const pumpStakingCount = await preWarStaking.getPumpStakingCount();
    console.log(`\n📊 已部署的 PumpStaking 合约数量: ${pumpStakingCount}`);
    
    if (pumpStakingCount > 0) {
      const allAddresses = await preWarStaking.getAllPumpStakingAddresses();
      console.log(`\n📋 已部署的 PumpStaking 合约地址:`);
      
      for (let i = 0; i < allAddresses.length; i++) {
        const address = allAddresses[i];
        const countryId = await preWarStaking.getCountryByPumpStaking(address);
        const tokenAddress = await preWarStaking.top10TokenAddress(countryId);
        
        console.log(`  ${i + 1}. 地址: ${address}`);
        console.log(`     国家ID: ${countryId}`);
        console.log(`     代币地址: ${tokenAddress}`);
        
        // 验证合约是否可交互
        try {
          const pumpStaking = await ethers.getContractAt("PumpStaking", address);
          const owner = await pumpStaking.owner();
          const stakeToken = await pumpStaking.stakeToken();
          const totalStakeAmount = await pumpStaking.getTotalStakeAmount();
          
          console.log(`     所有者: ${owner}`);
          console.log(`     质押代币: ${stakeToken}`);
          console.log(`     总质押量: ${ethers.formatEther(totalStakeAmount)}`);
          console.log(`     ✅ 合约可交互`);
        } catch (error: any) {
          console.log(`     ❌ 合约交互失败: ${error.message}`);
        }
        console.log("");
      }
    }
    
    // 检查未部署的国家
    console.log(`\n📊 未部署 PumpStaking 的国家:`);
    for (let i = 0; i < 10; i++) {
      const countryId = top10Countries[i];
      const pumpStakingAddress = await preWarStaking.countryPumpStakingAddress(countryId);
      const tokenAddress = await preWarStaking.top10TokenAddress(countryId);
      
      if (pumpStakingAddress === ethers.ZeroAddress) {
        console.log(`  - 国家 ${countryId}: 未部署 PumpStaking`);
        console.log(`    代币地址: ${tokenAddress}`);
      }
    }
    
    // 测试 getComprehensivePumpStakingInfo 方法
    console.log(`\n📊 测试 getComprehensivePumpStakingInfo 方法...`);
    try {
      const comprehensiveInfo = await preWarStaking.getComprehensivePumpStakingInfo();
      
      console.log(`\n📋 综合 PumpStaking 信息 (按质押量排序):`);
      console.log("=".repeat(80));
      console.log("排名 | 国家ID | 代币地址 | PumpStaking地址 | 总质押量");
      console.log("-".repeat(80));
      
      for (let i = 0; i < 10; i++) {
        const countryId = comprehensiveInfo.countryIds[i];
        const tokenAddress = comprehensiveInfo.tokenAddresses[i];
        const pumpStakingAddress = comprehensiveInfo.pumpStakingAddresses[i];
        const totalStakedAmount = comprehensiveInfo.totalStakedAmounts[i];
        
        const tokenSymbol = tokenAddress !== ethers.ZeroAddress ? "✅" : "❌";
        const pumpStakingSymbol = pumpStakingAddress !== ethers.ZeroAddress ? "✅" : "❌";
        const stakedAmountFormatted = ethers.formatEther(totalStakedAmount);
        
        console.log(`${(i + 1).toString().padStart(4)} | ${countryId.toString().padStart(6)} | ${tokenSymbol.padStart(10)} | ${pumpStakingSymbol.padStart(16)} | ${stakedAmountFormatted.padStart(12)}`);
      }
      
      console.log("=".repeat(80));
      console.log(`✅ getComprehensivePumpStakingInfo 方法测试成功`);
      
    } catch (error: any) {
      console.log(`❌ getComprehensivePumpStakingInfo 方法测试失败: ${error.message}`);
    }
    
    // 测试 getUserStakeInfoForTop10Countries 方法
    console.log(`\n📊 测试 getUserStakeInfoForTop10Countries 方法...`);
    try {
      const testUser = "0x5F75A8a50013E52C71f67d12e612834557317Ff1"; // 使用一个测试地址
      const userStakeInfo = await preWarStaking.getUserStakeInfoForTop10Countries(testUser);
      
      console.log(`\n📋 用户 ${testUser} 的质押信息:`);
      console.log("=".repeat(100));
      console.log("排名 | 国家ID | 代币地址 | PumpStaking地址 | 质押量 | 提取时间 | 可提取 | ERC20奖励 | 原生奖励");
      console.log("-".repeat(100));
      
      for (let i = 0; i < 10; i++) {
        const countryId = userStakeInfo.countryIds[i];
        const tokenAddress = userStakeInfo.tokenAddresses[i];
        const pumpStakingAddress = userStakeInfo.pumpStakingAddresses[i];
        const stakeAmount = userStakeInfo.stakeAmounts[i];
        const withdrawTime = userStakeInfo.withdrawTimes[i];
        const canWithdraw = userStakeInfo.canWithdraws[i];
        const erc20Reward = userStakeInfo.erc20Rewards[i];
        const nativeReward = userStakeInfo.nativeRewards[i];
        
        const tokenSymbol = tokenAddress !== ethers.ZeroAddress ? "✅" : "❌";
        const pumpStakingSymbol = pumpStakingAddress !== ethers.ZeroAddress ? "✅" : "❌";
        const stakeAmountFormatted = ethers.formatEther(stakeAmount);
        const erc20RewardFormatted = ethers.formatEther(erc20Reward);
        const nativeRewardFormatted = ethers.formatEther(nativeReward);
        
        console.log(`${(i + 1).toString().padStart(4)} | ${countryId.toString().padStart(6)} | ${tokenSymbol.padStart(10)} | ${pumpStakingSymbol.padStart(16)} | ${stakeAmountFormatted.padStart(8)} | ${withdrawTime.toString().padStart(10)} | ${canWithdraw.toString().padStart(8)} | ${erc20RewardFormatted.padStart(10)} | ${nativeRewardFormatted.padStart(10)}`);
      }
      
      console.log("=".repeat(100));
      console.log(`✅ getUserStakeInfoForTop10Countries 方法测试成功`);
      
    } catch (error: any) {
      console.log(`❌ getUserStakeInfoForTop10Countries 方法测试失败: ${error.message}`);
    }
    
    console.log("\n🎉 PumpStaking 部署状态检查完成！");
    
  } catch (error: any) {
    console.error("❌ 测试失败:", error.message);
    process.exit(1);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });