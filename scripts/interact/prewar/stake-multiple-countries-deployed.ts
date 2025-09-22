import { ethers } from "hardhat";

async function main() {
  console.log("🚀 Starting stake multiple countries script for deployed contract...");
  
  // Configuration - modify these values as needed
  const CONTRACT_ADDRESS = "0x68145A78F96146AE9d2696a223C843bb2aD85FEe"; 
  const USER_PRIVATE_KEY = process.env.ACCOUNT_PRIVATE_KEY || "0x..."; // Use env var if not set
  // Generate random stake amounts between 0.0001 and 0.001 ETH
  const MIN_STAKE = 0.000001;
  const MAX_STAKE = 0.00001;
  
  function generateRandomStakeAmount(): string {
    const random = Math.random();
    const stakeAmount = MIN_STAKE + (random * (MAX_STAKE - MIN_STAKE));
    return stakeAmount.toFixed(6); // 6 decimal places
  }
  const COUNTRIES = [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20];
    
  if (USER_PRIVATE_KEY === "0x...") {
    console.error("❌ Please set USER_PRIVATE_KEY or ACCOUNT_PRIVATE_KEY environment variable");
    process.exit(1);
  }
  
  try {
    // Connect to the contract
    const preWarStaking = await ethers.getContractAt("PreWarStaking", CONTRACT_ADDRESS);
    
    // Create wallet from private key
    const userA = new ethers.Wallet(USER_PRIVATE_KEY, ethers.provider);
    
    console.log(`📋 Contract Address: ${CONTRACT_ADDRESS}`);
    console.log(`👤 User A Address: ${userA.address}`);
    console.log(`💰 User A Balance: ${ethers.formatEther(await ethers.provider.getBalance(userA.address))} ETH`);
    
    // Check current phase
    const currentPhase = await preWarStaking.getCurrentPhase();
    console.log(`📅 当前阶段: ${currentPhase}`);
    
    if (currentPhase !== 1n) {
      console.error("❌ 合约当前不在质押阶段（阶段1）");
      process.exit(1);
    }
    // Calculate total cost for all countries with random amounts
    let totalCost = 0n;
    const stakeAmounts: bigint[] = [];
    
    console.log(`\n🎯 Generating random stake amounts for ${COUNTRIES.length} countries...`);
    for (let i = 0; i < COUNTRIES.length; i++) {
      const randomAmount = generateRandomStakeAmount();
      const stakeAmount = ethers.parseEther(randomAmount);
      stakeAmounts.push(stakeAmount);
      totalCost += stakeAmount;
      console.log(`   Country ${COUNTRIES[i]}: ${randomAmount} ETH`);
    }
    
    // Check if user has enough balance
    const userBalance = await ethers.provider.getBalance(userA.address);
    if (userBalance < totalCost) {
      console.error(`❌ Insufficient balance. Need ${ethers.formatEther(totalCost)} ETH, have ${ethers.formatEther(userBalance)} ETH`);
      process.exit(1);
    }
    
    console.log(`\n💰 Total cost: ${ethers.formatEther(totalCost)} ETH`);
    
    let successCount = 0;
    let failCount = 0;
    
    for (let i = 0; i < COUNTRIES.length; i++) {
      const countryId = COUNTRIES[i];
      const stakeAmount = stakeAmounts[i];
      
      try {
        console.log(`\n📍 Staking to country ${countryId}...`);
        
        const tx = await preWarStaking.connect(userA).stake(countryId, { value: stakeAmount });
        console.log(`   Transaction sent: ${tx.hash}`);
        
        const receipt = await tx.wait();
        
        console.log(`✅ Successfully staked to country ${countryId}`);
        console.log(`   Transaction Hash: ${receipt?.hash}`);
        console.log(`   Gas Used: ${receipt?.gasUsed?.toString()}`);
        
        // Verify the stake
        const userStake = await preWarStaking.userCountryStaked(userA.address, countryId);
        const totalStake = await preWarStaking.countryTotalStaked(countryId);
        const phase1Stake = await preWarStaking.countryTotalStakedPhase1(countryId);
        
        console.log(`   User Stake: ${ethers.formatEther(userStake)} ETH`);
        console.log(`   Total Country Stake: ${ethers.formatEther(totalStake)} ETH`);
        console.log(`   Phase1 Country Stake: ${ethers.formatEther(phase1Stake)} ETH`);
        
        successCount++;
        
      } catch (error: any) {
        console.error(`❌ Failed to stake to country ${countryId}:`, error.message);
        failCount++;
      }
    }
    
    // Calculate total staked amount
    let totalStaked = 0n;
    for (let i = 0; i < successCount; i++) {
      totalStaked += stakeAmounts[i];
    }
    
    console.log(`\n📊 Final Summary:`);
    console.log(`   ✅ Successful stakes: ${successCount}`);
    console.log(`   ❌ Failed stakes: ${failCount}`);
    console.log(`   💰 Total ETH staked: ${ethers.formatEther(totalStaked)} ETH`);
    console.log(`   💰 User A remaining balance: ${ethers.formatEther(await ethers.provider.getBalance(userA.address))} ETH`);
    
    // Show all stakes for user A
    console.log(`\n📋 User A's stakes:`);
    for (let i = 0; i < COUNTRIES.length; i++) {
      const countryId = COUNTRIES[i];
      const stake = await preWarStaking.userCountryStaked(userA.address, countryId);
      if (stake > 0) {
        console.log(`   Country ${countryId}: ${ethers.formatEther(stake)} ETH`);
      }
    }
    
    console.log(`\n🎉 Script completed successfully!`);
    
  } catch (error) {
    console.error("❌ Script failed:", error);
    process.exit(1);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("❌ Script failed:", error);
    process.exit(1);
  }); 






