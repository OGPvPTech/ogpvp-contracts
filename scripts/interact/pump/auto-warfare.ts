import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";

interface TokenInfo {
  address: string;
  name: string;
  symbol: string;
  isEliminated: boolean;
  marketCap: bigint;
  liquidity: bigint;
}

interface WarfareConfig {
  bondingAddress: string;
  warfareManagerAddress: string;
  targetWinnerAddress?: string; // 可选的指定胜利国家地址
  maxRounds: number; // 最大轮数限制
  delayBetweenRounds: number; // 轮次间延迟（毫秒）
  autoConfirm: boolean; // 是否自动确认操作
}

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  
  // 配置参数
  const config: WarfareConfig = {
    bondingAddress: process.env.BONDING_ADDRESS || "0x487ff31890Cf582aa415923B171AcA6BfE2FAa6D",
    warfareManagerAddress: process.env.WARFARE_MANAGER_ADDRESS || "0x0b33794331d9ED6d7b0b9B078a993Ce333579bC3",
    targetWinnerAddress: process.env.TARGET_WINNER_ADDRESS, // 可选：指定胜利国家
    maxRounds: parseInt(process.env.MAX_WARFARE_ROUNDS || "20"),
    delayBetweenRounds: parseInt(process.env.WARFARE_DELAY || "5000"),
    autoConfirm: process.env.AUTO_CONFIRM === "true"
  };
  
  console.info(colorize(Color.blue, "=== 自动战争脚本 ==="));
  console.info(colorize(Color.green, `网络: ${hre.network.name}`));
  console.info(colorize(Color.green, `部署者: ${deployer.address}`));
  console.info(colorize(Color.blue, `Bonding: ${config.bondingAddress}`));
  console.info(colorize(Color.blue, `WarfareManager: ${config.warfareManagerAddress}`));
  if (config.targetWinnerAddress) {
    console.info(colorize(Color.blue, `目标胜利国家: ${config.targetWinnerAddress}`));
  }
  console.info(colorize(Color.blue, `最大轮数: ${config.maxRounds}`));
  console.info(colorize(Color.blue, `轮次延迟: ${config.delayBetweenRounds}ms`));
  console.info(colorize(Color.blue, `自动确认: ${config.autoConfirm}`));
  
  try {
    // 获取合约实例
    const bonding = await hre.ethers.getContractAt("Bonding", config.bondingAddress);
    const warfareManager = await hre.ethers.getContractAt("WarfareManager", config.warfareManagerAddress);
    
    // 检查权限
    const DEFAULT_ADMIN_ROLE = "0x0000000000000000000000000000000000000000000000000000000000000000";
    const EXECUTOR_ROLE = await warfareManager.EXECUTOR_ROLE();
    const hasAdminRole = await warfareManager.hasRole(DEFAULT_ADMIN_ROLE, deployer.address);
    const hasExecutorRole = await warfareManager.hasRole(EXECUTOR_ROLE, deployer.address);
    
    if (!hasAdminRole && !hasExecutorRole) {
      console.error(colorize(Color.red, `❌ 权限不足！需要管理员或执行者权限`));
      return;
    }
    console.info(colorize(Color.green, `✅ 权限验证通过`));
    
    // 检查战争状态
    const warStartTime = await warfareManager.warStartTime();
    if (warStartTime === 0n) {
      console.error(colorize(Color.red, `❌ 战争尚未开始！`));
      return;
    }
    console.info(colorize(Color.green, `✅ 战争已开始`));
    
    // 获取所有代币信息
    const getAllTokens = async (): Promise<TokenInfo[]> => {
      const totalTokens = await bonding.allTokensLength();
      const tokens: TokenInfo[] = [];
      
      for (let i = 0; i < totalTokens; i++) {
        const tokenAddress = await bonding.allTokens(i);
        const tokenInfo = await bonding.getTokenInfo(tokenAddress);
        
        // 获取市值和流动性信息
        let marketCap = 0n;
        let liquidity = 0n;
        try {
          // 使用环境变量中的 BondingHelper 地址，或使用默认地址
          const bondingHelperAddress = process.env.BONDING_HELPER_ADDRESS || "0x..."; // 需要设置正确的地址
          const bondingHelper = await hre.ethers.getContractAt("BondingHelper", bondingHelperAddress);
          const fullToken = await bondingHelper.getFullToken(tokenAddress);
          marketCap = fullToken.data.marketCap;
          liquidity = fullToken.data.liquidity;
        } catch (error) {
          // 如果无法获取完整信息，尝试从pair获取
          try {
            const xFactory = await hre.ethers.getContractAt("XFactory", await bonding.factory());
            const xRouter = await hre.ethers.getContractAt("XRouter", await bonding.getRouter());
            const pairAddress = await xFactory.getPair(await xRouter.assetToken(), tokenAddress);
            const pair = await hre.ethers.getContractAt("IXPair", pairAddress);
            const [reserveA, reserveB] = await pair.getReserves();
            liquidity = reserveA * 2n; // 简化的流动性计算
            marketCap = (tokenInfo.data.supply * reserveA) / reserveB;
          } catch (pairError) {
            console.warn(colorize(Color.yellow, `⚠️  无法获取代币 ${tokenAddress} 的详细信息`));
          }
        }
        
        tokens.push({
          address: tokenAddress,
          name: tokenInfo.data.name,
          symbol: tokenInfo.data.ticker,
          isEliminated: tokenInfo.isEliminated,
          marketCap,
          liquidity
        });
      }
      
      return tokens;
    };
    
    // 获取活跃国家
    const getActiveTokens = async (): Promise<TokenInfo[]> => {
      const allTokens = await getAllTokens();
      return allTokens.filter(token => !token.isEliminated);
    };
    
    // 检查胜利条件
    const checkVictoryCondition = async (): Promise<{ isVictory: boolean; winner?: TokenInfo; reason: string }> => {
      const activeTokens = await getActiveTokens();
            
      if (activeTokens.length === 1) {
        return { 
          isVictory: true, 
          winner: activeTokens[0], 
          reason: `仅剩一个国家: ${activeTokens[0].name}` 
        };
      }
      
      // 如果指定了目标胜利国家
      if (config.targetWinnerAddress) {
        const targetToken = activeTokens.find(token => 
          token.address.toLowerCase() === config.targetWinnerAddress!.toLowerCase()
        );
        
        if (targetToken) {
          // 如果目标国家还存在，检查是否只剩下目标国家
          if (activeTokens.length === 1 && activeTokens[0].address === targetToken.address) {
            return { 
              isVictory: true, 
              winner: targetToken, 
              reason: `目标国家 ${targetToken.name} 成为唯一幸存者` 
            };
          }
          // 目标国家还存在但还有其他国家，继续战争
          return { isVictory: false, reason: `目标国家 ${targetToken.name} 存在，继续淘汰其他国家` };
        } else {
          return { 
            isVictory: true, 
            reason: `目标国家 ${config.targetWinnerAddress} 已被淘汰或不存在` 
          };
        }
      }
      
      return { isVictory: false, reason: "战争继续" };
    };
    
    // 执行一轮战争
    const executeWarfareRound = async (round: number): Promise<boolean> => {
      console.info(colorize(Color.blue, `\n=== 第 ${round} 轮战争 ===`));
      
      try {
        const activeTokens = await getActiveTokens();
        console.info(colorize(Color.yellow, `活跃国家数量: ${activeTokens.length}`));
        
        if (activeTokens.length < 2) {
          console.info(colorize(Color.green, `✅ 活跃国家不足2个，战争结束`));
          return false;
        }
        
        // 显示当前状态
        console.info(colorize(Color.blue, `当前活跃国家:`));
        activeTokens
          .sort((a, b) => Number(b.marketCap - a.marketCap))
          .forEach((token, index) => {
            console.info(colorize(Color.cyan, 
              `  ${index + 1}. ${token.name} (${token.symbol}) - 市值: ${hre.ethers.formatEther(token.marketCap)} ETH`
            ));
          });
        
        // 选择攻击目标和攻击者
        let attackTarget: TokenInfo;
        let attacker: TokenInfo;
        let largestHolder: TokenInfo;
        
        if (config.targetWinnerAddress) {
          // 如果指定了目标胜利国家，优先攻击非目标国家
          const targetToken = activeTokens.find(token => 
            token.address.toLowerCase() === config.targetWinnerAddress!.toLowerCase()
          );
          
          if (targetToken) {
            // 目标国家存在，攻击非目标国家中市值最高的
            const nonTargetTokens = activeTokens.filter(token => 
              token.address.toLowerCase() !== config.targetWinnerAddress!.toLowerCase()
            );
            
            if (nonTargetTokens.length > 0) {
              attackTarget = nonTargetTokens[0]; // 非目标国家中市值最高的
              attacker = nonTargetTokens.length > 1 ? nonTargetTokens[1] : targetToken; // 非目标国家中市值第二高的，或目标国家
              largestHolder = targetToken; // 最大持有者是目标国家
            } else {
              // 只剩下目标国家，战争结束
              attackTarget = targetToken;
              attacker = targetToken;
              largestHolder = targetToken;
            }
          } else {
            // 目标国家不存在，按原逻辑攻击
            attackTarget = activeTokens[0];
            attacker = activeTokens[1];
            largestHolder = activeTokens[0];
          }
        } else {
          // 没有指定目标国家，按原逻辑
          attackTarget = activeTokens[0]; // 选择市值最高的作为攻击目标
          attacker = activeTokens[1]; // 选择市值第二高的作为攻击者
          largestHolder = activeTokens[0]; // 最大持有者
        }
        
        console.info(colorize(Color.yellow, `攻击者: ${attacker.name} (${attacker.symbol})`));
        console.info(colorize(Color.yellow, `攻击目标: ${attackTarget.name} (${attackTarget.symbol})`));
        console.info(colorize(Color.yellow, `防御者: 无 (确保攻击成功)`));
        
        // 执行战争
        console.info(colorize(Color.blue, `执行 adjustPrivilegedLiquidity...`));
        const tx = await warfareManager.adjustPrivilegedLiquidity(
          attacker.address,
          attackTarget.address,
          hre.ethers.ZeroAddress, // 无防御者
          hre.ethers.ZeroAddress, // 无防御目标
          largestHolder.address
        );
        
        console.info(colorize(Color.green, `✅ 交易已提交: ${tx.hash}`));
        
        const receipt = await tx.wait();
        console.info(colorize(Color.green, `✅ 交易已确认，区块: ${receipt?.blockNumber}`));
        
        // 等待一段时间让状态更新
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        return true;
        
      } catch (error: any) {
        console.error(colorize(Color.red, `❌ 第 ${round} 轮战争失败: ${error.message}`));
        
        // 解析常见错误
        if (error.message.includes("Target eliminated")) {
          console.info(colorize(Color.yellow, `目标已被淘汰，跳过此轮`));
        } else if (error.message.includes("No liquidity")) {
          console.info(colorize(Color.yellow, `目标没有流动性，跳过此轮`));
        } else if (error.message.includes("War not started")) {
          console.error(colorize(Color.red, `战争尚未开始`));
          return false;
        } else {
          console.error(colorize(Color.red, `未知错误: ${error.message}`));
        }
        
        return true; // 继续下一轮
      }
    };
    
    // 主战争循环
    console.info(colorize(Color.blue, `\n=== 开始自动战争 ===`));
    
    for (let round = 1; round <= config.maxRounds; round++) {
      // 检查胜利条件
      const victoryCheck = await checkVictoryCondition();
      if (victoryCheck.isVictory) {
        console.info(colorize(Color.green, `\n🎉 战争结束！`));
        console.info(colorize(Color.green, `原因: ${victoryCheck.reason}`));
        if (victoryCheck.winner) {
          console.info(colorize(Color.green, `胜利者: ${victoryCheck.winner.name} (${victoryCheck.winner.symbol})`));
          console.info(colorize(Color.blue, `代币地址: ${victoryCheck.winner.address}`));
          console.info(colorize(Color.blue, `市值: ${hre.ethers.formatEther(victoryCheck.winner.marketCap)} ETH`));
        }
        break;
      }
      
      // 执行战争轮次
      const shouldContinue = await executeWarfareRound(round);
      if (!shouldContinue) {
        break;
      }
      
      // 轮次间延迟
      if (round < config.maxRounds) {
        console.info(colorize(Color.blue, `等待 ${config.delayBetweenRounds}ms 后继续下一轮...`));
        await new Promise(resolve => setTimeout(resolve, config.delayBetweenRounds));
      }
    }
    
    // 最终状态检查
    console.info(colorize(Color.blue, `\n=== 最终状态检查 ===`));
    const finalActiveTokens = await getActiveTokens();
    console.info(colorize(Color.yellow, `最终活跃国家数量: ${finalActiveTokens.length}`));
    
    if (finalActiveTokens.length > 0) {
      console.info(colorize(Color.blue, `剩余活跃国家:`));
      finalActiveTokens
        .sort((a, b) => Number(b.marketCap - a.marketCap))
        .forEach((token, index) => {
          console.info(colorize(Color.cyan, 
            `  ${index + 1}. ${token.name} (${token.symbol}) - 市值: ${hre.ethers.formatEther(token.marketCap)} ETH`
          ));
        });
    }
    
    console.info(colorize(Color.blue, `\n=== 自动战争脚本结束 ===`));
    
  } catch (error: any) {
    console.error(colorize(Color.red, `❌ 脚本执行失败: ${error.message}`));
    console.error(colorize(Color.red, `错误详情: ${error}`));
  }
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
