import { ethers } from "hardhat";

async function main() {
  console.log("🔍 开始诊断 getUserStakeInfoForTop10Countries 算术溢出问题...");
  
  // 配置
  const CONTRACT_ADDRESS = "0x68145A78F96146AE9d2696a223C843bb2aD85FEe";
  const TEST_USER = "0x5F75A8a50013E52C71f67d12e612834557317Ff1";
  
  try {
    // 连接到合约
    const preWarStaking = await ethers.getContractAt("PreWarStaking", CONTRACT_ADDRESS);
    
    console.log(`📋 合约地址: ${CONTRACT_ADDRESS}`);
    console.log(`👤 测试用户: ${TEST_USER}`);
    
    // 获取 top10 国家列表
    const top10Countries = await preWarStaking.getTop10Countries();
    console.log(`🏆 Top10 国家: ${top10Countries.map(id => id.toString()).join(", ")}`);
    
    // 逐个测试每个国家的 PumpStaking 合约
    for (let i = 0; i < 10; i++) {
      const countryId = top10Countries[i];
      const pumpStakingAddress = await preWarStaking.countryPumpStakingAddress(countryId);
      
      console.log(`\n🔍 测试国家 ${countryId} (排名 ${i + 1})...`);
      console.log(`   PumpStaking 地址: ${pumpStakingAddress}`);
      
      if (pumpStakingAddress === ethers.ZeroAddress) {
        console.log(`   ⚠️ 未部署 PumpStaking 合约`);
        continue;
      }
      
      try {
        // 连接到 PumpStaking 合约
        const pumpStaking = await ethers.getContractAt("PumpStaking", pumpStakingAddress);
        
        // 检查基本参数
        const startTime = await pumpStaking.startTime();
        const withdrawTime = await pumpStaking.withdrawTime();
        const erc20RewardFinishTime = await pumpStaking.erc20RewardFinishTime();
        const erc20RewardLastUpdateTime = await pumpStaking.erc20RewardLastUpdateTime();
        const erc20RewardRate = await pumpStaking.erc20RewardRate();
        const totalStakeAmount = await pumpStaking.getTotalStakeAmount();
        
        console.log(`   📊 基本参数:`);
        console.log(`     - 开始时间: ${startTime}`);
        console.log(`     - 提取时间: ${withdrawTime}`);
        console.log(`     - ERC20奖励结束时间: ${erc20RewardFinishTime}`);
        console.log(`     - ERC20奖励最后更新时间: ${erc20RewardLastUpdateTime}`);
        console.log(`     - ERC20奖励率: ${erc20RewardRate}`);
        console.log(`     - 总质押量: ${ethers.formatEther(totalStakeAmount)}`);
        
        // 检查当前时间
        const currentTime = Math.floor(Date.now() / 1000);
        console.log(`     - 当前时间: ${currentTime}`);
        
        // 检查用户质押信息
        const userStakeAmount = await pumpStaking.userStakeAmount(TEST_USER);
        const userStakeTime = await pumpStaking.userStakeTime(TEST_USER);
        const userErc20RewardPerTokenPaid = await pumpStaking.userErc20RewardPerTokenPaid(TEST_USER);
        const userErc20RewardDebt = await pumpStaking.userErc20RewardDebt(TEST_USER);
        
        console.log(`   👤 用户质押信息:`);
        console.log(`     - 质押数量: ${ethers.formatEther(userStakeAmount)}`);
        console.log(`     - 质押时间: ${userStakeTime}`);
        console.log(`     - ERC20奖励每代币已支付: ${userErc20RewardPerTokenPaid}`);
        console.log(`     - ERC20奖励债务: ${ethers.formatEther(userErc20RewardDebt)}`);
        
        // 测试 erc20RewardLastTimeApplicable
        try {
          const lastTimeApplicable = await pumpStaking.erc20RewardLastTimeApplicable();
          console.log(`     - ERC20奖励最后适用时间: ${lastTimeApplicable}`);
        } catch (error: any) {
          console.log(`     ❌ erc20RewardLastTimeApplicable 失败: ${error.message}`);
        }
        
        // 测试 erc20RewardPerToken
        try {
          const rewardPerToken = await pumpStaking.erc20RewardPerToken();
          console.log(`     - ERC20奖励每代币: ${rewardPerToken}`);
        } catch (error: any) {
          console.log(`     ❌ erc20RewardPerToken 失败: ${error.message}`);
        }
        
        // 测试 getUserPendingErc20Reward
        try {
          const pendingErc20Reward = await pumpStaking.getUserPendingErc20Reward(TEST_USER);
          console.log(`     - 待领取ERC20奖励: ${ethers.formatEther(pendingErc20Reward)}`);
        } catch (error: any) {
          console.log(`     ❌ getUserPendingErc20Reward 失败: ${error.message}`);
        }
        
        // 测试 getUserPendingNativeReward
        try {
          const [dayRewards, totalNativeReward] = await pumpStaking.getUserPendingNativeReward(TEST_USER);
          console.log(`     - 待领取原生奖励: ${ethers.formatEther(totalNativeReward)}`);
          console.log(`     - 每日奖励数组长度: ${dayRewards.length}`);
        } catch (error: any) {
          console.log(`     ❌ getUserPendingNativeReward 失败: ${error.message}`);
        }
        
        // 测试 getUserStakeInfo
        try {
          const [stakeAmount, withdrawTime, canWithdraw, erc20Reward, nativeReward] = await pumpStaking.getUserStakeInfo(TEST_USER);
          console.log(`     ✅ getUserStakeInfo 成功:`);
          console.log(`       - 质押数量: ${ethers.formatEther(stakeAmount)}`);
          console.log(`       - 提取时间: ${withdrawTime}`);
          console.log(`       - 可提取: ${canWithdraw}`);
          console.log(`       - ERC20奖励: ${ethers.formatEther(erc20Reward)}`);
          console.log(`       - 原生奖励: ${ethers.formatEther(nativeReward)}`);
        } catch (error: any) {
          console.log(`     ❌ getUserStakeInfo 失败: ${error.message}`);
          console.log(`       错误详情: ${error.message}`);
        }
        
      } catch (error: any) {
        console.log(`   ❌ 连接 PumpStaking 合约失败: ${error.message}`);
      }
    }
    
    // 测试完整的 getUserStakeInfoForTop10Countries 方法
    console.log(`\n🔍 测试完整的 getUserStakeInfoForTop10Countries 方法...`);
    try {
      const userStakeInfo = await preWarStaking.getUserStakeInfoForTop10Countries(TEST_USER);
      console.log(`✅ getUserStakeInfoForTop10Countries 成功`);
    } catch (error: any) {
      console.log(`❌ getUserStakeInfoForTop10Countries 失败: ${error.message}`);
      console.log(`错误详情: ${error.message}`);
    }
    
    console.log("\n🎉 诊断完成！");
    
  } catch (error: any) {
    console.error("❌ 诊断失败:", error.message);
    process.exit(1);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
