import hre, { ethers } from "hardhat";
import { expect } from "chai";
import { loadFixture, time } from "@nomicfoundation/hardhat-toolbox/network-helpers";
import { deployMajorToken, deployPumpStakingForTest } from "../../lib/deploy";

const amount10 = "10000000000000000000";
const amount50 = "50000000000000000000";
const amount100 = "100000000000000000000";
const amount259200 = "259200000000000000000000";
const amount100000 = "100000000000000000000000";
const secondsPerCycle = 86400;
const withdrawTime = 1; //10 s 

describe("PumpStaking", function () {
    async function basicFixture() {
        const [owner, alice, bob, kangkang] = await hre.ethers.getSigners();

        const stakingToken = await deployMajorToken(owner.address, owner.address);
        const erc20RewardToken = await deployMajorToken(owner.address, owner.address);

        await stakingToken.transfer(alice, amount100000);
        await stakingToken.transfer(bob, amount100000);
        await stakingToken.transfer(kangkang, amount100000);

        let latestBlock = await hre.ethers.provider.getBlock("latest");
        let startTime = latestBlock?.timestamp || 0;
        startTime += 10; // 10 s to go
        // console.log("startTime: ", startTime);
        const erc20RewardDuration = 100; // 100 s
        const erc20RewardAmount = amount100;

        const rewardPool = kangkang;//testing

        const pumpStaking = await deployPumpStakingForTest(owner, stakingToken, erc20RewardToken, startTime, withdrawTime, erc20RewardDuration, erc20RewardAmount, secondsPerCycle, rewardPool, owner);

        return { owner, alice, bob, kangkang, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking };
    }

    it("Two mode: AliceTest stake and withdraw in three day", async function () {
        const [owner, alice, bob, kangkang] = await hre.ethers.getSigners();

        const stakingToken = await deployMajorToken(owner.address, owner.address);
        const erc20RewardToken = await deployMajorToken(owner.address, owner.address);

        await stakingToken.transfer(alice, amount100000);
        await stakingToken.transfer(bob, amount100000);
        await stakingToken.transfer(kangkang, amount100000);

        let latestBlock = await hre.ethers.provider.getBlock("latest");
        let startTime = latestBlock?.timestamp || 0;
        startTime += 10; // 10 s to go
        const withdrawTime = 600; // 10 m
        // console.log("startTime: ", startTime);
        const erc20RewardDuration = 259200; // 259200 s = 3 day
        const erc20RewardAmount = amount259200;

        const rewardPool = kangkang;//testing

        const pumpStaking = await deployPumpStakingForTest(owner, stakingToken, erc20RewardToken, startTime, withdrawTime, erc20RewardDuration, erc20RewardAmount, secondsPerCycle, rewardPool, owner);

        await erc20RewardToken.transfer(pumpStaking, erc20RewardAmount);
        await expect(pumpStaking.connect(alice).withdrawToken(erc20RewardToken, erc20RewardAmount)).to.be.revertedWith("Ownable: caller is not the owner");
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);
        await stakingToken.connect(bob).approve(pumpStaking, amount100000);
        await stakingToken.connect(kangkang).approve(pumpStaking, amount100000);

        // arrival startTime
        await time.increaseTo(startTime);

        // it's been 12 hours
        await time.increase(BigInt(12) * BigInt(3600) - BigInt(1)); // 11:59:59
        await pumpStaking.connect(alice).stake(amount100); // 12:00:00

        expect(await pumpStaking.getTotalStakeAmount()).equal(amount100);

        let getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice)
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);
        await expect(pumpStaking.withdrawToken(stakingToken, amount100 + 1)).to.be.revertedWith("PumpStaking: invalid amount");

        // one more hour
        await time.increase(BigInt(1) * BigInt(3600) - BigInt(2)); // 12:59:59
        await pumpStaking.connect(bob).stake(amount100); // 13:00:00
        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("3600000000000000000000");

        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice)
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("3600000000000000000000");
        expect(getUserStakeInfo.nativeReward).to.equal(0);


        // one more hour
        await time.increase(BigInt(1) * BigInt(3600) - BigInt(1)); // 13:59:59
        await pumpStaking.connect(kangkang).stake(amount100); // 14:00:00
        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("5400000000000000000000");

        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice)
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("5400000000000000000000");
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        expect(await pumpStaking.getUserPendingErc20Reward(bob)).to.equal("1800000000000000000000");

        getUserStakeInfo = await pumpStaking.getUserStakeInfo(bob)
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("1800000000000000000000");
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        let getTimeInfoForUpdateNativeReward = await pumpStaking.getTimeInfoForUpdateNativeReward();
        expect(getTimeInfoForUpdateNativeReward[0]).to.equal(0);
        expect(getTimeInfoForUpdateNativeReward[1]).to.equal(startTime);
        let getTimesInfoForUpdateNativeReward = await pumpStaking.getTimesInfoForUpdateNativeReward()
        expect(getTimesInfoForUpdateNativeReward[0].length).to.equal(0);

        let getYesterdayRewardAmount = await pumpStaking.getYesterdayRewardInfo();
        let yesterdayErc20Reward = BigInt(0);
        expect(getYesterdayRewardAmount[0]).equal(yesterdayErc20Reward);
        expect(getYesterdayRewardAmount[1]).equal(0);

        //
        const day1 = 1;
        const day2 = 2;
        const day3 = 3;
        const day4 = 4;
        const feeAmount1 = ethers.parseEther("0.8");

        // ten more hours,one day over
        await time.increase(BigInt(10) * BigInt(3600)); // 24:00:00

        getTimeInfoForUpdateNativeReward = await pumpStaking.getTimeInfoForUpdateNativeReward();
        expect(getTimeInfoForUpdateNativeReward[0]).to.equal(day1);
        expect(getTimeInfoForUpdateNativeReward[1]).to.equal(startTime + (day1 * secondsPerCycle));
        getTimesInfoForUpdateNativeReward = await pumpStaking.getTimesInfoForUpdateNativeReward()
        expect(getTimesInfoForUpdateNativeReward[0][0]).to.equal(day1);
        expect(getTimesInfoForUpdateNativeReward[1][0]).to.equal(startTime + (day1 * secondsPerCycle));

        await owner.sendTransaction({//1
            to: pumpStaking.target,
            value: feeAmount1,
        });
        await expect(pumpStaking.updateNativeReward(0, feeAmount1)).to.be.revertedWith("PumpStaking: day is zero");//2
        await pumpStaking.updateNativeReward(day1, feeAmount1) //3
        await expect(pumpStaking.updateNativeReward(day1, feeAmount1)).to.be.revertedWith("PumpStaking: native reward has updated");//4

        getYesterdayRewardAmount = await pumpStaking.getYesterdayRewardInfo();
        yesterdayErc20Reward = BigInt(amount259200) / BigInt(erc20RewardDuration) * BigInt(secondsPerCycle);
        expect(getYesterdayRewardAmount[0]).equal(yesterdayErc20Reward);
        expect(getYesterdayRewardAmount[1]).equal(feeAmount1);

        const integral1 = BigInt(12) * BigInt(3600) * BigInt(amount100) + BigInt(11) * BigInt(3600) * BigInt(amount100) + BigInt(10) * BigInt(3600) * BigInt(amount100);
        // console.log("integral1: ", integral1)
        const pendingReward1 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward1[0][0]).equal(feeAmount1 * BigInt(12) / BigInt(33));
        expect(pendingReward1[1]).equal(feeAmount1 * BigInt(12) / BigInt(33));
        let rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo[1]).equal(integral1);

        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice)
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("17401333333333333333300");
        expect(getUserStakeInfo.nativeReward).to.equal(feeAmount1 * BigInt(12) / BigInt(33));

        // two day over
        await time.increase(BigInt(24) * BigInt(3600) - BigInt(4)); // 24:00:00

        getTimeInfoForUpdateNativeReward = await pumpStaking.getTimeInfoForUpdateNativeReward();
        expect(getTimeInfoForUpdateNativeReward[0]).to.equal(day2);
        expect(getTimeInfoForUpdateNativeReward[1]).to.equal(startTime + (day2 * secondsPerCycle));
        getTimesInfoForUpdateNativeReward = await pumpStaking.getTimesInfoForUpdateNativeReward()
        expect(getTimesInfoForUpdateNativeReward[0][1]).to.equal(day2);
        expect(getTimesInfoForUpdateNativeReward[1][1]).to.equal(startTime + (day2 * secondsPerCycle));

        const feeAmount2 = ethers.parseEther("0.5");
        await owner.sendTransaction({//1
            to: pumpStaking.target,
            value: feeAmount2,
        });
        await pumpStaking.updateNativeReward(day2, feeAmount2)//2

        getYesterdayRewardAmount = await pumpStaking.getYesterdayRewardInfo();
        yesterdayErc20Reward = BigInt(amount259200) / BigInt(erc20RewardDuration) * BigInt(secondsPerCycle);
        expect(getYesterdayRewardAmount[0]).equal(yesterdayErc20Reward);
        expect(getYesterdayRewardAmount[1]).equal(feeAmount2);

        const integral2 = BigInt(24) * BigInt(3600) * BigInt(amount100) * BigInt(3);
        // console.log("integral2: ", integral2)
        const pendingReward2 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward2[0][0]).equal(feeAmount1 * BigInt(12) / BigInt(33));
        expect(pendingReward2[0][1]).equal(feeAmount2 / BigInt(3));
        expect(pendingReward2[1]).equal(feeAmount1 * BigInt(12) / BigInt(33) + feeAmount2 / BigInt(3));
        rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo[1]).equal(integral2);

        // 第四天结束手续费奖励
        const nativeRewardFinishTime = BigInt(startTime) + BigInt(96) * BigInt(3600);
        await pumpStaking.updateNativeRewardFinishTime(nativeRewardFinishTime); // 24:00:00//3
        // await pumpStaking.updateStakeFinishTime(nativeRewardFinishTime);

        // three over day
        await time.increase(BigInt(24) * BigInt(3600) - BigInt(3)); // 24:00:00
        getTimeInfoForUpdateNativeReward = await pumpStaking.getTimeInfoForUpdateNativeReward();
        expect(getTimeInfoForUpdateNativeReward[0]).to.equal(day3);
        expect(getTimeInfoForUpdateNativeReward[1]).to.equal(startTime + (day3 * secondsPerCycle));
        getTimesInfoForUpdateNativeReward = await pumpStaking.getTimesInfoForUpdateNativeReward()
        expect(getTimesInfoForUpdateNativeReward[0][0]).to.equal(day1);
        expect(getTimesInfoForUpdateNativeReward[1][0]).to.equal(startTime + (day1 * secondsPerCycle));
        expect(getTimesInfoForUpdateNativeReward[0][1]).to.equal(day2);
        expect(getTimesInfoForUpdateNativeReward[1][1]).to.equal(startTime + (day2 * secondsPerCycle));
        expect(getTimesInfoForUpdateNativeReward[0][2]).to.equal(day3);
        expect(getTimesInfoForUpdateNativeReward[1][2]).to.equal(startTime + (day3 * secondsPerCycle));

        const feeAmount3 = ethers.parseEther("0.9");
        await owner.sendTransaction({//1
            to: pumpStaking.target,
            value: feeAmount3,
        });
        await pumpStaking.updateNativeReward(day3, feeAmount3);//2

        getYesterdayRewardAmount = await pumpStaking.getYesterdayRewardInfo();
        yesterdayErc20Reward = BigInt(amount259200) / BigInt(erc20RewardDuration) * BigInt(secondsPerCycle);
        expect(getYesterdayRewardAmount[0]).equal(yesterdayErc20Reward);
        expect(getYesterdayRewardAmount[1]).equal(feeAmount3);

        const integral3 = BigInt(24) * BigInt(3600) * BigInt(amount100) * BigInt(3);
        // console.log("integral3: ", integral3)
        let pendingReward3 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward3[0][0]).equal(feeAmount1 * BigInt(12) / BigInt(33));
        expect(pendingReward3[0][1]).equal(feeAmount2 / BigInt(3));
        expect(pendingReward3[0][2]).equal(feeAmount3 / BigInt(3));
        expect(pendingReward3[1]).equal(feeAmount1 * BigInt(12) / BigInt(33) + feeAmount2 / BigInt(3) + feeAmount3 / BigInt(3));
        expect(await pumpStaking.getUserNativeTotalReward(alice.address)).equal(0);
        rewardInfo = await pumpStaking.nativeRewardInfo(day3);
        expect(rewardInfo[1]).equal(integral3);

        // four over day
        await time.increase(BigInt(24) * BigInt(3600) - BigInt(2)); // 24:00:00

        getTimeInfoForUpdateNativeReward = await pumpStaking.getTimeInfoForUpdateNativeReward();
        expect(getTimeInfoForUpdateNativeReward[0]).to.equal(day4);
        expect(getTimeInfoForUpdateNativeReward[1]).to.equal(startTime + (day4 * secondsPerCycle));
        getTimesInfoForUpdateNativeReward = await pumpStaking.getTimesInfoForUpdateNativeReward()
        expect(getTimesInfoForUpdateNativeReward[0][0]).to.equal(day1);
        expect(getTimesInfoForUpdateNativeReward[1][0]).to.equal(startTime + (day1 * secondsPerCycle));
        expect(getTimesInfoForUpdateNativeReward[0][1]).to.equal(day2);
        expect(getTimesInfoForUpdateNativeReward[1][1]).to.equal(startTime + (day2 * secondsPerCycle));
        expect(getTimesInfoForUpdateNativeReward[0][2]).to.equal(day3);
        expect(getTimesInfoForUpdateNativeReward[1][2]).to.equal(startTime + (day3 * secondsPerCycle));
        expect(getTimesInfoForUpdateNativeReward[0][3]).to.equal(day4);
        expect(getTimesInfoForUpdateNativeReward[1][3]).to.equal(startTime + (day4 * secondsPerCycle));

        const feeAmount4 = ethers.parseEther("1");
        await owner.sendTransaction({//1
            to: pumpStaking.target,
            value: feeAmount4,
        });
        await pumpStaking.updateNativeReward(day4, feeAmount4);//2
        getTimeInfoForUpdateNativeReward = await pumpStaking.getTimeInfoForUpdateNativeReward();
        expect(getTimeInfoForUpdateNativeReward[0]).to.equal(day4);
        expect(getTimeInfoForUpdateNativeReward[1]).to.equal(startTime + (day4 * secondsPerCycle));
        getTimesInfoForUpdateNativeReward = await pumpStaking.getTimesInfoForUpdateNativeReward()
        expect(getTimesInfoForUpdateNativeReward[0][0]).to.equal(day1);
        expect(getTimesInfoForUpdateNativeReward[1][0]).to.equal(startTime + (day1 * secondsPerCycle));
        expect(getTimesInfoForUpdateNativeReward[0][1]).to.equal(day2);
        expect(getTimesInfoForUpdateNativeReward[1][1]).to.equal(startTime + (day2 * secondsPerCycle));
        expect(getTimesInfoForUpdateNativeReward[0][2]).to.equal(day3);
        expect(getTimesInfoForUpdateNativeReward[1][2]).to.equal(startTime + (day3 * secondsPerCycle));
        expect(getTimesInfoForUpdateNativeReward[0][3]).to.equal(day4);
        expect(getTimesInfoForUpdateNativeReward[1][3]).to.equal(startTime + (day4 * secondsPerCycle));

        getYesterdayRewardAmount = await pumpStaking.getYesterdayRewardInfo();
        expect(getYesterdayRewardAmount[0]).equal(0);//should 0
        expect(getYesterdayRewardAmount[1]).equal(feeAmount4);

        const integral4 = BigInt(24) * BigInt(3600) * BigInt(amount100) * BigInt(3);
        // console.log("integral3: ", integral3)
        let pendingReward4 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward4[0][0]).equal(feeAmount1 * BigInt(12) / BigInt(33));
        expect(pendingReward4[0][1]).equal(feeAmount2 / BigInt(3));
        expect(pendingReward4[0][2]).equal(feeAmount3 / BigInt(3));
        expect(pendingReward4[0][3]).equal(feeAmount4 / BigInt(3));
        expect(pendingReward4[1]).equal(feeAmount1 * BigInt(12) / BigInt(33) + feeAmount2 / BigInt(3) + feeAmount3 / BigInt(3) + feeAmount4 / BigInt(3));
        expect(await pumpStaking.getUserNativeTotalReward(alice.address)).equal(0);
        rewardInfo = await pumpStaking.nativeRewardInfo(day4);
        expect(rewardInfo[1]).equal(integral4);

        // ending 前12个小时没有奖励 43200000000000000000000
        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("75000000000000000000000");
        expect(await pumpStaking.getUserPendingErc20Reward(bob)).to.equal("71400000000000000000000");
        expect(await pumpStaking.getUserPendingErc20Reward(kangkang)).to.equal("69600000000000000000000");

        // await expect(pumpStaking.connect(alice).stake(amount100)).to.be.revertedWith("PumpStaking: it's already finished");
        await expect(pumpStaking.connect(alice).withdrawAndClaim()).to.emit(pumpStaking, "XPumpWithdrawAndClaim").withArgs(alice.address, stakingToken.target, amount100, "75000000000000000000000", pendingReward4[1]);
        pendingReward4 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward4[0][0]).equal(0);
        expect(pendingReward4[0][1]).equal(0);
        expect(pendingReward4[0][2]).equal(0);
        expect(pendingReward4[0][3]).equal(0);
        expect(pendingReward4[1]).equal(0);
        expect(await pumpStaking.getUserNativeTotalReward(alice.address)).equal(feeAmount1 * BigInt(12) / BigInt(33) + feeAmount2 / BigInt(3) + feeAmount3 / BigInt(3) + feeAmount4 / BigInt(3));

        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice)
        expect(getUserStakeInfo.stakeAmount).to.equal(0);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);
        // 
        const nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(nativeRewardUserIntegralInfo.reward).equal(feeAmount1 * BigInt(12) / BigInt(33));

        const nativeRewardInfo = await pumpStaking.nativeRewardInfo(day1)
        expect(nativeRewardInfo[1]).equal(integral1);

        const userIntegralInfo2 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day2);
        expect(userIntegralInfo2.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        expect(userIntegralInfo2.reward).equal(feeAmount2 / BigInt(3));

        const rewardInfo2 = await pumpStaking.nativeRewardInfo(day2)
        expect(rewardInfo2[1]).equal(integral2);

        const userIntegralInfo3 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day3);
        expect(userIntegralInfo3.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        expect(userIntegralInfo3.reward).equal(feeAmount3 / BigInt(3));

        const rewardInfo3 = await pumpStaking.nativeRewardInfo(day3)
        expect(rewardInfo3[1]).equal(integral3);

        const userIntegralInfo4 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day4);
        expect(userIntegralInfo4.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        expect(userIntegralInfo4.reward).equal(feeAmount4 / BigInt(3));

        const rewardInfo4 = await pumpStaking.nativeRewardInfo(day4)
        expect(rewardInfo4[1]).equal(integral4);

        expect(await pumpStaking.getTotalStakeAmount()).equal(BigInt(amount100) * BigInt(2));
        expect(await erc20RewardToken.balanceOf(pumpStaking)).equal("184200000000000000000000");


        let bobpendingReward4 = await pumpStaking.getUserPendingNativeReward(bob.address);
        expect(bobpendingReward4[0][0]).equal(feeAmount1 * BigInt(11) / BigInt(33));
        expect(bobpendingReward4[0][1]).equal(feeAmount2 / BigInt(3));
        expect(bobpendingReward4[0][2]).equal(feeAmount3 / BigInt(3));
        expect(bobpendingReward4[0][3]).equal(feeAmount4 / BigInt(3));
        expect(bobpendingReward4[1]).equal(feeAmount1 * BigInt(11) / BigInt(33) + feeAmount2 / BigInt(3) + feeAmount3 / BigInt(3) + feeAmount4 / BigInt(3));
        await expect(pumpStaking.connect(bob).withdrawAndClaim()).to.emit(pumpStaking, "XPumpWithdrawAndClaim").withArgs(bob.address, stakingToken.target, amount100, "71400000000000000000000", bobpendingReward4[1]);
        bobpendingReward4 = await pumpStaking.getUserPendingNativeReward(bob.address);
        expect(bobpendingReward4[0][0]).equal(0);
        expect(bobpendingReward4[0][1]).equal(0);
        expect(bobpendingReward4[0][2]).equal(0);
        expect(bobpendingReward4[0][3]).equal(0);
        expect(bobpendingReward4[1]).equal(0);

        expect(await pumpStaking.getTotalStakeAmount()).equal(amount100);
        expect(await erc20RewardToken.balanceOf(pumpStaking)).equal("112800000000000000000000");
    })

    it("Two mode: AliceTest stake and withdraw in three day", async function () {
        const [owner, alice, bob, kangkang] = await hre.ethers.getSigners();

        const stakingToken = await deployMajorToken(owner.address, owner.address);
        const erc20RewardToken = await deployMajorToken(owner.address, owner.address);

        await stakingToken.transfer(alice, amount100000);
        await stakingToken.transfer(bob, amount100000);
        await stakingToken.transfer(kangkang, amount100000);

        const latestBlock = await hre.ethers.provider.getBlock("latest");
        let startTime = latestBlock?.timestamp || 0;
        startTime += 10; // 10 s to go
        const withdrawTime = 600; // 10 m
        // console.log("startTime: ", startTime);
        const erc20RewardDuration = 259200; // 259200 s = 3 day
        const erc20RewardAmount = amount259200;

        const rewardPool = kangkang;//testing

        const pumpStaking = await deployPumpStakingForTest(owner, stakingToken, erc20RewardToken, startTime, withdrawTime, erc20RewardDuration, erc20RewardAmount, secondsPerCycle, rewardPool, owner);

        await erc20RewardToken.transfer(pumpStaking, erc20RewardAmount);
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);
        await stakingToken.connect(bob).approve(pumpStaking, amount100000);
        await stakingToken.connect(kangkang).approve(pumpStaking, amount100000);

        // arrival startTime
        await time.increaseTo(startTime);

        // it's been 12 hours
        await time.increase(BigInt(12) * BigInt(3600) - BigInt(1)); // 11:59:59
        await pumpStaking.connect(alice).stake(amount100); // 12:00:00

        expect(await pumpStaking.getTotalStakeAmount()).equal(amount100);

        let getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice)
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        // one more hour
        await time.increase(BigInt(1) * BigInt(3600) - BigInt(1)); // 12:59:59
        await pumpStaking.connect(bob).stake(amount100); // 13:00:00
        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("3600000000000000000000");

        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice)
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("3600000000000000000000");
        expect(getUserStakeInfo.nativeReward).to.equal(0);


        // one more hour
        await time.increase(BigInt(1) * BigInt(3600) - BigInt(1)); // 13:59:59
        await pumpStaking.connect(kangkang).stake(amount100); // 14:00:00
        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("5400000000000000000000");

        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice)
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("5400000000000000000000");
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        expect(await pumpStaking.getUserPendingErc20Reward(bob)).to.equal("1800000000000000000000");

        getUserStakeInfo = await pumpStaking.getUserStakeInfo(bob)
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("1800000000000000000000");
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        let getTimeInfoForUpdateNativeReward = await pumpStaking.getTimeInfoForUpdateNativeReward();
        expect(getTimeInfoForUpdateNativeReward[0]).to.equal(0);
        expect(getTimeInfoForUpdateNativeReward[1]).to.equal(startTime);

        let getYesterdayRewardAmount = await pumpStaking.getYesterdayRewardInfo();
        let yesterdayErc20Reward = BigInt(0);
        expect(getYesterdayRewardAmount[0]).equal(yesterdayErc20Reward);
        expect(getYesterdayRewardAmount[1]).equal(0);

        //
        const day1 = 1;
        const day2 = 2;
        const day3 = 3;
        const feeAmount1 = ethers.parseEther("0.8");

        // ten more hours
        await time.increase(BigInt(10) * BigInt(3600)); // 24:00:00
        getTimeInfoForUpdateNativeReward = await pumpStaking.getTimeInfoForUpdateNativeReward();
        expect(getTimeInfoForUpdateNativeReward[0]).to.equal(day1);
        expect(getTimeInfoForUpdateNativeReward[1]).to.equal(startTime + (day1 * secondsPerCycle));
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount1,
        });
        await expect(pumpStaking.updateNativeReward(0, feeAmount1)).to.be.revertedWith("PumpStaking: day is zero");
        await pumpStaking.updateNativeReward(day1, feeAmount1)
        await expect(pumpStaking.updateNativeReward(day1, feeAmount1)).to.be.revertedWith("PumpStaking: native reward has updated");

        getYesterdayRewardAmount = await pumpStaking.getYesterdayRewardInfo();
        yesterdayErc20Reward = BigInt(amount259200) / BigInt(erc20RewardDuration) * BigInt(secondsPerCycle);
        expect(getYesterdayRewardAmount[0]).equal(yesterdayErc20Reward);
        expect(getYesterdayRewardAmount[1]).equal(feeAmount1);

        const integral1 = BigInt(12) * BigInt(3600) * BigInt(amount100) + BigInt(11) * BigInt(3600) * BigInt(amount100) + BigInt(10) * BigInt(3600) * BigInt(amount100);
        // console.log("integral1: ", integral1)
        const pendingReward1 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward1[0][0]).equal(feeAmount1 * BigInt(12) / BigInt(33));
        expect(pendingReward1[1]).equal(feeAmount1 * BigInt(12) / BigInt(33));
        let rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo[1]).equal(integral1);

        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice)
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("17401333333333333333300");
        expect(getUserStakeInfo.nativeReward).to.equal(feeAmount1 * BigInt(12) / BigInt(33));

        // one more day
        await time.increase(BigInt(24) * BigInt(3600)); // 24:00:00
        getTimeInfoForUpdateNativeReward = await pumpStaking.getTimeInfoForUpdateNativeReward();
        expect(getTimeInfoForUpdateNativeReward[0]).to.equal(day2);
        expect(getTimeInfoForUpdateNativeReward[1]).to.equal(startTime + (day2 * secondsPerCycle));

        const feeAmount2 = ethers.parseEther("0.5");
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount2,
        });
        await pumpStaking.updateNativeReward(day2, feeAmount2)

        getYesterdayRewardAmount = await pumpStaking.getYesterdayRewardInfo();
        yesterdayErc20Reward = BigInt(amount259200) / BigInt(erc20RewardDuration) * BigInt(secondsPerCycle);
        expect(getYesterdayRewardAmount[0]).equal(yesterdayErc20Reward);
        expect(getYesterdayRewardAmount[1]).equal(feeAmount2);

        const integral2 = BigInt(24) * BigInt(3600) * BigInt(amount100) * BigInt(3);
        // console.log("integral2: ", integral2)
        const pendingReward2 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward2[0][0]).equal(feeAmount1 * BigInt(12) / BigInt(33));
        expect(pendingReward2[0][1]).equal(feeAmount2 / BigInt(3));
        expect(pendingReward2[1]).equal(feeAmount1 * BigInt(12) / BigInt(33) + feeAmount2 / BigInt(3));
        rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo[1]).equal(integral2);

        const nativeRewardFinishTime = BigInt(startTime) + BigInt(72) * BigInt(3600);
        await pumpStaking.updateNativeRewardFinishTime(nativeRewardFinishTime); // 24:00:00
        await pumpStaking.updateStakeFinishTime(nativeRewardFinishTime);

        // 24 more hours
        await time.increase(BigInt(24) * BigInt(3600)); // 24:00:00
        getTimeInfoForUpdateNativeReward = await pumpStaking.getTimeInfoForUpdateNativeReward();
        expect(getTimeInfoForUpdateNativeReward[0]).to.equal(day3);
        expect(getTimeInfoForUpdateNativeReward[1]).to.equal(startTime + (day3 * secondsPerCycle));

        const feeAmount3 = ethers.parseEther("0.9");
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount3,
        });
        await pumpStaking.updateNativeReward(day3, feeAmount3);

        getYesterdayRewardAmount = await pumpStaking.getYesterdayRewardInfo();
        yesterdayErc20Reward = BigInt(amount259200) / BigInt(erc20RewardDuration) * BigInt(secondsPerCycle);
        expect(getYesterdayRewardAmount[0]).equal(yesterdayErc20Reward);
        expect(getYesterdayRewardAmount[1]).equal(feeAmount3);

        const integral3 = BigInt(24) * BigInt(3600) * BigInt(amount100) * BigInt(3);
        // console.log("integral3: ", integral3)
        let pendingReward3 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward3[0][0]).equal(feeAmount1 * BigInt(12) / BigInt(33));
        expect(pendingReward3[0][1]).equal(feeAmount2 / BigInt(3));
        expect(pendingReward3[0][2]).equal(feeAmount3 / BigInt(3));
        expect(pendingReward3[1]).equal(feeAmount1 * BigInt(12) / BigInt(33) + feeAmount2 / BigInt(3) + feeAmount3 / BigInt(3));
        expect(await pumpStaking.getUserNativeTotalReward(alice.address)).equal(0);
        rewardInfo = await pumpStaking.nativeRewardInfo(day3);
        expect(rewardInfo[1]).equal(integral3);

        // ending
        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("75000000000000000000000");
        expect(await pumpStaking.getUserPendingErc20Reward(bob)).to.equal("71400000000000000000000");
        expect(await pumpStaking.getUserPendingErc20Reward(kangkang)).to.equal("69600000000000000000000");

        await expect(pumpStaking.connect(alice).stake(amount100)).to.be.revertedWith("PumpStaking: it's already finished");
        await expect(pumpStaking.connect(alice).withdrawAndClaim()).to.emit(pumpStaking, "XPumpWithdrawAndClaim").withArgs(alice.address, stakingToken.target, amount100, "75000000000000000000000", pendingReward3[1]);
        pendingReward3 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward3[0][0]).equal(0);
        expect(pendingReward3[0][1]).equal(0);
        expect(pendingReward3[0][2]).equal(0);
        expect(pendingReward3[1]).equal(0);
        expect(await pumpStaking.getUserNativeTotalReward(alice.address)).equal(feeAmount1 * BigInt(12) / BigInt(33) + feeAmount2 / BigInt(3) + feeAmount3 / BigInt(3));

        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice)
        expect(getUserStakeInfo.stakeAmount).to.equal(0);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);
        // 
        const nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(nativeRewardUserIntegralInfo.reward).equal(feeAmount1 * BigInt(12) / BigInt(33));

        const nativeRewardInfo = await pumpStaking.nativeRewardInfo(day1)
        expect(nativeRewardInfo[1]).equal(integral1);

        const userIntegralInfo2 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day2);
        expect(userIntegralInfo2.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        expect(userIntegralInfo2.reward).equal(feeAmount2 / BigInt(3));

        const rewardInfo2 = await pumpStaking.nativeRewardInfo(day2)
        expect(rewardInfo2[1]).equal(integral2);

        const userIntegralInfo3 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day3);
        expect(userIntegralInfo3.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        expect(userIntegralInfo3.reward).equal(feeAmount3 / BigInt(3));

        const rewardInfo3 = await pumpStaking.nativeRewardInfo(day3)
        expect(rewardInfo3[1]).equal(integral3);

        expect(await pumpStaking.getTotalStakeAmount()).equal(BigInt(amount100) * BigInt(2));
        expect(await erc20RewardToken.balanceOf(pumpStaking)).equal("184200000000000000000000");
    })

    it("Reward by weight mode: AliceTest stake and withdraw in three day", async function () {
        const { owner, alice, bob, kangkang, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);
        await stakingToken.connect(bob).approve(pumpStaking, amount100000);
        await stakingToken.connect(kangkang).approve(pumpStaking, amount100000);

        // arrival startTime
        await time.increaseTo(startTime);

        // it's been 12 hours
        await time.increase(BigInt(12) * BigInt(3600) - BigInt(1)); // 11:59:59
        await pumpStaking.connect(alice).stake(amount100); // 12:00:00

        expect(await pumpStaking.getTotalStakeAmount()).equal(amount100);

        // one more hour
        await time.increase(BigInt(1) * BigInt(3600) - BigInt(1)); // 12:59:59
        await pumpStaking.connect(bob).stake(amount100); // 13:00:00

        // one more hour
        await time.increase(BigInt(1) * BigInt(3600) - BigInt(1)); // 13:59:59
        await pumpStaking.connect(kangkang).stake(amount100); // 14:00:00

        let getTimeInfoForUpdateNativeReward = await pumpStaking.getTimeInfoForUpdateNativeReward();
        expect(getTimeInfoForUpdateNativeReward[0]).to.equal(0);
        expect(getTimeInfoForUpdateNativeReward[1]).to.equal(startTime);

        //
        const day1 = 1;
        const day2 = 2;
        const day3 = 3;
        const feeAmount1 = ethers.parseEther("0.8");

        // ten more hours
        await time.increase(BigInt(10) * BigInt(3600)); // 24:00:00
        getTimeInfoForUpdateNativeReward = await pumpStaking.getTimeInfoForUpdateNativeReward();
        expect(getTimeInfoForUpdateNativeReward[0]).to.equal(day1);
        expect(getTimeInfoForUpdateNativeReward[1]).to.equal(startTime + (day1 * secondsPerCycle));
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount1,
        });
        await expect(pumpStaking.updateNativeReward(0, feeAmount1)).to.be.revertedWith("PumpStaking: day is zero");
        await pumpStaking.updateNativeReward(day1, feeAmount1)
        await expect(pumpStaking.updateNativeReward(day1, feeAmount1)).to.be.revertedWith("PumpStaking: native reward has updated");


        const integral1 = BigInt(12) * BigInt(3600) * BigInt(amount100) + BigInt(11) * BigInt(3600) * BigInt(amount100) + BigInt(10) * BigInt(3600) * BigInt(amount100);
        // console.log("integral1: ", integral1)
        const pendingReward1 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward1[0][0]).equal(feeAmount1 * BigInt(12) / BigInt(33));
        expect(pendingReward1[1]).equal(feeAmount1 * BigInt(12) / BigInt(33));
        let rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo[1]).equal(integral1);

        // one more day
        await time.increase(BigInt(24) * BigInt(3600)); // 24:00:00
        getTimeInfoForUpdateNativeReward = await pumpStaking.getTimeInfoForUpdateNativeReward();
        expect(getTimeInfoForUpdateNativeReward[0]).to.equal(day2);
        expect(getTimeInfoForUpdateNativeReward[1]).to.equal(startTime + (day2 * secondsPerCycle));

        const feeAmount2 = ethers.parseEther("0.5");
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount2,
        });
        await pumpStaking.updateNativeReward(day2, feeAmount2)

        const integral2 = BigInt(24) * BigInt(3600) * BigInt(amount100) * BigInt(3);
        // console.log("integral2: ", integral2)
        const pendingReward2 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward2[0][0]).equal(feeAmount1 * BigInt(12) / BigInt(33));
        expect(pendingReward2[0][1]).equal(feeAmount2 / BigInt(3));
        expect(pendingReward2[1]).equal(feeAmount1 * BigInt(12) / BigInt(33) + feeAmount2 / BigInt(3));
        rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo[1]).equal(integral2);

        const nativeRewardFinishTime = BigInt(startTime) + BigInt(72) * BigInt(3600);
        await pumpStaking.updateNativeRewardFinishTime(nativeRewardFinishTime); // 24:00:00
        await pumpStaking.updateStakeFinishTime(nativeRewardFinishTime);

        // 24 more hours
        await time.increase(BigInt(24) * BigInt(3600)); // 24:00:00
        getTimeInfoForUpdateNativeReward = await pumpStaking.getTimeInfoForUpdateNativeReward();
        expect(getTimeInfoForUpdateNativeReward[0]).to.equal(day3);
        expect(getTimeInfoForUpdateNativeReward[1]).to.equal(startTime + (day3 * secondsPerCycle));

        const feeAmount3 = ethers.parseEther("0.9");
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount3,
        });
        await pumpStaking.updateNativeReward(day3, feeAmount3);

        const integral3 = BigInt(24) * BigInt(3600) * BigInt(amount100) * BigInt(3);
        // console.log("integral3: ", integral3)
        let pendingReward3 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward3[0][0]).equal(feeAmount1 * BigInt(12) / BigInt(33));
        expect(pendingReward3[0][1]).equal(feeAmount2 / BigInt(3));
        expect(pendingReward3[0][2]).equal(feeAmount3 / BigInt(3));
        expect(pendingReward3[1]).equal(feeAmount1 * BigInt(12) / BigInt(33) + feeAmount2 / BigInt(3) + feeAmount3 / BigInt(3));
        expect(await pumpStaking.getUserNativeTotalReward(alice.address)).equal(0);
        rewardInfo = await pumpStaking.nativeRewardInfo(day3);
        expect(rewardInfo[1]).equal(integral3);

        // ending
        await expect(pumpStaking.connect(alice).stake(amount100)).to.be.revertedWith("PumpStaking: it's already finished");
        await pumpStaking.connect(alice).claimNative();
        pendingReward3 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward3[0][0]).equal(0);
        expect(pendingReward3[0][1]).equal(0);
        expect(pendingReward3[0][2]).equal(0);
        expect(pendingReward3[1]).equal(0);
        expect(await pumpStaking.getUserNativeTotalReward(alice.address)).equal(feeAmount1 * BigInt(12) / BigInt(33) + feeAmount2 / BigInt(3) + feeAmount3 / BigInt(3));

        // 
        const nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(nativeRewardUserIntegralInfo.reward).equal(feeAmount1 * BigInt(12) / BigInt(33));

        const nativeRewardInfo = await pumpStaking.nativeRewardInfo(day1)
        expect(nativeRewardInfo[1]).equal(integral1);

        const userIntegralInfo2 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day2);
        expect(userIntegralInfo2.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        expect(userIntegralInfo2.reward).equal(feeAmount2 / BigInt(3));

        const rewardInfo2 = await pumpStaking.nativeRewardInfo(day2)
        expect(rewardInfo2[1]).equal(integral2);

        const userIntegralInfo3 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day3);
        expect(userIntegralInfo3.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        expect(userIntegralInfo3.reward).equal(feeAmount3 / BigInt(3));

        const rewardInfo3 = await pumpStaking.nativeRewardInfo(day3)
        expect(rewardInfo3[1]).equal(integral3);

        await pumpStaking.updateWithdrawTime(259200); //3day
        await expect(pumpStaking.connect(alice).withdraw(amount100)).to.be.revertedWith("PumpStaking: can't withdraw before withdrawTime");
        await pumpStaking.updateWithdrawTime(0); //
        await pumpStaking.connect(alice).withdraw(amount100);
        expect(await pumpStaking.getTotalStakeAmount()).equal(BigInt(amount100) * BigInt(2));
    });


    it("Reward by weight mode: Alice stake and withdraw in three day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);

        // 
        await time.increaseTo(startTime);
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("startTime: ", latestBlock?.timestamp);
        // 

        //  12 h
        await time.increaseTo(BigInt(startTime) + BigInt(12) * BigInt(3600) - BigInt(1)); // 11:59:59

        await pumpStaking.connect(alice).stake(amount100); // 12:00:00

        expect(await pumpStaking.getTotalStakeAmount()).equal(amount100);

        //  12 h
        await time.increaseTo(BigInt(startTime) + BigInt(72) * BigInt(3600) - BigInt(1)); //  11:59:59

        const nativeRewardFinishTime = BigInt(startTime) + BigInt(72) * BigInt(3600);
        await pumpStaking.updateNativeRewardFinishTime(nativeRewardFinishTime); //  12:00:00
        await pumpStaking.updateStakeFinishTime(nativeRewardFinishTime); //  12:00:00


        const day1 = 1;
        const day2 = 2;
        const day3 = 3;
        const feeAmount1 = ethers.parseEther("0.8");
        const integral1 = BigInt(12) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount1,
        });
        await pumpStaking.updateNativeReward(day1, feeAmount1);
        const pendingReward1 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward1[0][0]).equal(feeAmount1);
        expect(pendingReward1[1]).equal(feeAmount1);
        let rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo[1]).equal(integral1);

        const feeAmount2 = ethers.parseEther("0.5");
        const integral2 = BigInt(24) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount2,
        });
        await pumpStaking.updateNativeReward(day2, feeAmount2);
        const pendingReward2 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward2[0][0]).equal(feeAmount1);
        expect(pendingReward2[0][1]).equal(feeAmount2);
        expect(pendingReward2[1]).equal(feeAmount1 + feeAmount2);
        rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo[1]).equal(integral2);

        const feeAmount3 = ethers.parseEther("0.9");
        const integral3 = BigInt(24) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount3,
        });
        await pumpStaking.updateNativeReward(day3, feeAmount3);
        let pendingReward3 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward3[0][0]).equal(feeAmount1);
        expect(pendingReward3[0][1]).equal(feeAmount2);
        expect(pendingReward3[0][2]).equal(feeAmount3);
        expect(pendingReward3[1]).equal(feeAmount1 + feeAmount2 + feeAmount3);
        expect(await pumpStaking.getUserNativeTotalReward(alice.address)).equal(0);
        rewardInfo = await pumpStaking.nativeRewardInfo(day3);
        expect(rewardInfo[1]).equal(integral3);

        // ending
        await expect(pumpStaking.connect(alice).stake(amount100)).to.be.revertedWith("PumpStaking: it's already finished");
        await pumpStaking.connect(alice).claimNative();
        pendingReward3 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward3[0][0]).equal(0);
        expect(pendingReward3[0][1]).equal(0);
        expect(pendingReward3[0][2]).equal(0);
        expect(pendingReward3[1]).equal(0);
        expect(await pumpStaking.getUserNativeTotalReward(alice.address)).equal(feeAmount1 + feeAmount2 + feeAmount3);

        // 
        const nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(nativeRewardUserIntegralInfo.reward).equal(feeAmount1);

        const nativeRewardInfo = await pumpStaking.nativeRewardInfo(day1)
        expect(nativeRewardInfo[1]).equal(BigInt(12) * BigInt(3600) * BigInt(amount100));

        const userIntegralInfo2 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day2);
        expect(userIntegralInfo2.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        expect(userIntegralInfo2.reward).equal(feeAmount2);

        const rewardInfo2 = await pumpStaking.nativeRewardInfo(day2)
        expect(rewardInfo2[1]).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));

        const userIntegralInfo3 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day3);
        expect(userIntegralInfo3.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        expect(userIntegralInfo3.reward).equal(feeAmount3);

        const rewardInfo3 = await pumpStaking.nativeRewardInfo(day3)
        expect(rewardInfo3[1]).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));

        await pumpStaking.connect(alice).withdraw(amount100);
        expect(await pumpStaking.getTotalStakeAmount()).equal(0);
    });

    it("Reward by weight mode: Alice stake and withdraw in three day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);

        // 
        await time.increaseTo(startTime);
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("startTime: ", latestBlock?.timestamp);
        // 

        //  12 h
        await time.increaseTo(BigInt(startTime) + BigInt(12) * BigInt(3600) - BigInt(1)); // 11:59:59

        await pumpStaking.connect(alice).stake(amount100); // 12:00:00

        //  48 + 12 h,three + 12
        await time.increaseTo(BigInt(startTime) + BigInt(60) * BigInt(3600) - BigInt(1)); //  11:59:59

        await pumpStaking.connect(alice).withdraw(amount100); //  12:00:00
        // ending
        //  24 h
        const nativeRewardFinishTime = BigInt(startTime) + BigInt(72) * BigInt(3600);
        // console.log("nativeRewardFinishTime: ", nativeRewardFinishTime);

        await pumpStaking.updateNativeRewardFinishTime(nativeRewardFinishTime);
        await time.increaseTo(BigInt(startTime) + BigInt(72) * BigInt(3600) + BigInt(1));

        const day1 = 1;
        const nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(nativeRewardUserIntegralInfo.integral).equal(BigInt(12) * BigInt(3600) * BigInt(amount100));
        expect(nativeRewardUserIntegralInfo.reward).equal(0);

        const nativeRewardInfo = await pumpStaking.nativeRewardInfo(day1)
        expect(nativeRewardInfo[1]).equal(BigInt(12) * BigInt(3600) * BigInt(amount100));

        const day2 = 2;
        const userIntegralInfo2 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day2);
        expect(userIntegralInfo2.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        expect(userIntegralInfo2.reward).equal(0);

        const rewardInfo2 = await pumpStaking.nativeRewardInfo(day2)
        expect(rewardInfo2[1]).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));

        const day3 = 3;
        const userIntegralInfo3 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day3);
        expect(userIntegralInfo3.integral).equal(0);
        expect(userIntegralInfo3.reward).equal(0);

        const rewardInfo3 = await pumpStaking.nativeRewardInfo(day3)
        expect(rewardInfo3[1]).equal(BigInt(12) * BigInt(3600) * BigInt(amount100));

        const feeAmount1 = ethers.parseEther("0.8");
        const integral1 = BigInt(12) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount1,
        });
        await pumpStaking.updateNativeReward(day1, feeAmount1);
        // const pendingReward1 = await pumpStaking.getUserPendingNativeReward(alice.address);
        // expect(pendingReward1[0][0]).equal(feeAmount1);
        // expect(pendingReward1[1]).equal(feeAmount1);
        let rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo[1]).equal(integral1);

        const feeAmount2 = ethers.parseEther("0.5");
        const integral2 = BigInt(24) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount2,
        });
        await pumpStaking.updateNativeReward(day2, feeAmount2);
        // const pendingReward2 = await pumpStaking.getUserPendingNativeReward(alice.address);
        // expect(pendingReward2[0][0]).equal(feeAmount1);
        // expect(pendingReward2[0][1]).equal(feeAmount2);
        // expect(pendingReward2[1]).equal(feeAmount1 + feeAmount2);
        rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo[1]).equal(integral2);

        const feeAmount3 = ethers.parseEther("0.9");
        const integral3 = BigInt(12) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount3,
        });
        await pumpStaking.updateNativeReward(day3, feeAmount3);
        let pendingReward3 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward3[0][0]).equal(feeAmount1);
        expect(pendingReward3[0][1]).equal(feeAmount2);
        expect(pendingReward3[0][2]).equal(0);
        expect(pendingReward3[1]).equal(feeAmount1 + feeAmount2);
        expect(await pumpStaking.getUserNativeTotalReward(alice.address)).equal(0);
        rewardInfo = await pumpStaking.nativeRewardInfo(day3);
        expect(rewardInfo[1]).equal(integral3);

        await pumpStaking.updateStakeFinishTime(nativeRewardFinishTime);
        await expect(pumpStaking.connect(alice).stake(amount100)).to.be.revertedWith("PumpStaking: it's already finished");
        await pumpStaking.connect(alice).claimNative();
        pendingReward3 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward3[0][0]).equal(0);
        expect(pendingReward3[0][1]).equal(0);
        expect(pendingReward3[0][2]).equal(0);
        expect(pendingReward3[1]).equal(0);
        expect(await pumpStaking.getUserNativeTotalReward(alice.address)).equal(feeAmount1 + feeAmount2);
    });

    it("Reward by weight mode: Alice stake and withdraw in three day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);

        // 
        await time.increaseTo(startTime);
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("startTime: ", latestBlock?.timestamp);
        // 

        //  12 h
        await time.increaseTo(BigInt(startTime) + BigInt(12) * BigInt(3600) - BigInt(1)); // 11:59:59

        await pumpStaking.connect(alice).stake(amount100); // 12:00:00

        //  12 h
        await time.increaseTo(BigInt(startTime) + BigInt(72) * BigInt(3600) - BigInt(1)); //  11:59:59

        await pumpStaking.connect(alice).withdraw(amount100); //  12:00:00

        const day1 = 1;
        const nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(nativeRewardUserIntegralInfo.integral).equal(BigInt(12) * BigInt(3600) * BigInt(amount100));
        expect(nativeRewardUserIntegralInfo.reward).equal(0);

        const nativeRewardInfo = await pumpStaking.nativeRewardInfo(day1)
        expect(nativeRewardInfo[1]).equal(BigInt(12) * BigInt(3600) * BigInt(amount100));

        const day2 = 2;
        const userIntegralInfo2 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day2);
        expect(userIntegralInfo2.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        expect(userIntegralInfo2.reward).equal(0);

        const rewardInfo2 = await pumpStaking.nativeRewardInfo(day2)
        expect(rewardInfo2[1]).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));

        const day3 = 3;
        const userIntegralInfo3 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day3);
        expect(userIntegralInfo3.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        expect(userIntegralInfo3.reward).equal(0);

        const rewardInfo3 = await pumpStaking.nativeRewardInfo(day3)
        expect(rewardInfo3[1]).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));

        const feeAmount1 = ethers.parseEther("0.8");
        const integral1 = BigInt(12) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount1,
        });
        await pumpStaking.updateNativeReward(day1, feeAmount1);
        const pendingReward1 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward1[0][0]).equal(feeAmount1);
        expect(pendingReward1[1]).equal(feeAmount1);
        let rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo[1]).equal(integral1);

        const feeAmount2 = ethers.parseEther("0.5");
        const integral2 = BigInt(24) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount2,
        });
        await pumpStaking.updateNativeReward(day2, feeAmount2);
        const pendingReward2 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward2[0][0]).equal(feeAmount1);
        expect(pendingReward2[0][1]).equal(feeAmount2);
        expect(pendingReward2[1]).equal(feeAmount1 + feeAmount2);
        rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo[1]).equal(integral2);

        const feeAmount3 = ethers.parseEther("0.9");
        const integral3 = BigInt(24) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount3,
        });
        await pumpStaking.updateNativeReward(day3, feeAmount3);
        let pendingReward3 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward3[0][0]).equal(feeAmount1);
        expect(pendingReward3[0][1]).equal(feeAmount2);
        expect(pendingReward3[0][2]).equal(feeAmount3);
        expect(pendingReward3[1]).equal(feeAmount1 + feeAmount2 + feeAmount3);
        expect(await pumpStaking.getUserNativeTotalReward(alice.address)).equal(0);
        rewardInfo = await pumpStaking.nativeRewardInfo(day3);
        expect(rewardInfo[1]).equal(integral3);

        // ending
        //  24 h
        const nativeRewardFinishTime = BigInt(startTime) + BigInt(72) * BigInt(3600);

        await pumpStaking.updateNativeRewardFinishTime(nativeRewardFinishTime);
        await pumpStaking.updateStakeFinishTime(nativeRewardFinishTime);
        await expect(pumpStaking.connect(alice).stake(amount100)).to.be.revertedWith("PumpStaking: it's already finished");
        await pumpStaking.connect(alice).claimNative();
        pendingReward3 = await pumpStaking.getUserPendingNativeReward(alice.address);
        expect(pendingReward3[0][0]).equal(0);
        expect(pendingReward3[0][1]).equal(0);
        expect(pendingReward3[0][2]).equal(0);
        expect(pendingReward3[1]).equal(0);
        expect(await pumpStaking.getUserNativeTotalReward(alice.address)).equal(feeAmount1 + feeAmount2 + feeAmount3);
    });

    it("Reward by weight mode: Alice stake and withdraw in day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);

        // 
        await time.increaseTo(startTime);
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("startTime: ", latestBlock?.timestamp);
        // 

        // 
        await time.increaseTo(BigInt(startTime) + BigInt(24) * BigInt(3600)); // startTime

        await pumpStaking.connect(alice).stake(amount100); // 1 s

        //  4 h
        await time.increaseTo(BigInt(startTime) + BigInt(28) * BigInt(3600)); // 4 h

        await pumpStaking.connect(alice).withdraw(amount100); // 4 h 1 s

        await time.increaseTo(BigInt(startTime) + BigInt(48) * BigInt(3600)); // 4 h

        const day2 = 2;
        const nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day2);
        expect(nativeRewardUserIntegralInfo.integral).equal(0);

        const nativeRewardInfo = await pumpStaking.nativeRewardInfo(day2)
        expect(nativeRewardInfo[1]).equal(BigInt(4) * BigInt(3600) * BigInt(amount100));

        // 
        const feeAmount2 = ethers.parseEther("0.8");
        const integral2 = BigInt(4) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount2,
        });
        await pumpStaking.updateNativeReward(day2, feeAmount2);
        const pendingReward = await pumpStaking.getUserPendingNativeReward(alice.address);
        // pendingReward[0] = dayReward[]
        // pendingReward[1] = totalReward
        expect(pendingReward[0][0]).equal(0);
        expect(pendingReward[0][1]).equal(0);
        expect(pendingReward[1]).equal(0);
        let rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo[1]).equal(integral2);

        // 
        const nativeRewardFinishTime = startTime + secondsPerCycle;
        await pumpStaking.updateNativeRewardFinishTime(nativeRewardFinishTime);
        await pumpStaking.updateStakeFinishTime(nativeRewardFinishTime);

        // 
        await expect(pumpStaking.connect(alice).stake(amount100)).to.be.revertedWith("PumpStaking: it's already finished");
        // 
        await pumpStaking.connect(alice).claimNative();
    });

    it("Reward by weight mode: Alice stake and withdraw in day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);

        // 
        await time.increaseTo(startTime);
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("startTime: ", latestBlock?.timestamp);
        // 

        await pumpStaking.connect(alice).stake(amount100); // 1 s

        //  4 h
        await time.increaseTo(BigInt(startTime) + BigInt(4) * BigInt(3600)); // 4 h

        await pumpStaking.connect(alice).withdraw(amount100); // 4 h 1 s

        await time.increaseTo(BigInt(startTime) + BigInt(24) * BigInt(3600)); // 4 h

        const day1 = 1;
        const nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(nativeRewardUserIntegralInfo.integral).equal(0);

        const nativeRewardInfo = await pumpStaking.nativeRewardInfo(day1)
        expect(nativeRewardInfo[1]).equal(BigInt(4) * BigInt(3600) * BigInt(amount100));

        // 
        const feeAmount1 = ethers.parseEther("0.8");
        const integral1 = BigInt(4) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount1,
        });
        await pumpStaking.updateNativeReward(day1, feeAmount1);
        const pendingReward = await pumpStaking.getUserPendingNativeReward(alice.address);
        // pendingReward[0] = dayReward[]
        // pendingReward[1] = totalReward
        expect(pendingReward[0][0]).equal(0);
        expect(pendingReward[1]).equal(0);
        let rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo[1]).equal(integral1);

        // 
        const nativeRewardFinishTime = startTime + secondsPerCycle;
        await pumpStaking.updateNativeRewardFinishTime(nativeRewardFinishTime);
        await pumpStaking.updateStakeFinishTime(nativeRewardFinishTime);
        // 
        await expect(pumpStaking.connect(alice).stake(amount100)).to.be.revertedWith("PumpStaking: it's already finished");
        // 
        await pumpStaking.connect(alice).claimNative();
    });

    it("Reward by weight mode: Alice stake in the first day and withdraw in second day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);
        await erc20RewardToken.transfer(pumpStaking, erc20RewardAmount)
        const oneDay = BigInt(startTime) + BigInt(24) * BigInt(3600);
        await pumpStaking.updateNativeRewardFinishTime(oneDay);

        // before start
        let getTimesInfoForUpdateNativeReward = await pumpStaking.getTimesInfoForUpdateNativeReward();
        expect(getTimesInfoForUpdateNativeReward.daysNumber.length).to.equal(0);
        expect(getTimesInfoForUpdateNativeReward.daysEndTime.length).to.equal(0);
        expect(getTimesInfoForUpdateNativeReward.daysUpdate.length).to.equal(0);
        // console.log("getTimesInfoForUpdateNativeReward: ", getTimesInfoForUpdateNativeReward);
        let getYesterdayRewardInfo = await pumpStaking.getYesterdayRewardInfo();
        expect(getYesterdayRewardInfo.erc20AllReward).to.equal(0);
        expect(getYesterdayRewardInfo.nativeAllReward).to.equal(0);
        // console.log("getYesterdayRewardInfo: ", getYesterdayRewardInfo);
        let getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(0);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);
        // console.log("getUserStakeInfo: ", getUserStakeInfo);

        // 
        await time.increaseTo(startTime);
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // let _startTime = latestBlock?.timestamp || 0;
        // console.log("startTime", _startTime)

        await pumpStaking.connect(alice).stake(amount100); // 1 s

        // in stake
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        //  4 h
        await time.increase(BigInt(4) * BigInt(3600) - BigInt(1)); // 4 h
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // _startTime = latestBlock?.timestamp || 0;
        // console.log("startTime", _startTime)

        // in stake
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("99000000000000000000"); // 99s
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        // day over
        await time.increase(BigInt(21) * BigInt(3600) - BigInt(3)); // 25 h

        const day1 = 1;
        let rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo.totalIntegral).equal(0);
        expect(rewardInfo.totalReward).equal(0);
        expect(rewardInfo.updated).equal(false);

        // 
        const day2 = 2;
        const feeAmount1 = ethers.parseEther("0.8");
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount1,
        });//1
        await pumpStaking.updateNativeReward(day1, feeAmount1);//2 

        // 
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("99000000000000000000"); // 99s
        expect(getUserStakeInfo.nativeReward).to.equal(feeAmount1);

        const integral1 = (BigInt(24) * BigInt(3600) - BigInt(1)) * BigInt(amount100);
        rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo.totalIntegral).equal(integral1);
        expect(rewardInfo.totalReward).equal(feeAmount1);
        expect(rewardInfo.updated).equal(true);

        rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo.totalIntegral).equal(0);
        expect(rewardInfo.totalReward).equal(0);
        expect(rewardInfo.updated).equal(false);

        let nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(nativeRewardUserIntegralInfo.integral).equal(0);
        expect(nativeRewardUserIntegralInfo.reward).equal(0);
        expect(nativeRewardUserIntegralInfo.claimed).equal(false);

        await pumpStaking.connect(alice).withdrawAndClaim();//3 25 h
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(0);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo.totalIntegral).equal(0);
        expect(rewardInfo.totalReward).equal(0);
        expect(rewardInfo.updated).equal(false);

        nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(nativeRewardUserIntegralInfo.integral).equal(integral1);
        expect(nativeRewardUserIntegralInfo.reward).equal(feeAmount1);
        expect(nativeRewardUserIntegralInfo.claimed).equal(true);
    });

    it("Reward by weight mode: Alice stake in the first day and withdraw in second day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);
        await erc20RewardToken.transfer(pumpStaking, erc20RewardAmount)

        // before start
        let getTimesInfoForUpdateNativeReward = await pumpStaking.getTimesInfoForUpdateNativeReward();
        expect(getTimesInfoForUpdateNativeReward.daysNumber.length).to.equal(0);
        expect(getTimesInfoForUpdateNativeReward.daysEndTime.length).to.equal(0);
        expect(getTimesInfoForUpdateNativeReward.daysUpdate.length).to.equal(0);
        // console.log("getTimesInfoForUpdateNativeReward: ", getTimesInfoForUpdateNativeReward);
        let getYesterdayRewardInfo = await pumpStaking.getYesterdayRewardInfo();
        expect(getYesterdayRewardInfo.erc20AllReward).to.equal(0);
        expect(getYesterdayRewardInfo.nativeAllReward).to.equal(0);
        // console.log("getYesterdayRewardInfo: ", getYesterdayRewardInfo);
        let getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(0);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);
        // console.log("getUserStakeInfo: ", getUserStakeInfo);

        // 
        await time.increaseTo(startTime);
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // let _startTime = latestBlock?.timestamp || 0;
        // console.log("startTime", _startTime)

        await pumpStaking.connect(alice).stake(amount100); // 1 s

        // in stake
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        //  4 h
        await time.increase(BigInt(4) * BigInt(3600) - BigInt(1)); // 4 h
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // _startTime = latestBlock?.timestamp || 0;
        // console.log("startTime", _startTime)

        // in stake
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("99000000000000000000"); // 99s
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        // day over
        await time.increase(BigInt(21) * BigInt(3600) - BigInt(3)); // 25 h

        const day1 = 1;
        let rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo.totalIntegral).equal(0);
        expect(rewardInfo.totalReward).equal(0);
        expect(rewardInfo.updated).equal(false);

        // 
        const day2 = 2;
        const feeAmount1 = ethers.parseEther("0.8");
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount1,
        });//1
        await pumpStaking.updateNativeReward(day1, feeAmount1);//2 

        // 
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("99000000000000000000"); // 99s
        expect(getUserStakeInfo.nativeReward).to.equal(feeAmount1);

        const integral1 = (BigInt(24) * BigInt(3600) - BigInt(1)) * BigInt(amount100);
        rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo.totalIntegral).equal(integral1);
        expect(rewardInfo.totalReward).equal(feeAmount1);
        expect(rewardInfo.updated).equal(true);

        const integral2 = BigInt(1) * BigInt(3599) * BigInt(amount100);
        rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo.totalIntegral).equal(integral2);
        expect(rewardInfo.totalReward).equal(0);
        expect(rewardInfo.updated).equal(false);

        let nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(nativeRewardUserIntegralInfo.integral).equal(0);
        expect(nativeRewardUserIntegralInfo.reward).equal(0);
        expect(nativeRewardUserIntegralInfo.claimed).equal(false);

        await pumpStaking.connect(alice).withdrawAndClaim();//3 25 h
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(0);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo.totalIntegral).equal(integral2 + BigInt(amount100));
        expect(rewardInfo.totalReward).equal(0);
        expect(rewardInfo.updated).equal(false);

        nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(nativeRewardUserIntegralInfo.integral).equal(integral1);
        expect(nativeRewardUserIntegralInfo.reward).equal(feeAmount1);
        expect(nativeRewardUserIntegralInfo.claimed).equal(true);
    });

    it("Reward by weight mode: Alice stake in the first day and withdraw in second day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);
        await erc20RewardToken.transfer(pumpStaking, erc20RewardAmount)

        // before start
        let getTimesInfoForUpdateNativeReward = await pumpStaking.getTimesInfoForUpdateNativeReward();
        expect(getTimesInfoForUpdateNativeReward.daysNumber.length).to.equal(0);
        expect(getTimesInfoForUpdateNativeReward.daysEndTime.length).to.equal(0);
        expect(getTimesInfoForUpdateNativeReward.daysUpdate.length).to.equal(0);
        // console.log("getTimesInfoForUpdateNativeReward: ", getTimesInfoForUpdateNativeReward);
        let getYesterdayRewardInfo = await pumpStaking.getYesterdayRewardInfo();
        expect(getYesterdayRewardInfo.erc20AllReward).to.equal(0);
        expect(getYesterdayRewardInfo.nativeAllReward).to.equal(0);
        // console.log("getYesterdayRewardInfo: ", getYesterdayRewardInfo);
        let getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(0);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);
        // console.log("getUserStakeInfo: ", getUserStakeInfo);

        // 
        await time.increaseTo(startTime);
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // let _startTime = latestBlock?.timestamp || 0;
        // console.log("startTime", _startTime)

        await pumpStaking.connect(alice).stake(amount100); // 1 s

        // in stake
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        //  4 h
        await time.increase(BigInt(4) * BigInt(3600) - BigInt(1)); // 4 h
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // _startTime = latestBlock?.timestamp || 0;
        // console.log("startTime", _startTime)

        // in stake
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("99000000000000000000"); // 99s
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        // day over
        await time.increase(BigInt(21) * BigInt(3600) - BigInt(3)); // 25 h

        const day1 = 1;
        let rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo.totalIntegral).equal(0);
        expect(rewardInfo.totalReward).equal(0);
        expect(rewardInfo.updated).equal(false);

        // 
        const day2 = 2;
        const feeAmount1 = ethers.parseEther("0.8");
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount1,
        });//1
        await pumpStaking.updateNativeReward(day1, feeAmount1);//2 

        // 
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("99000000000000000000"); // 99s
        expect(getUserStakeInfo.nativeReward).to.equal(feeAmount1);

        const integral1 = (BigInt(24) * BigInt(3600) - BigInt(1)) * BigInt(amount100);
        rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo.totalIntegral).equal(integral1);
        expect(rewardInfo.totalReward).equal(feeAmount1);
        expect(rewardInfo.updated).equal(true);

        const integral2 = BigInt(1) * BigInt(3599) * BigInt(amount100);
        rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo.totalIntegral).equal(integral2);
        expect(rewardInfo.totalReward).equal(0);
        expect(rewardInfo.updated).equal(false);

        let nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(nativeRewardUserIntegralInfo.integral).equal(0);
        expect(nativeRewardUserIntegralInfo.reward).equal(0);
        expect(nativeRewardUserIntegralInfo.claimed).equal(false);

        await pumpStaking.connect(alice).withdrawAndClaim();//3 25 h
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // _startTime = latestBlock?.timestamp || 0;
        // console.log("startTime", _startTime)
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(0);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo.totalIntegral).equal(integral2 + BigInt(amount100));
        expect(rewardInfo.totalReward).equal(0);
        expect(rewardInfo.updated).equal(false);

        nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(nativeRewardUserIntegralInfo.integral).equal(integral1);
        expect(nativeRewardUserIntegralInfo.reward).equal(feeAmount1);
        expect(nativeRewardUserIntegralInfo.claimed).equal(true);
        await pumpStaking.connect(alice).stake(amount100); // 1 s
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // _startTime = latestBlock?.timestamp || 0;
        // console.log("startTime", _startTime)
        await time.increase(BigInt(23) * BigInt(3600) - BigInt(1)); // 48 h
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // _startTime = latestBlock?.timestamp || 0;
        // console.log("startTime", _startTime)
        const feeAmount2 = ethers.parseEther("1");
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount2,
        });//1
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal(0); // 
        expect(getUserStakeInfo.nativeReward).to.equal(0);
        await pumpStaking.updateNativeReward(day2, feeAmount2);//2 
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal(0); // 
        expect(getUserStakeInfo.nativeReward).to.equal("958332851074665216");
    });

    it("CReward by weight mode: Alice stake in the first day and withdraw in emergency", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);
        await erc20RewardToken.transfer(pumpStaking, erc20RewardAmount)

        // before start
        let getTimesInfoForUpdateNativeReward = await pumpStaking.getTimesInfoForUpdateNativeReward();
        expect(getTimesInfoForUpdateNativeReward.daysNumber.length).to.equal(0);
        expect(getTimesInfoForUpdateNativeReward.daysEndTime.length).to.equal(0);
        expect(getTimesInfoForUpdateNativeReward.daysUpdate.length).to.equal(0);
        // console.log("getTimesInfoForUpdateNativeReward: ", getTimesInfoForUpdateNativeReward);
        let getYesterdayRewardInfo = await pumpStaking.getYesterdayRewardInfo();
        expect(getYesterdayRewardInfo.erc20AllReward).to.equal(0);
        expect(getYesterdayRewardInfo.nativeAllReward).to.equal(0);
        // console.log("getYesterdayRewardInfo: ", getYesterdayRewardInfo);
        let getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(0);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);
        // console.log("getUserStakeInfo: ", getUserStakeInfo);

        // 
        await time.increaseTo(startTime);
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // let _startTime = latestBlock?.timestamp || 0;
        // console.log("startTime", _startTime)

        await pumpStaking.connect(alice).stake(amount100); // 1 s

        // in stake
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(false);
        expect(getUserStakeInfo.erc20Reward).to.equal(0);
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        //  4 h
        await time.increase(BigInt(4) * BigInt(3600) - BigInt(1)); // 4 h
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // _startTime = latestBlock?.timestamp || 0;
        // console.log("startTime", _startTime)

        // in stake
        getUserStakeInfo = await pumpStaking.getUserStakeInfo(alice);
        expect(getUserStakeInfo.stakeAmount).to.equal(amount100);
        expect(getUserStakeInfo.userWithdrawTime).to.equal(withdrawTime);
        expect(getUserStakeInfo.canWithdraw).to.equal(true);
        expect(getUserStakeInfo.erc20Reward).to.equal("99000000000000000000"); // 99s
        expect(getUserStakeInfo.nativeReward).to.equal(0);

        await expect(pumpStaking.connect(alice).emergencyWithdraw()).to.be.revertedWith("PumpStaking: can't withdraw");

        await pumpStaking.updateEmergencyStatus(true);

        await expect(pumpStaking.connect(alice).emergencyWithdraw()).to.emit(pumpStaking, "XPumpEmergencyWithdraw").withArgs(alice.address, amount100);
        expect(await pumpStaking.getTotalStakeAmount()).to.equal(0);
    });

    it("Reward by weight mode: Alice stake and withdraw in two day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);

        await stakingToken.connect(alice).approve(pumpStaking, amount100000);

        // 8.64e24
        await time.increaseTo(startTime); // 00:00:00

        //  23h
        await time.increaseTo(BigInt(startTime) + BigInt(23) * BigInt(3600) - BigInt(1)); // 22:59:59

        // 
        await pumpStaking.connect(alice).stake(amount100); // 23 h

        //  1 h
        await time.increaseTo(BigInt(startTime) + BigInt(23) * BigInt(3600) + BigInt(1) * BigInt(3600)); // 00:00:00

        // 
        const day1 = 1;
        const day1feeAmount = ethers.parseEther("0.8");
        const integral1 = BigInt(1) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: day1feeAmount,
        });
        await pumpStaking.updateNativeReward(day1, day1feeAmount);
        let pendingReward = await pumpStaking.getUserPendingNativeReward(alice.address);
        // pendingReward[0] = dayReward[]
        // pendingReward[1] = totalReward
        expect(pendingReward[0][0]).equal(day1feeAmount);
        expect(pendingReward[1]).equal(day1feeAmount);
        let rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo[1]).equal(integral1);

        //  1 h
        await time.increaseTo(BigInt(startTime) + BigInt(23) * BigInt(3600) + BigInt(2) * BigInt(3600) - BigInt(1)); //  00:59:59

        await pumpStaking.connect(alice).withdraw(amount100); //  01:00:00

        await time.increaseTo(BigInt(startTime) + BigInt(48) * BigInt(3600));

        const userIntegralInfo1 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(userIntegralInfo1.integral).equal(BigInt(1) * BigInt(3600) * BigInt(amount100));
        const rewardInfo1 = await pumpStaking.nativeRewardInfo(day1)
        expect(rewardInfo1[1]).equal(integral1);

        const day2 = 2;
        const userIntegralInfo2 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day2);
        expect(userIntegralInfo2.integral).equal(0);
        const rewardInfo2 = await pumpStaking.nativeRewardInfo(day2)
        expect(rewardInfo2[1]).equal(BigInt(1) * BigInt(3600) * BigInt(amount100));

        // 
        const day2feeAmount = ethers.parseEther("0.5");
        const integral2 = BigInt(1) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: day2feeAmount,
        });
        await pumpStaking.updateNativeReward(day2, day2feeAmount);
        pendingReward = await pumpStaking.getUserPendingNativeReward(alice.address);
        // pendingReward[0] = dayReward[]
        // pendingReward[1] = totalReward
        expect(pendingReward[0][0]).equal(day1feeAmount);
        expect(pendingReward[0][1]).equal(0);
        expect(pendingReward[1]).equal(day1feeAmount);
        rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo[1]).equal(integral2);
    });

    it("Reward by weight mode: Alice stake and withdraw in full day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);

        // 
        await time.increaseTo(BigInt(startTime));
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("startTime: ", latestBlock?.timestamp);
        // 

        //  21 h 59 m 59 s
        await time.increaseTo(BigInt(startTime) + BigInt(22) * BigInt(3600) - BigInt(1));

        await pumpStaking.connect(alice).stake(amount100); // 22 h

        //  23 h 59 m 59 s
        await time.increaseTo(BigInt(startTime) + BigInt(24) * BigInt(3600) - BigInt(1)); // 23 h 59 m 59 s

        await pumpStaking.connect(alice).withdraw(amount100); // 00:00:00

        const day1 = 1;
        const nativeRewardUserIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(nativeRewardUserIntegralInfo.integral).equal(BigInt(2) * BigInt(3600) * BigInt(amount100));

        const nativeRewardInfo = await pumpStaking.nativeRewardInfo(day1)
        expect(nativeRewardInfo[1]).equal(BigInt(2) * BigInt(3600) * BigInt(amount100));
    });

    it("Reward by weight mode: Alice stake and withdraw in three day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);

        await stakingToken.connect(alice).approve(pumpStaking, amount100000);

        // 
        await time.increaseTo(startTime); // 00:00:00

        //  23 h
        await time.increaseTo(BigInt(startTime) + BigInt(23) * BigInt(3600) - BigInt(1)); // 22:59:59

        // 
        await pumpStaking.connect(alice).stake(amount100); // 23 h

        //  26 h
        await time.increaseTo(BigInt(startTime) + BigInt(23) * BigInt(3600) + BigInt(26) * BigInt(3600) - BigInt(1)); //  00:59:59

        await pumpStaking.connect(alice).withdraw(amount100); //  01:00:00

        const day1 = 1;
        const userIntegralInfo1 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(userIntegralInfo1.integral).equal(BigInt(1) * BigInt(3600) * BigInt(amount100));
        const rewardInfo1 = await pumpStaking.nativeRewardInfo(day1)
        expect(rewardInfo1[1]).equal(BigInt(1) * BigInt(3600) * BigInt(amount100));

        const day2 = 2;
        const userIntegralInfo2 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day2);
        expect(userIntegralInfo2.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        const rewardInfo2 = await pumpStaking.nativeRewardInfo(day2)
        expect(rewardInfo2[1]).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));

        const day3 = 3;
        const userIntegralInfo3 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day3);
        expect(userIntegralInfo3.integral).equal(0);
        const rewardInfo3 = await pumpStaking.nativeRewardInfo(day3)
        expect(rewardInfo3[1]).equal(BigInt(1) * BigInt(3600) * BigInt(amount100));
    });

    // more people
    it("Reward by weight mode: Alice and bob stake and withdraw in day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);
        await stakingToken.connect(bob).approve(pumpStaking, amount100000);

        // 
        await time.increaseTo(startTime);
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("startTime: ", latestBlock?.timestamp);
        // 

        await pumpStaking.connect(alice).stake(amount100); // 1 s

        await pumpStaking.connect(bob).stake(amount100); // 2 s

        //  4 h
        await time.increaseTo(BigInt(startTime) + BigInt(4) * BigInt(3600)); // 4 h

        await pumpStaking.connect(alice).withdraw(amount100); // 4 h 1 s

        await pumpStaking.connect(bob).withdraw(amount100); // 4 h 2 s
        await time.increaseTo(BigInt(startTime) + BigInt(24) * BigInt(3600)); // 4 h

        const day1 = 1;
        const aliceIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(aliceIntegralInfo.integral).equal(0);
        const bobIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(bob.address, day1);
        expect(bobIntegralInfo.integral).equal(0);

        const nativeRewardInfo = await pumpStaking.nativeRewardInfo(day1)
        expect(nativeRewardInfo[1]).equal(BigInt(4) * BigInt(3600) * BigInt(amount100) + BigInt(4) * BigInt(3600) * BigInt(amount100));

        // 
        const feeAmount1 = ethers.parseEther("0.8");
        const integral1 = BigInt(8) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount1,
        });
        await pumpStaking.updateNativeReward(day1, feeAmount1);
        const alicePendingReward = await pumpStaking.getUserPendingNativeReward(alice.address);
        // pendingReward[0] = dayReward[]
        // pendingReward[1] = totalReward
        expect(alicePendingReward[0][0]).equal(0);
        expect(alicePendingReward[1]).equal(0);
        const bobPendingReward = await pumpStaking.getUserPendingNativeReward(bob.address);
        // pendingReward[0] = dayReward[]
        // pendingReward[1] = totalReward
        expect(bobPendingReward[0][0]).equal(0);
        expect(bobPendingReward[1]).equal(0);
        let rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo[1]).equal(integral1);
    });

    it("Reward by weight mode: Alice and bob stake and withdraw in day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);
        await stakingToken.connect(alice).approve(pumpStaking, amount100000);
        await stakingToken.connect(bob).approve(pumpStaking, amount100000);

        // 
        await time.increaseTo(startTime);
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("startTime: ", latestBlock?.timestamp);
        // 

        //  1 h
        await time.increaseTo(BigInt(startTime) + BigInt(1) * BigInt(3600)); // 1 h

        await pumpStaking.connect(alice).stake(amount100); // 1 h 1 s


        //  3 h
        await time.increaseTo(BigInt(startTime) + BigInt(3) * BigInt(3600)); // 3 h

        await pumpStaking.connect(bob).stake(amount100); // 3 h 1 s

        //  2 h
        await time.increaseTo(BigInt(startTime) + BigInt(5) * BigInt(3600)); // 5 h

        await pumpStaking.connect(bob).withdraw(amount100); // 5 h 1 s

        //  2 h
        await time.increaseTo(BigInt(startTime) + BigInt(7) * BigInt(3600)); // 7 h

        await pumpStaking.connect(alice).withdraw(amount100); // 7 h 1 s
        await time.increaseTo(BigInt(startTime) + BigInt(24) * BigInt(3600)); // 7 h

        const day1 = 1;
        const aliceIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(aliceIntegralInfo.integral).equal(0);
        const bobIntegralInfo = await pumpStaking.nativeRewardUserIntegralInfo(bob.address, day1);
        expect(bobIntegralInfo.integral).equal(0);

        const nativeRewardInfo = await pumpStaking.nativeRewardInfo(day1)
        expect(nativeRewardInfo[1]).equal(BigInt(6) * BigInt(3600) * BigInt(amount100) + BigInt(2) * BigInt(3600) * BigInt(amount100));

        // 
        const feeAmount1 = ethers.parseEther("0.8");
        const integral1 = BigInt(8) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount1,
        });
        await pumpStaking.updateNativeReward(day1, feeAmount1);
        const alicePendingReward = await pumpStaking.getUserPendingNativeReward(alice.address);
        // pendingReward[0] = dayReward[]
        // pendingReward[1] = totalReward
        expect(alicePendingReward[0][0]).equal(0);
        expect(alicePendingReward[1]).equal(0);
        const bobPendingReward = await pumpStaking.getUserPendingNativeReward(bob.address);
        // pendingReward[0] = dayReward[]
        // pendingReward[1] = totalReward
        expect(bobPendingReward[0][0]).equal(0);
        expect(bobPendingReward[1]).equal(0);
        let rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo[1]).equal(integral1);
    });

    it("Reward by weight mode: Alice and bob stake and withdraw in two day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);

        await stakingToken.connect(alice).approve(pumpStaking, amount100000);
        await stakingToken.connect(bob).approve(pumpStaking, amount100000);

        // 
        await time.increaseTo(startTime); // 00:00:00

        //  22h
        await time.increaseTo(BigInt(startTime) + BigInt(22) * BigInt(3600) - BigInt(1)); // 21:59:59

        // 
        await pumpStaking.connect(alice).stake(amount100); // 22 h

        expect(await pumpStaking.getTotalStakeAmount()).equal(amount100);

        //  2 h
        await time.increaseTo(BigInt(startTime) + BigInt(24) * BigInt(3600) - BigInt(1)); // 23:59:59

        //
        await pumpStaking.connect(bob).stake(amount100); //  00:00:00

        expect(await pumpStaking.getTotalStakeAmount()).equal(BigInt(amount100) * BigInt(2));

        //  2 h
        await time.increaseTo(BigInt(startTime) + BigInt(26) * BigInt(3600) - BigInt(1)); //  01:59:59

        await pumpStaking.connect(alice).withdraw(amount100); //  02:00:00

        expect(await pumpStaking.getTotalStakeAmount()).equal(amount100);

        //  1 h
        await time.increaseTo(BigInt(startTime) + BigInt(27) * BigInt(3600) - BigInt(1)); //  02:59:59

        await pumpStaking.connect(bob).withdraw(amount100); //  03:00:00

        expect(await pumpStaking.getTotalStakeAmount()).equal(0);

        await time.increaseTo(BigInt(startTime) + BigInt(48) * BigInt(3600));

        const day1 = 1;
        const aliceIntegralInfo1 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(aliceIntegralInfo1.integral).equal(BigInt(2) * BigInt(3600) * BigInt(amount100));
        const rewardInfo1 = await pumpStaking.nativeRewardInfo(day1)
        expect(rewardInfo1[1]).equal(BigInt(2) * BigInt(3600) * BigInt(amount100));

        // 
        const feeAmount1 = ethers.parseEther("0.8");
        const integral1 = BigInt(2) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount1,
        });
        await pumpStaking.updateNativeReward(day1, feeAmount1);
        let alicePendingReward = await pumpStaking.getUserPendingNativeReward(alice.address);
        // pendingReward[0] = dayReward[]
        // pendingReward[1] = totalReward
        expect(alicePendingReward[0][0]).equal(feeAmount1);
        expect(alicePendingReward[1]).equal(feeAmount1);
        let rewardInfo = await pumpStaking.nativeRewardInfo(day1);
        expect(rewardInfo[1]).equal(integral1);

        const day2 = 2;
        const aliceIntegralInfo2 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day2);
        expect(aliceIntegralInfo2.integral).equal(0);
        const bobIntegralInfo2 = await pumpStaking.nativeRewardUserIntegralInfo(bob.address, day2);
        expect(bobIntegralInfo2.integral).equal(0);
        const rewardInfo2 = await pumpStaking.nativeRewardInfo(day2)
        expect(rewardInfo2[1]).equal(BigInt(2) * BigInt(3600) * BigInt(amount100) + BigInt(3) * BigInt(3600) * BigInt(amount100));

        // 
        const feeAmount2 = ethers.parseEther("0.5");
        const integral2 = BigInt(5) * BigInt(3600) * BigInt(amount100);
        await owner.sendTransaction({
            to: pumpStaking.target,
            value: feeAmount2,
        });
        await pumpStaking.updateNativeReward(day2, feeAmount2);
        alicePendingReward = await pumpStaking.getUserPendingNativeReward(alice.address);
        // pendingReward[0] = dayReward[]
        // pendingReward[1] = totalReward
        expect(alicePendingReward[0][0]).equal(feeAmount1);
        expect(alicePendingReward[0][1]).equal(0);
        expect(alicePendingReward[1]).equal(feeAmount1);
        rewardInfo = await pumpStaking.nativeRewardInfo(day2);
        expect(rewardInfo[1]).equal(integral2);

        let bobPendingReward = await pumpStaking.getUserPendingNativeReward(bob.address);
        // pendingReward[0] = dayReward[]
        // pendingReward[1] = totalReward
        expect(bobPendingReward[0][0]).equal(0);
        expect(bobPendingReward[0][1]).equal(0);
        expect(bobPendingReward[1]).equal(0);
        let pumpStakingBalance = await ethers.provider.getBalance(pumpStaking.target);
        expect(pumpStakingBalance).equal(feeAmount1 + feeAmount2);
        // 
        const nativeRewardFinishTime = startTime + 2 * secondsPerCycle;
        await pumpStaking.updateNativeRewardFinishTime(nativeRewardFinishTime);
        await pumpStaking.updateStakeFinishTime(nativeRewardFinishTime);
        // await time.increaseTo(nativeRewardFinishTime);
        // alice 
        await pumpStaking.connect(alice).claimNative();
        //
        alicePendingReward = await pumpStaking.getUserPendingNativeReward(alice.address);
        // pendingReward[0] = dayReward[]
        // pendingReward[1] = totalReward
        expect(alicePendingReward[0][0]).equal(0);
        expect(alicePendingReward[0][1]).equal(0);
        expect(alicePendingReward[1]).equal(0);
        await pumpStaking.connect(alice).claimNative();

        // bob 
        await pumpStaking.connect(bob).claimNative();
        bobPendingReward = await pumpStaking.getUserPendingNativeReward(bob.address);
        // pendingReward[0] = dayReward[]
        // pendingReward[1] = totalReward
        expect(bobPendingReward[0][0]).equal(0);
        expect(bobPendingReward[0][1]).equal(0);
        expect(bobPendingReward[1]).equal(0);
        await pumpStaking.connect(bob).claimNative();
        pumpStakingBalance = await ethers.provider.getBalance(pumpStaking.target);
        expect(pumpStakingBalance).equal(feeAmount2);
    });

    it("Reward by weight mode: Alice stake and withdraw in fitteen day", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);

        await stakingToken.connect(alice).approve(pumpStaking, amount100000);

        // 
        await time.increaseTo(startTime); // 00:00:00

        //  23h
        await time.increaseTo(BigInt(startTime) + BigInt(23) * BigInt(3600) - BigInt(1)); // 22:59:59

        // 
        await pumpStaking.connect(alice).stake(amount100); // 23 h

        //  26 h
        await time.increaseTo(BigInt(startTime) + BigInt(23) * BigInt(3600) + BigInt(26) * BigInt(3600)); //  01:00:00

        //  15 day
        await time.increaseTo(BigInt(startTime) + BigInt(23) * BigInt(3600) + BigInt(26) * BigInt(3600) + BigInt(24) * BigInt(3600) * BigInt(15) - BigInt(1)); //  00:59:59

        await pumpStaking.connect(alice).withdraw(amount100); //  01:00:00

        const day1 = 1;
        const userIntegralInfo1 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day1);
        expect(userIntegralInfo1.integral).equal(BigInt(1) * BigInt(3600) * BigInt(amount100));
        const rewardInfo1 = await pumpStaking.nativeRewardInfo(day1)
        expect(rewardInfo1[1]).equal(BigInt(1) * BigInt(3600) * BigInt(amount100));

        const day2 = 2;
        const userIntegralInfo2 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day2);
        expect(userIntegralInfo2.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        const rewardInfo2 = await pumpStaking.nativeRewardInfo(day2)
        expect(rewardInfo2[1]).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));

        const day3 = 3;
        const userIntegralInfo3 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day3);
        expect(userIntegralInfo3.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        const rewardInfo3 = await pumpStaking.nativeRewardInfo(day3)
        expect(rewardInfo3[1]).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));

        const day10 = 10;
        const userIntegralInfo10 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day10);
        expect(userIntegralInfo10.integral).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));
        const rewardInfo10 = await pumpStaking.nativeRewardInfo(day10)
        expect(rewardInfo10[1]).equal(BigInt(24) * BigInt(3600) * BigInt(amount100));

        const day18 = 18;
        const userIntegralInfo18 = await pumpStaking.nativeRewardUserIntegralInfo(alice.address, day18);
        expect(userIntegralInfo18.integral).equal(0);
        const rewardInfo18 = await pumpStaking.nativeRewardInfo(day18)
        expect(rewardInfo18[1]).equal(BigInt(1) * BigInt(3600) * BigInt(amount100));
    });

    // lau
    it("Lauchpool mode: Can claim reward after 1 s", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);
        await erc20RewardToken.transfer(pumpStaking.target, erc20RewardAmount);
        // 
        await time.increaseTo(startTime);
        await stakingToken.connect(alice).approve(pumpStaking, amount50); // 1
        await pumpStaking.connect(alice).stake(amount10); // 2
        //  1 s
        await time.increaseTo(BigInt(startTime) + BigInt(3)); // 3 s
        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("1000000000000000000");
        await pumpStaking.connect(alice).claimErc20("1000000000000000000");
    })

    it("Lauchpool mode: Alice stake", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);

        // vault is 0x000
        await erc20RewardToken.transfer(pumpStaking.target, erc20RewardAmount);

        expect(await erc20RewardToken.balanceOf(pumpStaking)).to.equal(amount100);

        // console.log("startTime: ", startTime)
        // 
        await time.increaseTo(startTime);
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("startTime: ", latestBlock?.timestamp);

        // alice 在活动开始后第 3 秒质押了 2 个 token
        await time.increaseTo(BigInt(startTime) + BigInt(1)); // 1 s
        await stakingToken.connect(alice).approve(pumpStaking, amount50); // 2 s
        await pumpStaking.connect(alice).stake("2000000000000000000"); // 3 s
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("活动开始后第 3 秒: ", latestBlock?.timestamp);

        expect(await pumpStaking.userStakeAmount(alice)).to.equal("2000000000000000000");
        expect(await stakingToken.balanceOf(pumpStaking)).to.equal("2000000000000000000");
        expect(await pumpStaking.getTotalStakeAmount()).to.equal("2000000000000000000");

        // 过了第 8 秒取出所有 token
        await time.increaseTo(BigInt(startTime) + BigInt(7)); // 7 s
        await pumpStaking.connect(alice).withdraw("2000000000000000000"); // 8 s
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("活动开始后第 8 秒: ", latestBlock?.timestamp);
        // 查询当前的奖励应该是 （2/2） * （8-3） * rewardRate = 5 * 1000000000000000000 = 5 个 reward token
        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("5000000000000000000");
        expect(await stakingToken.balanceOf(pumpStaking)).to.equal("0");
        // await expect(pumpStaking.claimErc20("0")).to.be.revertedWith("PumpStaking: can't claim 0");
        await pumpStaking.connect(alice).claimErc20("5000000000000000000");
        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("0");
        expect(await pumpStaking.userErc20RewardPaid(alice)).to.equal("5000000000000000000");
        expect(await pumpStaking.userErc20RewardDebt(alice)).to.equal("0");

        expect(await erc20RewardToken.balanceOf(alice)).to.equal("5000000000000000000");
        expect(await erc20RewardToken.balanceOf(pumpStaking)).to.equal("95000000000000000000");

        // 结束
        await pumpStaking.updateNativeRewardFinishTime(startTime);
        await pumpStaking.updateStakeFinishTime(BigInt(startTime) + BigInt(100));
        await time.increaseTo(BigInt(startTime) + BigInt(101));
        await expect(pumpStaking.connect(alice).stake("2000000000000000000")).to.be.revertedWith("PumpStaking: it's already finished");
    });

    it("Lauchpool mode: Alice and bob stake", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);

        // set vault
        await pumpStaking.updateErc20RewardVaultAddress(owner.address);
        await erc20RewardToken.approve(pumpStaking.target, erc20RewardAmount);

        expect(await erc20RewardToken.balanceOf(pumpStaking)).to.equal(0);

        // 活动开始
        await time.increaseTo(startTime);
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("活动开始: ", latestBlock?.timestamp);

        // alice 在活动开始后第 3 秒质押了 2 个 token
        await time.increaseTo(BigInt(startTime) + BigInt(1)); // 1 s
        await stakingToken.connect(alice).approve(pumpStaking, "2000000000000000000"); // 2 s
        await pumpStaking.connect(alice).stake("2000000000000000000"); // 3 s
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("活动开始后第 3 秒: ", latestBlock?.timestamp);

        // bob 在第 6 秒也质押了 2 个 token
        await time.increaseTo(BigInt(startTime) + BigInt(4)); // 4 s
        await stakingToken.connect(bob).approve(pumpStaking, "2000000000000000000"); // 5 s
        await pumpStaking.connect(bob).stake("2000000000000000000"); // 6 s
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("活动开始后第 6 秒: ", latestBlock?.timestamp);

        // alice 在第 8 秒解押
        await time.increaseTo(BigInt(startTime) + BigInt(7)); // 7 s
        await pumpStaking.connect(alice).withdraw("2000000000000000000"); // 8 s

        // bob 在第 10 秒解押
        await time.increaseTo(BigInt(startTime) + BigInt(9)); // 9 s
        await pumpStaking.connect(bob).withdraw("2000000000000000000"); // 10 s

        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("4000000000000000000");
        expect(await pumpStaking.getUserPendingErc20Reward(bob)).to.equal("3000000000000000000");
        await pumpStaking.connect(alice).claimErc20("4000000000000000000");
        await pumpStaking.connect(bob).claimErc20("3000000000000000000");
        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("0");
        expect(await pumpStaking.getUserPendingErc20Reward(bob)).to.equal("0");
        expect(await pumpStaking.userErc20RewardPaid(alice)).to.equal("4000000000000000000");
        expect(await pumpStaking.userErc20RewardPaid(bob)).to.equal("3000000000000000000");
        expect(await pumpStaking.userErc20RewardDebt(alice)).to.equal("0");
        expect(await pumpStaking.userErc20RewardDebt(bob)).to.equal("0");

        expect(await erc20RewardToken.balanceOf(pumpStaking)).to.equal(0);
    });

    it("Lauchpool mode: Alice stake more", async function () {
        const { owner, alice, bob, stakingToken, erc20RewardToken, startTime, erc20RewardDuration, erc20RewardAmount, pumpStaking } = await loadFixture(basicFixture);

        // vault is 0x000
        await erc20RewardToken.transfer(pumpStaking.target, erc20RewardAmount);

        expect(await erc20RewardToken.balanceOf(pumpStaking)).to.equal(amount100);

        // console.log("startTime: ", startTime)
        // 活动开始
        await time.increaseTo(startTime);
        // let latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("活动开始: ", latestBlock?.timestamp);

        // alice 在活动开始后第 3 秒质押了 2 个 token
        await time.increaseTo(BigInt(startTime) + BigInt(1)); // 1 s
        await stakingToken.connect(alice).approve(pumpStaking, amount50); // 2 s
        await pumpStaking.connect(alice).stake("2000000000000000000"); // 3 s
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("活动开始后第 3 秒: ", latestBlock?.timestamp);

        expect(await stakingToken.balanceOf(pumpStaking)).to.equal("2000000000000000000");

        // 过了第 8 秒取出所有 token
        await time.increaseTo(BigInt(startTime) + BigInt(7)); // 7 s
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("活动开始后第 8 秒: ", latestBlock?.timestamp);
        await pumpStaking.connect(alice).withdraw("2000000000000000000"); // 8 s
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("活动开始后第 8 秒: ", latestBlock?.timestamp);
        // 查询当前的奖励应该是 （2/2） * （8-3） * rewardRate = 5 * 1000000000000000000 = 5 个 reward token
        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("5000000000000000000");
        expect(await stakingToken.balanceOf(pumpStaking)).to.equal("0");
        await time.increaseTo(BigInt(startTime) + BigInt(10)); // 10 s

        await pumpStaking.connect(alice).claimErc20("5000000000000000000"); // 11 s
        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("0");
        expect(await pumpStaking.userErc20RewardPaid(alice)).to.equal("5000000000000000000");
        expect(await pumpStaking.userErc20RewardDebt(alice)).to.equal("0");

        expect(await erc20RewardToken.balanceOf(alice)).to.equal("5000000000000000000");
        expect(await erc20RewardToken.balanceOf(pumpStaking)).to.equal("95000000000000000000");

        // 新质押
        await pumpStaking.connect(alice).stake("2000000000000000000"); // 12 s


        expect(await stakingToken.balanceOf(pumpStaking)).to.equal("2000000000000000000");

        // 过了第 8 秒取出所有 token
        await time.increaseTo(BigInt(startTime) + BigInt(17)); // 7 s
        // latestBlock = await hre.ethers.provider.getBlock("latest");
        // console.log("活动开始后第 8 秒: ", latestBlock?.timestamp);
        // 查询当前的奖励应该是 （2/2） * （8-3） * rewardRate = 5 * 1000000000000000000 = 5 个 reward token
        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("5000000000000000000");
        expect(await pumpStaking.userErc20RewardPaid(alice)).to.equal("5000000000000000000");
        expect(await pumpStaking.getUserErc20TotalReward(alice)).to.equal("10000000000000000000");
        expect(await pumpStaking.userErc20RewardDebt(alice)).to.equal("0");

        await pumpStaking.connect(alice).withdraw("2000000000000000000"); // 多一秒

        expect(await stakingToken.balanceOf(pumpStaking)).to.equal("0");

        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("6000000000000000000");
        expect(await pumpStaking.userErc20RewardPaid(alice)).to.equal("5000000000000000000");
        expect(await pumpStaking.getUserErc20TotalReward(alice)).to.equal("11000000000000000000");
        expect(await pumpStaking.userErc20RewardDebt(alice)).to.equal("6000000000000000000");

        await pumpStaking.connect(alice).claimErc20("6000000000000000000");

        expect(await pumpStaking.getUserPendingErc20Reward(alice)).to.equal("0");
        expect(await pumpStaking.userErc20RewardPaid(alice)).to.equal("11000000000000000000");
        expect(await pumpStaking.getUserErc20TotalReward(alice)).to.equal("11000000000000000000");
        expect(await pumpStaking.userErc20RewardDebt(alice)).to.equal("0");

        expect(await erc20RewardToken.balanceOf(alice)).to.equal("11000000000000000000");
        expect(await erc20RewardToken.balanceOf(pumpStaking)).to.equal("89000000000000000000");
    });
})