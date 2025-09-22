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
  const warfareManagerAddress = process.env.WARFARE_MANAGER_ADDRESS || "0xff186260CF76bF7253a7AcbBFffAe760D606203d";  
  console.info(colorize(Color.blue, "=== WarfareManager 战争操作 ==="));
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
    
    // 检查战争状态
    const warStartTime = await warfareManager.warStartTime();
    const warPeriodUnit = await warfareManager.warPeriodUnit();
    const isSettlementPeriod = await warfareManager.isSettlementPeriod();
    
    console.info(colorize(Color.blue, `\n=== 战争状态 ===`));
    console.info(colorize(Color.blue, `战争开始时间: ${warStartTime === 0n ? '未开始' : new Date(Number(warStartTime) * 1000).toLocaleString()}`));
    console.info(colorize(Color.blue, `战争周期单位: ${warPeriodUnit} 秒`));
    console.info(colorize(Color.blue, `是否结算期: ${isSettlementPeriod ? '是' : '否'}`));
    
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
      let marketCapInfo = "无市值数据";
      try {
        const fullToken = await bonding.getFullToken(tokenAddress);
        liquidityInfo = `${hre.ethers.formatEther(fullToken.data.liquidity)} ETH`;
        marketCapInfo = `${hre.ethers.formatEther(fullToken.data.marketCap)} ETH`;
      } catch (error) {
        // 忽略错误，使用默认值
      }
      
      console.info(colorize(Color.green, `${i + 1}. ${tokenInfo.data.name} (${tokenInfo.data.ticker})`));
      console.info(colorize(Color.blue, `   地址: ${tokenAddress}`));
      console.info(colorize(Color.blue, `   状态: ${tokenInfo.isEliminated ? '已淘汰' : '正常'}`));
      console.info(colorize(Color.blue, `   流动性: ${liquidityInfo}`));
      console.info(colorize(Color.blue, `   市值: ${marketCapInfo}`));
      
      tokenDetails.push({
        index: i,
        address: tokenAddress,
        name: tokenInfo.data.name,
        symbol: tokenInfo.data.ticker,
        isEliminated: tokenInfo.isEliminated,
        liquidity: liquidityInfo,
        marketCap: marketCapInfo
      });
    }
    
    // 交互式选择操作
    console.info(colorize(Color.blue, `\n=== 战争操作选择 ===`));
    console.info(colorize(Color.yellow, `1. 执行攻击操作 (Attack Operation)`));
    console.info(colorize(Color.yellow, `2. 开始战争 (Start War)`));
    console.info(colorize(Color.yellow, `3. 设置战争周期单位`));
    console.info(colorize(Color.yellow, `4. 查询活跃国家数量`));
    console.info(colorize(Color.yellow, `5. 查询最高市值国家`));
    console.info(colorize(Color.yellow, `6. 选择随机国家`));
    
    const operationChoice = await question(colorize(Color.cyan, `请选择操作 (1-6): `));
    
    switch (operationChoice) {
      case "1": {
        console.info(colorize(Color.blue, `\n=== 执行攻击操作 ===`));
        
        // 选择攻击者
        const attackerIndexStr = await question(colorize(Color.cyan, `请选择攻击者代币索引 (1-${tokenDetails.length}): `));
        const attackerIndex = parseInt(attackerIndexStr) - 1;
        
        if (attackerIndex < 0 || attackerIndex >= tokenDetails.length) {
          console.error(colorize(Color.red, `❌ 无效的攻击者索引`));
          return;
        }
        
        const attacker = tokenDetails[attackerIndex];
        if (attacker.isEliminated) {
          console.error(colorize(Color.red, `❌ 攻击者已被淘汰`));
          return;
        }
        
        console.info(colorize(Color.green, `攻击者: ${attacker.name} (${attacker.symbol})`));
        
        // 选择攻击目标
        const targetIndexStr = await question(colorize(Color.cyan, `请选择攻击目标代币索引 (1-${tokenDetails.length}): `));
        const targetIndex = parseInt(targetIndexStr) - 1;
        
        if (targetIndex < 0 || targetIndex >= tokenDetails.length) {
          console.error(colorize(Color.red, `❌ 无效的攻击目标索引`));
          return;
        }
        
        const target = tokenDetails[targetIndex];
        if (target.isEliminated) {
          console.error(colorize(Color.red, `❌ 攻击目标已被淘汰`));
          return;
        }
        
        if (attacker.address === target.address) {
          console.error(colorize(Color.red, `❌ 不能攻击自己`));
          return;
        }
        
        console.info(colorize(Color.green, `攻击目标: ${target.name} (${target.symbol})`));
        
        // 询问是否有防御者
        const hasDefender = await question(colorize(Color.cyan, `是否有防御者? (y/N): `));
        let defender = null;
        let defendTarget = null;
        
        if (hasDefender.toLowerCase() === 'y') {
          const defenderIndexStr = await question(colorize(Color.cyan, `请选择防御者代币索引 (1-${tokenDetails.length}): `));
          const defenderIndex = parseInt(defenderIndexStr) - 1;
          
          if (defenderIndex < 0 || defenderIndex >= tokenDetails.length) {
            console.error(colorize(Color.red, `❌ 无效的防御者索引`));
            return;
          }
          
          defender = tokenDetails[defenderIndex];
          if (defender.isEliminated) {
            console.error(colorize(Color.red, `❌ 防御者已被淘汰`));
            return;
          }
          
          console.info(colorize(Color.green, `防御者: ${defender.name} (${defender.symbol})`));
          
          // 询问防御目标
          const defendTargetIndexStr = await question(colorize(Color.cyan, `请选择防御目标代币索引 (1-${tokenDetails.length}): `));
          const defendTargetIndex = parseInt(defendTargetIndexStr) - 1;
          
          if (defendTargetIndex < 0 || defendTargetIndex >= tokenDetails.length) {
            console.error(colorize(Color.red, `❌ 无效的防御目标索引`));
            return;
          }
          
          defendTarget = tokenDetails[defendTargetIndex];
          if (defendTarget.isEliminated) {
            console.error(colorize(Color.red, `❌ 防御目标已被淘汰`));
            return;
          }
          
          console.info(colorize(Color.green, `防御目标: ${defendTarget.name} (${defendTarget.symbol})`));
        }
        
                 // 询问最大持有者
         const hasLargestHolder = await question(colorize(Color.cyan, `是否有最大持有者? (y/N): `));
         let largestHolder = hre.ethers.ZeroAddress;
         
         if (hasLargestHolder.toLowerCase() === 'y') {
           const largestHolderIndexStr = await question(colorize(Color.cyan, `请选择最大持有者代币索引 (1-${tokenDetails.length}): `));
           const largestHolderIndex = parseInt(largestHolderIndexStr) - 1;
           
           if (largestHolderIndex < 0 || largestHolderIndex >= tokenDetails.length) {
             console.error(colorize(Color.red, `❌ 无效的最大持有者索引`));
             return;
           }
           
           const largestHolderToken = tokenDetails[largestHolderIndex];
           if (largestHolderToken.isEliminated) {
             console.error(colorize(Color.red, `❌ 最大持有者已被淘汰`));
             return;
           }
           
           largestHolder = largestHolderToken.address;
           console.info(colorize(Color.green, `最大持有者: ${largestHolderToken.name} (${largestHolderToken.symbol})`));
         }
        
        // 确认操作
        console.info(colorize(Color.yellow, `\n=== 攻击操作确认 ===`));
                 console.info(colorize(Color.blue, `攻击者: ${attacker.name} (${attacker.symbol})`));
         console.info(colorize(Color.blue, `攻击目标: ${target.name} (${target.symbol})`));
         if (defender) {
           console.info(colorize(Color.blue, `防御者: ${defender.name} (${defender.symbol})`));
           console.info(colorize(Color.blue, `防御目标: ${defendTarget!.name} (${defendTarget!.symbol})`));
         } else {
           console.info(colorize(Color.blue, `防御者: 无`));
         }
         if (largestHolder !== hre.ethers.ZeroAddress) {
           const largestHolderToken = tokenDetails.find(t => t.address === largestHolder);
           console.info(colorize(Color.blue, `最大持有者: ${largestHolderToken?.name} (${largestHolderToken?.symbol})`));
         } else {
           console.info(colorize(Color.blue, `最大持有者: 无`));
         }
        
        const confirm = await question(colorize(Color.cyan, `确认执行攻击操作? (y/N): `));
        if (confirm.toLowerCase() !== 'y') {
          console.info(colorize(Color.blue, `操作已取消`));
          return;
        }
        
        // 执行攻击操作
         console.info(colorize(Color.yellow, `\n执行攻击操作中...`));
         console.info(colorize(Color.blue, `攻击者地址: ${attacker.address}`));
         console.info(colorize(Color.blue, `攻击目标地址: ${target.address}`));
         console.info(colorize(Color.blue, `防御者地址: ${defender ? defender.address : hre.ethers.ZeroAddress}`));
         console.info(colorize(Color.blue, `防御目标地址: ${defendTarget ? defendTarget.address : hre.ethers.ZeroAddress}`));
         if (largestHolder !== hre.ethers.ZeroAddress) {
           const largestHolderToken = tokenDetails.find(t => t.address === largestHolder);
           console.info(colorize(Color.blue, `最大持有者: ${largestHolderToken?.name} (${largestHolderToken?.address})`));
         } else {
           console.info(colorize(Color.blue, `最大持有者: 无`));
         }
         
        const tx = await warfareManager.adjustPrivilegedLiquidity(
           attacker.address,
           target.address,
           defender ? defender.address : hre.ethers.ZeroAddress,
           defendTarget ? defendTarget.address : hre.ethers.ZeroAddress,
           largestHolder
        );
        
        console.info(colorize(Color.green, `✅ 攻击操作已提交: ${tx.hash}`));
        
        const receipt = await tx.wait();
        console.info(colorize(Color.green, `✅ 攻击操作已确认，区块: ${receipt?.blockNumber}`));
        
        // 解析事件
        if (receipt?.logs) {
          const event = receipt.logs.find(log => {
            try {
              const parsed = warfareManager.interface.parseLog({
                topics: [...log.topics],
                data: log.data
              });
              return parsed?.name === 'PrivilegedLiquidityAdjusted';
            } catch {
              return false;
            }
          });
          
          if (event) {
            const parsed = warfareManager.interface.parseLog({
              topics: [...event.topics],
              data: event.data
            });
            console.info(colorize(Color.blue, `\n=== 攻击结果 ===`));
            console.info(colorize(Color.blue, `攻击者获得: ${hre.ethers.formatEther(parsed?.args.attackerShare || 0n)} ETH`));
            console.info(colorize(Color.blue, `防御者获得: ${hre.ethers.formatEther(parsed?.args.defenderShare || 0n)} ETH`));
            console.info(colorize(Color.blue, `最大持有者获得: ${hre.ethers.formatEther(parsed?.args.largestHolderShare || 0n)} ETH`));
            console.info(colorize(Color.blue, `随机国家获得: ${hre.ethers.formatEther(parsed?.args.randomShare || 0n)} ETH`));
          }
        }
        break;
      }
      
      case "2": {
        console.info(colorize(Color.blue, `\n=== 开始战争 ===`));
        const confirm = await question(colorize(Color.cyan, `确认开始战争? (y/N): `));
        if (confirm.toLowerCase() !== 'y') {
          console.info(colorize(Color.blue, `操作已取消`));
          return;
        }
        
        const tx = await warfareManager.startWar();
        console.info(colorize(Color.green, `✅ 战争已开始: ${tx.hash}`));
        break;
      }
      
      case "3": {
        console.info(colorize(Color.blue, `\n=== 设置战争周期单位 ===`));
        const unitStr = await question(colorize(Color.cyan, `请输入战争周期单位 (秒): `));
        const unit = parseInt(unitStr);
        
        if (unit <= 0) {
          console.error(colorize(Color.red, `❌ 周期单位必须大于0`));
          return;
        }
        
        const tx = await warfareManager.setWarPeriodUnit(unit);
        console.info(colorize(Color.green, `✅ 战争周期单位已设置: ${tx.hash}`));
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
      
             case "6": {
         console.info(colorize(Color.blue, `\n=== 选择随机国家 ===`));
         const excludeAddress = await question(colorize(Color.cyan, `请输入要排除的地址 (可选，直接回车跳过): `));
         let exclude = hre.ethers.ZeroAddress;
         
         if (excludeAddress.trim() !== '') {
           try {
             // 验证地址格式
             exclude = hre.ethers.getAddress(excludeAddress.trim());
           } catch (error) {
             console.error(colorize(Color.red, `❌ 无效的地址格式: ${excludeAddress}`));
             return;
           }
         }
        
        try {
          const randomCountry = await warfareManager.selectRandomCountry(exclude);
          
          if (randomCountry === hre.ethers.ZeroAddress) {
            console.info(colorize(Color.yellow, `没有找到符合条件的随机国家`));
          } else {
            const tokenInfo = await bonding.getTokenInfo(randomCountry);
            console.info(colorize(Color.green, `随机选择的国家: ${tokenInfo.data.name} (${tokenInfo.data.ticker})`));
            console.info(colorize(Color.blue, `代币地址: ${randomCountry}`));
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