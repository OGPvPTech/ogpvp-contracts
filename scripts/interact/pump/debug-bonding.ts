import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  
  // 从环境变量获取合约地址
  const bondingAddress = process.env.BONDING_ADDRESS || "0x19aaC7b09720De8B31eEE397172b02e8329Db539";
  
  console.info(colorize(Color.blue, "=== Bonding 合约诊断 ==="));
  console.info(colorize(Color.green, `网络: ${hre.network.name}`));
  console.info(colorize(Color.green, `部署者: ${deployer.address}`));
  console.info(colorize(Color.green, `Bonding 合约地址: ${bondingAddress}`));
  
  try {
    // 检查合约是否存在
    console.info(colorize(Color.yellow, "\n1. 检查合约是否存在..."));
    const code = await hre.ethers.provider.getCode(bondingAddress);
    
    if (code === "0x") {
      console.error(colorize(Color.red, "❌ 合约地址不存在或合约未部署"));
      return;
    }
    
    console.info(colorize(Color.green, "✅ 合约地址存在"));
    console.info(colorize(Color.blue, `合约字节码长度: ${code.length} 字符`));
    
    // 尝试获取合约实例
    console.info(colorize(Color.yellow, "\n2. 尝试获取合约实例..."));
    const bonding = await hre.ethers.getContractAt("Bonding", bondingAddress);
    console.info(colorize(Color.green, "✅ 合约实例创建成功"));
    
    // 检查基本函数
    console.info(colorize(Color.yellow, "\n3. 检查基本函数..."));
    
    try {
      const factory = await bonding.getFactory();
      console.info(colorize(Color.green, `✅ Factory 地址: ${factory}`));
    } catch (error: any) {
      console.error(colorize(Color.red, `❌ getFactory() 失败: ${error.message}`));
    }
    
    try {
      const router = await bonding.getRouter();
      console.info(colorize(Color.green, `✅ Router 地址: ${router}`));
    } catch (error: any) {
      console.error(colorize(Color.red, `❌ getRouter() 失败: ${error.message}`));
    }
    
    try {
      const fee = await bonding.fee();
      console.info(colorize(Color.green, `✅ Fee: ${fee}`));
    } catch (error: any) {
      console.error(colorize(Color.red, `❌ fee() 失败: ${error.message}`));
    }
    
    try {
      const maxTx = await bonding.maxTx();
      console.info(colorize(Color.green, `✅ MaxTx: ${maxTx}`));
    } catch (error: any) {
      console.error(colorize(Color.red, `❌ maxTx() 失败: ${error.message}`));
    }
    
    // 检查代币相关函数
    console.info(colorize(Color.yellow, "\n4. 检查代币相关函数..."));
    
    try {
      const totalTokens = await bonding.allTokensLength();
      console.info(colorize(Color.green, `✅ 总代币数量: ${totalTokens}`));
      
      if (totalTokens > 0n) {
        console.info(colorize(Color.blue, "📋 获取代币列表..."));
        const tokens = await bonding.getTokens(0, totalTokens);
        console.info(colorize(Color.green, `✅ 获取到 ${tokens.length} 个代币地址`));
        
        for (let i = 0; i < Math.min(tokens.length, 5); i++) {
          console.info(colorize(Color.blue, `   代币 ${i}: ${tokens[i]}`));
        }
        
        if (tokens.length > 5) {
          console.info(colorize(Color.blue, `   ... 还有 ${tokens.length - 5} 个代币`));
        }
      }
    } catch (error: any) {
      console.error(colorize(Color.red, `❌ allTokensLength() 失败: ${error.message}`));
      
      // 尝试其他可能的函数名
      try {
        const totalTokens2 = await bonding.getAllTokensLength();
        console.info(colorize(Color.green, `✅ getAllTokensLength() 成功: ${totalTokens2}`));
      } catch (error2: any) {
        console.error(colorize(Color.red, `❌ getAllTokensLength() 也失败: ${error2.message}`));
      }
    }
    
    // 检查合约版本和初始化状态
    console.info(colorize(Color.yellow, "\n5. 检查合约版本和初始化状态..."));
    
    try {
      const initialSupply = await bonding.initialSupply();
      console.info(colorize(Color.green, `✅ Initial Supply: ${initialSupply}`));
    } catch (error: any) {
      console.error(colorize(Color.red, `❌ initialSupply() 失败: ${error.message}`));
    }
    
    try {
      const initialOffset = await bonding.initialOffset();
      console.info(colorize(Color.green, `✅ Initial Offset: ${initialOffset}`));
    } catch (error: any) {
      console.error(colorize(Color.red, `❌ initialOffset() 失败: ${error.message}`));
    }
    
    // 检查所有者
    try {
      const owner = await bonding.owner();
      console.info(colorize(Color.green, `✅ 合约所有者: ${owner}`));
    } catch (error: any) {
      console.error(colorize(Color.red, `❌ owner() 失败: ${error.message}`));
    }
    
    console.info(colorize(Color.blue, "\n=== 诊断完成 ==="));
    
  } catch (error: any) {
    console.error(colorize(Color.red, `❌ 诊断失败: ${error.message}`));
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