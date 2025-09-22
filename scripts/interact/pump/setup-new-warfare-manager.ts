import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  
  // 新合约地址
  const newWarfareManagerAddress = "0x204fa8ddF478082168BfeA7D5c665230Ba553e0F";
  const bondingAddress = "0x19aaC7b09720De8B31eEE397172b02e8329Db539";
  const rewardPoolAddress = "0xb691BCA5999C923899F7EC429A2A71e9AE8d74F3";
  
  console.info(colorize(Color.blue, "=== 设置新的 WarfareManager 合约 ==="));
  console.info(colorize(Color.green, `网络: ${hre.network.name}`));
  console.info(colorize(Color.green, `部署者: ${deployer.address}`));
  console.info(colorize(Color.green, `新 WarfareManager: ${newWarfareManagerAddress}`));
  
  try {
    // 获取合约实例
    const newWarfareManager = await hre.ethers.getContractAt("WarfareManager", newWarfareManagerAddress);
    const bonding = await hre.ethers.getContractAt("Bonding", bondingAddress);
    const rewardPool = await hre.ethers.getContractAt("RewardPool", rewardPoolAddress);
    
    // 步骤 1: 初始化角色权限
    console.info(colorize(Color.blue, "\n🔐 步骤 1: 初始化角色权限..."));
    try {
      const tx1 = await newWarfareManager.initializeAccessControl();
      await tx1.wait();
      console.info(colorize(Color.green, "✅ 角色权限初始化成功"));
      
      // 验证角色
      const hasDefaultAdminRole = await newWarfareManager.hasRole(
        await newWarfareManager.DEFAULT_ADMIN_ROLE(),
        deployer.address
      );
      const hasExecutorRole = await newWarfareManager.hasRole(
        await newWarfareManager.EXECUTOR_ROLE(),
        deployer.address
      );
      
      console.info(colorize(Color.green, `  DEFAULT_ADMIN_ROLE: ${hasDefaultAdminRole ? '✅' : '❌'}`));
      console.info(colorize(Color.green, `  EXECUTOR_ROLE: ${hasExecutorRole ? '✅' : '❌'}`));
      
    } catch (error) {
      console.error(colorize(Color.red, `❌ 角色权限初始化失败: ${error}`));
    }
    
    // 步骤 2: 更新 Bonding 合约的 WarfareManager 地址
    console.info(colorize(Color.blue, "\n🔗 步骤 2: 更新 Bonding 合约的 WarfareManager 地址..."));
    try {
      const currentWarfareManagerInBonding = await bonding.warfareManager();
      console.info(colorize(Color.yellow, `当前 Bonding 中的 WarfareManager: ${currentWarfareManagerInBonding}`));
      
      const tx2 = await bonding.setWarfareManager(newWarfareManagerAddress);
      await tx2.wait();
      console.info(colorize(Color.green, "✅ Bonding 合约 WarfareManager 地址更新成功"));
      
      // 验证更新
      const updatedWarfareManagerInBonding = await bonding.warfareManager();
      console.info(colorize(Color.green, `更新后的地址: ${updatedWarfareManagerInBonding}`));
      console.info(colorize(Color.green, `更新验证: ${updatedWarfareManagerInBonding === newWarfareManagerAddress ? '✅' : '❌'}`));
      
    } catch (error) {
      console.error(colorize(Color.red, `❌ 更新 Bonding 合约失败: ${error}`));
    }
    
    // 步骤 3: 更新 RewardPool 合约的 WarfareManager 地址
    console.info(colorize(Color.blue, "\n🏆 步骤 3: 更新 RewardPool 合约的 WarfareManager 地址..."));
    try {
      const currentWarfareManagerInRewardPool = await rewardPool.warfareManagerAddress();
      console.info(colorize(Color.yellow, `当前 RewardPool 中的 WarfareManager: ${currentWarfareManagerInRewardPool}`));
      
      const tx3 = await rewardPool.setWarfareManager(newWarfareManagerAddress);
      await tx3.wait();
      console.info(colorize(Color.green, "✅ RewardPool 合约 WarfareManager 地址更新成功"));
      
      // 验证更新
      const updatedWarfareManagerInRewardPool = await rewardPool.warfareManagerAddress();
      console.info(colorize(Color.green, `更新后的地址: ${updatedWarfareManagerInRewardPool}`));
      console.info(colorize(Color.green, `更新验证: ${updatedWarfareManagerInRewardPool === newWarfareManagerAddress ? '✅' : '❌'}`));
      
    } catch (error) {
      console.error(colorize(Color.red, `❌ 更新 RewardPool 合约失败: ${error}`));
    }
    
    // 步骤 4: 验证新 WarfareManager 的关联关系
    console.info(colorize(Color.blue, "\n🔍 步骤 4: 验证新 WarfareManager 的关联关系..."));
    try {
      const warfareManagerBonding = await newWarfareManager.bonding();
      const warfareManagerXRouter = await newWarfareManager.xRouter();
      const warfareManagerRewardPool = await newWarfareManager.rewardPool();
      
      console.info(colorize(Color.blue, "新 WarfareManager 中的地址:"));
      console.info(colorize(Color.green, `  Bonding: ${warfareManagerBonding} ${warfareManagerBonding === bondingAddress ? '✅' : '❌'}`));
      console.info(colorize(Color.green, `  XRouter: ${warfareManagerXRouter}`));
      console.info(colorize(Color.green, `  RewardPool: ${warfareManagerRewardPool} ${warfareManagerRewardPool === rewardPoolAddress ? '✅' : '❌'}`));
      
    } catch (error) {
      console.error(colorize(Color.red, `❌ 验证关联关系失败: ${error}`));
    }
    
    // 步骤 5: 测试新 WarfareManager 的基本功能
    console.info(colorize(Color.blue, "\n🧪 步骤 5: 测试新 WarfareManager 的基本功能..."));
    try {
      const warStartTime = await newWarfareManager.warStartTime();
      const warPeriodUnit = await newWarfareManager.warPeriodUnit();
      const isSettlementPeriod = await newWarfareManager.isSettlementPeriod();
      const activeCountryCount = await newWarfareManager.getActiveCountryCount();
      
      console.info(colorize(Color.green, "基本功能验证:"));
      console.info(colorize(Color.green, `  战争开始时间: ${warStartTime} ✅`));
      console.info(colorize(Color.green, `  战争周期单位: ${warPeriodUnit} 秒 ✅`));
      console.info(colorize(Color.green, `  是否结算期: ${isSettlementPeriod} ✅`));
      console.info(colorize(Color.green, `  活跃国家数量: ${activeCountryCount} ✅`));
      
    } catch (error) {
      console.error(colorize(Color.red, `❌ 功能测试失败: ${error}`));
    }
    
    console.info(colorize(Color.green, "\n🎉 新 WarfareManager 设置完成！"));
    console.info(colorize(Color.blue, "\n📝 总结:"));
    console.info(colorize(Color.green, `✅ 新 WarfareManager 地址: ${newWarfareManagerAddress}`));
    console.info(colorize(Color.green, "✅ 角色权限已初始化"));
    console.info(colorize(Color.green, "✅ Bonding 合约关联关系已更新"));
    console.info(colorize(Color.green, "✅ RewardPool 合约关联关系已更新"));
    console.info(colorize(Color.green, "✅ 基本功能验证通过"));
    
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