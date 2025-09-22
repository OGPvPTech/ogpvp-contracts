import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";

const main = async () => {
  const [signer] = await hre.ethers.getSigners();
  
  console.info(colorize(Color.blue, "=== 测试购买金额避免算术下溢 ==="));
  console.info(colorize(Color.green, `网络: ${hre.network.name}`));
  console.info(colorize(Color.green, `测试地址: ${signer.address}`));
  
  const bondingAddress = process.env.BONDING_ADDRESS || "0x19aaC7b09720De8B31eEE397172b02e8329Db539";
  
  try {
    const bonding = await hre.ethers.getContractAt("Bonding", bondingAddress, signer);
    const router = await hre.ethers.getContractAt("XRouter", await bonding.getRouter(), signer);
    
    // 获取第一个代币
    const totalTokens = await bonding.allTokensLength();
    if (totalTokens === 0n) {
      console.error(colorize(Color.red, "没有可用的代币"));
      return;
    }
    
    const tokens = await bonding.getTokens(0, 1);
    const testToken = tokens[0];
    
    console.info(colorize(Color.blue, `测试代币: ${testToken}`));
    
    // 获取代币信息
    const tokenInfo = await bonding.getFullToken(testToken);
    console.info(colorize(Color.blue, `代币名称: ${tokenInfo.data.name}`));
    console.info(colorize(Color.blue, `储备A: ${hre.ethers.formatEther(tokenInfo.data.reserveA)} ETH`));
    console.info(colorize(Color.blue, `储备B: ${hre.ethers.formatEther(tokenInfo.data.reserveB)} TOKEN`));
    
    // 获取pair地址和详细信息
    const wethAddress = await router.WETH();
    const factory = await hre.ethers.getContractAt("XFactory", await bonding.getFactory());
    const pairAddress = await factory.getPair(wethAddress, testToken);
    const pair = await hre.ethers.getContractAt("XPair", pairAddress, signer);
    
    const [reserveA, reserveB] = await pair.getReserves();
    const kLast = await pair.kLast();
    const A = await pair.A();
    const S = await pair.S();
    
    console.info(colorize(Color.yellow, `\n=== Pair 详细信息 ===`));
    console.info(colorize(Color.blue, `储备A (实际): ${hre.ethers.formatEther(reserveA)} ETH`));
    console.info(colorize(Color.blue, `储备B (实际): ${hre.ethers.formatEther(reserveB)} TOKEN`));
    console.info(colorize(Color.blue, `K值: ${hre.ethers.formatEther(kLast)}`));
    console.info(colorize(Color.blue, `A参数: ${hre.ethers.formatEther(A)}`));
    console.info(colorize(Color.blue, `S参数: ${hre.ethers.formatEther(S)}`));
    
    // 测试不同的购买金额
    const testAmounts = [
      "0.001",   // 0.001 ETH
      "0.01",    // 0.01 ETH  
      "0.1",     // 0.1 ETH
      "1.0",     // 1 ETH
      // "5.0"      // 5 ETH
    ];
    
    console.info(colorize(Color.yellow, `\n=== 测试不同购买金额 ===`));
    
    for (const amountStr of testAmounts) {
      const amountWei = hre.ethers.parseEther(amountStr);
      
      try {
        // 计算税费
        const buyTax = await factory.buyTax();
        const txFee = (buyTax * amountWei) / 100n;
        const amount = amountWei - txFee;
        
        console.info(colorize(Color.blue, `\n测试金额: ${amountStr} ETH`));
        console.info(colorize(Color.blue, `税费: ${hre.ethers.formatEther(txFee)} ETH`));
        console.info(colorize(Color.blue, `实际投入: ${hre.ethers.formatEther(amount)} ETH`));
        
        // 模拟计算
        const newReserveA = reserveA + amount;
        console.info(colorize(Color.blue, `新储备A: ${hre.ethers.formatEther(newReserveA)} ETH`));
        
        if (kLast > 0n && newReserveA > 0n) {
          const newReserveB = kLast / newReserveA;
          console.info(colorize(Color.blue, `计算的新储备B: ${hre.ethers.formatEther(newReserveB)} TOKEN`));
          
          if (newReserveB <= reserveB) {
            const amountOut = reserveB - newReserveB;
            console.info(colorize(Color.green, `✅ 预期输出: ${hre.ethers.formatEther(amountOut)} TOKEN`));
            
            // 实际测试 getAmountsOut
            try {
              const actualOut = await router.getAmountsOut(testToken, wethAddress, amount);
              console.info(colorize(Color.green, `🔍 实际计算输出: ${hre.ethers.formatEther(actualOut)} TOKEN`));
            } catch (error: any) {
              console.error(colorize(Color.red, `❌ getAmountsOut 失败: ${error.message}`));
            }
          } else {
            console.error(colorize(Color.red, `❌ 下溢风险: newReserveB (${hre.ethers.formatEther(newReserveB)}) > reserveB (${hre.ethers.formatEther(reserveB)})`));
          }
        } else {
          console.error(colorize(Color.red, `❌ 无效的K值或储备量`));
        }
        
      } catch (error: any) {
        console.error(colorize(Color.red, `❌ 计算失败: ${error.message}`));
      }
    }
    
    // 尝试找到最小可行购买金额
    console.info(colorize(Color.yellow, `\n=== 寻找最小可行购买金额 ===`));
    
    let minWorkingAmount = null;
    const testSizes = [
      0.0001, 0.0005, 0.001, 0.005, 0.01, 0.05, 0.1, 0.5, 1.0
    ];
    
    for (const size of testSizes) {
      const amountWei = hre.ethers.parseEther(size.toString());
      
             try {
         const buyTax = await factory.buyTax();
         const txFee = (buyTax * amountWei) / 100n;
        const amount = amountWei - txFee;
        
        const newReserveA = reserveA + amount;
        const newReserveB = kLast / newReserveA;
        
        if (newReserveB < reserveB) {
          const amountOut = reserveB - newReserveB;
          if (amountOut > 0n) {
            console.info(colorize(Color.green, `✅ ${size} ETH 可行 - 输出: ${hre.ethers.formatEther(amountOut)} TOKEN`));
            if (!minWorkingAmount) {
              minWorkingAmount = size;
            }
          }
        }
      } catch (error: any) {
        console.error(colorize(Color.red, `❌ ${size} ETH 失败: ${error.message}`));
      }
    }
    
    if (minWorkingAmount) {
      console.info(colorize(Color.green, `\n🎯 建议最小购买金额: ${minWorkingAmount} ETH`));
    } else {
      console.error(colorize(Color.red, `\n❌ 未找到可行的购买金额`));
    }
    
  } catch (error: any) {
    console.error(colorize(Color.red, `测试失败: ${error.message}`));
  }
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  }); 