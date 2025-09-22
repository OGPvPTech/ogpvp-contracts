import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  
  // 配置参数
  const bondingPumpManagerAddress = process.env.BONDING_PUMP_MANAGER_ADDRESS || "0x..."; // 需要设置正确的地址
  const chinaTokenAddress = "0x2F59e324ceD528527464D65BBc29F424B5da9f67"; // China代币地址
  
  console.info(colorize(Color.blue, "=== Pump China 代币到 Uniswap V3 ==="));
  console.info(colorize(Color.green, `网络: ${hre.network.name}`));
  console.info(colorize(Color.green, `部署者: ${deployer.address}`));
  console.info(colorize(Color.blue, `BondingPumpManager: ${bondingPumpManagerAddress}`));
  console.info(colorize(Color.blue, `China代币地址: ${chinaTokenAddress}`));
  
  try {
    // 获取合约实例
    const bondingPumpManager = await hre.ethers.getContractAt("BondingPumpManager", bondingPumpManagerAddress);
    
    // 检查权限
    const owner = await bondingPumpManager.owner();
    if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
      console.error(colorize(Color.red, `❌ 权限不足！只有合约所有者 ${owner} 可以调用此功能`));
      return;
    }
    console.info(colorize(Color.green, `✅ 权限验证通过`));
    
    // 检查代币是否已经被pump
    const isAlreadyPumped = await bondingPumpManager.isTokenPumped(chinaTokenAddress);
    if (isAlreadyPumped) {
      console.info(colorize(Color.yellow, `⚠️  China代币已经被pump过了`));
      
      // 获取Uniswap V3池地址
      const uniswapPoolAddress = await bondingPumpManager.getUniswapPool(chinaTokenAddress);
      console.info(colorize(Color.blue, `Uniswap V3池地址: ${uniswapPoolAddress}`));
      return;
    }
    
    // 获取pump前的池信息
    console.info(colorize(Color.blue, `\n=== Pump前状态 ===`));
    try {
      const [poolAddress, reserveA, reserveB, currentPrice, marketCap] = await bondingPumpManager.getPoolInfo(chinaTokenAddress);
      console.info(colorize(Color.cyan, `当前池地址: ${poolAddress}`));
      console.info(colorize(Color.cyan, `资产储备: ${hre.ethers.formatEther(reserveA)} ETH`));
      console.info(colorize(Color.cyan, `代币储备: ${hre.ethers.formatEther(reserveB)}`));
      console.info(colorize(Color.cyan, `当前价格: ${hre.ethers.formatEther(currentPrice)} tokens per ETH`));
      console.info(colorize(Color.cyan, `市值: ${hre.ethers.formatEther(marketCap)} ETH`));
    } catch (error) {
      console.warn(colorize(Color.yellow, `无法获取pump前状态: ${error}`));
    }
    
    // 执行pump
    console.info(colorize(Color.blue, `\n=== 开始Pump China代币 ===`));
    console.info(colorize(Color.yellow, `正在将China代币从bonding curve迁移到Uniswap V3...`));
    
    const tx = await bondingPumpManager.pump(chinaTokenAddress);
    console.info(colorize(Color.green, `✅ Pump交易已提交: ${tx.hash}`));
    
    const receipt = await tx.wait();
    console.info(colorize(Color.green, `✅ Pump交易已确认，区块: ${receipt?.blockNumber}`));
    
    // 解析事件日志
    const tokenPumpedEvent = receipt?.logs.find(log => {
      try {
        const parsed = bondingPumpManager.interface.parseLog(log as any);
        return parsed?.name === 'TokenPumped';
      } catch {
        return false;
      }
    });
    
    if (tokenPumpedEvent) {
      const parsed = bondingPumpManager.interface.parseLog(tokenPumpedEvent as any);
      console.info(colorize(Color.blue, `\n=== Pump结果 ===`));
      console.info(colorize(Color.green, `代币地址: ${parsed?.args.tokenAddress}`));
      console.info(colorize(Color.green, `Uniswap V3池地址: ${parsed?.args.uniswapPairAddress}`));
      console.info(colorize(Color.green, `资产余额: ${hre.ethers.formatEther(parsed?.args.assetBalance)} ETH`));
      console.info(colorize(Color.green, `代币余额: ${hre.ethers.formatEther(parsed?.args.tokenBalance)}`));
      console.info(colorize(Color.green, `Amount0: ${hre.ethers.formatEther(parsed?.args.amount0)}`));
      console.info(colorize(Color.green, `Amount1: ${hre.ethers.formatEther(parsed?.args.amount1)}`));
    }
    
    // 验证pump状态
    console.info(colorize(Color.blue, `\n=== 验证Pump状态 ===`));
    const isPumped = await bondingPumpManager.isTokenPumped(chinaTokenAddress);
    const uniswapPoolAddress = await bondingPumpManager.getUniswapPool(chinaTokenAddress);
    
    if (isPumped) {
      console.info(colorize(Color.green, `✅ China代币已成功pump到Uniswap V3`));
      console.info(colorize(Color.blue, `Uniswap V3池地址: ${uniswapPoolAddress}`));
      
      // 获取Uniswap V3池详细信息
      try {
        const uniswapPool = await hre.ethers.getContractAt("@uniswap/v3-core/contracts/interfaces/IUniswapV3Pool.sol:IUniswapV3Pool", uniswapPoolAddress);
        
        // 获取池的基本信息
        const [sqrtPriceX96, tick, observationIndex, observationCardinality, observationCardinalityNext, feeProtocol, unlocked] = await uniswapPool.slot0();
        const tickSpacing = await uniswapPool.tickSpacing();
        
        console.info(colorize(Color.cyan, `\n=== Uniswap V3池详细信息 ===`));
        console.info(colorize(Color.cyan, `池地址: ${uniswapPoolAddress}`));
        console.info(colorize(Color.cyan, `代币对: China / WETH`));
        
        // 价格信息
        console.info(colorize(Color.blue, `\n--- 价格信息 ---`));
        console.info(colorize(Color.cyan, `sqrtPriceX96: ${sqrtPriceX96}`));
        console.info(colorize(Color.cyan, `当前tick: ${tick}`));
        console.info(colorize(Color.cyan, `tick间距: ${tickSpacing}`));
        
        // 计算实际价格
        const sqrtPriceX96Number = Number(sqrtPriceX96);
        const price = (sqrtPriceX96Number / (2 ** 96)) ** 2;
        console.info(colorize(Color.cyan, `实际价格: ${price.toFixed(18)} WETH per China`));
        console.info(colorize(Color.cyan, `反向价格: ${(1 / price).toFixed(18)} China per WETH`));
        
        // 观察信息
        console.info(colorize(Color.blue, `\n--- 观察信息 ---`));
        console.info(colorize(Color.cyan, `当前观察索引: ${observationIndex}`));
        console.info(colorize(Color.cyan, `观察基数: ${observationCardinality}`));
        console.info(colorize(Color.cyan, `下一个观察基数: ${observationCardinalityNext}`));
        
        // 协议费用
        console.info(colorize(Color.blue, `\n--- 协议费用 ---`));
        console.info(colorize(Color.cyan, `协议费用: ${feeProtocol}`));
        console.info(colorize(Color.cyan, `池状态: ${unlocked ? '已解锁' : '已锁定'}`));
        
        // 获取流动性信息（如果可能）
        try {
          // 尝试获取流动性信息
          const liquidity = await uniswapPool.liquidity();
          console.info(colorize(Color.blue, `\n--- 流动性信息 ---`));
          console.info(colorize(Color.cyan, `当前流动性: ${liquidity}`));
        } catch (liquidityError) {
          console.warn(colorize(Color.yellow, `无法获取流动性信息: ${liquidityError}`));
        }
        
        // 获取代币信息
        try {
          const token0 = await uniswapPool.token0();
          const token1 = await uniswapPool.token1();
          const fee = await uniswapPool.fee();
          
          console.info(colorize(Color.blue, `\n--- 代币对信息 ---`));
          console.info(colorize(Color.cyan, `Token0: ${token0}`));
          console.info(colorize(Color.cyan, `Token1: ${token1}`));
          console.info(colorize(Color.cyan, `手续费等级: ${fee} (${Number(fee) / 10000}%)`));
          
          // 判断哪个是China代币
          if (token0.toLowerCase() === chinaTokenAddress.toLowerCase()) {
            console.info(colorize(Color.green, `China代币是Token0`));
          } else if (token1.toLowerCase() === chinaTokenAddress.toLowerCase()) {
            console.info(colorize(Color.green, `China代币是Token1`));
          } else {
            console.warn(colorize(Color.yellow, `未找到China代币在池中的位置`));
          }
        } catch (tokenError) {
          console.warn(colorize(Color.yellow, `无法获取代币对信息: ${tokenError}`));
        }
        
        // 计算价格范围
        console.info(colorize(Color.blue, `\n--- 价格范围 ---`));
        const minTick = -887272;
        const maxTick = 887272;
        const minPrice = (1.0001 ** minTick);
        const maxPrice = (1.0001 ** maxTick);
        const tickNumber = Number(tick);
        const currentPriceFromTick = (1.0001 ** tickNumber);
        
        console.info(colorize(Color.cyan, `最小价格: ${minPrice.toFixed(18)}`));
        console.info(colorize(Color.cyan, `最大价格: ${maxPrice.toFixed(18)}`));
        console.info(colorize(Color.cyan, `当前价格(从tick): ${currentPriceFromTick.toFixed(18)}`));
        
        // 计算价格变化百分比
        const priceChangePercent = ((price - currentPriceFromTick) / currentPriceFromTick) * 100;
        console.info(colorize(Color.cyan, `价格差异: ${priceChangePercent.toFixed(6)}%`));
        
      } catch (error) {
        console.warn(colorize(Color.yellow, `无法获取Uniswap V3池详细信息: ${error}`));
      }
    } else {
      console.error(colorize(Color.red, `❌ Pump失败`));
    }
    
    console.info(colorize(Color.blue, `\n=== Pump完成 ===`));
    
  } catch (error: any) {
    console.error(colorize(Color.red, `❌ Pump失败: ${error.message}`));
    console.error(colorize(Color.red, `错误详情: ${error}`));
  }
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
