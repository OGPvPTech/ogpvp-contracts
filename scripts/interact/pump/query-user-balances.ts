import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  
  // 合约地址和查询地址
  const warfareManagerAddress = "0x204fa8ddF478082168BfeA7D5c665230Ba553e0F";
  const userAddress = "0xa0ac927cD838AF4b0CF1e191e1f9Da30Bcf5cD67";
  
  console.info(colorize(Color.blue, "=== 查询用户代币余额 ==="));
  console.info(colorize(Color.green, `网络: ${hre.network.name}`));
  console.info(colorize(Color.green, `WarfareManager: ${warfareManagerAddress}`));
  console.info(colorize(Color.green, `查询用户: ${userAddress}`));
  
  try {
    // 获取 WarfareManager 合约实例
    console.info(colorize(Color.blue, "\n📋 连接 WarfareManager 合约..."));
    const warfareManager = await hre.ethers.getContractAt("WarfareManager", warfareManagerAddress);
    
    // 调用 getUserBalances 函数
    console.info(colorize(Color.blue, "\n🔍 查询用户余额..."));
    const result = await warfareManager.getUserBalances(userAddress);
    
    const tokens = result[0]; // address[] tokens
    const balances = result[1]; // uint256[] balances
    
    console.info(colorize(Color.green, `\n✅ 查询成功！找到 ${tokens.length} 个代币:`));
    
    if (tokens.length === 0) {
      console.info(colorize(Color.yellow, "⚠️  没有找到任何代币"));
      return;
    }
    
    // 显示每个代币的余额
    console.info(colorize(Color.blue, "\n📊 代币余额详情:"));
    console.info(colorize(Color.blue, "=" .repeat(80)));
    
    for (let i = 0; i < tokens.length; i++) {
      const tokenAddress = tokens[i];
      const balance = balances[i];
      
      // 格式化余额 (假设是 18 位小数)
      const formattedBalance = hre.ethers.formatEther(balance);
      
      console.info(colorize(Color.green, `${i + 1}. 代币地址: ${tokenAddress}`));
      console.info(colorize(Color.green, `   余额 (raw): ${balance.toString()}`));
      console.info(colorize(Color.green, `   余额 (formatted): ${formattedBalance}`));
      
      // 尝试获取代币信息
      try {
        const tokenContract = await hre.ethers.getContractAt("XERC20", tokenAddress);
        const [name, symbol, decimals] = await Promise.all([
          tokenContract.name(),
          tokenContract.symbol(), 
          tokenContract.decimals()
        ]);
        
        // 根据实际小数位数重新格式化
        const correctBalance = hre.ethers.formatUnits(balance, decimals);
        
        console.info(colorize(Color.cyan, `   代币名称: ${name}`));
        console.info(colorize(Color.cyan, `   代币符号: ${symbol}`));
        console.info(colorize(Color.cyan, `   小数位数: ${decimals}`));
        console.info(colorize(Color.cyan, `   正确余额: ${correctBalance} ${symbol}`));
        
      } catch (error) {
        console.info(colorize(Color.yellow, `   ⚠️  无法获取代币信息: ${error instanceof Error ? error.message : error}`));
      }
      
      console.info(colorize(Color.blue, "-".repeat(80)));
    }
    
    // 统计信息
    console.info(colorize(Color.blue, "\n📈 统计信息:"));
    const nonZeroBalances = balances.filter(balance => balance !== 0n);
    console.info(colorize(Color.green, `总代币数量: ${tokens.length}`));
    console.info(colorize(Color.green, `非零余额代币数量: ${nonZeroBalances.length}`));
    console.info(colorize(Color.green, `零余额代币数量: ${tokens.length - nonZeroBalances.length}`));
    
    // 显示非零余额的代币
    if (nonZeroBalances.length > 0) {
      console.info(colorize(Color.blue, "\n💰 持有余额的代币:"));
      let index = 0;
      for (let i = 0; i < tokens.length; i++) {
        if (balances[i] !== 0n) {
          index++;
          const formattedBalance = hre.ethers.formatEther(balances[i]);
          console.info(colorize(Color.green, `${index}. ${tokens[i]} : ${formattedBalance}`));
        }
      }
    }
    
  } catch (error) {
    console.error(colorize(Color.red, `❌ 查询失败: ${error}`));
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