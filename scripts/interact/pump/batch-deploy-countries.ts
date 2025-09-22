import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  
  // 从环境变量获取配置
  const bondingAddress = process.env.BONDING_ADDRESS || "0x19aaC7b09720De8B31eEE397172b02e8329Db539";
  const startIndex = parseInt(process.env.START_INDEX || "0");
  const endIndex = parseInt(process.env.END_INDEX || "40");
  const launchAmount = process.env.LAUNCH_AMOUNT ? hre.ethers.parseEther(process.env.LAUNCH_AMOUNT) : undefined;
  
  console.info(colorize(Color.blue, "=== 批量部署国家代币 ==="));
  console.info(colorize(Color.green, `部署者: ${deployer.address}`));
  console.info(colorize(Color.green, `Bonding 合约: ${bondingAddress}`));
  console.info(colorize(Color.yellow, `部署范围: ${startIndex} - ${endIndex}`));
  
  // 获取合约实例
  const bonding = await hre.ethers.getContractAt("Bonding", bondingAddress);
  
  // 获取费用信息
  const fee = await (bonding as any).getFee();
  console.info(colorize(Color.yellow, `fee: ${hre.ethers.formatEther(fee)} ETH`));
  const finalLaunchAmount = launchAmount || (fee + hre.ethers.parseEther("0.01"));
  
  console.info(colorize(Color.yellow, `启动费用: ${hre.ethers.formatEther(fee)} ETH`));
  console.info(colorize(Color.yellow, `每个代币费用: ${hre.ethers.formatEther(finalLaunchAmount)} ETH`));
  
  // 国家代币配置 - 扩展到40个国家
  const countries = [
    { name: "USA", symbol: "USA", description: "United States of America - The world's largest economy" },
    { name: "China", symbol: "CHINA", description: "People's Republic of China - The world's most populous country" },
    { name: "Russia", symbol: "RUSSIA", description: "Russian Federation - The largest country in the world" },
    { name: "Japan", symbol: "JAPAN", description: "Japan - Land of the Rising Sun" },
    { name: "Germany", symbol: "GERMANY", description: "Federal Republic of Germany - Europe's economic powerhouse" },
    { name: "France", symbol: "FRANCE", description: "French Republic - The country of love and culture" },
    { name: "UK", symbol: "UK", description: "United Kingdom - The British Empire" },
    { name: "India", symbol: "INDIA", description: "Republic of India - The world's largest democracy" },
    { name: "Brazil", symbol: "BRAZIL", description: "Federative Republic of Brazil - The largest country in South America" },
    { name: "Canada", symbol: "CANADA", description: "Canada - The Great White North" },
    // 新增的20个国家代币
    { name: "Australia", symbol: "AUS", description: "Commonwealth of Australia - Land Down Under" },
    { name: "South Korea", symbol: "KOR", description: "Republic of Korea - Technological powerhouse of Asia" },
    { name: "Italy", symbol: "ITALY", description: "Italian Republic - Home of ancient Rome and Renaissance" },
    { name: "Spain", symbol: "SPAIN", description: "Kingdom of Spain - Land of passion and culture" },
    { name: "Mexico", symbol: "MEX", description: "United Mexican States - Bridge between Americas" },
    { name: "Indonesia", symbol: "IDN", description: "Republic of Indonesia - World's largest archipelago" },
    { name: "Netherlands", symbol: "NL", description: "Kingdom of the Netherlands - Land of windmills and tulips" },
    { name: "Saudi Arabia", symbol: "KSA", description: "Kingdom of Saudi Arabia - Birthplace of Islam" },
    { name: "Turkey", symbol: "TR", description: "Republic of Turkey - Bridge between Europe and Asia" },
    { name: "Taiwan", symbol: "TW", description: "Taiwan - Beautiful island of technology" },
    { name: "Belgium", symbol: "BE", description: "Kingdom of Belgium - Heart of Europe" },
    { name: "Argentina", symbol: "ARG", description: "Argentine Republic - Land of tango and football" },
    { name: "Ireland", symbol: "IE", description: "Republic of Ireland - Emerald Isle" },
    { name: "Israel", symbol: "IL", description: "State of Israel - Startup nation" },
    { name: "Thailand", symbol: "TH", description: "Kingdom of Thailand - Land of smiles" },
    { name: "Nigeria", symbol: "NG", description: "Federal Republic of Nigeria - Giant of Africa" },
    { name: "Egypt", symbol: "EG", description: "Arab Republic of Egypt - Gift of the Nile" },
    { name: "South Africa", symbol: "ZA", description: "Republic of South Africa - Rainbow nation" },
    { name: "Philippines", symbol: "PH", description: "Republic of the Philippines - Pearl of the Orient" },
    { name: "Vietnam", symbol: "VN", description: "Socialist Republic of Vietnam - Land of the ascending dragon" },
    { name: "Malaysia", symbol: "MY", description: "Malaysia - Truly Asia" },
    { name: "Singapore", symbol: "SG", description: "Republic of Singapore - Lion City" },
    { name: "Chile", symbol: "CL", description: "Republic of Chile - Land of poets" },
    { name: "Finland", symbol: "FI", description: "Republic of Finland - Land of thousand lakes" },
    { name: "Denmark", symbol: "DK", description: "Kingdom of Denmark - Land of Vikings" },
    { name: "Norway", symbol: "NO", description: "Kingdom of Norway - Land of midnight sun" },
    { name: "Sweden", symbol: "SE", description: "Kingdom of Sweden - Land of innovation" },
    { name: "Poland", symbol: "PL", description: "Republic of Poland - Heart of Europe" },
    { name: "Portugal", symbol: "PT", description: "Portuguese Republic - Land of explorers" },
    { name: "Greece", symbol: "GR", description: "Hellenic Republic - Cradle of civilization" },
    // 再新增的10个国家代币
    { name: "Switzerland", symbol: "CH", description: "Swiss Confederation - Land of precision and mountains" },
    { name: "Austria", symbol: "AT", description: "Republic of Austria - Heart of classical music" },
    { name: "Czech Republic", symbol: "CZ", description: "Czech Republic - Golden City of Prague" },
    { name: "Hungary", symbol: "HU", description: "Hungary - Land of thermal baths and paprika" },
    { name: "Romania", symbol: "RO", description: "Romania - Land of Dracula and Carpathian Mountains" },
    { name: "Ukraine", symbol: "UA", description: "Ukraine - Breadbasket of Europe" },
    { name: "Croatia", symbol: "HR", description: "Republic of Croatia - Pearl of the Adriatic" },
    { name: "Serbia", symbol: "RS", description: "Republic of Serbia - Crossroads of Central Europe" },
    { name: "Bulgaria", symbol: "BG", description: "Republic of Bulgaria - Land of roses and mountains" },
    { name: "Slovenia", symbol: "SI", description: "Republic of Slovenia - Green jewel of Europe" }
  ];
  
  // 验证索引范围
  if (startIndex < 0 || endIndex > countries.length || startIndex >= endIndex) {
    console.error(colorize(Color.red, `❌ 无效的索引范围: ${startIndex} - ${endIndex}`));
    console.error(colorize(Color.blue, `有效范围: 0 - ${countries.length}`));
    process.exit(1);
  }
  
  const countriesToDeploy = countries.slice(startIndex, endIndex);
  const totalCost = finalLaunchAmount * BigInt(countriesToDeploy.length);
  
  console.info(colorize(Color.blue, `\n部署计划:`));
  console.info(colorize(Color.yellow, `代币数量: ${countriesToDeploy.length}`));
  console.info(colorize(Color.yellow, `总费用: ${hre.ethers.formatEther(totalCost)} ETH`));
  
  // 检查余额
  const userBalance = await deployer.provider?.getBalance(deployer.address);
  if (userBalance && userBalance < totalCost) {
    console.error(colorize(Color.red, `❌ ETH 余额不足！需要 ${hre.ethers.formatEther(totalCost)} ETH，当前余额 ${hre.ethers.formatEther(userBalance)} ETH`));
    process.exit(1);
  }
  
  // 开始部署
  const results = [];
  
  for (let i = 0; i < countriesToDeploy.length; i++) {
    const country = countriesToDeploy[i];
    const actualIndex = startIndex + i;
    
    console.info(colorize(Color.blue, `\n🚀 部署 ${actualIndex + 1}/40: ${country.name}`));
    
    try {
      const urls: [string, string, string, string] = ["", "", "", ""];
      
      const tx = await bonding.launchWithETH(
        country.name,
        country.symbol,
        country.description,
        "",
        urls,
        { value: finalLaunchAmount }
      );
      
      console.info(colorize(Color.yellow, `交易: ${tx.hash}`));
      
      const receipt = await tx.wait();
      
      // 解析事件
      const launchEvent = receipt?.logs.find(log => {
        try {
          return bonding.interface.parseLog({
            topics: [...log.topics],
            data: log.data
          })?.name === "Launch";
        } catch {
          return false;
        }
      });
      
      if (launchEvent) {
        const parsedLog = bonding.interface.parseLog({
          topics: [...launchEvent.topics],
          data: launchEvent.data
        }) as any;
        
        const { token: tokenAddress, pair: pairAddress } = parsedLog.args;
        
        const userTokenBalance = await hre.ethers.getContractAt("XERC20", tokenAddress).then(token => 
          token.balanceOf(deployer.address)
        );
        
        const result = {
          index: actualIndex + 1,
          name: country.name,
          symbol: country.symbol,
          tokenAddress,
          pairAddress,
          userTokenBalance: hre.ethers.formatEther(userTokenBalance),
          txHash: tx.hash,
          blockNumber: receipt?.blockNumber
        };
        
        results.push(result);
        
        console.info(colorize(Color.green, `✅ 成功: ${tokenAddress}`));
        console.info(colorize(Color.green, `   获得: ${hre.ethers.formatEther(userTokenBalance)} 代币`));
        
      } else {
        console.warn(colorize(Color.yellow, `⚠️ 未找到 Launch 事件`));
      }
      
      // 等待避免拥堵
      if (i < countriesToDeploy.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
      
    } catch (error: any) {
      console.error(colorize(Color.red, `❌ ${country.name} 失败: ${error.message}`));
    }
  }
  
  // 输出结果
  console.info(colorize(Color.blue, `\n=== 部署结果 ===`));
  console.info(colorize(Color.green, `成功: ${results.length}/${countriesToDeploy.length}`));
  
  if (results.length > 0) {
    console.info(colorize(Color.blue, `\n代币地址:`));
    results.forEach(result => {
      console.info(colorize(Color.green, `${result.name}: ${result.tokenAddress}`));
    });
    
    // JSON 输出
    const summary = {
      success: true,
      deployed: results.length,
      total: countriesToDeploy.length,
      totalCost: hre.ethers.formatEther(totalCost),
      deployer: deployer.address,
      network: hre.network.name,
      timestamp: new Date().toISOString(),
      results
    };
    
    console.info(colorize(Color.blue, `\n📋 结果 (JSON):`));
    console.info(JSON.stringify(summary, null, 2));
  }
  
  console.info(colorize(Color.green, `\n🎉 批量部署完成！`));
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  }); 