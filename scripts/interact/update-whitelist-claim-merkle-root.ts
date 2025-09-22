import { ethers } from "hardhat";
import { Color, colorize } from "../../lib/utils";
import { inputConfirm } from "../../lib/input";

async function main() {
  // 检查网络参数
  const network = process.env.HARDHAT_NETWORK || "hardhat";
  console.log("当前网络:", network);
  
  if (network === "hardhat") {
    console.log("❌ 错误: 请在指定网络上运行此脚本");
    console.log("使用方法: npx hardhat run scripts/interact/update-whitelist-claim-merkle-root.ts --network sepolia");
    return;
  }

  // 从环境变量获取合约地址和新的 Merkle Root
  const contractAddress = "0x8E5A72a4bAc361aaE7080D85Cff7C1b3C4F8437f";
  const newMerkleRoot = "0xc06c76fd3b6e7ad5975eea0d630f230dad04c4c26f8a363ff97645c88f0b697b";

  if (!contractAddress) {
    console.log("❌ 错误: 请设置 CONTRACT_ADDRESS 环境变量");
    console.log("使用方法: CONTRACT_ADDRESS=0x... NEW_MERKLE_ROOT=0x... npx hardhat run scripts/interact/update-whitelist-claim-merkle-root.ts --network sepolia");
    return;
  }

  if (!newMerkleRoot) {
    console.log("❌ 错误: 请设置 NEW_MERKLE_ROOT 环境变量");
    console.log("使用方法: CONTRACT_ADDRESS=0x... NEW_MERKLE_ROOT=0x... npx hardhat run scripts/interact/update-whitelist-claim-merkle-root.ts --network sepolia");
    return;
  }

  // 验证 Merkle Root 格式
  if (!ethers.isHexString(newMerkleRoot, 32)) {
    console.log("❌ 错误: NEW_MERKLE_ROOT 必须是有效的 32 字节十六进制字符串 (0x...)");
    return;
  }

  console.log("============================================================");
  console.log("============ 更新 WhitelistClaim Merkle Root ==============");
  console.log("============================================================");
  console.log("网络:", network);
  console.log("合约地址:", contractAddress);
  console.log("新的 Merkle Root:", newMerkleRoot);

  // 确认操作
  if (!inputConfirm("确认更新 Merkle Root? ")) {
    console.warn("操作已取消");
    return;
  }

  try {
    // 获取部署者账户
    const [deployer] = await ethers.getSigners();
    console.log("部署者地址:", deployer.address);

    // 获取合约实例
    const WhitelistClaimFactory = await ethers.getContractFactory("WhitelistClaimETH");
    const whitelistClaim = WhitelistClaimFactory.attach(contractAddress);

    // 检查当前 Merkle Root
    const currentMerkleRoot = await whitelistClaim.merkleRoot();
    console.log("当前 Merkle Root:", currentMerkleRoot);

    // 检查合约所有者
    const owner = await whitelistClaim.owner();
    console.log("合约所有者:", owner);
    
    if (owner.toLowerCase() !== deployer.address.toLowerCase()) {
      console.log("❌ 错误: 当前账户不是合约所有者，无法执行更新操作");
      return;
    }

    // 执行更新 Merkle Root
    console.log("正在更新 Merkle Root...");
    const tx = await whitelistClaim.updateMerkleRoot(newMerkleRoot);
    console.log("交易哈希:", tx.hash);
    
    // 等待交易确认
    console.log("等待交易确认...");
    const receipt = await tx.wait();
    console.log("交易已确认，区块号:", receipt?.blockNumber);

    // 验证更新结果
    const updatedMerkleRoot = await whitelistClaim.merkleRoot();
    console.log("更新后的 Merkle Root:", updatedMerkleRoot);

    if (updatedMerkleRoot === newMerkleRoot) {
      console.log(colorize(Color.green, "✅ Merkle Root 更新成功!"));
    } else {
      console.log(colorize(Color.red, "❌ Merkle Root 更新失败，值不匹配"));
    }

  } catch (error) {
    console.error("❌ 更新 Merkle Root 时发生错误:", error);
    
    // 提供更详细的错误信息
    if (error instanceof Error) {
      if (error.message.includes("Ownable: caller is not the owner")) {
        console.log("💡 提示: 当前账户不是合约所有者");
      } else if (error.message.includes("WhitelistClaimETH: failed to send funds")) {
        console.log("💡 提示: 合约资金发送失败");
      } else if (error.message.includes("insufficient funds")) {
        console.log("💡 提示: 账户余额不足");
      } else if (error.message.includes("gas")) {
        console.log("💡 提示: Gas 相关错误，请检查 Gas 设置");
      }
    }
  }
}

// 执行主函数
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
