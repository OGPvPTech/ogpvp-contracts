import { ethers } from "hardhat";

async function main() {
  // 检查网络参数
  const network = process.env.HARDHAT_NETWORK || "hardhat";
  console.log("当前网络:", network);
  
  if (network === "hardhat") {
    console.log("❌ 错误: 请在指定网络上运行此脚本");
    console.log("使用方法: npx hardhat run scripts/interact/set-pump-staking-parameters.ts --network sepolia");
    return;
  }

  // 合约地址 - 请根据 Sepolia 网络上的实际部署地址进行修改
  const PREWAR_STAKING_ADDRESS = "0xEF9A76F48cAAfe656324b51f263F9e7Ac9a691F7";
  const REWARD_POOL = "0x14c3B836917E8781403880463410F4e56F31BF4C";

  // 参数设置
  // 质押开始时间 UTC+8 2025-09-03 14:30:00
  const startTime = 1757502000;
  // 最小质押时间 10 分钟
  const withdrawTime = 600;
  // 质押总时长 5 天
  const duration = 432000;
  // 质押总奖励 4320 个 (需要乘以 10^18 转换为 wei 单位)
  const amount = 4320n * 10n ** 18n;
  // 质押手续费奖励每小时结算一次
  const secondsPerCycle = 3600;
  // 手续费奖励更新者
  const rewardUpdater = "0xF4Ae736B14a7B5FDb803172B242074D6DFe655bb";
  // 奖励池地址 (这里设置为合约本身，您可能需要根据实际情况调整)
  const rewardPool = REWARD_POOL;

  console.log("设置 PreWarStaking 合约的 PumpStaking 参数...");
  console.log("网络:", network);
  console.log("合约地址:", PREWAR_STAKING_ADDRESS);
  console.log("参数详情:");
  console.log("- startTime (质押开始时间):", startTime, "(", new Date(startTime * 1000).toLocaleString("zh-CN", {timeZone: "Asia/Shanghai"}), ")");
  console.log("- withdrawTime (最小质押时间):", withdrawTime, "秒 (", withdrawTime / 60, "分钟)");
  console.log("- duration (质押总时长):", duration, "秒 (", duration / 86400, "天)");
  console.log("- amount (质押总奖励):", amount.toString(), "wei (", ethers.formatEther(amount), "个代币)");
  console.log("- secondsPerCycle (结算周期):", secondsPerCycle, "秒 (", secondsPerCycle / 3600, "小时)");
  console.log("- rewardPool (奖励池地址):", rewardPool);
  console.log("- rewardUpdater (奖励更新者):", rewardUpdater);

  try {
    // 获取合约实例
    const PreWarStakingFactory = await ethers.getContractFactory("PreWarStaking");
    const preWarStaking = PreWarStakingFactory.attach(PREWAR_STAKING_ADDRESS) as any;

    // 检查调用者是否有权限
    const [signer] = await ethers.getSigners();
    console.log("\n调用者地址:", signer.address);
    
    // 检查账户余额
    const balance = await ethers.provider.getBalance(signer.address);
    console.log("账户余额:", ethers.formatEther(balance), "ETH");

    // 检查是否为管理员
    const DEFAULT_ADMIN_ROLE = "0x0000000000000000000000000000000000000000000000000000000000000000";
    const hasAdminRole = await preWarStaking.hasRole(DEFAULT_ADMIN_ROLE, signer.address);
    console.log("是否为管理员:", hasAdminRole);

    if (!hasAdminRole) {
      console.log("❌ 错误: 当前账户没有管理员权限");
      console.log("请使用具有管理员权限的账户来执行此操作");
      return;
    }

    console.log("✅ 权限验证通过，开始设置参数...");

    // 调用 setPumpStakingParameters 函数
    const tx = await preWarStaking.setPumpStakingParameters(
      startTime,
      withdrawTime,
      duration,
      amount,
      secondsPerCycle,
      rewardPool,
      rewardUpdater
    );

    console.log("交易已发送，交易哈希:", tx.hash);
    console.log("等待交易确认...");

    // 等待交易确认
    const receipt = await tx.wait();
    if (!receipt) {
      throw new Error("交易收据为空");
    }
    console.log("✅ 交易确认成功！");
    console.log("区块号:", receipt.blockNumber);
    console.log("Gas 使用量:", receipt.gasUsed.toString());
    console.log("Gas 价格:", ethers.formatUnits(receipt.gasPrice || 0n, "gwei"), "Gwei");
    console.log("总费用:", ethers.formatEther((receipt.gasUsed * (receipt.gasPrice || 0n))), "ETH");

    // 验证参数是否设置成功
    console.log("\n验证参数设置结果:");
    const actualStartTime = await preWarStaking.pumpStakingStartTime();
    const actualWithdrawTime = await preWarStaking.pumpStakingWithdrawTime();
    const actualDuration = await preWarStaking.pumpStakingDuration();
    const actualAmount = await preWarStaking.pumpStakingAmount();
    const actualSecondsPerCycle = await preWarStaking.pumpStakingSecondsPerCycle();
    const actualRewardPool = await preWarStaking.pumpStakingRewardPool();
    const actualRewardUpdater = await preWarStaking.pumpStakingRewardUpdater();

    console.log("实际设置的参数:");
    console.log("- startTime:", actualStartTime.toString());
    console.log("- withdrawTime:", actualWithdrawTime.toString());
    console.log("- duration:", actualDuration.toString());
    console.log("- amount:", actualAmount.toString());
    console.log("- secondsPerCycle:", actualSecondsPerCycle.toString());
    console.log("- rewardPool:", actualRewardPool);
    console.log("- rewardUpdater:", actualRewardUpdater);

    // 检查参数是否匹配
    const isStartTimeMatch = actualStartTime.toString() === startTime.toString();
    const isWithdrawTimeMatch = actualWithdrawTime.toString() === withdrawTime.toString();
    const isDurationMatch = actualDuration.toString() === duration.toString();
    const isAmountMatch = actualAmount.toString() === amount.toString();
    const isSecondsPerCycleMatch = actualSecondsPerCycle.toString() === secondsPerCycle.toString();
    const isRewardPoolMatch = actualRewardPool === rewardPool;
    const isRewardUpdaterMatch = actualRewardUpdater === rewardUpdater;

    if (isStartTimeMatch && isWithdrawTimeMatch && isDurationMatch && 
        isAmountMatch && isSecondsPerCycleMatch && isRewardPoolMatch && isRewardUpdaterMatch) {
      console.log("✅ 所有参数设置成功！");
    } else {
      console.log("❌ 部分参数设置失败，请检查:");
      if (!isStartTimeMatch) console.log("- startTime 不匹配");
      if (!isWithdrawTimeMatch) console.log("- withdrawTime 不匹配");
      if (!isDurationMatch) console.log("- duration 不匹配");
      if (!isAmountMatch) console.log("- amount 不匹配");
      if (!isSecondsPerCycleMatch) console.log("- secondsPerCycle 不匹配");
      if (!isRewardPoolMatch) console.log("- rewardPool 不匹配");
      if (!isRewardUpdaterMatch) console.log("- rewardUpdater 不匹配");
    }

  } catch (error) {
    console.error("❌ 设置参数时发生错误:");
    if (error instanceof Error) {
      console.error("错误信息:", error.message);
      if (error.message.includes("insufficient funds")) {
        console.error("💡 提示: 账户余额不足，请确保有足够的 ETH 支付 Gas 费用");
      } else if (error.message.includes("nonce")) {
        console.error("💡 提示: Nonce 错误，请等待之前的交易确认或手动调整");
      } else if (error.message.includes("revert")) {
        console.error("💡 提示: 合约调用被回滚，请检查参数和权限");
      }
    }
    console.error("完整错误:", error);
  }
}

// 执行主函数
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
