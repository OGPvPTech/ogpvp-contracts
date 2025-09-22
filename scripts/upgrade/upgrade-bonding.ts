import hre from "hardhat";
import { colorize, Color } from "../../lib/utils";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  
  // 从环境变量获取合约地址
  const bondingAddress = process.env.BONDING_ADDRESS || "0x19aaC7b09720De8B31eEE397172b02e8329Db539";
  
  console.info(colorize(Color.blue, "=== 升级 Bonding 合约 ==="));
  console.info(colorize(Color.green, `网络: ${hre.network.name}`));
  console.info(colorize(Color.green, `部署者: ${deployer.address}`));
  console.info(colorize(Color.green, `Bonding 代理地址: ${bondingAddress}`));
  
  try {
    // 获取当前实现地址
    const currentImplAddress = await hre.upgrades.erc1967.getImplementationAddress(bondingAddress);
    console.info(colorize(Color.yellow, `当前实现地址: ${currentImplAddress}`));
    
    // 获取合约工厂
    const Bonding = await hre.ethers.getContractFactory("Bonding");
    console.info(colorize(Color.blue, "✅ 合约工厂创建成功"));
    
    // 执行升级
    console.info(colorize(Color.blue, "\n🚀 开始升级..."));
    const upgraded = await hre.upgrades.upgradeProxy(bondingAddress, Bonding);
    await upgraded.waitForDeployment();
    
    // 获取新的实现地址
    const newImplAddress = await hre.upgrades.erc1967.getImplementationAddress(bondingAddress);
    console.info(colorize(Color.green, `✅ 升级成功！`));
    console.info(colorize(Color.green, `新实现地址: ${newImplAddress}`));
    
    // 验证升级后的合约功能
    console.info(colorize(Color.blue, "\n🔍 验证升级后的合约功能..."));
    
    const bonding = await hre.ethers.getContractAt("Bonding", bondingAddress);
    
    // 测试基本函数
    try {
      const fee = await bonding.getFee();
      console.info(colorize(Color.green, `✅ getFee() 函数正常: ${fee}`));
    } catch (error: any) {
      console.error(colorize(Color.red, `❌ getFee() 函数异常: ${error.message}`));
    }
    
    try {
      const router = await bonding.getRouter();
      console.info(colorize(Color.green, `✅ getRouter() 函数正常: ${router}`));
    } catch (error: any) {
      console.error(colorize(Color.red, `❌ getRouter() 函数异常: ${error.message}`));
    }
    
    try {
      const totalTokens = await bonding.allTokensLength();
      console.info(colorize(Color.green, `✅ allTokensLength() 函数正常: ${totalTokens}`));
      
      // 如果有代币，测试 getTokenInfo 函数
      if (totalTokens > 0n) {
        try {
          // 获取第一个代币地址
          const firstToken = await bonding.allTokens(0);
          const tokenInfo = await bonding.getTokenInfo(firstToken);
          console.info(colorize(Color.green, `✅ getTokenInfo() 函数正常`));
          console.info(colorize(Color.blue, `   代币地址: ${firstToken}`));
          console.info(colorize(Color.blue, `   代币名称: ${tokenInfo.data.name}`));
          console.info(colorize(Color.blue, `   代币符号: ${tokenInfo.data.ticker}`));
          console.info(colorize(Color.blue, `   交易状态: ${tokenInfo.trading}`));
        } catch (error: any) {
          console.error(colorize(Color.red, `❌ getTokenInfo() 函数异常: ${error.message}`));
        }
      }
    } catch (error: any) {
      console.error(colorize(Color.red, `❌ allTokensLength() 函数异常: ${error.message}`));
    }
    
    console.info(colorize(Color.blue, "\n=== 升级完成 ==="));
    console.info(colorize(Color.green, `代理地址: ${bondingAddress}`));
    console.info(colorize(Color.green, `旧实现: ${currentImplAddress}`));
    console.info(colorize(Color.green, `新实现: ${newImplAddress}`));
    
    // 输出升级信息
    const upgradeInfo = {
      success: true,
      network: hre.network.name,
      deployer: deployer.address,
      proxyAddress: bondingAddress,
      oldImplementation: currentImplAddress,
      newImplementation: newImplAddress,
      timestamp: new Date().toISOString(),
      upgradeNotes: "...."
    };
    
    console.info(colorize(Color.blue, "\n📋 升级信息 (JSON):"));
    console.info(JSON.stringify(upgradeInfo, null, 2));
    
  } catch (error: any) {
    console.error(colorize(Color.red, `❌ 升级失败: ${error.message}`));
    console.error(colorize(Color.red, `错误详情: ${error}`));
    process.exit(1);
  }
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });