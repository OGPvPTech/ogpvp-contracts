import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  
  // 合约地址配置
  const XROUTER_ADDRESS = "0xA993f1fD2E262464C1130767EB0de36198ccA3C2";
  const BONDING_ADDRESS = "0x19aaC7b09720De8B31eEE397172b02e8329Db539";
  
  // 从查询结果中选择一些代币进行测试
  const TEST_TOKENS = [
    {
      name: "USA",
      address: "0xe62f319B2D46a4917C4b2a816dca62133b7a324c"
    },
    {
      name: "China", 
      address: "0x3290c4E75e04aa0f9CF17078661a68aC09Ca1BaD"
    },
    {
      name: "Japan",
      address: "0xFdf56a7B02A2339D0abE2E37C0543D316E586cBc"
    }
  ];
  
  // 测试金额 (1 ETH)
  const TEST_AMOUNT = hre.ethers.parseEther("1.0");
  
  console.info(colorize(Color.blue, "=== 测试 XRouter getAmountsOut ==="));
  console.info(colorize(Color.green, `XRouter 地址: ${XROUTER_ADDRESS}`));
  console.info(colorize(Color.green, `测试金额: ${hre.ethers.formatEther(TEST_AMOUNT)} ETH`));
  
  try {
    // 获取合约实例
    const xRouter = await hre.ethers.getContractAt("XRouter", XROUTER_ADDRESS);
    const bonding = await hre.ethers.getContractAt("Bonding", BONDING_ADDRESS);
    
    // 获取WETH地址 (作为基础资产)
    const wethAddress = await xRouter.WETH();
    console.info(colorize(Color.yellow, `WETH 地址: ${wethAddress}`));
    
    console.info(colorize(Color.blue, "\n=== 测试结果 ==="));
    
    for (const token of TEST_TOKENS) {
      console.info(colorize(Color.yellow, `\n🧪 测试代币: ${token.name} (${token.address})`));
      
      try {
        // 获取代币的交易对地址
        const tokenInfo = await bonding.getTokenInfo(token.address);
        const pairAddress = tokenInfo.pair;
        console.info(colorize(Color.blue, `   交易对地址: ${pairAddress}`));
        
                 // 测试1: ETH -> Token (买入)
         console.info(colorize(Color.green, `\n   📈 买入测试 (ETH -> ${token.name}):`));
         try {
           const amountsOutBuy = await xRouter.getAmountsOut(
             token.address,    // token (目标代币)
             wethAddress,      // assetToken (WETH)
             TEST_AMOUNT       // amountIn (1 ETH)
           );
          
          console.info(colorize(Color.green, `   ✅ 输入: ${hre.ethers.formatEther(TEST_AMOUNT)} ETH`));
          console.info(colorize(Color.green, `   ✅ 输出: ${hre.ethers.formatEther(amountsOutBuy)} ${token.name}`));
          
          // 计算价格
          const pricePerToken = Number(hre.ethers.formatEther(TEST_AMOUNT)) / Number(hre.ethers.formatEther(amountsOutBuy));
          console.info(colorize(Color.green, `   ✅ 单价: ${pricePerToken.toExponential(6)} ETH/${token.name}`));
          
        } catch (buyError: any) {
          console.error(colorize(Color.red, `   ❌ 买入测试失败: ${buyError.message}`));
        }
        
                 // 测试2: Token -> ETH (卖出)
         console.info(colorize(Color.green, `\n   📉 卖出测试 (${token.name} -> ETH):`));
         try {
           // 使用较小的代币数量进行测试 (1000个代币)
           const tokenAmount = hre.ethers.parseEther("1000");
           
           const amountsOutSell = await xRouter.getAmountsOut(
             token.address,           // token (代币)
             hre.ethers.ZeroAddress,  // assetToken (0表示卖出)
             tokenAmount              // amountIn (1000 tokens)
           );
          
          console.info(colorize(Color.green, `   ✅ 输入: ${hre.ethers.formatEther(tokenAmount)} ${token.name}`));
          console.info(colorize(Color.green, `   ✅ 输出: ${hre.ethers.formatEther(amountsOutSell)} ETH`));
          
          // 计算价格
          const pricePerToken = Number(hre.ethers.formatEther(amountsOutSell)) / Number(hre.ethers.formatEther(tokenAmount));
          console.info(colorize(Color.green, `   ✅ 单价: ${pricePerToken.toExponential(6)} ETH/${token.name}`));
          
        } catch (sellError: any) {
          console.error(colorize(Color.red, `   ❌ 卖出测试失败: ${sellError.message}`));
        }
        
                 // 测试3: 获取交易对储备
         console.info(colorize(Color.green, `\n   💰 流动性信息:`));
         try {
           const pair = await hre.ethers.getContractAt("XPair", pairAddress);
           const reserves = await pair.getReserves();
           const tokenA = await pair.tokenA();
           const tokenB = await pair.tokenB();
           const kLast = await pair.kLast();
           
           console.info(colorize(Color.blue, `   TokenA (WETH): ${tokenA}`));
           console.info(colorize(Color.blue, `   TokenB (Token): ${tokenB}`));
           console.info(colorize(Color.blue, `   Reserve0 (WETH): ${hre.ethers.formatEther(reserves[0])}`));
           console.info(colorize(Color.blue, `   Reserve1 (Token): ${hre.ethers.formatEther(reserves[1])}`));
           console.info(colorize(Color.blue, `   K值: ${kLast}`));
           
         } catch (reserveError: any) {
           console.error(colorize(Color.red, `   ❌ 获取储备失败: ${reserveError.message}`));
         }
        
      } catch (tokenError: any) {
        console.error(colorize(Color.red, `❌ 处理代币 ${token.name} 失败: ${tokenError.message}`));
        continue;
      }
    }
    
    // 测试不同金额的影响
    console.info(colorize(Color.blue, "\n=== 价格影响测试 ==="));
    const testAmounts = [
      hre.ethers.parseEther("0.1"),   // 0.1 ETH
      hre.ethers.parseEther("1.0"),   // 1 ETH  
      hre.ethers.parseEther("10.0"),  // 10 ETH
    ];
    
    const testToken = TEST_TOKENS[0]; // 使用USA代币进行测试
    console.info(colorize(Color.yellow, `\n🎯 使用 ${testToken.name} 代币测试价格影响:`));
    
         for (const amount of testAmounts) {
       try {
         const amountsOut = await xRouter.getAmountsOut(
           testToken.address,
           wethAddress,
           amount
         );
        
        const pricePerToken = Number(hre.ethers.formatEther(amount)) / Number(hre.ethers.formatEther(amountsOut));
        console.info(colorize(Color.green, `  ${hre.ethers.formatEther(amount)} ETH -> ${hre.ethers.formatEther(amountsOut)} ${testToken.name} (单价: ${pricePerToken.toExponential(6)} ETH)`));
        
      } catch (error: any) {
        console.error(colorize(Color.red, `  ❌ ${hre.ethers.formatEther(amount)} ETH 测试失败: ${error.message}`));
      }
    }
    
  } catch (error: any) {
    console.error(colorize(Color.red, `❌ 脚本执行失败: ${error.message}`));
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