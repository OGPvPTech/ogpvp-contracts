import { ethers } from "hardhat";
import { PreWarStaking, RewardPool } from "../../../typechain-types";
import { inputConfirm } from "../../../lib/input";

async function main() {
  // 检查调用者是否有权限
  const [signer] = await ethers.getSigners();
  console.log("\n调用者地址: ", signer.address);

  // 检查账户余额
  const balance = await ethers.provider.getBalance(signer.address);
  console.log("调用者余额: ", ethers.formatEther(balance), "ETH");

  // 合约地址 - 请根据 Sepolia 网络上的实际部署地址进行修改
  const PREWAR_STAKING_ADDRESS = "0x68145A78F96146AE9d2696a223C843bb2aD85FEe";
  const REWARD_POOL = "0xc6121e8b89bBA43D314d900e3cCBf842cFC3Fd2E";
  console.log("PreWarStaking 合约地址: ", PREWAR_STAKING_ADDRESS);
  console.log("RewardPool 合约地址: ", REWARD_POOL);
  if (!inputConfirm("Confirm? ")) {
    console.warn("Abort");
    return;
  }

  // 获取 PreWarStaking 合约实例
  const PreWarStakingFactory = await ethers.getContractFactory("PreWarStaking");
  const preWarStaking = PreWarStakingFactory.attach(PREWAR_STAKING_ADDRESS) as PreWarStaking;

  // 获取 RewardPool 合约实例
  const RewardPoolFactory = await ethers.getContractFactory("RewardPool");
  const RewardPool = RewardPoolFactory.attach(REWARD_POOL) as RewardPool;

  // 获取十个 PumpStaking 合约地址
  const allPumpStakingAddresses = await preWarStaking.getAllPumpStakingAddresses();
  const allPumpStakingAddressesArr = Array.from(allPumpStakingAddresses);
  console.log("从 PreWarStaking 合约调用获取十个 PumpStaking 合约地址: ", allPumpStakingAddressesArr);

  // 设置 PumpStaking 地址白名单，以便用户解押时可以从 RewardPool 合约拿取对应的手续费奖励收益
  const tx = await RewardPool.setClaimStakingRewardWhitelist(allPumpStakingAddressesArr, true);
  console.log("完成在 RewardPool 合约设置 PumpStaking 地址白名单, txHash: ", tx.hash);
}

// 执行主函数
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
