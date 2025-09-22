import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";
import * as readline from "readline";

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const question = (query: string): Promise<string> => {
  return new Promise((resolve) => {
    rl.question(query, resolve);
  });
};

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  
  // 从环境变量获取合约地址
  const bondingAddress = process.env.BONDING_ADDRESS || "0x19aaC7b09720De8B31eEE397172b02e8329Db539";
  const warfareManagerAddress = process.env.WARFARE_MANAGER_ADDRESS || "0x..."; // 需要设置正确的地址
  
  console.info(colorize(Color.blue, "=== WarfareManager 特权流动性调整 ==="));
  console.info(colorize(Color.green, `网络: ${hre.network.name}`));
  console.info(colorize(Color.green, `部署者: ${deployer.address}`));
  console.info(colorize(Color.green, `Bonding 合约: ${bondingAddress}`));
  console.info(colorize(Color.green, `WarfareManager 合约: ${warfareManagerAddress}`));
  
  try {
    // 获取合约实例
    const bonding = await hre.ethers.getContractAt("Bonding", bondingAddress);
    const warfareManager = await hre.ethers.getContractAt("WarfareManager", warfareManagerAddress);
    
    // 检查权限
    const owner = await warfareManager.owner();
    if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
      console.error(colorize(Color.red, `❌ 权限不足！只有合约所有者 ${owner} 可以调用此功能`));
      return;
    }
    console.info(colorize(Color.green, `✅ 权限验证通过`));
    
    // 获取所有代币
    const totalTokens = await bonding.allTokensLength();
    console.info(colorize(Color.yellow, `\n📊 总代币数量: ${totalTokens}`));
    
    if (totalTokens === 0n) {
      console.info(colorize(Color.blue, `暂无已启动的代币`));
      return;
    }
    
    // 获取代币列表
    const tokens = await bonding.getTokens(0, totalTokens);
    const tokenDetails = [];
    
    console.info(colorize(Color.blue, `\n=== 可用代币列表 ===`));
    for (let i = 0; i < tokens.length; i++) {
      const tokenAddress = tokens[i];
      const tokenInfo = await bonding.getTokenInfo(tokenAddress);
      
      // 获取流动性信息
      let liquidityInfo = "无流动性数据";
      try {
        const fullToken = await bonding.getFullToken(tokenAddress);
        liquidityInfo = `${hre.ethers.formatEther(fullToken.data.liquidity)} ETH`;
      } catch (error) {
        // 忽略错误，使用默认值
      }
      
      console.info(colorize(Color.green, `${i + 1}. ${tokenInfo.data.name} (${tokenInfo.data.ticker})`));
      console.info(colorize(Color.blue, `   地址: ${tokenAddress}`));
      console.info(colorize(Color.blue, `   状态: ${tokenInfo.isEliminated ? '已淘汰' : '正常'}`));
      console.info(colorize(Color.blue, `   流动性: ${liquidityInfo}`));
      
      tokenDetails.push({
        index: i,
        address: tokenAddress,
        name: tokenInfo.data.name,
        symbol: tokenInfo.data.ticker,
        isEliminated: tokenInfo.isEliminated,
        liquidity: liquidityInfo
      });
    }
    
    // 交互式选择操作
    console.info(colorize(Color.blue, `\n=== 操作选择 ===`));
    console.info(colorize(Color.yellow, `1. 增加流动性 (Add Liquidity)`));
    console.info(colorize(Color.yellow, `2. 减少流动性 (Remove Liquidity)`));
    console.info(colorize(Color.yellow, `3. 查询用户余额`));
    console.info(colorize(Color.yellow, `4. 查询活跃国家数量`));
    console.info(colorize(Color.yellow, `5. 查询最高市值国家`));
    
    const operationChoice = await question(colorize(Color.cyan, `请选择操作 (1-5): `));
    
    switch (operationChoice) {
      case "1":
      case "2": {
        const isAdd = operationChoice === "1";
        console.info(colorize(Color.blue, `\n=== ${isAdd ? '增加' : '减少'}流动性 ===`));
        
        // 选择代币
        const tokenIndexStr = await question(colorize(Color.cyan, `请选择代币索引 (1-${tokenDetails.length}): `));
        const tokenIndex = parseInt(tokenIndexStr) - 1;
        
        if (tokenIndex < 0 || tokenIndex >= tokenDetails.length) {
          console.error(colorize(Color.red, `❌ 无效的代币索引`));
          return;
        }
        
        const selectedToken = tokenDetails[tokenIndex];
        console.info(colorize(Color.green, `选中代币: ${selectedToken.name} (${selectedToken.symbol})`));
        console.info(colorize(Color.blue, `代币地址: ${selectedToken.address}`));
        
        // 输入金额
        const amountStr = await question(colorize(Color.cyan, `请输入${isAdd ? '增加' : '减少'}的ETH数量: `));
        const amount = hre.ethers.parseEther(amountStr);
        
        // 确认操作
        console.info(colorize(Color.yellow, `\n=== 操作确认 ===`));
        console.info(colorize(Color.blue, `操作: ${isAdd ? '增加' : '减少'}流动性`));
        console.info(colorize(Color.blue, `代币: ${selectedToken.name} (${selectedToken.symbol})`));
        console.info(colorize(Color.blue, `金额: ${hre.ethers.formatEther(amount)} ETH`));
        
        const confirm = await question(colorize(Color.cyan, `确认执行操作? (y/N): `));
        if (confirm.toLowerCase() !== 'y') {
          console.info(colorize(Color.blue, `操作已取消`));
          return;
        }
        
        // 执行操作
        console.info(colorize(Color.yellow, `\n执行中...`));
        const tx = await warfareManager.privilegedAdjustLiquidity(
          isAdd,
          selectedToken.address,
          amount
        );
        
        console.info(colorize(Color.green, `✅ 交易已提交: ${tx.hash}`));
        
        const receipt = await tx.wait();
        console.info(colorize(Color.green, `✅ 交易已确认，区块: ${receipt?.blockNumber}`));
        
        // 查询更新后的流动性
        try {
          const updatedFullToken = await bonding.getFullToken(selectedToken.address);
          console.info(colorize(Color.blue, `更新后的流动性: ${hre.ethers.formatEther(updatedFullToken.data.liquidity)} ETH`));
        } catch (error) {
          console.warn(colorize(Color.yellow, `无法获取更新后的流动性信息`));
        }
        break;
      }
      
             case "3": {
         console.info(colorize(Color.blue, `\n=== 查询用户余额 ===`));
         const userAddress = await question(colorize(Color.cyan, `请输入用户地址: `));
         
                  try {
           // 验证地址格式
           const validatedAddress = hre.ethers.getAddress(userAddress.trim());
           
           const [tokens, balances] = await warfareManager.getUserBalances(validatedAddress);
          console.info(colorize(Color.green, `\n用户 ${userAddress} 的余额:`));
          
          for (let i = 0; i < tokens.length; i++) {
            if (balances[i] > 0n) {
              const tokenInfo = await bonding.getTokenInfo(tokens[i]);
              console.info(colorize(Color.blue, `  ${tokenInfo.data.name} (${tokenInfo.data.ticker}): ${hre.ethers.formatEther(balances[i])}`));
            }
          }
        } catch (error: any) {
          console.error(colorize(Color.red, `❌ 查询失败: ${error.message}`));
        }
        break;
      }
      
      case "4": {
        console.info(colorize(Color.blue, `\n=== 查询活跃国家数量 ===`));
        try {
          const activeCount = await warfareManager.getActiveCountryCount();
          console.info(colorize(Color.green, `活跃国家数量: ${activeCount}`));
        } catch (error: any) {
          console.error(colorize(Color.red, `❌ 查询失败: ${error.message}`));
        }
        break;
      }
      
      case "5": {
        console.info(colorize(Color.blue, `\n=== 查询最高市值国家 ===`));
        try {
          const [tokenAddress, marketCap] = await warfareManager.getCountryWithHighestMarketCap();
          
          if (tokenAddress === hre.ethers.ZeroAddress) {
            console.info(colorize(Color.yellow, `没有找到活跃的国家`));
          } else {
            const tokenInfo = await bonding.getTokenInfo(tokenAddress);
            console.info(colorize(Color.green, `最高市值国家: ${tokenInfo.data.name} (${tokenInfo.data.ticker})`));
            console.info(colorize(Color.blue, `代币地址: ${tokenAddress}`));
            console.info(colorize(Color.blue, `市值: ${hre.ethers.formatEther(marketCap)} ETH`));
          }
        } catch (error: any) {
          console.error(colorize(Color.red, `❌ 查询失败: ${error.message}`));
        }
        break;
      }
      
      default:
        console.error(colorize(Color.red, `❌ 无效的选择`));
        break;
    }
    
  } catch (error: any) {
    console.error(colorize(Color.red, `❌ 操作失败: ${error.message}`));
    console.error(colorize(Color.red, `错误详情: ${error}`));
  } finally {
    rl.close();
  }
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  }); 