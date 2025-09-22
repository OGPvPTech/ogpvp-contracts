import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  
  // 从环境变量获取合约地址
  const bondingAddress = process.env.BONDING_ADDRESS || "0x19aaC7b09720De8B31eEE397172b02e8329Db539";
  
  console.info(colorize(Color.blue, "=== 查询已启动代币信息 ==="));
  console.info(colorize(Color.green, `Bonding 合约: ${bondingAddress}`));
  
  // 获取合约实例
  const bonding = await hre.ethers.getContractAt("Bonding", bondingAddress);
  
  try {
    // 获取所有代币数量
    const totalTokens = await bonding.allTokensLength();
    console.info(colorize(Color.yellow, `\n📊 总代币数量: ${totalTokens}`));
    
    if (totalTokens === 0n) {
      console.info(colorize(Color.blue, `暂无已启动的代币`));
      return;
    }
    
    // 获取查询范围
    const startIndex = parseInt(process.env.START_INDEX || "0");
    const endIndex = parseInt(process.env.END_INDEX || totalTokens.toString());
    
    console.info(colorize(Color.blue, `\n查询范围: ${startIndex} - ${endIndex}`));
    
    // 获取代币列表
    const tokens = await bonding.getTokens(startIndex, endIndex);
    
    console.info(colorize(Color.blue, `\n=== 代币列表 ===`));
    
    const tokenDetails = [];
    
    for (let i = 0; i < tokens.length; i++) {
      const tokenAddress = tokens[i];
      console.info(colorize(Color.yellow, `\n处理代币 ${i + 1}/${tokens.length}: ${tokenAddress}`));
      
      try {
        // 获取基本代币信息
        const tokenInfo = await bonding.getTokenInfo(tokenAddress);
        console.info(colorize(Color.green, `✅ 基本信息获取成功: ${tokenInfo.data.name} (${tokenInfo.data.ticker})`));
        
        // 尝试获取完整代币信息，如果失败则使用基本信息
        let fullToken;
        try {
          fullToken = await bonding.getFullToken(tokenAddress);
          console.info(colorize(Color.green, `✅ 完整信息获取成功`));
        } catch (fullTokenError: any) {
          console.warn(colorize(Color.yellow, `⚠️ getFullToken 失败: ${fullTokenError.message}`));
          console.info(colorize(Color.blue, `使用基本信息代替`));
          
          // 创建一个模拟的 FullToken 结构
          fullToken = {
            data: {
              reserveA: 0n,
              reserveB: 0n,
              price: 0n,
              marketCap: 0n,
              liquidity: 0n
            }
          };
        }
        
        const tokenDetail = {
          index: startIndex + i,
          address: tokenAddress,
          name: tokenInfo.data.name,
          symbol: tokenInfo.data.ticker,
          creator: tokenInfo.creator,
          supply: hre.ethers.formatEther(tokenInfo.data.supply),
          volume: hre.ethers.formatEther(tokenInfo.data.volume),
          reserveA: hre.ethers.formatEther(fullToken.data.reserveA),
          reserveB: hre.ethers.formatEther(fullToken.data.reserveB),
          price: hre.ethers.formatEther(fullToken.data.price),
          marketCap: hre.ethers.formatEther(fullToken.data.marketCap),
          liquidity: hre.ethers.formatEther(fullToken.data.liquidity),
          trading: tokenInfo.trading,
          isEliminated: tokenInfo.isEliminated,
          pair: tokenInfo.pair,
          description: tokenInfo.description,
          social: {
            twitter: tokenInfo.twitter,
            telegram: tokenInfo.telegram,
            youtube: tokenInfo.youtube,
            website: tokenInfo.website
          }
        };
        
        tokenDetails.push(tokenDetail);
        
        // 打印基本信息
        console.info(colorize(Color.green, `\n${i + 1}. ${tokenInfo.data.name} (${tokenInfo.data.ticker})`));
        console.info(colorize(Color.blue, `   地址: ${tokenAddress}`));
        console.info(colorize(Color.blue, `   创建者: ${tokenInfo.creator}`));
        console.info(colorize(Color.blue, `   总供应量: ${hre.ethers.formatEther(tokenInfo.data.supply)}`));
        console.info(colorize(Color.blue, `   交易量: ${hre.ethers.formatEther(tokenInfo.data.volume)}`));
        
        if (fullToken.data.reserveA > 0n) {
          console.info(colorize(Color.blue, `   价格: ${hre.ethers.formatEther(fullToken.data.price)} ETH`));
          console.info(colorize(Color.blue, `   市值: ${hre.ethers.formatEther(fullToken.data.marketCap)} ETH`));
          console.info(colorize(Color.blue, `   流动性: ${hre.ethers.formatEther(fullToken.data.liquidity)} ETH`));
        } else {
          console.info(colorize(Color.yellow, `   价格: 无流动性数据`));
          console.info(colorize(Color.yellow, `   市值: 无流动性数据`));
          console.info(colorize(Color.yellow, `   流动性: 无流动性数据`));
        }
        
        console.info(colorize(Color.blue, `   交易状态: ${tokenInfo.trading ? '开启' : '关闭'}`));
        console.info(colorize(Color.blue, `   淘汰状态: ${tokenInfo.isEliminated ? '已淘汰' : '正常'}`));
        
        if (tokenInfo.description) {
          console.info(colorize(Color.blue, `   描述: ${tokenInfo.description}`));
        }
        
      } catch (tokenError: any) {
        console.error(colorize(Color.red, `❌ 处理代币 ${tokenAddress} 失败: ${tokenError.message}`));
        continue; // 继续处理下一个代币
      }
    }
    
    // 输出 JSON 格式的完整信息
    if (process.env.OUTPUT_JSON === 'true') {
      console.info(colorize(Color.blue, `\n📋 完整信息 (JSON):`));
      console.info(JSON.stringify({
        bondingAddress,
        totalTokens: totalTokens.toString(),
        queryRange: { startIndex, endIndex },
        tokens: tokenDetails
      }, null, 2));
    }
    
    // 统计信息
    const activeTokens = tokenDetails.filter(t => t.trading && !t.isEliminated).length;
    const eliminatedTokens = tokenDetails.filter(t => t.isEliminated).length;
    const totalMarketCap = tokenDetails.reduce((sum, t) => {
      const marketCap = parseFloat(t.marketCap);
      return isNaN(marketCap) ? sum : sum + marketCap;
    }, 0);
    const totalLiquidity = tokenDetails.reduce((sum, t) => {
      const liquidity = parseFloat(t.liquidity);
      return isNaN(liquidity) ? sum : sum + liquidity;
    }, 0);
    
    console.info(colorize(Color.blue, `\n=== 统计信息 ===`));
    console.info(colorize(Color.green, `活跃代币: ${activeTokens}`));
    console.info(colorize(Color.red, `已淘汰代币: ${eliminatedTokens}`));
    console.info(colorize(Color.yellow, `总市值: ${totalMarketCap.toFixed(4)} ETH`));
    console.info(colorize(Color.yellow, `总流动性: ${totalLiquidity.toFixed(4)} ETH`));
    
  } catch (error: any) {
    console.error(colorize(Color.red, `❌ 查询失败: ${error.message}`));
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