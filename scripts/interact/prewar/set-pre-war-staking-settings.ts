import { ethers } from "hardhat";
import { colorize, Color } from "../../../lib/utils";

async function main() {
  console.log("🚀 Starting PreWarStaking settings script...");
  
  // Configuration - modify these values as needed
  const CONTRACT_ADDRESS = process.env.PREWAR_STAKING_ADDRESS || "0x68145A78F96146AE9d2696a223C843bb2aD85FEe";
  const USER_PRIVATE_KEY = process.env.ACCOUNT_PRIVATE_KEY || "0x..."; // Use env var if not set
  
  // Settings to apply - modify these as needed
  const NEW_START_TIME = 1756969200; // Current time if not set
  // const NEW_START_TIME = process.env.NEW_START_TIME || Math.floor(Date.now() / 1000); // Current time if not set
  const NEW_PERIOD_UNIT = process.env.NEW_PERIOD_UNIT || 3600; // 1 hour if not set
  
  // Validate configuration
  if (USER_PRIVATE_KEY === "0x...") {
    console.error("❌ Please set USER_PRIVATE_KEY or ACCOUNT_PRIVATE_KEY environment variable");
    process.exit(1);
  }
  
  try {
    // Connect to the contract
    const preWarStaking = await ethers.getContractAt("PreWarStaking", CONTRACT_ADDRESS);
    
    // Create wallet from private key
    const user = new ethers.Wallet(USER_PRIVATE_KEY, ethers.provider);
    
    console.log(`📋 Contract Address: ${CONTRACT_ADDRESS}`);
    console.log(`👤 User Address: ${user.address}`);
    console.log(`�� User Balance: ${ethers.formatEther(await ethers.provider.getBalance(user.address))} ETH`);
    
    // Check current settings
    const currentStartTime = await preWarStaking.startTime();
    const currentPeriodUnit = await preWarStaking.periodUnit();
    const currentPhase = await preWarStaking.getCurrentPhase();
    
    console.log(`\n�� Current Settings:`);
    console.log(`   Start Time: ${currentStartTime} (${new Date(Number(currentStartTime) * 1000).toLocaleString()})`);
    console.log(`   Period Unit: ${currentPeriodUnit} seconds (${(Number(currentPeriodUnit)/3600).toFixed(2)} hours)`);
    console.log(`   Current Phase: ${currentPhase}`);
    
    // Check user permissions
    const DEFAULT_ADMIN_ROLE = await preWarStaking.DEFAULT_ADMIN_ROLE();
    const EXECUTOR_ROLE = await preWarStaking.EXECUTOR_ROLE();
    
    const isAdmin = await preWarStaking.hasRole(DEFAULT_ADMIN_ROLE, user.address);
    const isExecutor = await preWarStaking.hasRole(EXECUTOR_ROLE, user.address);
    
    console.log(`\n�� User Permissions:`);
    console.log(`   Admin Role: ${isAdmin ? "✅ Yes" : "❌ No"}`);
    console.log(`   Executor Role: ${isExecutor ? "✅ Yes" : "❌ No"}`);
    
    if (!isAdmin && !isExecutor) {
      console.error("❌ User does not have ADMIN_ROLE or EXECUTOR_ROLE permissions");
      process.exit(1);
    }
    
    // New settings
    console.log(`\n🎯 New Settings to Apply:`);
    console.log(`   New Start Time: ${NEW_START_TIME} (${new Date(Number(NEW_START_TIME) * 1000).toLocaleString()})`);
    console.log(`   New Period Unit: ${NEW_PERIOD_UNIT} seconds (${(Number(NEW_PERIOD_UNIT)/3600).toFixed(2)} hours)`);
    
    // Calculate phase durations with new period unit
    const phase1Duration = (Number(NEW_PERIOD_UNIT) * 25) / 10;
    const phase2Duration = Number(NEW_PERIOD_UNIT) * 0.5;
    const totalDuration = Number(NEW_PERIOD_UNIT) * 3;
    
    console.log(`\n📅 Phase Durations with New Period Unit:`);
    console.log(`   Phase 1: ${phase1Duration / 3600} hours (${phase1Duration / 86400} days)`);
    console.log(`   Phase 2: ${phase2Duration / 3600} hours (${phase2Duration / 86400} days)`);
    console.log(`   Total: ${totalDuration / 3600} hours (${totalDuration / 86400} days)`);
    
    // Apply settings
    console.log(`\n🔧 Applying new settings...`);
    
    // Set start time
    try {
      console.log(`\n�� Setting start time to ${NEW_START_TIME}...`);
      const startTimeTx = await preWarStaking.connect(user).setStartTime(NEW_START_TIME);
      console.log(`   Transaction sent: ${startTimeTx.hash}`);
      
      const startTimeReceipt = await startTimeTx.wait();
      console.log(`✅ Start time set successfully!`);
      console.log(`   Transaction Hash: ${startTimeReceipt?.hash}`);
      console.log(`   Gas Used: ${startTimeReceipt?.gasUsed?.toString()}`);
      
    } catch (error: any) {
      console.error(`❌ Failed to set start time:`, error.message);
      throw error;
    }
    
    // Set period unit
    try {
      console.log(`\n📍 Setting period unit to ${NEW_PERIOD_UNIT}...`);
      const periodUnitTx = await preWarStaking.connect(user).setPeriodUnit(NEW_PERIOD_UNIT);
      console.log(`   Transaction sent: ${periodUnitTx.hash}`);
      
      const periodUnitReceipt = await periodUnitTx.wait();
      console.log(`✅ Period unit set successfully!`);
      console.log(`   Transaction Hash: ${periodUnitReceipt?.hash}`);
      console.log(`   Gas Used: ${periodUnitReceipt?.gasUsed?.toString()}`);
      
    } catch (error: any) {
      console.error(`❌ Failed to set period unit:`, error.message);
      throw error;
    }
    
    // Verify new settings
    console.log(`\n🔍 Verifying new settings...`);
    const newStartTime = await preWarStaking.startTime();
    const newPeriodUnit = await preWarStaking.periodUnit();
    const newPhase = await preWarStaking.getCurrentPhase();
    
    console.log(`\n📊 New Settings Verification:`);
    console.log(`   Start Time: ${newStartTime} (${new Date(Number(newStartTime) * 1000).toLocaleString()})`);
    console.log(`   Period Unit: ${newPeriodUnit} seconds (${(Number(newPeriodUnit)/3600).toFixed(2)} hours)`);
    console.log(`   Current Phase: ${newPhase}`);
    
    // Show phase information
    const elapsed = Math.floor(Date.now() / 1000) - Number(newStartTime);
    const phase1End = (Number(newPeriodUnit) * 25) / 10;
    const phase2End = Number(newPeriodUnit) * 3;
    
    console.log(`\n📅 Phase Information:`);
    console.log(`   Elapsed Time: ${elapsed} seconds (${(elapsed/3600).toFixed(2)} hours)`);
    console.log(`   Phase 1 Ends: ${phase1End} seconds (${(phase1End/3600).toFixed(2)} hours)`);
    console.log(`   Phase 2 Ends: ${phase2End} seconds (${(phase2End/3600).toFixed(2)} hours)`);
    
    if (elapsed < 0) {
      console.log(`   ⏰ Contract has not started yet (${Math.abs(elapsed)} seconds until start)`);
    } else if (elapsed < phase1End) {
      console.log(`   �� Currently in Phase 1 (staking phase)`);
      console.log(`   ⏰ Phase 1 ends in ${(phase1End - elapsed)/3600} hours`);
    } else if (elapsed < phase2End) {
      console.log(`   �� Currently in Phase 2 (switch phase)`);
      console.log(`   ⏰ Phase 2 ends in ${(phase2End - elapsed)/3600} hours`);
    } else {
      console.log(`   �� Currently in Phase 3 (final phase)`);
    }
    
    console.log(`\n🎉 Settings updated successfully!`);
    console.log(`💰 User remaining balance: ${ethers.formatEther(await ethers.provider.getBalance(user.address))} ETH`);
    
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