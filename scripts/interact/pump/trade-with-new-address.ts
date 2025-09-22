import hre from "hardhat";
import { colorize, Color } from "../../../lib/utils";
import readline from "readline";

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

const question = (query: string): Promise<string> => {
  return new Promise((resolve) => {
    rl.question(query, resolve);
  });
};

const main = async () => {
  // 获取所有可用签名者
  const signers = await hre.ethers.getSigners();
  
  console.info(colorize(Color.blue, "=== 使用新地址与Bonding合约交互 ==="));
  console.info(colorize(Color.green, `网络: ${hre.network.name}`));
  
  // 显示所有可用地址
  console.info(colorize(Color.blue, "\n=== 可用地址列表 ==="));
  for (let i = 0; i < Math.min(10, signers.length); i++) {
    const balance = await hre.ethers.provider.getBalance(signers[i].address);
    console.info(colorize(Color.green, `${i}: ${signers[i].address} - 余额: ${hre.ethers.formatEther(balance)} ETH`));
  }
  
  // 选择地址
  const addressIndex = await question("请选择地址索引 (0-9): ");
  const selectedSigner = signers[parseInt(addressIndex)];
  
  if (!selectedSigner) {
    console.error(colorize(Color.red, "无效的地址索引"));
    rl.close();
    return;
  }
  
  console.info(colorize(Color.yellow, `\n选中地址: ${selectedSigner.address}`));
  
  // 从环境变量或硬编码获取合约地址
  const bondingAddress = process.env.BONDING_ADDRESS || "0x19aaC7b09720De8B31eEE397172b02e8329Db539";
  
  try {
    // 获取合约实例
    const bonding = await hre.ethers.getContractAt("Bonding", bondingAddress, selectedSigner);
    
    console.info(colorize(Color.blue, `\n=== 合约信息 ===`));
    console.info(colorize(Color.blue, `Bonding地址: ${bondingAddress}`));
    
    // 获取可用代币列表
    const totalTokens = await bonding.allTokensLength();
    console.info(colorize(Color.yellow, `总代币数量: ${totalTokens}`));
    
    if (totalTokens === 0n) {
      console.error(colorize(Color.red, "没有可用的代币"));
      rl.close();
      return;
    }
    
    // 显示代币列表
    const tokens = await bonding.getTokens(0, totalTokens);
    console.info(colorize(Color.blue, "\n=== 可用代币列表 ==="));
    
    for (let i = 0; i < tokens.length; i++) {
      try {
        const tokenInfo = await bonding.getFullToken(tokens[i]);
        const status = tokenInfo.isEliminated ? '已淘汰' : (tokenInfo.trading ? '正常交易' : '已上Uniswap');
        
        console.info(colorize(Color.green, `${i + 1}. ${tokenInfo.data.name} (${tokenInfo.data.ticker})`));
        console.info(colorize(Color.blue, `   地址: ${tokens[i]}`));
        console.info(colorize(Color.blue, `   状态: ${status}`));
        console.info(colorize(Color.blue, `   当前价格: ${hre.ethers.formatEther(tokenInfo.data.price)} TOKEN/ETH`));
        console.info(colorize(Color.blue, `   流动性: ${hre.ethers.formatEther(tokenInfo.data.liquidity)} ETH`));
        console.info(colorize(Color.blue, `   市值: ${hre.ethers.formatEther(tokenInfo.data.marketCap)} ETH`));
        
        // 检查用户余额
        const userBalance = await hre.ethers.getContractAt("IERC20", tokens[i], selectedSigner);
        const balance = await userBalance.balanceOf(selectedSigner.address);
        console.info(colorize(Color.blue, `   用户持有: ${hre.ethers.formatEther(balance)} ${tokenInfo.data.ticker}`));
        console.info("");
      } catch (error: any) {
        console.error(colorize(Color.red, `获取代币 ${i + 1} 信息失败: ${error.message}`));
      }
    }
    
    // 选择操作类型
    console.info(colorize(Color.blue, "\n=== 操作选择 ==="));
    console.info(colorize(Color.green, "1. 购买代币 (Buy)"));
    console.info(colorize(Color.green, "2. 出售代币 (Sell)"));
    console.info(colorize(Color.green, "3. 用ETH购买代币 (Buy with ETH)"));
    console.info(colorize(Color.green, "4. 出售代币换ETH (Sell for ETH)"));
    console.info(colorize(Color.green, "5. 查看WETH余额和授权"));
    
    const operation = await question("请选择操作 (1-5): ");
    
    switch (operation) {
      case "1": // 购买代币
        await handleBuy(bonding, tokens, selectedSigner, false);
        break;
      case "2": // 出售代币  
        await handleSell(bonding, tokens, selectedSigner, false);
        break;
      case "3": // 用ETH购买代币
        await handleBuy(bonding, tokens, selectedSigner, true);
        break;
      case "4": // 出售代币换ETH
        await handleSell(bonding, tokens, selectedSigner, true);
        break;
      case "5": // 查看WETH余额和授权
        await checkWETHStatus(selectedSigner, bondingAddress);
        break;
      default:
        console.error(colorize(Color.red, "无效的操作选择"));
    }
    
  } catch (error: any) {
    console.error(colorize(Color.red, `操作失败: ${error.message}`));
    console.error(colorize(Color.red, `错误详情: ${error}`));
  }
  
  rl.close();
};

async function handleBuy(bonding: any, tokens: string[], signer: any, useETH: boolean) {
  const tokenIndex = await question("请选择代币索引 (1-" + tokens.length + "): ");
  const selectedToken = tokens[parseInt(tokenIndex) - 1];
  
  if (!selectedToken) {
    console.error(colorize(Color.red, "无效的代币索引"));
    return;
  }
  
  const amount = await question(useETH ? "请输入购买金额 (ETH): " : "请输入购买金额 (WETH): ");
  const amountWei = hre.ethers.parseEther(amount);
  
  const minOutput = await question("请输入最小输出代币数量 (可选，直接回车跳过): ");
  const minOutputWei = minOutput ? hre.ethers.parseEther(minOutput) : 0n;
  
  try {
    console.info(colorize(Color.yellow, `\n准备购买操作...`));
    console.info(colorize(Color.blue, `代币地址: ${selectedToken}`));
    console.info(colorize(Color.blue, `购买金额: ${amount} ${useETH ? 'ETH' : 'WETH'}`));
    console.info(colorize(Color.blue, `最小输出: ${hre.ethers.formatEther(minOutputWei)} TOKEN`));
    
    let tx;
    if (useETH) {
      // 用ETH购买
      tx = await bonding.buyWithETH(selectedToken, minOutputWei, {
        value: amountWei
      });
    } else {
      // 用WETH购买，需要先授权
      const router = await bonding.getRouter();
      const xRouter = await hre.ethers.getContractAt("XRouter", router, signer);
      const wethAddress = await xRouter.assetToken();
      const weth = await hre.ethers.getContractAt("IERC20", wethAddress, signer);
      
      // 检查余额
      const balance = await weth.balanceOf(signer.address);
      if (balance < amountWei) {
        console.error(colorize(Color.red, `WETH余额不足: ${hre.ethers.formatEther(balance)} < ${amount}`));
        return;
      }
      
      // 检查授权
      const allowance = await weth.allowance(signer.address, bondingAddress);
      if (allowance < amountWei) {
        console.info(colorize(Color.yellow, `授权WETH...`));
        const approveTx = await weth.approve(bondingAddress, amountWei);
        await approveTx.wait();
        console.info(colorize(Color.green, `授权成功: ${approveTx.hash}`));
      }
      
      tx = await bonding.buy(amountWei, selectedToken, minOutputWei);
    }
    
    console.info(colorize(Color.yellow, `交易已提交: ${tx.hash}`));
    console.info(colorize(Color.yellow, "等待确认..."));
    
    const receipt = await tx.wait();
    console.info(colorize(Color.green, `✅ 购买成功! Gas使用: ${receipt.gasUsed}`));
    
    // 检查购买后的代币余额
    const token = await hre.ethers.getContractAt("IERC20", selectedToken, signer);
    const newBalance = await token.balanceOf(signer.address);
    console.info(colorize(Color.green, `新的代币余额: ${hre.ethers.formatEther(newBalance)}`));
    
  } catch (error: any) {
    console.error(colorize(Color.red, `购买失败: ${error.message}`));
    
    if (error.message.includes("Token eliminated")) {
      console.error(colorize(Color.red, "原因: 代币已被淘汰"));
    } else if (error.message.includes("Token not trading")) {
      console.error(colorize(Color.red, "原因: 代币未在交易"));
    } else if (error.message.includes("In settlement period")) {
      console.error(colorize(Color.red, "原因: 处于结算期"));
    } else if (error.message.includes("insufficient funds")) {
      console.error(colorize(Color.red, "原因: 余额不足"));
    }
  }
}

async function handleSell(bonding: any, tokens: string[], signer: any, forETH: boolean) {
  const tokenIndex = await question("请选择代币索引 (1-" + tokens.length + "): ");
  const selectedToken = tokens[parseInt(tokenIndex) - 1];
  
  if (!selectedToken) {
    console.error(colorize(Color.red, "无效的代币索引"));
    return;
  }
  
  // 检查用户持有的代币余额
  const token = await hre.ethers.getContractAt("IERC20", selectedToken, signer);
  const userBalance = await token.balanceOf(signer.address);
  
  if (userBalance === 0n) {
    console.error(colorize(Color.red, "您没有持有该代币"));
    return;
  }
  
  console.info(colorize(Color.blue, `您当前持有: ${hre.ethers.formatEther(userBalance)} 代币`));
  
  const amount = await question("请输入出售数量: ");
  const amountWei = hre.ethers.parseEther(amount);
  
  if (amountWei > userBalance) {
    console.error(colorize(Color.red, "出售数量超过持有量"));
    return;
  }
  
  const minOutput = await question("请输入最小输出金额 (可选，直接回车跳过): ");
  const minOutputWei = minOutput ? hre.ethers.parseEther(minOutput) : 0n;
  
  try {
    console.info(colorize(Color.yellow, `\n准备出售操作...`));
    console.info(colorize(Color.blue, `代币地址: ${selectedToken}`));
    console.info(colorize(Color.blue, `出售数量: ${amount} TOKEN`));
    console.info(colorize(Color.blue, `最小输出: ${hre.ethers.formatEther(minOutputWei)} ${forETH ? 'ETH' : 'WETH'}`));
    
    // 检查授权
    const allowance = await token.allowance(signer.address, bondingAddress);
    if (allowance < amountWei) {
      console.info(colorize(Color.yellow, `授权代币...`));
      const approveTx = await token.approve(bondingAddress, amountWei);
      await approveTx.wait();
      console.info(colorize(Color.green, `授权成功: ${approveTx.hash}`));
    }
    
    let tx;
    if (forETH) {
      tx = await bonding.sellForETH(amountWei, selectedToken, minOutputWei);
    } else {
      tx = await bonding.sell(amountWei, selectedToken, minOutputWei);
    }
    
    console.info(colorize(Color.yellow, `交易已提交: ${tx.hash}`));
    console.info(colorize(Color.yellow, "等待确认..."));
    
    const receipt = await tx.wait();
    console.info(colorize(Color.green, `✅ 出售成功! Gas使用: ${receipt.gasUsed}`));
    
    // 检查出售后的余额
    const newTokenBalance = await token.balanceOf(signer.address);
    const newETHBalance = await hre.ethers.provider.getBalance(signer.address);
    
    console.info(colorize(Color.green, `新的代币余额: ${hre.ethers.formatEther(newTokenBalance)}`));
    console.info(colorize(Color.green, `新的ETH余额: ${hre.ethers.formatEther(newETHBalance)}`));
    
  } catch (error: any) {
    console.error(colorize(Color.red, `出售失败: ${error.message}`));
    
    if (error.message.includes("Token eliminated")) {
      console.error(colorize(Color.red, "原因: 代币已被淘汰"));
    } else if (error.message.includes("Token not trading")) {
      console.error(colorize(Color.red, "原因: 代币未在交易"));
    } else if (error.message.includes("In settlement period")) {
      console.error(colorize(Color.red, "原因: 处于结算期"));
    }
  }
}

async function checkWETHStatus(signer: any, bondingAddress: string) {
  try {
    console.info(colorize(Color.blue, "\n=== WETH状态检查 ==="));
    
    // 获取WETH地址
    const bonding = await hre.ethers.getContractAt("Bonding", bondingAddress, signer);
    const router = await bonding.getRouter();
    const xRouter = await hre.ethers.getContractAt("XRouter", router, signer);
    const wethAddress = await xRouter.assetToken();
    
    console.info(colorize(Color.blue, `WETH地址: ${wethAddress}`));
    
    const weth = await hre.ethers.getContractAt("IERC20", wethAddress, signer);
    
    // 检查WETH余额
    const wethBalance = await weth.balanceOf(signer.address);
    console.info(colorize(Color.green, `WETH余额: ${hre.ethers.formatEther(wethBalance)}`));
    
    // 检查ETH余额
    const ethBalance = await hre.ethers.provider.getBalance(signer.address);
    console.info(colorize(Color.green, `ETH余额: ${hre.ethers.formatEther(ethBalance)}`));
    
    // 检查对Bonding合约的授权
    const allowance = await weth.allowance(signer.address, bondingAddress);
    console.info(colorize(Color.green, `Bonding授权额度: ${hre.ethers.formatEther(allowance)}`));
    
    // 如果有ETH但没有WETH，询问是否要转换
    if (ethBalance > hre.ethers.parseEther("0.1") && wethBalance < hre.ethers.parseEther("0.01")) {
      const convert = await question("是否要将ETH转换为WETH? (y/N): ");
      if (convert.toLowerCase() === 'y') {
        const amount = await question("请输入转换金额 (ETH): ");
        const amountWei = hre.ethers.parseEther(amount);
        
        if (amountWei <= ethBalance - hre.ethers.parseEther("0.01")) { // 保留0.01 ETH作为gas
          const wethContract = await hre.ethers.getContractAt("IWETH", wethAddress, signer);
          const tx = await wethContract.deposit({ value: amountWei });
          console.info(colorize(Color.yellow, `转换交易已提交: ${tx.hash}`));
          await tx.wait();
          console.info(colorize(Color.green, `✅ 转换成功!`));
          
          const newWethBalance = await weth.balanceOf(signer.address);
          console.info(colorize(Color.green, `新的WETH余额: ${hre.ethers.formatEther(newWethBalance)}`));
        } else {
          console.error(colorize(Color.red, "转换金额过大，请保留足够的ETH作为gas费"));
        }
      }
    }
    
  } catch (error: any) {
    console.error(colorize(Color.red, `检查WETH状态失败: ${error.message}`));
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  }); 