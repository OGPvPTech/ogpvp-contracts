import { ethers } from "hardhat";

async function main() {
  console.log("🔍 开始读取 PreWarStaking 合约的 getComprehensivePumpStakingInfo...");
  
  // 配置 - 修改这些值
  const CONTRACT_ADDRESS = "0x68145A78F96146AE9d2696a223C843bb2aD85FEe"; // 替换为实际合约地址
  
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
      console.log("⚠️  Top10 尚未确定，无法获取 PumpStaking 信息");
      return;
    }
    
    // 获取 top10 国家列表
    const top10Countries = await preWarStaking.getTop10Countries();
    console.log(`\n🏆 Top10 国家列表:`);
    top10Countries.forEach((countryId, index) => {
      console.log(`   ${index + 1}. 国家 ID: ${countryId}`);
    });
    
    // 获取综合 PumpStaking 信息
    console.log(`\n📊 获取综合 PumpStaking 信息...`);
    const comprehensiveInfo = await preWarStaking.getComprehensivePumpStakingInfo();
    
    const {
      countryIds,
      tokenAddresses,
      pumpStakingAddresses,
      totalStakedAmounts
    } = comprehensiveInfo;
    
    console.log(`\n📈 综合 PumpStaking 信息 (按质押量排序):`);
    console.log(`┌─────────────┬──────────────────────┬──────────────────────┬──────────────────────┬────────────────────┐`);
    console.log(`│ 排名 │ 国家 ID │ 代币地址 │ PumpStaking 地址 │ 总质押量 │`);
    console.log(`├─────────────┼──────────────────────┼──────────────────────┼──────────────────────┼────────────────────┤`);
    
    for (let i = 0; i < 10; i++) {
      const countryId = countryIds[i];
      const tokenAddress = tokenAddresses[i];
      const pumpStakingAddress = pumpStakingAddresses[i];
      const totalStaked = totalStakedAmounts[i];
      
      const rank = i + 1;
      const countryIdStr = countryId.toString().padEnd(10);
      const tokenAddrStr = (tokenAddress === ethers.ZeroAddress ? "未部署" : tokenAddress).padEnd(20);
      const pumpAddrStr = (pumpStakingAddress === ethers.ZeroAddress ? "未部署" : pumpStakingAddress).padEnd(20);
      const stakedStr = totalStaked > 0 ? ethers.formatEther(totalStaked) + " ETH" : "0 ETH";
      
      console.log(`│ ${rank.toString().padStart(2)} │ ${countryIdStr} │ ${tokenAddrStr} │ ${pumpAddrStr} │ ${stakedStr.padEnd(16)} │`);
    }
    console.log(`└─────────────┴──────────────────────┴──────────────────────┴──────────────────────┴────────────────────┘`);
    
    // 获取其他相关信息
    console.log(`\n📋 其他相关信息:`);
    
    // 获取已部署的 PumpStaking 合约数量
    const pumpStakingCount = await preWarStaking.getPumpStakingCount();
    console.log(`   📊 已部署的 PumpStaking 合约数量: ${pumpStakingCount}`);
    
    // 获取所有 PumpStaking 地址
    const allPumpStakingAddresses = await preWarStaking.getAllPumpStakingAddresses();
    console.log(`   🏗️  所有 PumpStaking 合约地址:`);
    allPumpStakingAddresses.forEach((address, index) => {
      console.log(`      ${index + 1}. ${address}`);
    });
    
    // 获取 top10 国家的总质押信息
    console.log(`\n💰 Top10 国家质押信息:`);
    const top10TotalStaked = await preWarStaking.getTop10CountryTotalStaked();
    const {
      countryIds: top10CountryIds,
      totalStakedAmounts: top10TotalStakedAmounts,
      totalStakedPhase1Amounts: top10Phase1Amounts
    } = top10TotalStaked;
    
    console.log(`┌─────────────┬──────────────────────┬──────────────────────┬────────────────────┐`);
    console.log(`│ 排名 │ 国家 ID │ 当前总质押量 │ Phase1 快照质押量 │`);
    console.log(`├─────────────┼──────────────────────┼──────────────────────┼────────────────────┤`);
    
    for (let i = 0; i < 10; i++) {
      const countryId = top10CountryIds[i];
      const currentTotal = top10TotalStakedAmounts[i];
      const phase1Total = top10Phase1Amounts[i];
      
      const rank = i + 1;
      const countryIdStr = countryId.toString().padEnd(10);
      const currentStr = ethers.formatEther(currentTotal).padEnd(16);
      const phase1Str = ethers.formatEther(phase1Total).padEnd(18);
      
      console.log(`│ ${rank.toString().padStart(2)} │ ${countryIdStr} │ ${currentStr} │ ${phase1Str} │`);
    }
    console.log(`└─────────────┴──────────────────────┴──────────────────────┴────────────────────┘`);
    
    // 获取 top10 质押国家信息
    console.log(`\n🏆 获取 top10 质押国家信息...`);
    try {
      const topStakingInfo = await preWarStaking.getTopStakingCountryAmongTop10();
      console.log(`   🥇 质押量最高的国家 ID: ${topStakingInfo.topCountryId}`);
      console.log(`   💰 最高质押量: ${ethers.formatEther(topStakingInfo.topStakingAmount)} ETH`);
    } catch (error) {
      console.log(`   ⚠️  无法获取 top10 质押国家信息: ${error}`);
    }
    
    console.log(`\n✅ 脚本执行完成！`);
    
  } catch (error: any) {
    console.error("❌ 脚本执行失败:", error.message);
    if (error.data) {
      console.error("错误数据:", error.data);
    }
    process.exit(1);
  }
}

// 执行主函数
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("❌ 未捕获的错误:", error);
    process.exit(1);
  });
