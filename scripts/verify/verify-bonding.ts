import hre from "hardhat";
import { colorize, Color } from "../../lib/utils";

const main = async () => {
  // 从部署日志中获取的合约地址（请根据实际部署结果更新）
  const contracts = [
    {
      name: "XFactory Proxy",
      address: "0x02587F3f7e34d0cE55ac088562F4Afec4329aDA0",
      contract: "contracts/pump/XFactory.sol:XFactory"
    },
    {
      name: "RewardPool Proxy", 
      address: "0x842bB86796b3DED0DE3929c2B4A821BA38B17623",
      contract: "contracts/pump/RewardPool.sol:RewardPool"
    },
    {
      name: "XRouter Proxy",
      address: "0xbD33Ff7cF649080cabEf1a8C6A6fBAE33c26feDB", 
      contract: "contracts/pump/XRouter.sol:XRouter"
    },
    {
      name: "WarfareManager Proxy",
      address: "0xa6aD555475289cD322F22c422E2e303eC94361b7",
      contract: "contracts/pump/WarfareManager.sol:WarfareManager"
    },
    {
      name: "Bonding Proxy",
      address: "0x969AeB91328CF5BD8a1CAE506096EF9541C4e464",
      contract: "contracts/pump/Bonding.sol:Bonding"
    }
  ];

  console.info(colorize(Color.blue, "开始验证合约..."));
  
  for (const contract of contracts) {
    console.info(colorize(Color.yellow, `正在验证 ${contract.name}...`));
    
    // 重试机制
    let retryCount = 0;
    const maxRetries = 3;
    
    while (retryCount < maxRetries) {
      try {
        await hre.run("verify:verify", {
          address: contract.address,
          contract: contract.contract,
        });
        console.info(colorize(Color.green, `✅ ${contract.name} 验证成功`));
        break; // 成功则跳出重试循环
      } catch (error: any) {
        retryCount++;
        
        if (error.message.includes("already verified")) {
          console.info(colorize(Color.blue, `ℹ️ ${contract.name} 已经验证过了`));
          break;
        } else if (error.message.includes("ECONNRESET") || error.message.includes("timeout")) {
          console.warn(colorize(Color.yellow, `⚠️ ${contract.name} 验证失败 (尝试 ${retryCount}/${maxRetries}): ${error.message}`));
          
          if (retryCount < maxRetries) {
            // 递增延迟：5秒、10秒、15秒
            const delay = 5000 * retryCount;
            console.info(colorize(Color.blue, `等待 ${delay/1000} 秒后重试...`));
            await new Promise(resolve => setTimeout(resolve, delay));
          } else {
            console.error(colorize(Color.red, `❌ ${contract.name} 验证最终失败，已重试 ${maxRetries} 次`));
          }
        } else {
          console.error(colorize(Color.red, `❌ ${contract.name} 验证失败: ${error.message}`));
          break;
        }
      }
    }
    
    // 每次验证后等待更长时间
    console.info(colorize(Color.blue, `等待 8 秒后继续下一个合约...`));
    await new Promise(resolve => setTimeout(resolve, 8000));
  }
  
  console.info(colorize(Color.green, "验证完成！"));
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  }); 