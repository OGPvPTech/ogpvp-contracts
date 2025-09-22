import hre, { ethers } from "hardhat";
import { colorize, Color } from "../../../lib/utils";

async function main() {
  console.log("🚀 Starting PreWarStaking Phase advancement and finalize script...");
  
  // Configuration - modify these values as needed
  const CONTRACT_ADDRESS = process.env.PREWAR_STAKING_ADDRESS || "0x68145A78F96146AE9d2696a223C843bb2aD85FEe";
  const USER_PRIVATE_KEY = process.env.ACCOUNT_PRIVATE_KEY || "0x..."; // Use env var if not set
  
  // Phase configuration - choose target phase (1, 2, or 3)
  const TARGET_PHASE = process.env.TARGET_PHASE ? parseInt(process.env.TARGET_PHASE) : 3; // Default to Phase 2
  const PERIOD_UNIT = process.env.PERIOD_UNIT || (3600 * 24); // 1 day default
  
  // Validate configuration
  if (USER_PRIVATE_KEY === "0x...") {
    console.error("❌ Please set USER_PRIVATE_KEY or ACCOUNT_PRIVATE_KEY environment variable");
    process.exit(1);
  }
  
  if (TARGET_PHASE < 1 || TARGET_PHASE > 3) {
    console.error("❌ TARGET_PHASE must be 1, 2, or 3");
    process.exit(1);
  }
  
  try {
    // Connect to the contract
    const preWarStaking = await ethers.getContractAt("PreWarStaking", CONTRACT_ADDRESS);
    
    // Create wallet from private key
    const user = new ethers.Wallet(USER_PRIVATE_KEY, ethers.provider);
    
    console.log(`📋 Contract Address: ${CONTRACT_ADDRESS}`);
    console.log(`👤 User Address: ${user.address}`);
    console.log(` User Balance: ${ethers.formatEther(await ethers.provider.getBalance(user.address))} ETH`);
    console.log(`🎯 Target Phase: ${TARGET_PHASE}`);
    
    // Check current settings and phase
    const currentStartTime = await preWarStaking.startTime();
    const currentPeriodUnit = await preWarStaking.periodUnit();
    const currentPhase = await preWarStaking.getCurrentPhase();
    const isTop10Finalized = await preWarStaking.top10Finalized();
    
    console.log(`\n📊 Current Contract State:`);
    console.log(`   Start Time: ${currentStartTime} (${new Date(Number(currentStartTime) * 1000).toLocaleString()})`);
    console.log(`   Period Unit: ${currentPeriodUnit} seconds (${(Number(currentPeriodUnit)/3600).toFixed(2)} hours)`);
    console.log(`   Current Phase: ${currentPhase}`);
    console.log(`   Top10 Finalized: ${isTop10Finalized ? "✅ Yes" : "❌ No"}`);
    
    // Check user permissions
    const DEFAULT_ADMIN_ROLE = await preWarStaking.DEFAULT_ADMIN_ROLE();
    const EXECUTOR_ROLE = await preWarStaking.EXECUTOR_ROLE();
    
    const isAdmin = await preWarStaking.hasRole(DEFAULT_ADMIN_ROLE, user.address);
    const isExecutor = await preWarStaking.hasRole(EXECUTOR_ROLE, user.address);
    
    console.log(`\n User Permissions:`);
    console.log(`   Admin Role: ${isAdmin ? "✅ Yes" : "❌ No"}`);
    console.log(`   Executor Role: ${isExecutor ? "✅ Yes" : "❌ No"}`);
    
    if (!isAdmin && !isExecutor) {
      console.error("❌ User does not have ADMIN_ROLE or EXECUTOR_ROLE permissions");
      process.exit(1);
    }
    
    // Calculate phase boundaries
    const phase1End = (Number(currentPeriodUnit) * 25) / 10;
    const phase2End = Number(currentPeriodUnit) * 3;
    const currentTime = Math.floor(Date.now() / 1000);
    const elapsed = currentTime - Number(currentStartTime);
    
    console.log(`\n⏰ Phase Boundaries:`);
    console.log(`   Phase 1 Ends: ${phase1End} seconds (${(phase1End/3600).toFixed(2)} hours)`);
    console.log(`   Phase 2 Ends: ${phase2End} seconds (${(phase2End/3600).toFixed(2)} hours)`);
    console.log(`   Elapsed Time: ${elapsed} seconds (${(elapsed/3600).toFixed(2)} hours)`);
    
    // Check if we need to advance to target phase
    if (Number(currentPhase) < TARGET_PHASE) {
      console.log(`\n⏰ Advancing to Phase ${TARGET_PHASE}...`);
      
      // Calculate the start time needed to be in target phase
      let targetStartTime: number;
      
      switch (TARGET_PHASE) {
        case 1:
          // Phase 1: elapsed < (periodUnit * 25) / 10
          targetStartTime = currentTime - 1; // Just started
          break;
        case 2:
          // Phase 2: elapsed >= (periodUnit * 25) / 10 and elapsed < periodUnit * 3
          targetStartTime = currentTime - phase1End - 1; // Just after Phase 1 ends
          break;
        case 3:
          // Phase 3: elapsed >= periodUnit * 3
          targetStartTime = currentTime - phase2End - 1; // Just after Phase 2 ends
          break;
        default:
          throw new Error(`Invalid target phase: ${TARGET_PHASE}`);
      }
      
      console.log(`   Setting start time to: ${targetStartTime} (${new Date(targetStartTime * 1000).toLocaleString()})`);
      
      try {
        const startTimeTx = await preWarStaking.connect(user).setStartTime(targetStartTime);
        console.log(`   Transaction sent: ${startTimeTx.hash}`);
        
        const startTimeReceipt = await startTimeTx.wait();
        console.log(`✅ Start time adjusted successfully!`);
        console.log(`   Transaction Hash: ${startTimeReceipt?.hash}`);
        console.log(`   Gas Used: ${startTimeReceipt?.gasUsed?.toString()}`);
        
      } catch (error: any) {
        console.error(`❌ Failed to adjust start time:`, error.message);
        throw error;
      }
      
      // Verify new phase
      const newPhase = await preWarStaking.getCurrentPhase();
      console.log(`   New Phase: ${newPhase}`);
      
      if (Number(newPhase) !== TARGET_PHASE) {
        console.error(`❌ Failed to advance to Phase ${TARGET_PHASE}, current phase is ${newPhase}`);
        process.exit(1);
      }
    } else if (Number(currentPhase) > TARGET_PHASE) {
      console.log(`\n⚠️  Contract is already in Phase ${currentPhase}, which is beyond target Phase ${TARGET_PHASE}`);
      console.log(`   To go back to Phase ${TARGET_PHASE}, you would need to set an earlier start time`);
    } else {
      console.log(`\n✅ Contract is already in Phase ${currentPhase}`);
    }
    
    // Handle Top10 finalization based on target phase
    const newIsTop10Finalized = await preWarStaking.top10Finalized();
    
    if (TARGET_PHASE >= 2 && !newIsTop10Finalized) {
      console.log(`\n🏆 Finalizing Top 10 countries...`);
      
      try {
        const finalizeTx = await preWarStaking.connect(user).finalizeTop10();
        console.log(`   Transaction sent: ${finalizeTx.hash}`);
        
        const finalizeReceipt = await finalizeTx.wait();
        console.log(`✅ Top 10 finalized successfully!`);
        console.log(`   Transaction Hash: ${finalizeReceipt?.hash}`);
        console.log(`   Gas Used: ${finalizeReceipt?.gasUsed?.toString()}`);
        
        // Get the finalized top 10 countries
        const top10Countries = await preWarStaking.getTop10Countries();
        console.log(`\n Top 10 Countries:`);
        for (let i = 0; i < top10Countries.length; i++) {
          const countryId = top10Countries[i];
          const totalStake = await preWarStaking.countryTotalStakedPhase1(countryId);
          console.log(`   ${i + 1}. Country ${countryId}: ${ethers.formatEther(totalStake)} ETH`);
        }
        
      } catch (error: any) {
        console.error(`❌ Failed to finalize Top 10:`, error.message);
        throw error;
      }
      
    } else if (newIsTop10Finalized) {
      console.log(`\n✅ Top 10 is already finalized`);
      
      // Show current top 10 countries
      const top10Countries = await preWarStaking.getTop10Countries();
      console.log(`\n🏆 Current Top 10 Countries:`);
      for (let i = 0; i < top10Countries.length; i++) {
        const countryId = top10Countries[i];
        const totalStake = await preWarStaking.countryTotalStakedPhase1(countryId);
        console.log(`   ${i + 1}. Country ${countryId}: ${ethers.formatEther(totalStake)} ETH`);
      }
    } else {
      console.log(`\n⏳ Top 10 finalization not needed for Phase ${TARGET_PHASE}`);
    }
    
    // Final verification
    const finalPhase = await preWarStaking.getCurrentPhase();
    const finalIsTop10Finalized = await preWarStaking.top10Finalized();
    const finalStartTime = await preWarStaking.startTime();
    const finalElapsed = Math.floor(Date.now() / 1000) - Number(finalStartTime);
    
    console.log(`\n📊 Final Contract State:`);
    console.log(`   Current Phase: ${finalPhase}`);
    console.log(`   Top10 Finalized: ${finalIsTop10Finalized ? "✅ Yes" : "❌ No"}`);
    console.log(`   Start Time: ${finalStartTime} (${new Date(Number(finalStartTime) * 1000).toLocaleString()})`);
    console.log(`   Elapsed Time: ${finalElapsed} seconds (${(finalElapsed/3600).toFixed(2)} hours)`);

    // Show phase-specific information
    console.log(`\n Phase ${finalPhase} Information:`);
    switch (Number(finalPhase)) {
      case 1:
        console.log(`   🎯 Phase 1 (Staking Phase) is now active!`);
        console.log(`   Users can stake ETH to countries using the stake() function`);
        console.log(`   Phase 1 duration: ${(phase1End/3600).toFixed(2)} hours`);
        break;
      case 2:
        console.log(`   🎯 Phase 2 (Switch Phase) is now active!`);
        console.log(`   Users can switch stakes from non-finalist countries to top 10 countries`);
        console.log(`   Use the switchStake() function to move stakes`);
        console.log(`   Phase 2 duration: ${((phase2End - phase1End)/3600).toFixed(2)} hours`);
        break;
      case 3:
        console.log(`   🎯 Phase 3 (Final Phase) is now active!`);
        console.log(`   Users can withdraw from non-finalist countries or switch to buy tokens`);
        console.log(`   Use withdraw() for non-finalists or switchStakeAfterFinalize() for top 10`);
        break;
    }
    
    console.log(`\n🎉 Script completed successfully!`);
    console.log(`💰 User remaining balance: ${ethers.formatEther(await ethers.provider.getBalance(user.address))} ETH`);
    
  } catch (error) {
    console.error("❌ Script failed:", error);
    process.exit(1);
  }
}

/**
 * Example function showing how to use XRouter to calculate minOutputAmount for switchStakeAfterFinalize
 * This is a reference implementation for users who want to call switchStakeAfterFinalize with proper slippage protection
 */
async function exampleSwitchStakeAfterFinalize() {
  const [user] = await hre.ethers.getSigners();
  
  // Contract addresses (replace with actual addresses)
  const PREWAR_STAKING_ADDRESS = "0x..."; // Replace with actual address
  const XROUTER_ADDRESS = "0x..."; // Replace with actual address
  
  try {
    const preWarStaking = await hre.ethers.getContractAt("PreWarStaking", PREWAR_STAKING_ADDRESS);
    const xRouter = await hre.ethers.getContractAt("XRouter", XROUTER_ADDRESS);
    
    // Parameters
    const fromCountryId = 11; // Non-top10 country
    const toCountryId = 0; // Top10 country
    const switchAmount = hre.ethers.parseEther("0.5"); // 0.5 ETH
    const slippagePercent = 5; // 5% slippage
    
    // Get token address for the target country
    const tokenAddress = await preWarStaking.top10TokenAddress(toCountryId);
    if (tokenAddress === hre.ethers.ZeroAddress) {
      throw new Error("Token not launched for target country");
    }
    
    // Calculate minOutputAmount using XRouter
    const wethAddress = await xRouter.WETH();
    const expectedOutput = await xRouter.getAmountsOut(tokenAddress, wethAddress, switchAmount);
    const slippageBps = BigInt(slippagePercent * 100);
    const minOutputAmount = (expectedOutput * (10000n - slippageBps)) / 10000n;
    
    console.log(`Expected output: ${hre.ethers.formatEther(expectedOutput)} tokens`);
    console.log(`Min output amount (${slippagePercent}% slippage): ${hre.ethers.formatEther(minOutputAmount)} tokens`);
    
    // Call switchStakeAfterFinalize
    const tx = await preWarStaking.connect(user).switchStakeAfterFinalize(
      fromCountryId,
      toCountryId,
      minOutputAmount
    );
    
    console.log(`Transaction sent: ${tx.hash}`);
    const receipt = await tx.wait();
    console.log(`Transaction confirmed: ${receipt?.hash}`);
    
  } catch (error: any) {
    console.error("❌ Example failed:", error.message);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("❌ Script failed:", error);
    process.exit(1);
  }); 