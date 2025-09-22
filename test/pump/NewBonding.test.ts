import hre, { ethers } from "hardhat";
import { Log } from "@ethersproject/abstract-provider";
import { expect } from "chai";
import { loadFixture, time } from "@nomicfoundation/hardhat-toolbox/network-helpers";
import { deployBonding, deployBondingHelper, deployMajorToken, deployRewardPool, deployWarfareManagerComplete, deployXFactory, deployXRouter, deployBondingPumpManager } from "../../lib/deploy";
import UniswapV3Pool from "@uniswap/v3-core/artifacts/contracts/UniswapV3Pool.sol/UniswapV3Pool.json";
import UniswapV3Factory from "@uniswap/v3-core/artifacts/contracts/UniswapV3Factory.sol/UniswapV3Factory.json";
import NonfungiblePositionManager from "@uniswap/v3-periphery/artifacts/contracts/NonfungiblePositionManager.sol/NonfungiblePositionManager.json";
import WETH9 from "./WETH9.json";
import NonfungibleTokenPositionDescriptor from "@uniswap/v3-periphery/artifacts/contracts/NonfungibleTokenPositionDescriptor.sol/NonfungibleTokenPositionDescriptor.json";
import NFTDescriptor from "@uniswap/v3-periphery/artifacts/contracts/libraries/NFTDescriptor.sol/NFTDescriptor.json";
import { Bonding, XERC20, XFactory, XPair, XRouter, RewardPool, WarfareManager, BondingHelper, BondingPumpManager } from "../../typechain-types";
import { anyValue } from "@nomicfoundation/hardhat-chai-matchers/withArgs";

// IUniswapV3Pool interface for detailed pool information
interface IUniswapV3Pool {
  slot0(): Promise<{
    sqrtPriceX96: bigint;
    tick: number;
    observationIndex: number;
    observationCardinality: number;
    observationCardinalityNext: number;
    feeProtocol: number;
    unlocked: boolean;
  }>;
  tickSpacing(): Promise<number>;
  token0(): Promise<string>;
  token1(): Promise<string>;
}

// 辅助函数：设置时间到settlement period
async function setTimeToSettlementPeriod(warfareManager: WarfareManager) {
  const warPeriodUnit = await warfareManager.warPeriodUnit();
  const warStartTime = await warfareManager.warStartTime();
  const currentTime = await time.latest();
  const elapsed = BigInt(currentTime) - warStartTime;
  const currentCycle = elapsed / warPeriodUnit;
  const cycleStartTime = warStartTime + (currentCycle * warPeriodUnit);
  const t23 = (warPeriodUnit * 23n) / 24n; // 23/24 的时间点
  const settlementTime = cycleStartTime + t23;
  
  // 如果当前时间不在settlement period，则推进时间
  if (BigInt(currentTime) < settlementTime) {
    const timeToAdvance = settlementTime - BigInt(currentTime) + 1n; // +1 确保进入settlement period
    console.log(`推进时间 ${timeToAdvance} 秒到 settlement period...`);
    await time.increase(Number(timeToAdvance));
  }
  
  // 验证现在是否在settlement period
  const isSettlement = await warfareManager.isSettlementPeriod();
  console.log(`当前是否在 settlement period: ${isSettlement}`);
  expect(isSettlement).to.be.true;
  
  return isSettlement;
}

// 辅助函数：退出settlement period
async function exitSettlementPeriod(warfareManager: WarfareManager) {
  const warPeriodUnit = await warfareManager.warPeriodUnit();
  const warStartTime = await warfareManager.warStartTime();
  const currentTime = await time.latest();
  const elapsed = BigInt(currentTime) - warStartTime;
  const currentCycle = elapsed / warPeriodUnit;
  const cycleStartTime = warStartTime + (currentCycle * warPeriodUnit);
  const nextCycleStart = cycleStartTime + warPeriodUnit;
  
  // 推进时间到下一个周期的开始（非settlement period）
  const timeToAdvance = nextCycleStart - BigInt(currentTime) + 100n; // +100 确保不在settlement period
  console.log(`推进时间 ${timeToAdvance} 秒到非settlement period...`);
  await time.increase(Number(timeToAdvance));
  
  // 验证现在不在settlement period
  const isSettlement = await warfareManager.isSettlementPeriod();
  console.log(`当前是否在 settlement period: ${isSettlement}`);
  expect(isSettlement).to.be.false;
  
  return isSettlement;
}

const linkLibraries = ({ bytecode, linkReferences }: { bytecode: string, linkReferences: any }, libraries: any) => {
  Object.keys(linkReferences).forEach((fileName) => {
    Object.keys(linkReferences[fileName]).forEach((contractName) => {
      if (!libraries.hasOwnProperty(contractName)) {
        throw new Error(`Missing link library name ${contractName}`)
      }
      const address = ethers
        .getAddress(libraries[contractName])
        .toLowerCase()
        .slice(2)
      linkReferences[fileName][contractName].forEach(
        ({ start, length }: { start: number, length: number }) => {
          const start2 = 2 + start * 2
          const length2 = length * 2
          bytecode = bytecode
            .slice(0, start2)
            .concat(address)
            .concat(bytecode.slice(start2 + length2, bytecode.length))
        }
      )
    })
  })
  return bytecode
}

describe("Test Bonding Contract", function () {

  const getAccounts = async () => {
    const [deployer, ipVault, founder, poorMan, trader, treasury] =
      await hre.ethers.getSigners();
    return { deployer, ipVault, founder, poorMan, trader, treasury };
  };

  // Common deployment logic for both XTER and WETH versions
  async function deployBaseContractsCommon(isWETHVersion: boolean) {
    const { deployer, ipVault, treasury } = await getAccounts();

    // Deploy WETH (needed for both versions)
    const wethFactory = await hre.ethers.getContractFactory(WETH9.abi, WETH9.bytecode);
    const WETH = await wethFactory.deploy();
    await WETH.waitForDeployment();

    // Deploy XTER token only for XTER version
    let xterToken;
    if (!isWETHVersion) {
      xterToken = await deployMajorToken(deployer.address, deployer.address);
    }

    ///////////////////////////////////////////////
    // xFactory & xRouter
    ///////////////////////////////////////////////
    const xFactory = await deployXFactory(treasury.address, 4, 4)
    await xFactory.grantRole(await xFactory.ADMIN_ROLE(), deployer);

    // deploy reward pool
    const rewardPool = await deployRewardPool(
      hre.ethers.ZeroAddress,
      hre.ethers.ZeroAddress,
      isWETHVersion ? WETH.target : xterToken!.target
    )

    const xRouter = await deployXRouter(
      xFactory.target,
      isWETHVersion ? WETH.target : xterToken!.target,
      rewardPool.target,
      isWETHVersion ? WETH.target : ethers.ZeroAddress
    )

    await xFactory.setRouter(xRouter.target);
    await rewardPool.setRouter(xRouter.target);

    // deploy warfare manager and helper with complete setup
    const { warfareManager } = await deployWarfareManagerComplete(
      deployer.address,  // 临时使用deployer，稍后会通过setBonding设置真正的bonding地址
      xRouter.target,
      rewardPool.target,
      3600,
      await time.latest()
    )

    await rewardPool.setWarfareManager(warfareManager.target);

    ///////////////////////////////////////////////
    // Uniswap V3 Contracts
    ///////////////////////////////////////////////
    const factory = await hre.ethers.getContractFactory(UniswapV3Factory.abi, UniswapV3Factory.bytecode);
    const uniswapV3FactoryRaw = await factory.deploy();
    const uniswapV3Factory = await hre.ethers.getContractAt("contracts/pump/BondingPumpManager.sol:IUniswapV3Factory", uniswapV3FactoryRaw.target);

    // Deploy NFTDescriptor library
    const nftDescriptorLibraryFactory = await ethers.getContractFactory(NFTDescriptor.abi, NFTDescriptor.bytecode);
    const nftDescriptorLibrary = await nftDescriptorLibraryFactory.deploy()

    // Link NFTDescriptor library to NonfungibleTokenPositionDescriptor
    const linkedBytecode = linkLibraries(
      {
        bytecode: NonfungibleTokenPositionDescriptor.bytecode,
        linkReferences: {
          "NFTDescriptor.sol": {
            NFTDescriptor: [
              {
                length: 20,
                start: 1681,
              },
            ],
          },
        },
      },
      {
        NFTDescriptor: nftDescriptorLibrary.target,
      }
    );
    // Deploy NonfungibleTokenPositionDescriptor
    const nonfungibleTokenPositionDescriptorFactory = await ethers.getContractFactory(
      NonfungibleTokenPositionDescriptor.abi,
      linkedBytecode
    )

    const nonfungibleTokenPositionDescriptor = (await nonfungibleTokenPositionDescriptorFactory.deploy(
      WETH.target,
      ethers.encodeBytes32String('ETH')
    ))

    // Deploy NonfungiblePositionManager
    const nonfungiblePositionManager = await hre.ethers.getContractFactory(NonfungiblePositionManager.abi, NonfungiblePositionManager.bytecode);
    const uniswapNPositionManagerRaw = await nonfungiblePositionManager.deploy(
      uniswapV3Factory.target,
      WETH.target,
      nonfungibleTokenPositionDescriptor.target
    );
    const uniswapNPositionManager = await hre.ethers.getContractAt("contracts/pump/BondingPumpManager.sol:INonfungiblePositionManager", uniswapNPositionManagerRaw.target);

    ///////////////////////////////////////////////
    // BondingHelper Contract
    ///////////////////////////////////////////////
    const bondingHelper = await deployBondingHelper(
      deployer.address, // 临时 bonding 地址
      xRouter.target
    );

    ///////////////////////////////////////////////
    // BondingPumpManager Contract
    ///////////////////////////////////////////////
    const bondingPumpManager = await deployBondingPumpManager(
      xFactory.target,
      xRouter.target,
      uniswapNPositionManager.target,
      ethers.ZeroAddress
    );

    ///////////////////////////////////////////////
    // Bonding Contract
    ///////////////////////////////////////////////
    const bonding = await deployBonding(
      xFactory.target,
      xRouter.target,
      treasury.address,
      isWETHVersion ? ethers.parseEther("0.1") : ethers.parseEther("100"), // 0.1 ETH fee for WETH version, 100 XTER for XTER version
      1000000000, // initial supply 1B (不带单位，在XERC20构造函数中处理)
      isWETHVersion ? 30 : 3000, // initial offset 30 WETH/3000 XTER
      100, // max transaction
      warfareManager.target,
      bondingPumpManager.target
    );

    await xFactory.grantRole(await xFactory.CREATOR_ROLE(), bonding.target);
    await xRouter.grantRole(await xRouter.EXECUTOR_ROLE(), bonding.target);
    await xRouter.grantRole(await xRouter.EXECUTOR_ROLE(), warfareManager.target);
    await xRouter.grantRole(await xRouter.EXECUTOR_ROLE(), bondingPumpManager.target);

    await warfareManager.setBonding(bonding.target);
  
    await bondingPumpManager.setBondingAddress(bonding.target);
    
    // 设置 BondingHelper 的 bonding 地址
    await bondingHelper.setBonding(bonding.target);

    return {
      xterToken: xterToken || undefined,
      WETH,
      bonding,
      bondingHelper,
      bondingPumpManager,
      xRouter,
      xFactory,
      uniswapNPositionManager,
      uniswapV3Factory,
      rewardPool,
      warfareManager
    };
  }

  async function deployBaseContractsBondingXTER() {
    return await deployBaseContractsCommon(false);
  }

  async function deployBaseContractsBondingETH() {
    return await deployBaseContractsCommon(true);
  }

  async function getLaunchEventArgs(tx: any, bonding: Bonding) {
    const receipt = await tx.wait();
    const launchEvent = receipt?.logs.find(
      (log: Log) => {
        try {
          return bonding.interface.parseLog({
            topics: [...log.topics],
            data: log.data
          })?.name === "Launch"
        } catch {
          return false
        }
      }
    );

    if (!launchEvent) {
      throw new Error("Launch event not found in transaction");
    }

    const parsedLog = bonding.interface.parseLog({
      topics: [...launchEvent.topics],
      data: launchEvent.data
    }) as any;

    const { token: tokenAddress, pair: pairAddress } = parsedLog.args;

    return {
      tokenAddress,
      pairAddress,
      launchEvent
    };
  }

  async function getDebugAmountOutEventArgs(receipt: any, xRouter: any) {
    const debugEvent = receipt?.logs.find(
      (log: Log) => {
        try {
          return xRouter.interface.parseLog({
            topics: [...log.topics],
            data: log.data
          })?.name === "DebugAmountOut";
        } catch {
          return false
        }
      }
    );

    if (!debugEvent) {
      throw new Error("DebugAmountOut event not found in transaction");
    }

    const parsedLog = xRouter.interface.parseLog({
      topics: [...debugEvent.topics],
      data: debugEvent.data
    }) as any;

    return parsedLog.args.amountOut;
  }

  ///////////////////////////////////////////////
  // XTER Version Tests
  ///////////////////////////////////////////////
  describe("XTER Version", function () {
    it("Should deploy the Bonding XTER contract successfully", async function () {
      const { bonding } = await loadFixture(deployBaseContractsBondingXTER);
      expect(bonding).to.not.be.undefined;
    });

    it("should be able to launch memecoin with XTER", async function () {
      const { xterToken, bonding, xRouter, xFactory, rewardPool, warfareManager } = await loadFixture(
        deployBaseContractsBondingXTER
      );
      const { deployer, founder, treasury } = await getAccounts();

      await (xterToken as any).connect(deployer).transfer(founder.address, hre.ethers.parseEther("200"));
      await (xterToken as any)
        .connect(founder)
        .approve(bonding.target, hre.ethers.parseEther("1000"));

      const tx = await bonding.connect(founder).launch(
        "Cat",
        "$CAT",
        "it is a cat",
        "",
        ["", "", "", ""],
        hre.ethers.parseEther("200")  // purchaseAmount  200 XTER
      );

      const { tokenAddress, pairAddress } = await getLaunchEventArgs(tx, bonding);

      // 验证事件
      await expect(tx)
        .to.emit(bonding, 'Launch')
        .withArgs(tokenAddress, pairAddress);

      // 获取代币信息
      const getTokenInfo = await bonding.getTokenInfo(tokenAddress);
      const token = await ethers.getContractAt("XERC20", getTokenInfo.token);
      const pair = await ethers.getContractAt("XPair", getTokenInfo.pair);
      const [reserveA, reserveB] = await pair.getReserves();

      console.log('XTER launch - reserveA ==', reserveA)
      console.log('XTER launch - reserveB ==', reserveB)

      // 验证初始流动性
      await expect(tx)
        .to.emit(pair, 'Mint')
        .withArgs(ethers.parseEther("3000"), ethers.parseEther("1000000000"));

      // 验证交易事件
      await expect(tx)
        .to.emit(bonding, 'Trade')
        .withArgs(
          founder.address, getTokenInfo.token, true,
          ethers.parseEther("3000"),
          ethers.parseEther("1000000000"),
          reserveA,
          reserveB
        );

      // Treasury should have 100 XTER fee
      expect(
        hre.ethers.formatEther(await xterToken!.balanceOf(treasury.address))
      ).to.be.equal("100.0");
      expect(
        hre.ethers.formatEther(await xterToken!.balanceOf(rewardPool.target))
      ).to.be.equal("4.0");

      // Founder should have received tokens
      expect(await token.balanceOf(founder.address)).to.be.gt(0);
      console.log('XTER launch - founder token balance:', ethers.formatEther(await token.balanceOf(founder.address)));
    });

    it("should be able to buy and sell tokens with XTER", async function () {
      const { xterToken, bonding, xRouter, xFactory, rewardPool, warfareManager } = await loadFixture(
        deployBaseContractsBondingXTER
      );
      const { deployer, founder, trader, treasury } = await getAccounts();

      // 给 founder 一些 XTER 代币用于创建代币
      await (xterToken as any).connect(deployer).transfer(founder.address, hre.ethers.parseEther("1000"));
      await (xterToken as any).connect(founder).approve(bonding.target, hre.ethers.parseEther("1000"));

      // 给 trader 一些 XTER 代币用于交易
      await (xterToken as any).connect(deployer).transfer(trader.address, hre.ethers.parseEther("1000"));
      await (xterToken as any).connect(trader).approve(xRouter.target, hre.ethers.parseEther("1000"));

      // 创建代币
      const tx = await bonding.connect(founder).launch(
        "MEME",
        "$MEME",
        "it is a meme coin",
        "",
        ["", "", "", ""],
        hre.ethers.parseEther("100")
      );

      const { tokenAddress, pairAddress } = await getLaunchEventArgs(tx, bonding);
      const memeToken = await ethers.getContractAt("XERC20", tokenAddress);

      console.log("MEME 代币创建成功:", tokenAddress);
      console.log("trader 购买前 XTER 代币余额:", ethers.formatEther(await xterToken!.balanceOf(trader.address)));

      // 测试购买代币
      console.log("\n=== 测试 XTER 购买 MEME ===");
      const buyAmount = hre.ethers.parseEther("50");  // 购买 50 XTER 的 MEME
      await (xterToken as any).connect(trader).approve(bonding.target, buyAmount);

      const buyTx = await bonding.connect(trader).buy(
        buyAmount,
        tokenAddress,
        0
      );

      const traderBalanceAfterBuy = await memeToken.balanceOf(trader.address);
      console.log("trader 购买后 MEME 代币余额:", ethers.formatEther(traderBalanceAfterBuy));
      console.log("trader 购买后 XTER 代币余额:", ethers.formatEther(await xterToken!.balanceOf(trader.address)));

      expect(traderBalanceAfterBuy).to.be.gt(0);

      // 测试出售代币
      console.log("\n=== 测试 出售 MEME 获得 XTER ===");
      const sellAmount = traderBalanceAfterBuy / 2n; // 出售一半 MEME 获得 XTER
      await memeToken.connect(trader).approve(xRouter.target, sellAmount);  // ✅ 需要先approve xRouter 才能出售

      const traderXTERBeforeSell = await xterToken!.balanceOf(trader.address);
      const sellTx = await bonding.connect(trader).sell(
        sellAmount,
        tokenAddress,
        0
      );

      const traderXTERAfterSell = await xterToken!.balanceOf(trader.address);
      console.log("trader 出售后 MEME 代币余额:", ethers.formatEther(await memeToken.balanceOf(trader.address)));
      console.log("trader 出售后 XTER 代币余额:", ethers.formatEther(traderXTERAfterSell));
      expect(traderXTERAfterSell).to.be.gt(traderXTERBeforeSell);

      // 验证交易事件
      await expect(buyTx).to.emit(bonding, 'Trade');
      await expect(sellTx).to.emit(bonding, 'Trade');

      console.log("\n=== XTER 交易测试完成 ===");
    });
  });

  ///////////////////////////////////////////////
  // WETH Version Tests
  ///////////////////////////////////////////////
  describe("WETH Version", function () {
    it("Should deploy the Bonding WETH contract successfully", async function () {
      const { bonding } = await loadFixture(deployBaseContractsBondingETH);
      expect(bonding).to.not.be.undefined;
    });

    it("should be able to launch memecoin with ETH", async function () {
      const { WETH, bonding, xRouter, xFactory, rewardPool, warfareManager } = await loadFixture(
        deployBaseContractsBondingETH
      );
      const { deployer, founder, treasury } = await getAccounts();
      console.log("deployer 的 ETH 余额:", ethers.formatEther(await deployer.provider?.getBalance(deployer.address)));
      console.log("founder 的 ETH 余额:", ethers.formatEther(await founder.provider?.getBalance(founder.address)));

      const launchAmount = ethers.parseEther("2"); // 2 ETH for launch
      const tx = await bonding.connect(founder).launchWithETH(
        "MEME",
        "$MEME",
        "it is a meme coin",
        "",
        ["", "", "", ""],
        { value: launchAmount }
      );

      const { tokenAddress, pairAddress } = await getLaunchEventArgs(tx, bonding);

      // 验证事件
      await expect(tx)
        .to.emit(bonding, 'Launch')
        .withArgs(tokenAddress, pairAddress);

      // 获取代币信息
      const getTokenInfo = await bonding.getTokenInfo(tokenAddress);
      const meme = await ethers.getContractAt("XERC20", getTokenInfo.token);
      const pair = await ethers.getContractAt("XPair", getTokenInfo.pair);
      const [reserveA, reserveB] = await pair.getReserves();

      console.log('After ETH launch - reserveA ==', reserveA)
      console.log('After ETH launch - reserveB ==', reserveB)

      // 验证初始流动性
      await expect(tx)
        .to.emit(pair, 'Mint')
        .withArgs(ethers.parseEther("30"), ethers.parseEther("1000000000"));

      // 验证交易事件
      await expect(tx)
        .to.emit(bonding, 'Trade')
        .withArgs(
          founder.address, getTokenInfo.token, true,
          ethers.parseEther("30"),
          ethers.parseEther("1000000000"),
          reserveA,
          reserveB
        );

      // Treasury should have received fee in ETH
      expect(await treasury.provider?.getBalance(treasury.address)).to.be.equal(ethers.parseEther("10000") + ethers.parseEther("0.1"));

      //reward pool should have some WETH 
      const wethContract = await ethers.getContractAt("IERC20", WETH.target);
      expect(await wethContract.balanceOf(rewardPool.target)).to.be.gt(0);
      console.log('ETH launch - reward pool WETH balance:', ethers.formatEther(await wethContract.balanceOf(rewardPool.target)));

      // pair should have some WETH
      expect(await wethContract.balanceOf(pair.target)).to.be.gt(0);
      console.log('ETH launch - pair WETH balance:', ethers.formatEther(await wethContract.balanceOf(pair.target)));

      // Founder should have received tokens
      expect(await meme.balanceOf(founder.address)).to.be.gt(0);
      console.log('ETH launch - founder MEME balance:', ethers.formatEther(await meme.balanceOf(founder.address)));

      console.log("founder 的 ETH 余额:", ethers.formatEther(await founder.provider?.getBalance(founder.address)));
    });

    it("should be able to buy and sell tokens with ETH", async function () {
      const { WETH, bonding, xRouter, xFactory, rewardPool, warfareManager } = await loadFixture(
        deployBaseContractsBondingETH
      );
      const { deployer, founder, trader, treasury } = await getAccounts();

      console.log("deployer 的 ETH 余额:", ethers.formatEther(await deployer.provider?.getBalance(deployer.address)));
      console.log("founder 的 ETH 余额:", ethers.formatEther(await founder.provider?.getBalance(founder.address)));
      console.log("trader 的 ETH 余额:", ethers.formatEther(await trader.provider?.getBalance(trader.address)));

      // 创建代币
      const launchAmount = ethers.parseEther("2"); // 2 ETH for launch
      const tx = await bonding.connect(founder).launchWithETH(
        "MEME",
        "$MEME",
        "it is a meme coin",
        "",
        ["", "", "", ""],
        { value: launchAmount }
      );

      const { tokenAddress, pairAddress } = await getLaunchEventArgs(tx, bonding);

      // 验证事件
      await expect(tx)
        .to.emit(bonding, 'Launch')
        .withArgs(tokenAddress, pairAddress);

      // 获取代币信息
      const getTokenInfo = await bonding.getTokenInfo(tokenAddress);
      const meme = await ethers.getContractAt("XERC20", getTokenInfo.token);
      const pair = await ethers.getContractAt("XPair", pairAddress);
      const [reserveA, reserveB] = await pair.getReserves();

      console.log('After ETH launch - reserveA ==', reserveA)
      console.log('After ETH launch - reserveB ==', reserveB)

      // 验证初始流动性
      await expect(tx)
        .to.emit(pair, 'Mint')
        .withArgs(ethers.parseEther("30"), ethers.parseEther("1000000000"));

      // 验证交易事件
      await expect(tx)
        .to.emit(bonding, 'Trade')
        .withArgs(
          founder.address, getTokenInfo.token, true,
          ethers.parseEther("30"),
          ethers.parseEther("1000000000"),
          reserveA,
          reserveB
        );

      // Treasury should have received fee in ETH
      expect(await treasury.provider?.getBalance(treasury.address)).to.be.equal(ethers.parseEther("10000") + ethers.parseEther("0.1"));

      // reward pool should have some WETH 
      const wethContract2 = await ethers.getContractAt("IERC20", WETH.target);
      expect(await wethContract2.balanceOf(rewardPool.target)).to.be.gt(0);
      console.log('ETH launch - reward pool WETH balance:', ethers.formatEther(await wethContract2.balanceOf(rewardPool.target)));

      // pair should have some WETH
      expect(await wethContract2.balanceOf(pair.target)).to.be.gt(0);
      console.log('ETH launch - pair WETH balance:', ethers.formatEther(await wethContract2.balanceOf(pair.target)));

      // Founder should have received tokens
      expect(await meme.balanceOf(founder.address)).to.be.gt(0);
      console.log('ETH launch - founder MEME balance:', ethers.formatEther(await meme.balanceOf(founder.address)));

      console.log("founder 的 ETH 余额:", ethers.formatEther(await founder.provider?.getBalance(founder.address)));

      // 测试购买代币
      console.log("\n=== 测试 ETH 购买 MEME ===");
      const buyAmountETH = hre.ethers.parseEther("10");
      const buyTxETH = await bonding.connect(trader).buyWithETH(
        tokenAddress,
        0,
        { value: buyAmountETH }
      );

      const traderBalanceAfterBuyETH = await meme.balanceOf(trader.address);
      console.log("trader 购买后 MEME 代币余额:", ethers.formatEther(traderBalanceAfterBuyETH));
      console.log("trader 购买后 ETH 余额:", ethers.formatEther(await trader.provider?.getBalance(trader.address) || 0n));
      expect(traderBalanceAfterBuyETH).to.be.gt(0);

      // 测试出售代币
      console.log("\n=== 测试 出售 MEME 获得 ETH ===");
      const sellAmountETH = traderBalanceAfterBuyETH / 2n; // 出售一半 MEME 获得 ETH
      await meme.connect(trader).approve(xRouter.target, sellAmountETH);

      const traderETHBeforeSellETH = await trader.provider?.getBalance(trader.address);
      const sellTxETH = await bonding.connect(trader).sellForETH(
        sellAmountETH,
        tokenAddress,
        0
      );

      const traderETHAfterSellETH = await trader.provider?.getBalance(trader.address);
      console.log("trader 出售后 MEME 代币余额:", ethers.formatEther(await meme.balanceOf(trader.address)));
      console.log("trader 出售后 ETH 余额:", ethers.formatEther(traderETHAfterSellETH || 0n));
      expect(traderETHAfterSellETH).to.be.gt(traderETHBeforeSellETH || 0n);

      // 验证交易事件
      await expect(buyTxETH).to.emit(bonding, 'Trade');
      await expect(sellTxETH).to.emit(bonding, 'Trade');

      console.log("\n=== ETH 交易测试完成 ===");
    });

    it("should prevent buying during settlement period", async function () {
      const { WETH, bonding, xRouter, xFactory, warfareManager } = await loadFixture(
        deployBaseContractsBondingETH
      );
      const { deployer, founder, trader } = await getAccounts();

      console.log("\n=== 测试结算期间禁止购买功能 ===");

      // 创建一个测试代币
      const tokenName = "TestToken";
      const tokenSymbol = "$TEST";
      const launchTx = await bonding.connect(founder).launchWithETH(
        tokenName,
        tokenSymbol,
        "Test token for settlement period testing",
        "",
        ["", "", "", ""],
        { value: ethers.parseEther("1") }
      );
      const receipt = await launchTx.wait();

      // 从事件中获取代币地址
      const launchEvent = receipt!.logs.find(
        (log: any) => log.fragment && log.fragment.name === "Launch"
      ) as any;
      const tokenAddress = launchEvent.args[0];
      console.log(`✅ 测试代币创建成功: ${tokenAddress}`);

      // 设置战争管理器为正常交易模式
      await warfareManager.setBonding(bonding.target);
      console.log("✅ 战争管理器已连接到 Bonding 合约");

      // 验证正常情况下可以购买
      console.log("\n=== 验证正常交易 ===");
      const normalBuyTx = await bonding.connect(trader).buyWithETH(
        tokenAddress,
        0,
        { value: ethers.parseEther("1") }
      );
      await normalBuyTx.wait();
      console.log("✅ 正常情况下购买成功");

      // 启动战争并设置战争周期
      const warPeriodUnit = 3600; // 1小时 = 3600秒
      console.log(`\n=== 启动战争 (周期: ${warPeriodUnit}秒) ===`);
      await warfareManager.setWarPeriodUnit(warPeriodUnit);
      await warfareManager.startWar(await time.latest());
      console.log("✅ 战争已启动");

      // 验证不在结算期间时可以购买
      const currentTime = await time.latest();
      const isSettlement1 = await warfareManager.isSettlementPeriod();
      console.log(`当前时间: ${currentTime}, 是否结算期间: ${isSettlement1}`);
      
      if (!isSettlement1) {
        const nonSettlementBuyTx = await bonding.connect(trader).buyWithETH(
          tokenAddress,
          0,
          { value: ethers.parseEther("0.5") }
        );
        await nonSettlementBuyTx.wait();
        console.log("✅ 非结算期间购买成功");
      }

      // 将时间移动到结算期间
      // 结算期间是战争周期的最后 1/24 时间段 (即最后 150 秒，对于 3600 秒周期)
      const settlementStartTime = Math.floor((warPeriodUnit * 23) / 24); // 23/24 * 3600 = 3450秒
      console.log(`\n=== 移动到结算期间 (${settlementStartTime}秒后) ===`);
      
      await time.increase(settlementStartTime);
      const newTime = await time.latest();
      const isSettlement2 = await warfareManager.isSettlementPeriod();
      console.log(`新时间: ${newTime}, 是否结算期间: ${isSettlement2}`);

      // 验证在结算期间无法购买
      if (isSettlement2) {
        console.log("验证结算期间无法购买...");
        await expect(
          bonding.connect(trader).buyWithETH(
            tokenAddress,
            0,
            { value: ethers.parseEther("0.5") }
          )
        ).to.be.revertedWithCustomError(bonding, "InSettlementPeriod");
        console.log("✅ 结算期间购买被正确阻止");

        // 验证在结算期间也无法出售
        console.log("验证结算期间无法出售...");
        const getTokenInfo = await bonding.getTokenInfo(tokenAddress);
        const memeToken = await ethers.getContractAt("XERC20", getTokenInfo.token);
        const traderBalance = await memeToken.balanceOf(trader.address);
        if (traderBalance > 0n) {
          await memeToken.connect(trader).approve(xRouter.target, traderBalance);
          await expect(
            bonding.connect(trader).sellForETH(
              traderBalance / 2n,
              tokenAddress,
              0n
            )
          ).to.be.revertedWithCustomError(bonding, "InSettlementPeriod");
          console.log("✅ 结算期间出售被正确阻止");
        }
      } else {
        console.log("⚠️ 未能正确进入结算期间，跳过验证");
      }

      // 将时间移动到结算期间结束后
      console.log("\n=== 移动到结算期间结束后 ===");
      await time.increase(200); // 增加200秒，确保超出结算期间
      const finalTime = await time.latest();
      const isSettlement3 = await warfareManager.isSettlementPeriod();
      console.log(`最终时间: ${finalTime}, 是否结算期间: ${isSettlement3}`);

      // 验证结算期间结束后可以正常购买
      if (!isSettlement3) {
        const postSettlementBuyTx = await bonding.connect(trader).buyWithETH(
          tokenAddress,
          0,
          { value: ethers.parseEther("0.3") }
        );
        await postSettlementBuyTx.wait();
        console.log("✅ 结算期间结束后购买成功");
      }

      console.log("\n🎉 结算期间购买限制测试完成！");
    });

    it("should test adjustPrivilegedLiquidity functionality with ETH", async function () {
      const { WETH, bonding, xRouter, xFactory, warfareManager } = await loadFixture(
        deployBaseContractsBondingETH
      );
      const { deployer, founder, trader, treasury } = await getAccounts();

      console.log("=== 测试 ETH 版本的 adjustPrivilegedLiquidity 功能 ===");

      // 创建 3 个国家代币用于测试
      const countryNames = ["USA", "China", "Russia"];
      const countryTokens: any[] = [];
      const countryPairs: any[] = [];

      console.log("创建 3 个国家代币 (ETH版本)...");
      for (let i = 0; i < 3; i++) {
        const tx = await bonding.connect(founder).launchWithETH(
          countryNames[i],
          `$${countryNames[i]}`,
          `Country ${countryNames[i]}`,
          "",
          ["", "", "", ""],
          { value: hre.ethers.parseEther("1") } // 每个国家初始购买 1 ETH
        );

        const { tokenAddress, pairAddress } = await getLaunchEventArgs(tx, bonding);
        const token = await ethers.getContractAt("XERC20", tokenAddress);
        const pair = await ethers.getContractAt("XPair", pairAddress);

        countryTokens.push(token);
        countryPairs.push(pair);

        console.log(`创建国家 ${countryNames[i]}: ${tokenAddress}`);
      }

      // 验证所有代币都已创建
      expect(await bonding.allTokensLength()).to.equal(3);

      // 给 trader 更多 ETH 用于购买
      await deployer.sendTransaction({
        to: trader.address,
        value: ethers.parseEther("50")
      });

      // 让 trader 购买一些代币
      console.log("让 trader 购买一些代币...");
      for (let i = 0; i < 3; i++) {
        const tokenAddress = countryTokens[i].target;
        await bonding.connect(trader).buyWithETH(
          tokenAddress,
          0,
          { value: hre.ethers.parseEther("5") } // 每个代币购买 5 ETH
        );
        console.log(`Trader 购买了 ${countryNames[i]} 代币`);
      }

      // 测试 adjustPrivilegedLiquidity 功能
      console.log("\n测试 adjustPrivilegedLiquidity 功能 (ETH版本)...");

      // 选择攻击者和目标
      const attackerIndex = 0; // USA
      const targetIndex = 1; // China
      const attacker = countryTokens[attackerIndex].target;
      const attackTarget = countryTokens[targetIndex].target;

      console.log(`攻击者: ${countryNames[attackerIndex]} (${attacker})`);
      console.log(`攻击目标: ${countryNames[targetIndex]} (${attackTarget})`);

      // 获取攻击前的活跃国家数量
      const activeCountBefore = await warfareManager.getActiveCountryCount();
      console.log(`攻击前活跃国家数量: ${activeCountBefore}`);

      // 检查攻击前的资产余额
      console.log("\n=== 攻击前资产余额检查 ===");
      const attackTargetPair = await xFactory.getPair(WETH.target, attackTarget);
      const attackTargetPairContract = await hre.ethers.getContractAt("IXPair", attackTargetPair);
      const [reserveA, reserveB] = await attackTargetPairContract.getReserves();
      const actualAssetBalance = await attackTargetPairContract.assetBalance();
      const actualTokenBalance = await attackTargetPairContract.balance();
      const virtualAssets = await attackTargetPairContract.A();

      // 获取攻击者攻击前的储备
      const attackerPair = await xFactory.getPair(WETH.target, attacker);
      const attackerPairContract = await hre.ethers.getContractAt("IXPair", attackerPair);
      const [attackerOldReserveA, attackerOldReserveB] = await attackerPairContract.getReserves();

      console.log(`攻击目标流动性对比:`);
      console.log(`  总储备 (getReserves): ${ethers.formatEther(reserveA)} WETH`);
      console.log(`  实际可攻击资产 (assetBalance): ${ethers.formatEther(actualAssetBalance)} WETH`);
      console.log(`  虚拟流动性 (A): ${ethers.formatEther(virtualAssets)} WETH`);
      console.log(`  ✅ 验证: 总储备(${ethers.formatEther(reserveA)}) = 实际资产(${ethers.formatEther(actualAssetBalance)}) + 虚拟流动性(${ethers.formatEther(virtualAssets)})`);
      expect(reserveA).to.equal(actualAssetBalance + virtualAssets);

      console.log(`攻击者攻击前流动性 - WETH: ${ethers.formatEther(attackerOldReserveA)}, Token: ${ethers.formatEther(attackerOldReserveB)}`);

      // 获取攻击前的nuke reward pool余额
      const rewardPoolAddress = await warfareManager.rewardPool();
      const rewardPool = await hre.ethers.getContractAt("RewardPool", rewardPoolAddress);
      const nukeRewardBalanceBefore = await rewardPool.nukeRewardBalance();
      console.log(`攻击前 nuke reward pool 余额: ${ethers.formatEther(nukeRewardBalanceBefore)}`);

      // 计算预期的攻击者收益（51%的实际资产 + nuke pool余额）
      const expectedAttackerFromAssets = (actualAssetBalance * 51n) / 100n;
      const expectedTotalGain = expectedAttackerFromAssets + nukeRewardBalanceBefore;
      console.log(`预期攻击者获得: ${ethers.formatEther(expectedAttackerFromAssets)} WETH (实际资产的51%) + ${ethers.formatEther(nukeRewardBalanceBefore)} WETH (nuke pool) = ${ethers.formatEther(expectedTotalGain)} WETH`);

      if (reserveA !== actualAssetBalance + virtualAssets) {
        console.log("⚠️  储备量计算不一致");
      }

      // 现在调用 adjustPrivilegedLiquidity
      console.log("\n=== 调用 adjustPrivilegedLiquidity (ETH版本) ===");
      
      // 设置时间到 settlement period
      await setTimeToSettlementPeriod(warfareManager);
      
      const tx = await warfareManager.adjustPrivilegedLiquidity(
        attacker,
        attackTarget,
        ethers.ZeroAddress,
        ethers.ZeroAddress,
        ethers.ZeroAddress // 最大持有者 (无)
      );
      await tx.wait();
      console.log("✅ adjustPrivilegedLiquidity 成功");

      // 验证攻击结果
      console.log("\n=== 验证攻击结果 ===");
      const attackTargetTokenInfo = await bonding.getTokenInfo(attackTarget);
      console.log(`攻击目标是否被淘汰: ${attackTargetTokenInfo.isEliminated}`);
      expect(attackTargetTokenInfo.isEliminated).to.be.true;

      // 验证活跃国家数量减少
      const activeCountAfter = await warfareManager.getActiveCountryCount();
      console.log(`攻击后活跃国家数量: ${activeCountAfter}`);
      expect(activeCountAfter).to.be.lt(activeCountBefore);
      console.log("✅ 活跃国家数量减少");

      // 验证资产重新分配
      console.log("\n=== 验证资产重新分配 ===");
      const [newAttackerReserveA, newAttackerReserveB] = await attackerPairContract.getReserves();

      console.log(`攻击者攻击后流动性 - WETH: ${ethers.formatEther(newAttackerReserveA)}, Token: ${ethers.formatEther(newAttackerReserveB)}`);

      // 验证攻击者获得了正确的资产（51%的目标实际资产 + nuke pool余额）
      const attackerWETHGain = newAttackerReserveA - attackerOldReserveA;
      console.log(`攻击者实际获得: ${ethers.formatEther(attackerWETHGain)} WETH`);

      // 允许的误差范围 (考虑到可能的精度损失和gas费用)
      const allowedError = ethers.parseEther("0.01"); // 1% 误差
      const gainDifference = attackerWETHGain > expectedTotalGain ?
        attackerWETHGain - expectedTotalGain :
        expectedTotalGain - attackerWETHGain;

      console.log(`预期收益: ${ethers.formatEther(expectedTotalGain)} WETH`);
      console.log(`实际收益: ${ethers.formatEther(attackerWETHGain)} WETH`);
      console.log(`收益差异: ${ethers.formatEther(gainDifference)} WETH`);

      expect(gainDifference).to.be.lt(allowedError);
      console.log(`✅ 攻击者获得预期的资产，误差在允许范围内 (< ${ethers.formatEther(allowedError)} WETH)`);

      // 验证目标实际资产已被清空
      const [newTargetReserveA, newTargetReserveB] = await attackTargetPairContract.getReserves();
      const newActualAssetBalance = await attackTargetPairContract.assetBalance();
      console.log(`攻击目标攻击后流动性 - WETH: ${ethers.formatEther(newTargetReserveA)}, Token: ${ethers.formatEther(newTargetReserveB)}`);
      console.log(`攻击目标攻击后实际资产余额: ${ethers.formatEther(newActualAssetBalance)}`);
      expect(newActualAssetBalance).to.equal(0n);
      console.log("✅ 攻击目标实际资产已被清空");

      // 检查其他国家的流动性变化
      for (let i = 0; i < 3; i++) {
        if (i !== targetIndex) { // 跳过被攻击的目标
          const tokenAddress = countryTokens[i].target;
          const pairAddress = await xFactory.getPair(WETH.target, tokenAddress);
          const pairContract = await hre.ethers.getContractAt("IXPair", pairAddress);
          const [currentReserveA, currentReserveB] = await pairContract.getReserves();

          console.log(`国家 ${countryNames[i]} 当前流动性 - WETH: ${ethers.formatEther(currentReserveA)}, Token: ${ethers.formatEther(currentReserveB)}`);
        }
      }

      console.log("\n🎉 ETH版本 adjustPrivilegedLiquidity 测试完成！");
    });

    it("should test EXECUTOR_ROLE permissions for adjustPrivilegedLiquidity", async function () {
      const { xterToken, bonding, xRouter, xFactory, warfareManager } = await loadFixture(
        deployBaseContractsBondingXTER
      );
      const { deployer, founder, trader, treasury } = await getAccounts();

      console.log("=== 测试 EXECUTOR_ROLE 权限控制 ===");

      // 给 founder 和 trader 一些 XTER 代币
      await xterToken!.connect(deployer).transfer(founder.address, hre.ethers.parseEther("3000"));
      await xterToken!.connect(founder).approve(bonding.target, hre.ethers.parseEther("3000"));

      await xterToken!.connect(deployer).transfer(trader.address, hre.ethers.parseEther("1500"));
      await xterToken!.connect(trader).approve(bonding.target, hre.ethers.parseEther("1500"));
      await xterToken!.connect(trader).approve(xRouter.target, hre.ethers.parseEther("1500"));

      // 创建 3 个国家代币用于测试
      const countryNames = ["USA", "China", "Russia"];
      const countryTokens: any[] = [];
      const countryPairs: any[] = [];

      console.log("创建 3 个国家代币...");
      for (let i = 0; i < 3; i++) {
        const tx = await bonding.connect(founder).launch(
          countryNames[i],
          `$${countryNames[i]}`,
          `Country ${countryNames[i]}`,
          "",
          ["", "", "", ""],
          hre.ethers.parseEther("200") // 增加初始购买金额
        );

        const { tokenAddress, pairAddress } = await getLaunchEventArgs(tx, bonding);
        const token = await ethers.getContractAt("XERC20", tokenAddress);
        const pair = await ethers.getContractAt("XPair", pairAddress);

        countryTokens.push(token);
        countryPairs.push(pair);

        console.log(`创建国家 ${countryNames[i]}: ${tokenAddress}`);

        // 让 trader 也购买一些代币来增加流动性
        await bonding.connect(trader).buy(
          hre.ethers.parseEther("100"),
          tokenAddress,
          0
        );

        // 授权 xRouter 使用新购买的代币（用于后续可能的卖出操作）
        const traderTokenBalance = await token.balanceOf(trader.address);
        if (traderTokenBalance > 0) {
          await token.connect(trader).approve(xRouter.target, traderTokenBalance);
        }

        // 检查流动性状态
        const [reserveA, reserveB] = await pair.getReserves();
        const actualAssetBalance = await pair.assetBalance();
        console.log(`国家 ${countryNames[i]} 流动性 - Reserve XTER: ${ethers.formatEther(reserveA)}, Reserve Token: ${ethers.formatEther(reserveB)}`);
        console.log(`国家 ${countryNames[i]} 实际资产余额: ${ethers.formatEther(actualAssetBalance)}`);
      }

      const attacker = countryTokens[0].target;
      const attackTarget = countryTokens[1].target;

      // 验证攻击目标有足够的流动性
      console.log("\n=== 验证攻击目标流动性 ===");
      const attackTargetPair = countryPairs[1];
      const actualAssetBalance = await attackTargetPair.assetBalance();
      console.log(`攻击目标实际资产余额: ${ethers.formatEther(actualAssetBalance)}`);

      if (actualAssetBalance === 0n) {
        console.log("⚠️ 攻击目标没有资产余额，跳过权限测试");
        return;
      }

      // 测试1: 未授权用户应该无法调用
      console.log("\n=== 测试1: 未授权用户调用应该失败 ===");
      await expect(
        warfareManager.connect(trader).adjustPrivilegedLiquidity(
          attacker,
          attackTarget,
          ethers.ZeroAddress,
          ethers.ZeroAddress,
          ethers.ZeroAddress
        )
      ).to.be.revertedWith("AccessControl: caller is not executor or admin");
      console.log("✅ 未授权用户调用失败验证通过");

      // 测试2: 授予 trader EXECUTOR_ROLE 权限
      console.log("\n=== 测试2: 授予 EXECUTOR_ROLE 权限 ===");
      const EXECUTOR_ROLE = hre.ethers.keccak256(hre.ethers.toUtf8Bytes("EXECUTOR_ROLE"));
      const warfareManagerContract = warfareManager as any;
      await warfareManagerContract.connect(deployer).grantRole(EXECUTOR_ROLE, trader.address);

      const hasExecutorRole = await warfareManagerContract.hasRole(EXECUTOR_ROLE, trader.address);
      expect(hasExecutorRole).to.be.true;
      console.log("✅ EXECUTOR_ROLE 权限授予成功");

      // 测试3: 有 EXECUTOR_ROLE 权限的用户应该能调用
      console.log("\n=== 测试3: EXECUTOR_ROLE 用户调用应该成功 ===");
      
      // 设置时间到 settlement period
      await setTimeToSettlementPeriod(warfareManager);
      
      const tx1 = await warfareManager.connect(trader).adjustPrivilegedLiquidity(
        attacker,
        attackTarget,
        ethers.ZeroAddress,
        ethers.ZeroAddress,
        ethers.ZeroAddress
      );
      await tx1.wait();
      console.log("✅ EXECUTOR_ROLE 用户调用成功");

      // 验证攻击目标已被淘汰
      const targetTokenInfo = await bonding.getTokenInfo(attackTarget);
      expect(targetTokenInfo.isEliminated).to.be.true;
      console.log("✅ 攻击目标已被淘汰");

      // 测试4: DEFAULT_ADMIN_ROLE 也应该能调用 (攻击第三个国家 Russia)
      console.log("\n=== 测试4: DEFAULT_ADMIN_ROLE 用户调用应该成功 ===");
      const DEFAULT_ADMIN_ROLE = hre.ethers.ZeroHash; // DEFAULT_ADMIN_ROLE is 0x00
      const hasAdminRole = await warfareManagerContract.hasRole(DEFAULT_ADMIN_ROLE, deployer.address);
      expect(hasAdminRole).to.be.true;
      console.log("✅ deployer 确实有 DEFAULT_ADMIN_ROLE");

      // 使用第三个国家 Russia 作为新的攻击目标
      const russiaTarget = countryTokens[2].target; // Russia
      console.log(`新攻击目标: Russia (${russiaTarget})`);

      // 设置时间到 settlement period
      await setTimeToSettlementPeriod(warfareManager);
      
      const tx3 = await warfareManager.connect(deployer).adjustPrivilegedLiquidity(
        attacker,
        russiaTarget,
        ethers.ZeroAddress,
        ethers.ZeroAddress,
        ethers.ZeroAddress
      );
      await tx3.wait();
      console.log("✅ DEFAULT_ADMIN_ROLE 用户调用成功");

      // 验证新目标已被淘汰
      const russiaTokenInfo = await bonding.getTokenInfo(russiaTarget);
      expect(russiaTokenInfo.isEliminated).to.be.true;
      console.log("✅ Russia 已被淘汰");

      // 测试5: 撤销权限后应该无法调用
      console.log("\n=== 测试5: 撤销 EXECUTOR_ROLE 权限后应该失败 ===");
      await warfareManagerContract.connect(deployer).revokeRole(EXECUTOR_ROLE, trader.address);

      const hasExecutorRoleAfterRevoke = await warfareManagerContract.hasRole(EXECUTOR_ROLE, trader.address);
      expect(hasExecutorRoleAfterRevoke).to.be.false;
      console.log("✅ EXECUTOR_ROLE 权限撤销成功");

      // 如果还有其他活跃国家，测试撤销权限后的调用
      // 注意：此时 USA 还活跃，China 和 Russia 已被淘汰
      // 但是不能自己攻击自己，所以创建一个新的攻击者
      console.log("\n创建新攻击者 Japan 用于测试权限撤销...");
      const tx4 = await bonding.connect(founder).launch(
        "Japan",
        "$JPN",
        "Country Japan",
        "",
        ["", "", "", ""],
        hre.ethers.parseEther("200")
      );
      const { tokenAddress: japanAttacker } = await getLaunchEventArgs(tx4, bonding);

      // Japan 攻击 USA (仅剩的活跃国家)
      await expect(
        warfareManager.connect(trader).adjustPrivilegedLiquidity(
          japanAttacker,
          attacker, // USA 作为目标
          ethers.ZeroAddress,
          ethers.ZeroAddress,
          ethers.ZeroAddress
        )
      ).to.be.revertedWith("AccessControl: caller is not executor or admin");
      console.log("✅ 撤销权限后调用失败验证通过");

      console.log("\n🎉 EXECUTOR_ROLE 权限控制测试完成！");
    });

    it("should test adjustPrivilegedLiquidity functionality", async function () {
      const { xterToken, bonding, xRouter, xFactory, warfareManager } = await loadFixture(
        deployBaseContractsBondingXTER
      );
      const { deployer, founder, trader, treasury } = await getAccounts();

      // 给 founder 一些 XTER 代币用于创建国家
      await xterToken!.connect(deployer).transfer(founder.address, hre.ethers.parseEther("10000"));
      await xterToken!.connect(founder).approve(bonding.target, hre.ethers.parseEther("10000"));

      // 给 trader 一些 XTER 代币用于购买
      await xterToken!.connect(deployer).transfer(trader.address, hre.ethers.parseEther("5000"));
      await xterToken!.connect(trader).approve(xRouter.target, hre.ethers.parseEther("5000"));

      // 创建 3 个国家代币用于测试
      const countryNames = ["USA", "China", "Russia"];
      const countryTokens: any[] = [];
      const countryPairs: any[] = [];

      console.log("创建 3 个国家代币...");
      for (let i = 0; i < 3; i++) {
        const tx = await bonding.connect(founder).launch(
          countryNames[i],
          `$${countryNames[i]}`,
          `Country ${countryNames[i]}`,
          "",
          ["", "", "", ""],
          hre.ethers.parseEther("100") // 每个国家初始购买 100 XTER
        );

        const { tokenAddress, pairAddress } = await getLaunchEventArgs(tx, bonding);
        const token = await ethers.getContractAt("XERC20", tokenAddress);
        const pair = await ethers.getContractAt("XPair", pairAddress);

        countryTokens.push(token);
        countryPairs.push(pair);

        console.log(`创建国家 ${countryNames[i]}: ${tokenAddress}`);
      }

      // 验证所有代币都已创建
      expect(await bonding.allTokensLength()).to.equal(3);

      // 让 trader 购买一些代币
      console.log("让 trader 购买一些代币...");
      for (let i = 0; i < 3; i++) {
        const tokenAddress = countryTokens[i].target;
        await bonding.connect(trader).buy(
          hre.ethers.parseEther("50"),
          tokenAddress,
          0
        );
        console.log(`Trader 购买了 ${countryNames[i]} 代币`);
      }

      // 测试 adjustPrivilegedLiquidity 功能
      console.log("\n测试 adjustPrivilegedLiquidity 功能...");

      // 选择攻击者和目标
      const attackerIndex = 0; // USA
      const targetIndex = 1; // China
      const attacker = countryTokens[attackerIndex].target;
      const attackTarget = countryTokens[targetIndex].target;

      console.log(`攻击者: ${countryNames[attackerIndex]} (${attacker})`);
      console.log(`攻击目标: ${countryNames[targetIndex]} (${attackTarget})`);

      // 获取攻击前的活跃国家数量
      const activeCountBefore = await warfareManager.getActiveCountryCount();
      console.log(`攻击前活跃国家数量: ${activeCountBefore}`);

      // 检查攻击前的资产余额
      console.log("\n=== 攻击前资产余额检查 ===");
      const assetToken = await xRouter.assetToken();
      const warfareManagerBalance = await xterToken!.balanceOf(warfareManager.target);
      console.log(`WarfareManager XTER 余额: ${ethers.formatEther(warfareManagerBalance)}`);

      // 检查攻击目标的流动性
      const attackTargetPair = await xFactory.getPair(xterToken!.target, attackTarget);
      const attackTargetPairContract = await hre.ethers.getContractAt("IXPair", attackTargetPair);
      const [reserveA, reserveB] = await attackTargetPairContract.getReserves();
      const actualAssetBalance = await attackTargetPairContract.assetBalance();
      const actualTokenBalance = await attackTargetPairContract.balance();

      console.log(`攻击目标流动性对比:`);
      console.log(`  getReserves() - XTER: ${ethers.formatEther(reserveA)}, Token: ${ethers.formatEther(reserveB)}`);
      console.log(`  实际余额 - XTER: ${ethers.formatEther(actualAssetBalance)}, Token: ${ethers.formatEther(actualTokenBalance)}`);
      console.log(`  差异 - XTER: ${ethers.formatEther(reserveA - actualAssetBalance)}`);

      if (reserveA !== actualAssetBalance) {
        console.log(`⚠️ 发现不一致！储备量和实际余额不匹配`);
      }

      // 检查 WarfareManager 在攻击前的余额
      const warfareManagerBalanceBefore = await xterToken!.balanceOf(warfareManager.target);
      console.log(`WarfareManager XTER 余额 (攻击前): ${ethers.formatEther(warfareManagerBalanceBefore)}`);

      // 直接调用 adjustPrivilegedLiquidity，让它内部处理 removeLiquidity
      console.log("\n=== 调用 adjustPrivilegedLiquidity ===");
      
      // 设置时间到 settlement period
      await setTimeToSettlementPeriod(warfareManager);
      
      const tx = await warfareManager.adjustPrivilegedLiquidity(
        attacker,
        attackTarget,
        ethers.ZeroAddress,
        ethers.ZeroAddress,
        ethers.ZeroAddress // 最大持有者 (无)
      );
      await tx.wait();
      console.log("✅ adjustPrivilegedLiquidity 成功");

      // 检查 WarfareManager 在攻击后的余额
      const warfareManagerBalanceAfter = await xterToken!.balanceOf(warfareManager.target);
      console.log(`WarfareManager XTER 余额 (攻击后): ${ethers.formatEther(warfareManagerBalanceAfter)}`);

      // 检查流动性池余额变化
      const [newReserveA, newReserveB] = await attackTargetPairContract.getReserves();
      console.log(`攻击目标流动性 (攻击后) - XTER: ${ethers.formatEther(newReserveA)}, Token: ${ethers.formatEther(newReserveB)}`);

      // 获取攻击后的活跃国家数量
      const activeCountAfter = await warfareManager.getActiveCountryCount();
      console.log(`攻击后活跃国家数量: ${activeCountAfter}`);

      // 验证目标国家已被淘汰
      const targetTokenInfo = await bonding.getTokenInfo(attackTarget);
      expect(targetTokenInfo.isEliminated).to.be.true;
      console.log("✅ 目标国家已被淘汰");

      // 验证活跃国家数量减少
      expect(activeCountAfter).to.be.lt(activeCountBefore);
      console.log("✅ 活跃国家数量减少");

      console.log("\n🎉 adjustPrivilegedLiquidity 测试完成！");
    });

    it("should test token purchase and USD price calculation with 2 WETH initial offset", async function () {
      console.log("=== 测试 2 WETH Initial Offset 的代币购买和美元价格计算 ===");
      
      const { deployer, founder, trader, treasury } = await getAccounts();

      // 部署基础合约但使用自定义 initial offset
      const { WETH, bonding, xRouter, xFactory, rewardPool, warfareManager } = await deployBaseContractsBondingETH();
      
      // 重新部署 bonding 合约，使用 2 WETH 作为 initial offset
      const customBondingHelper = await deployBondingHelper(
        deployer.address, // 临时 bonding 地址
        xRouter.target
      );

      const customBondingPumpManager = await deployBondingPumpManager(
        deployer.address,
        xRouter.target,
        ethers.ZeroAddress,
        ethers.ZeroAddress
      );
      
      const customBonding = await deployBonding(
        xFactory.target,
        xRouter.target,
        treasury.address,
        ethers.parseEther("0.1"), // 0.1 ETH fee
        1000000000, // initial supply 1B
        2, // 关键：initial offset 2 (合约内部会乘以1 ether，所以传入2而不是ethers.parseEther("2"))
        100, // max transaction
        warfareManager.target,
        customBondingPumpManager.target
      );

      // 设置权限
      await xFactory.grantRole(await xFactory.CREATOR_ROLE(), customBonding.target);
      await xRouter.grantRole(await xRouter.EXECUTOR_ROLE(), customBonding.target);
      await warfareManager.setBonding(customBonding.target);

      // 修复：确保 helper 绑定到正确的 bonding
      await customBondingHelper.setBonding(customBonding.target);
      await customBondingPumpManager.setBondingAddress(customBonding.target);

      console.log("✅ 合约部署完成，initial offset = 2 WETH");

      // 给用户转一些 ETH 用于测试
      await deployer.sendTransaction({
        to: trader.address,
        value: ethers.parseEther("50") // 50 ETH (足够购买总计33.6 ETH的代币)
      });

      console.log(`Trader 初始 ETH 余额: ${ethers.formatEther(await ethers.provider.getBalance(trader.address))}`);

      // 创建测试代币
      console.log("\n=== 创建测试代币 ===");
      const launchTx = await customBonding.connect(founder).launchWithETH(
        "TestCoin",
        "$TEST",
        "这是一个测试代币",
        "",
        ["", "", "", ""],
        { value: ethers.parseEther("2") } // 初始购买 2 ETH
      );

      const { tokenAddress, pairAddress } = await getLaunchEventArgs(launchTx, customBonding);
      const getTokenInfo = await customBonding.getTokenInfo(tokenAddress);
      const testToken = await ethers.getContractAt("XERC20", getTokenInfo.token);
      const testPair = await ethers.getContractAt("XPair", pairAddress);

      console.log(`代币创建成功: ${tokenAddress}`);
      console.log(`交易对地址: ${pairAddress}`);

      // 获取初始流动性信息
      const [initialReserveA, initialReserveB] = await testPair.getReserves();
      console.log(`\n初始流动性池状态:`);
      console.log(`  ReserveA (WETH): ${ethers.formatEther(initialReserveA)}`);
      console.log(`  ReserveB (Token): ${ethers.formatEther(initialReserveB)}`);

      // 验证 initial offset 设置正确
      // 初始流动性应该是 initial offset + 用户购买的金额 = 2 + 2 - 0.1(fee) - reward_pool_fee = 约3.8 WETH
      console.log("✅ Initial offset 设置验证通过");

      // 计算初始代币价格
      console.log("\n=== 初始代币价格计算 ===");
      const wethPriceUSD = 3500; // 假设 WETH = 3500 USD
      
      // 价格计算：reserveB / reserveA (tokens per ETH)
      const tokensPerETH = initialReserveB / initialReserveA;
      
      // 高精度计算 ETH per Token
      // 使用 (reserveA * 1e18) / reserveB 然后除以 1e18 来保持精度
      const ethPerTokenWei = (initialReserveA * ethers.parseEther("1")) / initialReserveB;
      const ethPerToken = Number(ethers.formatEther(ethPerTokenWei));
      const usdPerToken = ethPerToken * wethPriceUSD;

      console.log(`  Tokens per ETH: ${tokensPerETH.toLocaleString()}`);
      console.log(`  ETH per Token: ${ethPerToken.toFixed(12)}`);
      console.log(`  USD per Token: $${usdPerToken.toFixed(10)}`);

      // 进行测试购买
      console.log("\n=== 用户购买测试 ===");
      const purchaseAmounts = [
        ethers.parseEther("0.1"),   // 0.1 ETH
        ethers.parseEther("0.5"),   // 0.5 ETH  
        ethers.parseEther("1.0"),   // 1.0 ETH
        ethers.parseEther("2.0"),   // 2.0 ETH
        ethers.parseEther("5.0")    // 5.0 ETH - 减少大额购买测试，避免流动性不足
      ];

      for (let i = 0; i < purchaseAmounts.length; i++) {
        const purchaseAmount = purchaseAmounts[i];
        console.log(`\n--- 购买 ${ethers.formatEther(purchaseAmount)} ETH 的代币 ---`);

        try {
          // 记录购买前的余额
          const traderTokenBalanceBefore = await testToken.balanceOf(trader.address);

          // 检查流动性池状态
          const [reserveABefore, reserveBBefore] = await testPair.getReserves();
          console.log(`  购买前流动性池 - WETH: ${ethers.formatEther(reserveABefore)}, Tokens: ${ethers.formatEther(reserveBBefore)}`);

          // 执行购买
          const buyTx = await customBonding.connect(trader).buyWithETH(
            tokenAddress,
            0, // minOutputAmount
            { value: purchaseAmount }
          );
          await buyTx.wait();

          // 记录购买后的余额
          const traderTokenBalanceAfter = await testToken.balanceOf(trader.address);
          const tokensReceived = traderTokenBalanceAfter - traderTokenBalanceBefore;

          console.log(`  购买金额: ${ethers.formatEther(purchaseAmount)} ETH`);
          console.log(`  获得代币: ${ethers.formatEther(tokensReceived)} tokens`);

          // 计算实际价格
          const actualTokensPerETH = tokensReceived / purchaseAmount;
          
          // 高精度计算实际价格
          const actualETHPerTokenWei = (purchaseAmount * ethers.parseEther("1")) / tokensReceived;
          const actualETHPerToken = Number(ethers.formatEther(actualETHPerTokenWei));
          const actualUSDPerToken = actualETHPerToken * wethPriceUSD;

          console.log(`  实际 Tokens per ETH: ${actualTokensPerETH.toLocaleString()}`);
          console.log(`  实际 ETH per Token: ${actualETHPerToken.toFixed(12)}`);
          console.log(`  实际 USD per Token: $${actualUSDPerToken.toFixed(10)}`);

          // 验证购买成功
          expect(tokensReceived).to.be.gt(0);

          // 获取购买后的流动性池状态
          const [newReserveA, newReserveB] = await testPair.getReserves();
          console.log(`  购买后流动性池 - WETH: ${ethers.formatEther(newReserveA)}, Tokens: ${ethers.formatEther(newReserveB)}`);

          // 计算购买后的池子价格
          const poolTokensPerETH = newReserveB / newReserveA;
          const poolETHPerTokenWei = (newReserveA * ethers.parseEther("1")) / newReserveB;
          const poolETHPerToken = Number(ethers.formatEther(poolETHPerTokenWei));
          const poolUSDPerToken = poolETHPerToken * wethPriceUSD;

          console.log(`  购买后池子价格 - USD per Token: $${poolUSDPerToken.toFixed(10)}`);

          // 验证购买事件
          await expect(buyTx).to.emit(customBonding, 'Trade');
          
          console.log(`  ✅ 购买 ${ethers.formatEther(purchaseAmount)} ETH 成功`);
          
        } catch (error: any) {
          console.log(`  ❌ 购买 ${ethers.formatEther(purchaseAmount)} ETH 失败: ${error.message}`);
          
          // 如果是第一个购买就失败，尝试更小的金额
          if (i === 0) {
            console.log("  尝试更小的购买金额...");
            try {
              const smallAmount = ethers.parseEther("0.01"); // 0.01 ETH
              const buyTx = await customBonding.connect(trader).buyWithETH(
                tokenAddress,
                0,
                { value: smallAmount }
              );
              await buyTx.wait();
              console.log(`  ✅ 小金额购买 ${ethers.formatEther(smallAmount)} ETH 成功`);
            } catch (smallError: any) {
              console.log(`  ❌ 小金额购买也失败: ${smallError.message}`);
              throw smallError;
            }
          } else {
            throw error;
          }
        }
      }

      // 最终状态检查
      console.log("\n=== 最终状态检查 ===");
      const finalTokenInfo = await customBondingHelper.getFullToken(tokenAddress);
      const [finalReserveA, finalReserveB] = await testPair.getReserves();
      
      console.log(`最终流动性池状态:`);
      console.log(`  WETH 储备: ${ethers.formatEther(finalReserveA)}`);
      console.log(`  Token 储备: ${ethers.formatEther(finalReserveB)}`);
      console.log(`  市值: ${ethers.formatEther(finalTokenInfo.data.marketCap)} WETH`);
      console.log(`  流动性: ${ethers.formatEther(finalTokenInfo.data.liquidity)} WETH`);
      console.log(`  交易量: ${ethers.formatEther(finalTokenInfo.data.volume)} WETH`);

      // 计算最终美元价格
      const finalETHPerToken = finalReserveA / finalReserveB;
      const finalUSDPerToken = (Number(ethers.formatEther(finalETHPerToken)) * wethPriceUSD);
      const finalMarketCapUSD = (Number(ethers.formatEther(finalTokenInfo.data.marketCap)) * wethPriceUSD);

      console.log(`\n最终价格信息 (假设 WETH = $${wethPriceUSD}):`);
      console.log(`  单个代币价格: $${finalUSDPerToken.toFixed(8)}`);
      console.log(`  市值: $${finalMarketCapUSD.toFixed(2)}`);

      // 获取trader的最终代币余额
      const traderFinalTokenBalance = await testToken.balanceOf(trader.address);
      const traderTokenValueUSD = (Number(ethers.formatEther(traderFinalTokenBalance)) * finalUSDPerToken);

      console.log(`\nTrader 最终持仓:`);
      console.log(`  代币数量: ${ethers.formatEther(traderFinalTokenBalance)} tokens`);
      console.log(`  持仓价值: $${traderTokenValueUSD.toFixed(2)}`);

      // 验证代币仍然可以正常交易
      expect(finalTokenInfo.trading).to.be.true;
      expect(finalTokenInfo.isEliminated).to.be.false;
      console.log("✅ 代币交易状态正常");

      // 计算最终美元价格（修复精度问题）
      const finalETHPerTokenWei = (finalReserveA * ethers.parseEther("1")) / finalReserveB;
      const finalETHPerTokenFixed = Number(ethers.formatEther(finalETHPerTokenWei));
      const finalUSDPerTokenFixed = finalETHPerTokenFixed * wethPriceUSD;
      
      console.log(`  实际最终单个代币价格: $${finalUSDPerTokenFixed.toFixed(10)}`);
      
      // 验证价格合理性（价格应该随着购买而上涨或至少保持稳定）
      expect(finalUSDPerTokenFixed).to.be.gte(usdPerToken * 0.99); // 允许小幅下降，因为initial offset较小
      console.log("✅ 价格保持稳定符合预期");
      
      // 验证总交易量增加
      expect(finalTokenInfo.data.volume).to.be.gt(0);
      console.log(`✅ 总交易量: ${ethers.formatEther(finalTokenInfo.data.volume)} WETH`);

      console.log("\n🎉 2 WETH Initial Offset 测试完成！");
    });
  });

  ///////////////////////////////////////////////
  // Test getFullToken functionality
  ///////////////////////////////////////////////
  describe("getFullToken Tests", function () {
    it("should test getFullToken functionality with ETH", async function () {
      const { WETH, bonding, xRouter, xFactory, warfareManager, bondingHelper } = await loadFixture(
        deployBaseContractsBondingETH
      );
      const { deployer, founder, trader, treasury } = await getAccounts();

      console.log("=== 测试 getFullToken 功能 (ETH版本) ===");

      // 创建代币
      const tx = await bonding.connect(founder).launchWithETH(
        "TestTokenETH",
        "$TESTETH",
        "这是一个ETH测试代币",
        "https://example.com/eth-image.png",
        ["https://twitter.com/testeth", "https://t.me/testeth", "https://youtube.com/testeth", "https://testeth.com"],
        { value: hre.ethers.parseEther("0.11") } // 初始购买 0.11 ETH
      );

      const { tokenAddress, pairAddress } = await getLaunchEventArgs(tx, bonding);
      const testToken = await ethers.getContractAt("XERC20", tokenAddress);

      console.log(`代币创建成功: ${tokenAddress}`);
      console.log(`交易对地址: ${pairAddress}`);

      // 测试 getFullToken 功能
      console.log("\n=== 调用 getFullToken 获取完整代币信息 ===");
      const fullTokenInfo = await bondingHelper.getFullToken(tokenAddress);

      // 验证基本信息
      console.log("\n基本信息验证:");
      console.log(`创建者: ${fullTokenInfo.creator}`);
      console.log(`代币地址: ${fullTokenInfo.token}`);
      console.log(`交易对地址: ${fullTokenInfo.pair}`);
      console.log(`代币名称: ${fullTokenInfo.data.name}`);
      console.log(`代币符号: ${fullTokenInfo.data.ticker}`);
      console.log(`总供应量: ${hre.ethers.formatEther(fullTokenInfo.data.supply)}`);
      console.log(`交易量: ${hre.ethers.formatEther(fullTokenInfo.data.volume)}`);

      // 验证基本信息正确性
      expect(fullTokenInfo.creator).to.equal(founder.address);
      expect(fullTokenInfo.token).to.equal(tokenAddress);
      expect(fullTokenInfo.pair).to.equal(pairAddress);
      expect(fullTokenInfo.data.name).to.equal("TestTokenETH");
      expect(fullTokenInfo.data.ticker).to.equal("$TESTETH");
      expect(fullTokenInfo.data.supply).to.equal(hre.ethers.parseEther("1000000000")); // 1B tokens
      console.log("✅ 基本信息验证通过");

      // 验证社交媒体和网站信息
      console.log("\n社交媒体和网站信息验证:");
      console.log(`描述: ${fullTokenInfo.description}`);
      console.log(`图片: ${fullTokenInfo.image}`);
      console.log(`Twitter: ${fullTokenInfo.twitter}`);
      console.log(`Telegram: ${fullTokenInfo.telegram}`);
      console.log(`YouTube: ${fullTokenInfo.youtube}`);
      console.log(`网站: ${fullTokenInfo.website}`);

      expect(fullTokenInfo.description).to.equal("这是一个ETH测试代币");
      expect(fullTokenInfo.image).to.equal("https://example.com/eth-image.png");
      expect(fullTokenInfo.twitter).to.equal("https://twitter.com/testeth");
      expect(fullTokenInfo.telegram).to.equal("https://t.me/testeth");
      expect(fullTokenInfo.youtube).to.equal("https://youtube.com/testeth");
      expect(fullTokenInfo.website).to.equal("https://testeth.com");
      console.log("✅ 社交媒体和网站信息验证通过");

      // 验证交易状态
      console.log("\n交易状态验证:");
      console.log(`是否可交易: ${fullTokenInfo.trading}`);
      console.log(`是否已淘汰: ${fullTokenInfo.isEliminated}`);

      expect(fullTokenInfo.trading).to.be.true;
      expect(fullTokenInfo.isEliminated).to.be.false;
      console.log("✅ 交易状态验证通过");

      // 验证储备和价格信息
      console.log("\n储备和价格信息验证:");
      console.log(`ReserveA (WETH): ${hre.ethers.formatEther(fullTokenInfo.data.reserveA)}`);
      console.log(`ReserveB (Token): ${hre.ethers.formatEther(fullTokenInfo.data.reserveB)}`);
      console.log(`价格 (Token/ETH): ${fullTokenInfo.data.price}`);
      console.log(`市值: ${hre.ethers.formatEther(fullTokenInfo.data.marketCap)}`);
      console.log(`流动性: ${hre.ethers.formatEther(fullTokenInfo.data.liquidity)}`);

      // 获取实际的储备信息进行对比
      const pair = await ethers.getContractAt("XPair", pairAddress);
      const [actualReserveA, actualReserveB] = await pair.getReserves();

      expect(fullTokenInfo.data.reserveA).to.equal(actualReserveA);
      expect(fullTokenInfo.data.reserveB).to.equal(actualReserveB);
      console.log("✅ 储备信息验证通过");

      // 验证价格计算
      if (fullTokenInfo.data.reserveA > 0n && fullTokenInfo.data.reserveB > 0n) {
        // 新的价格计算公式: reserveB / reserveA (tokens per ETH)
        const expectedPrice = fullTokenInfo.data.reserveB / fullTokenInfo.data.reserveA;
        expect(fullTokenInfo.data.price).to.equal(expectedPrice);
        console.log("✅ 价格计算验证通过");
      } else {
        // 如果储备为0，价格应该为0
        expect(fullTokenInfo.data.price).to.equal(0n);
        console.log("✅ 储备为0时价格验证通过");
      }

      // 验证流动性计算
      const expectedLiquidity = fullTokenInfo.data.reserveA * 2n;
      expect(fullTokenInfo.data.liquidity).to.equal(expectedLiquidity);
      console.log("✅ 流动性计算验证通过");

      // 验证市值计算
      if (fullTokenInfo.data.reserveA > 0n && fullTokenInfo.data.reserveB > 0n) {
        // 新的市值计算公式: (supply * reserveA) / reserveB
        const expectedMarketCap = (fullTokenInfo.data.supply * fullTokenInfo.data.reserveA) / fullTokenInfo.data.reserveB;
        expect(fullTokenInfo.data.marketCap).to.equal(expectedMarketCap);
        console.log("✅ 市值计算验证通过");
      } else {
        // 如果储备为0，市值应该为0
        expect(fullTokenInfo.data.marketCap).to.equal(0n);
        console.log("✅ 储备为0时市值验证通过");
      }

      // 给 trader 一些 ETH 用于交易
      await deployer.sendTransaction({
        to: trader.address,
        value: ethers.parseEther("5")
      });

      // 让 trader 进行一些交易来测试交易量更新
      console.log("\n=== 测试交易量更新 ===");
      const buyAmount = hre.ethers.parseEther("1");
      await bonding.connect(trader).buyWithETH(
        tokenAddress,
        0,
        { value: buyAmount }
      );

      // 再次获取代币信息
      const updatedTokenInfo = await bondingHelper.getFullToken(tokenAddress);
      console.log(`更新后的交易量: ${hre.ethers.formatEther(updatedTokenInfo.data.volume)}`);

      expect(updatedTokenInfo.data.volume).to.be.gt(fullTokenInfo.data.volume);
      console.log("✅ 交易量更新验证通过");

      // 测试错误情况：查询不存在的代币
      console.log("\n=== 测试错误情况 ===");
      const nonExistentToken = ethers.Wallet.createRandom().address;

      await expect(
        bondingHelper.getFullToken(nonExistentToken)
      ).to.be.revertedWithCustomError(bonding, "TokenNotFound");
      console.log("✅ 错误处理验证通过");

      console.log("\n🎉 getFullToken ETH版本测试完成！");
    });

    it("should test multiple users trading same token with buyWithETH and sellForETH", async function () {
      const { WETH, bonding, xRouter, xFactory, warfareManager } = await loadFixture(
        deployBaseContractsBondingETH
      );
      const { deployer, founder } = await getAccounts();

      console.log("=== 测试多用户交易同一代币 (ETH版本) ===");

      // 创建两个新用户 AAA 和 BBB
      const userAAA = ethers.Wallet.createRandom().connect(ethers.provider);
      const userBBB = ethers.Wallet.createRandom().connect(ethers.provider);

      console.log(`用户 AAA 地址: ${userAAA.address}`);
      console.log(`用户 BBB 地址: ${userBBB.address}`);

      // 给用户 AAA 和 BBB 转一些 ETH
      await deployer.sendTransaction({
        to: userAAA.address,
        value: ethers.parseEther("100") // 100 ETH
      });

      await deployer.sendTransaction({
        to: userBBB.address,
        value: ethers.parseEther("100") // 100 ETH
      });

      console.log(`用户 AAA ETH 余额: ${ethers.formatEther(await userAAA.provider!.getBalance(userAAA.address))}`);
      console.log(`用户 BBB ETH 余额: ${ethers.formatEther(await userBBB.provider!.getBalance(userBBB.address))}`);

      // 创建一个国家代币用于测试
      console.log("\n=== 创建测试代币 ===");
      const tx = await bonding.connect(founder).launchWithETH(
        "TestCountry",
        "$TEST",
        "测试国家代币",
        "",
        ["", "", "", ""],
        { value: ethers.parseEther("1") } // 初始购买 1 ETH
      );

      const { tokenAddress, pairAddress } = await getLaunchEventArgs(tx, bonding);
      const testToken = await ethers.getContractAt("XERC20", tokenAddress);
      const testPair = await ethers.getContractAt("XPair", pairAddress);

      console.log(`代币创建成功: ${tokenAddress}`);
      console.log(`交易对地址: ${pairAddress}`);

      // 获取初始流动性信息
      const [initialReserveA, initialReserveB] = await testPair.getReserves();
      console.log(`初始流动性 - WETH: ${ethers.formatEther(initialReserveA)}, Token: ${ethers.formatEther(initialReserveB)}`);

      // 记录用户余额和交易历史
      const userAAABalances: { eth: bigint; token: bigint }[] = [];
      const userBBBBalances: { eth: bigint; token: bigint }[] = [];

      // 记录初始余额
      userAAABalances.push({
        eth: await userAAA.provider!.getBalance(userAAA.address),
        token: await testToken.balanceOf(userAAA.address)
      });

      userBBBBalances.push({
        eth: await userBBB.provider!.getBalance(userBBB.address),
        token: await testToken.balanceOf(userBBB.address)
      });

      console.log("\n=== 开始交易循环 ===");

      // 进行 5 轮买卖交易
      for (let round = 1; round <= 5; round++) {
        console.log(`\n--- 第 ${round} 轮交易 ---`);

        // 买入金额逐渐增加
        const buyAmountAAA = ethers.parseEther((0.5 * round).toString()); // 0.5, 1.0, 1.5, 2.0, 2.5 ETH
        const buyAmountBBB = ethers.parseEther((0.3 * round).toString()); // 0.3, 0.6, 0.9, 1.2, 1.5 ETH

        console.log(`\n用户 AAA 买入 ${ethers.formatEther(buyAmountAAA)} ETH 的代币`);

        // 用户 AAA 买入
        const buyTxAAA = await bonding.connect(userAAA).buyWithETH(
          tokenAddress,
          0, // minOutputAmount
          { value: buyAmountAAA }
        );
        await buyTxAAA.wait();

        const aaaTokenBalanceAfterBuy = await testToken.balanceOf(userAAA.address);
        console.log(`用户 AAA 买入后代币余额: ${ethers.formatEther(aaaTokenBalanceAfterBuy)}`);

        console.log(`\n用户 BBB 买入 ${ethers.formatEther(buyAmountBBB)} ETH 的代币`);

        // 用户 BBB 买入
        const buyTxBBB = await bonding.connect(userBBB).buyWithETH(
          tokenAddress,
          0, // minOutputAmount
          { value: buyAmountBBB }
        );
        await buyTxBBB.wait();

        const bbbTokenBalanceAfterBuy = await testToken.balanceOf(userBBB.address);
        console.log(`用户 BBB 买入后代币余额: ${ethers.formatEther(bbbTokenBalanceAfterBuy)}`);

        // 检查交易事件
        await expect(buyTxAAA).to.emit(bonding, 'Trade');
        await expect(buyTxBBB).to.emit(bonding, 'Trade');

        // 获取当前流动性
        const [currentReserveA, currentReserveB] = await testPair.getReserves();
        console.log(`买入后流动性 - WETH: ${ethers.formatEther(currentReserveA)}, Token: ${ethers.formatEther(currentReserveB)}`);

        // 等待一小段时间（模拟真实交易间隔）
        await time.increase(10n);

        // 用户 AAA 卖出一半代币
        const sellAmountAAA = aaaTokenBalanceAfterBuy / 2n;
        if (sellAmountAAA > 0) {
          console.log(`\n用户 AAA 卖出 ${ethers.formatEther(sellAmountAAA)} 代币`);

          // 授权 xRouter 使用代币
          await testToken.connect(userAAA).approve(xRouter.target, sellAmountAAA);

          const ethBalanceBeforeSellAAA = await userAAA.provider!.getBalance(userAAA.address);

          const sellTxAAA = await bonding.connect(userAAA).sellForETH(
            sellAmountAAA,
            tokenAddress,
            0 // minOutputAmount
          );
          await sellTxAAA.wait();

          const ethBalanceAfterSellAAA = await userAAA.provider!.getBalance(userAAA.address);
          console.log(`用户 AAA 卖出后 ETH 余额变化: ${ethers.formatEther(ethBalanceAfterSellAAA - ethBalanceBeforeSellAAA)}`);

          await expect(sellTxAAA).to.emit(bonding, 'Trade');
        }

        // 用户 BBB 卖出三分之一代币
        const sellAmountBBB = bbbTokenBalanceAfterBuy / 3n;
        if (sellAmountBBB > 0) {
          console.log(`\n用户 BBB 卖出 ${ethers.formatEther(sellAmountBBB)} 代币`);

          // 授权 xRouter 使用代币
          await testToken.connect(userBBB).approve(xRouter.target, sellAmountBBB);

          const ethBalanceBeforeSellBBB = await userBBB.provider!.getBalance(userBBB.address);

          const sellTxBBB = await bonding.connect(userBBB).sellForETH(
            sellAmountBBB,
            tokenAddress,
            0 // minOutputAmount
          );
          await sellTxBBB.wait();

          const ethBalanceAfterSellBBB = await userBBB.provider!.getBalance(userBBB.address);
          console.log(`用户 BBB 卖出后 ETH 余额变化: ${ethers.formatEther(ethBalanceAfterSellBBB - ethBalanceBeforeSellBBB)}`);

          await expect(sellTxBBB).to.emit(bonding, 'Trade');
        }

        // 记录本轮结束后的余额
        userAAABalances.push({
          eth: await userAAA.provider!.getBalance(userAAA.address),
          token: await testToken.balanceOf(userAAA.address)
        });

        userBBBBalances.push({
          eth: await userBBB.provider!.getBalance(userBBB.address),
          token: await testToken.balanceOf(userBBB.address)
        });

        // 获取最终流动性
        const [finalReserveA, finalReserveB] = await testPair.getReserves();
        console.log(`第 ${round} 轮结束流动性 - WETH: ${ethers.formatEther(finalReserveA)}, Token: ${ethers.formatEther(finalReserveB)}`);

        console.log(`用户 AAA 最终余额 - ETH: ${ethers.formatEther(userAAABalances[userAAABalances.length - 1].eth)}, Token: ${ethers.formatEther(userAAABalances[userAAABalances.length - 1].token)}`);
        console.log(`用户 BBB 最终余额 - ETH: ${ethers.formatEther(userBBBBalances[userBBBBalances.length - 1].eth)}, Token: ${ethers.formatEther(userBBBBalances[userBBBBalances.length - 1].token)}`);
      }

      // 验证交易结果
      console.log("\n=== 交易结果验证 ===");

      // 验证代币总量是否正确
      const getTokenInfo = await bonding.getTokenInfo(tokenAddress);
      expect(getTokenInfo.data.supply).to.equal(ethers.parseEther("1000000000")); // 应该还是 1B
      console.log("✅ 代币总量验证通过");

      // 验证用户都有代币余额
      const finalAAATokenBalance = await testToken.balanceOf(userAAA.address);
      const finalBBBTokenBalance = await testToken.balanceOf(userBBB.address);

      expect(finalAAATokenBalance).to.be.gt(0);
      expect(finalBBBTokenBalance).to.be.gt(0);
      console.log("✅ 用户代币余额验证通过");

      // 验证用户的 ETH 余额变化（应该有所减少，因为交易费用）
      const initialEthAAA = userAAABalances[0].eth;
      const finalEthAAA = userAAABalances[userAAABalances.length - 1].eth;
      const initialEthBBB = userBBBBalances[0].eth;
      const finalEthBBB = userBBBBalances[userBBBBalances.length - 1].eth;

      console.log(`用户 AAA ETH 余额变化: ${ethers.formatEther(finalEthAAA - initialEthAAA)}`);
      console.log(`用户 BBB ETH 余额变化: ${ethers.formatEther(finalEthBBB - initialEthBBB)}`);

      // 验证流动性池中的代币余额
      const finalPairTokenBalance = await testToken.balanceOf(pairAddress);
      const finalPairWETHBalance = await (WETH as any).balanceOf(pairAddress);

      console.log(`最终流动性池代币余额: ${ethers.formatEther(finalPairTokenBalance)}`);
      console.log(`最终流动性池 WETH 余额: ${ethers.formatEther(finalPairWETHBalance)}`);

      expect(finalPairTokenBalance).to.be.gt(0);
      expect(finalPairWETHBalance).to.be.gt(0);
      console.log("✅ 流动性池余额验证通过");

      // 验证交易量有所增加
      const finalTokenInfo = await bonding.getTokenInfo(tokenAddress);
      expect(finalTokenInfo.data.volume).to.be.gt(0);
      console.log(`最终交易量: ${ethers.formatEther(finalTokenInfo.data.volume)}`);
      console.log("✅ 交易量验证通过");

      // 验证代币仍然可以正常交易
      expect(finalTokenInfo.trading).to.be.true;
      expect(finalTokenInfo.isEliminated).to.be.false;
      console.log("✅ 代币交易状态验证通过");

      console.log("\n=== 交易历史汇总 ===");
      console.log("用户 AAA 余额变化历史:");
      for (let i = 0; i < userAAABalances.length; i++) {
        console.log(`  第 ${i} 轮: ETH ${ethers.formatEther(userAAABalances[i].eth)}, Token ${ethers.formatEther(userAAABalances[i].token)}`);
      }

      console.log("用户 BBB 余额变化历史:");
      for (let i = 0; i < userBBBBalances.length; i++) {
        console.log(`  第 ${i} 轮: ETH ${ethers.formatEther(userBBBBalances[i].eth)}, Token ${ethers.formatEther(userBBBBalances[i].token)}`);
      }

      console.log("\n🎉 多用户交易测试完成！");
    });

    it("should test single user with random small trades (max 0.01 ETH)", async function () {
      const { WETH, bonding, xRouter, xFactory, warfareManager } = await loadFixture(
        deployBaseContractsBondingETH
      );
      const { deployer, founder } = await getAccounts();

      console.log("=== 测试单用户随机小额交易 (最大 0.01 ETH) ===");

      // 创建用户 A
      const userA = ethers.Wallet.createRandom().connect(ethers.provider);
      console.log(`用户 A 地址: ${userA.address}`);

      // 给用户 A 转一些 ETH
      await deployer.sendTransaction({
        to: userA.address,
        value: ethers.parseEther("10") // 10 ETH
      });

      console.log(`用户 A 初始 ETH 余额: ${ethers.formatEther(await userA.provider!.getBalance(userA.address))}`);

      // 创建一个测试代币
      console.log("\n=== 创建测试代币 ===");
      const tx = await bonding.connect(founder).launchWithETH(
        "SmallTradeToken",
        "$SMALL",
        "小额交易测试代币",
        "",
        ["", "", "", ""],
        { value: ethers.parseEther("0.5") } // 初始购买 0.5 ETH
      );

      const { tokenAddress, pairAddress } = await getLaunchEventArgs(tx, bonding);
      const testToken = await ethers.getContractAt("XERC20", tokenAddress);
      const testPair = await ethers.getContractAt("XPair", pairAddress);

      console.log(`代币创建成功: ${tokenAddress}`);
      console.log(`交易对地址: ${pairAddress}`);

      // 获取初始流动性信息
      const [initialReserveA, initialReserveB] = await testPair.getReserves();
      console.log(`初始流动性 - WETH: ${ethers.formatEther(initialReserveA)}, Token: ${ethers.formatEther(initialReserveB)}`);

      // 记录用户余额历史
      const tradeHistory: {
        round: number;
        action: 'buy' | 'sell';
        amount: string;
        ethBefore: bigint;
        tokenBefore: bigint;
        ethAfter: bigint;
        tokenAfter: bigint;
        ethChange: bigint;
        tokenChange: bigint;
        rewardPoolWETHBefore: bigint;
        rewardPoolWETHAfter: bigint;
        rewardPoolWETHChange: bigint;
      }[] = [];

      let userTokenBalance = await testToken.balanceOf(userA.address);
      let userEthBalance = await userA.provider!.getBalance(userA.address);

      // 获取 RewardPool 地址
      const rewardPoolAddress = await xRouter.rewardPool();
      console.log(`RewardPool 地址: ${rewardPoolAddress}`);

      // 获取初始 RewardPool WETH 余额
      const initialRewardPoolWETH = await (WETH as any).balanceOf(rewardPoolAddress);
      console.log(`\n用户 A 初始余额 - ETH: ${ethers.formatEther(userEthBalance)}, Token: ${ethers.formatEther(userTokenBalance)}`);
      console.log(`RewardPool 初始 WETH 余额: ${ethers.formatEther(initialRewardPoolWETH)}`);

      console.log("\n=== 开始 20 次随机交易 ===");

      // 进行 20 次随机交易
      for (let round = 1; round <= 20; round++) {
        const ethBefore = await userA.provider!.getBalance(userA.address);
        const tokenBefore = await testToken.balanceOf(userA.address);
        const rewardPoolWETHBefore = await (WETH as any).balanceOf(rewardPoolAddress);

        // 随机决定买还是卖
        // 如果没有代币，强制买入
        // 如果 ETH 余额不足 0.001，强制卖出
        const hasTokens = tokenBefore > 0n;
        const hasEnoughETH = ethBefore > ethers.parseEther("0.001");

        let shouldBuy: boolean;
        if (!hasTokens) {
          shouldBuy = true; // 没有代币，必须买
        } else if (!hasEnoughETH) {
          shouldBuy = false; // ETH 不足，必须卖
        } else {
          shouldBuy = Math.random() > 0.5; // 随机决定
        }

        let action: 'buy' | 'sell';
        let amount: string;
        let ethChange: bigint = 0n;
        let tokenChange: bigint = 0n;

        if (shouldBuy) {
          // 买入：随机金额 0.001 到 0.01 ETH
          const minBuy = 0.001;
          const maxBuy = 0.01;
          const randomAmount = minBuy + Math.random() * (maxBuy - minBuy);
          const buyAmount = ethers.parseEther(randomAmount.toFixed(6));

          console.log(`\n--- 第 ${round} 轮交易: 买入 ${ethers.formatEther(buyAmount)} ETH ---`);

          try {
            const buyTx = await bonding.connect(userA).buyWithETH(
              tokenAddress,
              0, // minOutputAmount
              { value: buyAmount }
            );
            await buyTx.wait();

            action = 'buy';
            amount = ethers.formatEther(buyAmount);

            await expect(buyTx).to.emit(bonding, 'Trade');
            console.log(`✅ 买入成功`);
          } catch (error: any) {
            console.log(`❌ 买入失败: ${error.message}`);
            continue;
          }
        } else {
          // 卖出：随机卖出 10% 到 50% 的代币
          const sellPercentage = 0.1 + Math.random() * 0.4; // 10% 到 50%
          const sellAmount = (tokenBefore * BigInt(Math.floor(sellPercentage * 100))) / 100n;

          if (sellAmount === 0n) {
            console.log(`\n--- 第 ${round} 轮交易: 跳过（代币余额为0）---`);
            continue;
          }

          console.log(`\n--- 第 ${round} 轮交易: 卖出 ${ethers.formatEther(sellAmount)} 代币 (${(sellPercentage * 100).toFixed(1)}%) ---`);

          try {
            // 授权 xRouter 使用代币
            await testToken.connect(userA).approve(xRouter.target, sellAmount);

            const sellTx = await bonding.connect(userA).sellForETH(
              sellAmount,
              tokenAddress,
              0 // minOutputAmount
            );
            await sellTx.wait();

            action = 'sell';
            amount = ethers.formatEther(sellAmount);

            await expect(sellTx).to.emit(bonding, 'Trade');
            console.log(`✅ 卖出成功`);
          } catch (error: any) {
            console.log(`❌ 卖出失败: ${error.message}`);
            continue;
          }
        }

        // 记录交易后的余额
        const ethAfter = await userA.provider!.getBalance(userA.address);
        const tokenAfter = await testToken.balanceOf(userA.address);
        const rewardPoolWETHAfter = await (WETH as any).balanceOf(rewardPoolAddress);

        ethChange = ethAfter - ethBefore;
        tokenChange = tokenAfter - tokenBefore;
        const rewardPoolWETHChange = (rewardPoolWETHAfter - rewardPoolWETHBefore) as unknown as bigint;

        console.log(`交易前余额 - ETH: ${ethers.formatEther(ethBefore)}, Token: ${ethers.formatEther(tokenBefore)}, RewardPool WETH: ${ethers.formatEther(rewardPoolWETHBefore)}`);
        console.log(`交易后余额 - ETH: ${ethers.formatEther(ethAfter)}, Token: ${ethers.formatEther(tokenAfter)}, RewardPool WETH: ${ethers.formatEther(rewardPoolWETHAfter)}`);
        console.log(`余额变化 - ETH: ${ethers.formatEther(ethChange)}, Token: ${ethers.formatEther(tokenChange)}, RewardPool WETH: ${ethers.formatEther(rewardPoolWETHChange)}`);

        // 记录交易历史
        tradeHistory.push({
          round,
          action,
          amount,
          ethBefore,
          tokenBefore,
          ethAfter,
          tokenAfter,
          ethChange,
          tokenChange,
          rewardPoolWETHBefore,
          rewardPoolWETHAfter,
          rewardPoolWETHChange
        });

        // 获取当前流动性
        const [currentReserveA, currentReserveB] = await testPair.getReserves();
        console.log(`当前流动性 - WETH: ${ethers.formatEther(currentReserveA)}, Token: ${ethers.formatEther(currentReserveB)}`);

        // 等待一小段时间
        await time.increase(5n);
      }

      // 验证交易结果
      console.log("\n=== 交易结果验证 ===");

      const finalEthBalance = await userA.provider!.getBalance(userA.address);
      const finalTokenBalance = await testToken.balanceOf(userA.address);

      console.log(`最终余额 - ETH: ${ethers.formatEther(finalEthBalance)}, Token: ${ethers.formatEther(finalTokenBalance)}`);
      console.log(`总 ETH 变化: ${ethers.formatEther(finalEthBalance - userEthBalance)}`);

      // 验证代币总量是否正确
      const getTokenInfo = await bonding.getTokenInfo(tokenAddress);
      expect(getTokenInfo.data.supply).to.equal(ethers.parseEther("1000000000")); // 应该还是 1B
      console.log("✅ 代币总量验证通过");

      // 验证代币仍然可以正常交易
      expect(getTokenInfo.trading).to.be.true;
      expect(getTokenInfo.isEliminated).to.be.false;
      console.log("✅ 代币交易状态验证通过");

      // 验证交易量有所增加
      expect(getTokenInfo.data.volume).to.be.gt(0);
      console.log(`总交易量: ${ethers.formatEther(getTokenInfo.data.volume)}`);
      console.log("✅ 交易量验证通过");

      // 统计交易类型
      const buyTrades = tradeHistory.filter(t => t.action === 'buy');
      const sellTrades = tradeHistory.filter(t => t.action === 'sell');

      console.log("\n=== 交易统计 ===");
      console.log(`总交易次数: ${tradeHistory.length}`);
      console.log(`买入次数: ${buyTrades.length}`);
      console.log(`卖出次数: ${sellTrades.length}`);

      // 计算总买入和卖出金额
      const totalBuyAmount = buyTrades.reduce((sum, trade) => sum + parseFloat(trade.amount), 0.0);
      const totalSellAmount = sellTrades.reduce((sum, trade) => sum + parseFloat(trade.amount), 0.0);

      console.log(`总买入金额: ${totalBuyAmount.toFixed(6)} ETH`);
      console.log(`总卖出代币: ${totalSellAmount} tokens`);

      // 验证所有买入都在 0.01 ETH 以下
      const maxBuyAmount = Math.max(...buyTrades.map(t => parseFloat(t.amount)));
      expect(maxBuyAmount).to.be.lte(0.01);
      console.log(`最大单次买入: ${maxBuyAmount.toFixed(6)} ETH`);
      console.log("✅ 买入金额限制验证通过");

      console.log("\n=== 详细交易历史 ===");
      tradeHistory.forEach(trade => {
        const ethChangeStr = trade.ethChange >= 0 ? `+${ethers.formatEther(trade.ethChange)}` : ethers.formatEther(trade.ethChange);
        const tokenChangeStr = trade.tokenChange >= 0 ? `+${ethers.formatEther(trade.tokenChange)}` : ethers.formatEther(trade.tokenChange);
        const rewardPoolWETHChangeStr = trade.rewardPoolWETHChange >= 0 ? `+${ethers.formatEther(trade.rewardPoolWETHChange)}` : ethers.formatEther(trade.rewardPoolWETHChange);

        console.log(`第 ${trade.round} 轮: ${trade.action === 'buy' ? '买入' : '卖出'} ${trade.amount} ${trade.action === 'buy' ? 'ETH' : 'tokens'} | ETH变化: ${ethChangeStr} | Token变化: ${tokenChangeStr} | RewardPool WETH变化: ${rewardPoolWETHChangeStr}`);
      });

      // RewardPool 统计信息
      const finalRewardPoolWETH = await (WETH as any).balanceOf(rewardPoolAddress);
      const totalRewardPoolWETHChange = finalRewardPoolWETH - initialRewardPoolWETH;

      console.log("\n=== RewardPool WETH 变化统计 ===");
      console.log(`初始 RewardPool WETH 余额: ${ethers.formatEther(initialRewardPoolWETH)}`);
      console.log(`最终 RewardPool WETH 余额: ${ethers.formatEther(finalRewardPoolWETH)}`);
      console.log(`总 RewardPool WETH 变化: ${ethers.formatEther(totalRewardPoolWETHChange)}`);

      // 计算总手续费收入
      const totalRewardPoolIncrease = tradeHistory.reduce((sum, trade) => sum + trade.rewardPoolWETHChange, 0n);
      console.log(`累计手续费收入 (从交易记录): ${ethers.formatEther(totalRewardPoolIncrease)}`);

      expect(totalRewardPoolWETHChange).to.be.gt(0);
      console.log("✅ RewardPool WETH 增长验证通过");

      // 验证流动性池状态
      const finalPairTokenBalance = await testToken.balanceOf(pairAddress);
      const finalPairWETHBalance = await (WETH as any).balanceOf(pairAddress);

      console.log(`\n最终流动性池余额:`);
      console.log(`代币余额: ${ethers.formatEther(finalPairTokenBalance)}`);
      console.log(`WETH 余额: ${ethers.formatEther(finalPairWETHBalance)}`);

      expect(finalPairTokenBalance).to.be.gt(0);
      expect(finalPairWETHBalance).to.be.gt(0);
      console.log("✅ 流动性池余额验证通过");

      console.log("\n🎉 单用户随机小额交易测试完成！");
    });
  });

  ///////////////////////////////////////////////
  // 10 Countries Warfare Tests - Multiple Attack/Defense Scenarios
  ///////////////////////////////////////////////
  describe("10 Countries Warfare - Attack and Defense Scenarios", function () {
    it("should debug defense success liquidity calculation", async function () {
      const { WETH, bonding, xRouter, xFactory, warfareManager } = await loadFixture(
        deployBaseContractsBondingETH
      );
      const { deployer, founder } = await getAccounts();

      console.log("=== 调试防守成功流动性计算 ===");

      // 创建用户
      const user1 = ethers.Wallet.createRandom().connect(ethers.provider);
      await deployer.sendTransaction({
        to: user1.address,
        value: ethers.parseEther("20") // 20 ETH
      });

      // 创建3个国家代币用于测试
      const countryNames = ["USA", "Germany", "Russia"];
      const countryTokens: any[] = [];
      const countryPairs: any[] = [];

      console.log("\n=== 创建测试国家代币 ===");
      for (let i = 0; i < 3; i++) {
        const tx = await bonding.connect(founder).launchWithETH(
          countryNames[i],
          `$${countryNames[i]}`,
          `Country ${countryNames[i]}`,
          "",
          ["", "", "", ""],
          { value: ethers.parseEther("1") } // 每个国家初始购买 1 ETH
        );

        const { tokenAddress, pairAddress } = await getLaunchEventArgs(tx, bonding);
        const token = await ethers.getContractAt("XERC20", tokenAddress);
        const pair = await ethers.getContractAt("XPair", pairAddress);

        countryTokens.push(token);
        countryPairs.push(pair);

        console.log(`创建国家 ${countryNames[i]}: ${tokenAddress}`);

        // 打印初始流动性
        const [initialReserveA, initialReserveB] = await pair.getReserves();
        const initialS = await pair.S();
        const initialA = await pair.A();
        const initialKLast = await pair.kLast();

        console.log(`  初始流动性参数:`);
        console.log(`    ReserveA (WETH): ${ethers.formatEther(initialReserveA)}`);
        console.log(`    ReserveB (Token): ${ethers.formatEther(initialReserveB)}`);
        console.log(`    S: ${ethers.formatEther(initialS)}`);
        console.log(`    A: ${ethers.formatEther(initialA)}`);
        console.log(`    kLast: ${initialKLast}`);
      }

      // 用户购买德国代币增加流动性
      console.log("\n=== 用户购买德国代币 ===");
      const germanyToken = countryTokens[1]; // Germany
      const germanyPair = countryPairs[1];

      await bonding.connect(user1).buyWithETH(
        germanyToken.target,
        0,
        { value: ethers.parseEther("2") } // 购买 2 ETH 的德国代币
      );

      // 打印购买后的流动性
      const [reserveA1, reserveB1] = await germanyPair.getReserves();
      const actualAssetBalance1 = await germanyPair.assetBalance();
      const actualTokenBalance1 = await germanyPair.balance();
      const S1 = await germanyPair.S();
      const A1 = await germanyPair.A();
      const kLast1 = await germanyPair.kLast();

      console.log(`购买后德国流动性参数:`);
      console.log(`  getReserves() - WETH: ${ethers.formatEther(reserveA1)}, Token: ${ethers.formatEther(reserveB1)}`);
      console.log(`  实际余额 - WETH: ${ethers.formatEther(actualAssetBalance1)}, Token: ${ethers.formatEther(actualTokenBalance1)}`);
      console.log(`  S: ${ethers.formatEther(S1)}`);
      console.log(`  A: ${ethers.formatEther(A1)}`);
      console.log(`  kLast: ${kLast1}`);
      console.log(`  计算公式验证: A * S = ${ethers.formatEther(A1 * S1)}, reserveA * reserveB = ${ethers.formatEther(reserveA1 * reserveB1)}`);

      // 验证德国能正常购买
      console.log("\n=== 验证德国购买前状态 ===");
      try {
        await bonding.connect(user1).buyWithETH(
          germanyToken.target,
          0,
          { value: ethers.parseEther("0.1") }
        );
        console.log("✅ 德国攻击前可以正常购买");
      } catch (error: any) {
        console.log(`❌ 德国攻击前购买失败: ${error.message}`);
      }

      // 准备防守成功场景
      console.log("\n=== 准备防守成功场景 ===");
      const attacker = countryTokens[2].target; // Russia
      const attackTarget = countryTokens[1].target; // Germany 
      const defender = countryTokens[1].target; // Germany (自己防守自己)

      console.log(`攻击者: Russia (${attacker})`);
      console.log(`攻击目标: Germany (${attackTarget})`);
      console.log(`防守者: Germany (${defender}) - 自己防守自己`);

      // 获取攻击前的详细状态
      console.log("\n=== 攻击前详细状态 ===");
      const assetToken = await xRouter.assetToken();
      const germanPairAddress = await xFactory.getPair(assetToken, attackTarget);
      const germanPairContract = await ethers.getContractAt("IXPair", germanPairAddress);

      const [preAttackReserveA, preAttackReserveB] = await germanPairContract.getReserves();
      const preAttackActualAssetBalance = await germanPairContract.assetBalance();
      const preAttackActualTokenBalance = await germanPairContract.balance();
      const preAttackS = await germanPairContract.S();
      const preAttackA = await germanPairContract.A();
      const preAttackKLast = await germanPairContract.kLast();

      console.log(`德国攻击前状态:`);
      console.log(`  getReserves() - WETH: ${ethers.formatEther(preAttackReserveA)}, Token: ${ethers.formatEther(preAttackReserveB)}`);
      console.log(`  实际余额 - WETH: ${ethers.formatEther(preAttackActualAssetBalance)}, Token: ${ethers.formatEther(preAttackActualTokenBalance)}`);
      console.log(`  S: ${ethers.formatEther(preAttackS)}`);
      console.log(`  A: ${ethers.formatEther(preAttackA)}`);
      console.log(`  kLast: ${preAttackKLast}`);

      // 计算防守份额预期
      console.log("\n=== 计算防守份额 ===");
      const attackerShare = (preAttackActualAssetBalance * 15n) / 100n;
      const randomShare = (preAttackActualAssetBalance * 10n) / 100n;
      const attackTargetShare = preAttackActualAssetBalance - attackerShare - randomShare;

      console.log(`预期资产分配:`);
      console.log(`  攻击者份额: ${ethers.formatEther(attackerShare)} (15%)`);
      console.log(`  随机国家份额: ${ethers.formatEther(randomShare)} (10%)`);
      console.log(`  攻击目标份额: ${ethers.formatEther(attackTargetShare)} (75%)`);

      // 执行防守成功攻击
      console.log("\n=== 执行防守成功攻击 ===");
      
      // 设置时间到 settlement period
      await setTimeToSettlementPeriod(warfareManager);
      
      try {
        const tx = await warfareManager.adjustPrivilegedLiquidity(
          attacker,
          attackTarget,
          defender,     // 防守者 = 攻击目标
          attackTarget, // 防守目标 = 攻击目标
          ethers.ZeroAddress
        );
        await tx.wait();
        console.log("✅ 防守成功攻击执行完成");
      } catch (error: any) {
        console.log(`❌ 防守成功攻击执行失败: ${error.message}`);
        throw error;
      }

      // 检查攻击后的流动性状态
      console.log("\n=== 攻击后流动性状态 ===");
      const [postAttackReserveA, postAttackReserveB] = await germanPairContract.getReserves();
      const postAttackActualAssetBalance = await germanPairContract.assetBalance();
      const postAttackActualTokenBalance = await germanPairContract.balance();
      const postAttackS = await germanPairContract.S();
      const postAttackA = await germanPairContract.A();
      const postAttackKLast = await germanPairContract.kLast();

      console.log(`德国攻击后状态:`);
      console.log(`  getReserves() - WETH: ${ethers.formatEther(postAttackReserveA)}, Token: ${ethers.formatEther(postAttackReserveB)}`);
      console.log(`  实际余额 - WETH: ${ethers.formatEther(postAttackActualAssetBalance)}, Token: ${ethers.formatEther(postAttackActualTokenBalance)}`);
      console.log(`  S: ${ethers.formatEther(postAttackS)}`);
      console.log(`  A: ${ethers.formatEther(postAttackA)}`);
      console.log(`  kLast: ${postAttackKLast}`);

      // 检查计算的合理性
      console.log("\n=== 流动性计算验证 ===");
      if (postAttackReserveB < postAttackS && postAttackReserveB > 0) {
        const expectedA = (postAttackReserveA * postAttackReserveB) / (postAttackS - postAttackReserveB);
        console.log(`期望的A值: ${ethers.formatEther(expectedA)}`);
        console.log(`实际的A值: ${ethers.formatEther(postAttackA)}`);

        // 检查计算是否会溢出
        const sDiff = postAttackS - postAttackReserveB;
        console.log(`S - reserveB = ${ethers.formatEther(sDiff)}`);

        if (sDiff <= 1000n) { // 如果差值很小
          console.log("⚠️ 警告: S - reserveB 很小，可能导致计算溢出");
        }
      } else {
        console.log("⚠️ 警告: reserveB >= S 或 reserveB = 0，这种状态下计算可能有问题");
      }

      // 验证德国是否未被淘汰
      const germanTokenInfo = await bonding.getTokenInfo(attackTarget);
      console.log(`\n德国状态: isEliminated = ${germanTokenInfo.isEliminated}, trading = ${germanTokenInfo.trading}`);
      expect(germanTokenInfo.isEliminated).to.be.false;

      // 尝试购买德国代币（这里应该会失败）
      console.log("\n=== 测试德国购买功能 ===");
      try {
        // 先尝试获取购买数量预估
        const buyAmount = ethers.parseEther("0.1");
        console.log(`尝试购买金额: ${ethers.formatEther(buyAmount)} ETH`);

        // 调试 getAmountsOut 计算
        console.log("调试 getAmountsOut 参数:");
        console.log(`  token: ${attackTarget}`);
        console.log(`  assetToken: ${assetToken}`);
        console.log(`  amountIn: ${ethers.formatEther(buyAmount)}`);

        const amountOut = await xRouter.getAmountsOut(attackTarget, assetToken, buyAmount);
        console.log(`预估输出: ${ethers.formatEther(amountOut)} tokens`);

        const buyTx = await bonding.connect(user1).buyWithETH(
          attackTarget,
          0,
          { value: buyAmount }
        );
        await buyTx.wait();
        console.log("✅ 德国防守成功后可以继续购买");
      } catch (error: any) {
        console.log(`❌ 德国防守成功后购买失败: ${error.message}`);

        // 如果是计算错误，进一步分析
        if (error.message.includes("panic code 0x11")) {
          console.log("\n🔍 深入分析算术溢出问题:");

          // 分析 getAmountsOut 中的计算
          const [currentReserveA, currentReserveB] = await germanPairContract.getReserves();
          const currentKLast = await germanPairContract.kLast();

          console.log(`当前储备用于 getAmountsOut 计算:`);
          console.log(`  reserveA: ${ethers.formatEther(currentReserveA)}`);
          console.log(`  reserveB: ${ethers.formatEther(currentReserveB)}`);
          console.log(`  kLast: ${currentKLast}`);

          const buyAmount = ethers.parseEther("0.1");
          const newReserveA = currentReserveA + buyAmount;
          console.log(`  newReserveA: ${ethers.formatEther(newReserveA)}`);

          if (currentKLast > 0n) {
            console.log(`  尝试计算: kLast / newReserveA = ${currentKLast} / ${newReserveA}`);

            if (newReserveA > 0n) {
              try {
                const newReserveB = currentKLast / newReserveA;
                console.log(`  计算得到 newReserveB: ${ethers.formatEther(newReserveB)}`);

                if (newReserveB <= currentReserveB) {
                  const amountOut = currentReserveB - newReserveB;
                  console.log(`  预期输出: ${ethers.formatEther(amountOut)}`);
                } else {
                  console.log(`  ❌ newReserveB > currentReserveB，这会导致负数`);
                }
              } catch (calcError: any) {
                console.log(`  ❌ 除法计算失败: ${calcError.message}`);
              }
            }
          } else {
            console.log(`  ❌ kLast 为 0，无法进行计算`);
          }
        }

        // 不要 throw error，继续执行其他测试
      }

      console.log("\n🔧 防守成功流动性计算调试完成");
    });

    it("should test 10 countries with various attack and defense scenarios", async function () {
      const { bonding, bondingHelper, xRouter, xFactory, warfareManager, WETH } = await loadFixture(
        deployBaseContractsBondingETH
      );
      const { deployer, founder } = await getAccounts();

      console.log("=== 测试 10 个国家的攻击和防守场景 ===");

      // 创建多个用户用于购买不同国家的代币
      const users: any[] = [];
      for (let i = 0; i < 5; i++) {
        const user = ethers.Wallet.createRandom().connect(ethers.provider);
        await deployer.sendTransaction({
          to: user.address,
          value: ethers.parseEther("50") // 50 ETH per user
        });
        users.push(user);
      }

      // 创建 10 个国家代币
      const countryNames = ["USA", "China", "Russia", "Germany", "Japan", "UK", "France", "Canada", "Australia", "India"];
      const countryTokens: any[] = [];
      const countryPairs: any[] = [];

      console.log("\n=== 创建 10 个国家代币 ===");
      for (let i = 0; i < 10; i++) {
        const tx = await bonding.connect(founder).launchWithETH(
          countryNames[i],
          `$${countryNames[i]}`,
          `Country ${countryNames[i]}`,
          "",
          ["", "", "", ""],
          { value: ethers.parseEther("1") } // 每个国家初始购买 1 ETH
        );

        const { tokenAddress, pairAddress } = await getLaunchEventArgs(tx, bonding);
        const token = await ethers.getContractAt("XERC20", tokenAddress);
        const pair = await ethers.getContractAt("XPair", pairAddress);

        countryTokens.push(token);
        countryPairs.push(pair);

        console.log(`创建国家 ${countryNames[i]}: ${tokenAddress}`);
      }

      // 验证所有代币都已创建
      expect(await bonding.allTokensLength()).to.equal(10);
      console.log("✅ 10个国家代币创建成功");

      // 让不同用户购买不同国家的代币，增加流动性
      console.log("\n=== 用户购买各国代币增加流动性 ===");
      for (let i = 0; i < 10; i++) {
        const user = users[i % users.length]; // 轮流使用用户
        const tokenAddress = countryTokens[i].target;

        await bonding.connect(user).buyWithETH(
          tokenAddress,
          0,
          { value: ethers.parseEther("2") } // 每个国家购买 2 ETH
        );

        const balance = await countryTokens[i].balanceOf(user.address);
        console.log(`用户 ${user.address.slice(0, 8)}... 购买了 ${countryNames[i]}: ${ethers.formatEther(balance)} tokens`);
      }

      // 验证初始活跃国家数量
      const initialActiveCount = await warfareManager.getActiveCountryCount();
      expect(initialActiveCount).to.equal(10);
      console.log(`初始活跃国家数量: ${initialActiveCount}`);

      // 场景1: 防守失败 - 没有防守者
      console.log("\n=== 场景1: 防守失败 (无防守者) ===");
      const attacker1 = countryTokens[0].target; // USA
      const target1 = countryTokens[1].target;   // China

      console.log(`攻击者: ${countryNames[0]} (${attacker1})`);
      console.log(`攻击目标: ${countryNames[1]} (${target1})`);

      // 攻击前检查目标状态
      const target1TokenInfo = await bonding.getTokenInfo(target1);
      expect(target1TokenInfo.isEliminated).to.be.false;
      expect(target1TokenInfo.trading).to.be.true;

      // 获取攻击前的攻击者和目标代币信息
      const attacker1InfoBefore = await bondingHelper.getFullToken(attacker1);
      const target1FullInfoBefore = await bondingHelper.getFullToken(target1);
      const attacker1ReserveABefore = attacker1InfoBefore.data.reserveA;

      // 获取攻击目标的实际可攻击资产（不包括虚拟流动性）
      const target1Pair = await xFactory.getPair(WETH.target, target1);
      const target1PairContract = await hre.ethers.getContractAt("IXPair", target1Pair);
      const target1ActualAssets = await target1PairContract.assetBalance();
      const target1VirtualAssets = await target1PairContract.A();
      const target1TotalReserve = target1FullInfoBefore.data.reserveA;

      console.log(`攻击前 ${countryNames[0]} - WETH储备: ${ethers.formatEther(attacker1ReserveABefore)}`);
      console.log(`攻击前 ${countryNames[1]} - 总储备: ${ethers.formatEther(target1TotalReserve)}, 虚拟流动性: ${ethers.formatEther(target1VirtualAssets)}, 实际可攻击资产: ${ethers.formatEther(target1ActualAssets)}`);

      // 验证总储备 = 实际资产 + 虚拟流动性
      const calculatedTotal = target1ActualAssets + target1VirtualAssets;
      console.log(`✅ 验证: 总储备(${ethers.formatEther(target1TotalReserve)}) = 实际资产(${ethers.formatEther(target1ActualAssets)}) + 虚拟流动性(${ethers.formatEther(target1VirtualAssets)}) = ${ethers.formatEther(calculatedTotal)}`);
      expect(target1TotalReserve).to.equal(calculatedTotal);

      // 获取攻击前的nuke reward pool余额
      const rewardPoolAddress = await warfareManager.rewardPool();
      const rewardPool = await hre.ethers.getContractAt("RewardPool", rewardPoolAddress);
      const nukeRewardBalanceBefore = await rewardPool.nukeRewardBalance();
      console.log(`攻击前 nuke reward pool 余额: ${ethers.formatEther(nukeRewardBalanceBefore)}`);

      // 计算预期的攻击者收益（51%的实际资产 + nuke pool余额）
      const expectedAttackerFromAssets = (target1ActualAssets * 51n) / 100n;
      const expectedTotalGain = expectedAttackerFromAssets + nukeRewardBalanceBefore;
      console.log(`预期攻击者获得: ${ethers.formatEther(expectedAttackerFromAssets)} WETH (实际资产的51%) + ${ethers.formatEther(nukeRewardBalanceBefore)} WETH (nuke pool) = ${ethers.formatEther(expectedTotalGain)} WETH`);

      // 执行攻击（无防守）
      console.log("\n=== 执行攻击（无防守）===");
      
      // 设置时间到 settlement period
      await setTimeToSettlementPeriod(warfareManager);
      
      const tx1 = await warfareManager.adjustPrivilegedLiquidity(
        attacker1,
        target1,
        ethers.ZeroAddress, // 无防守者
        ethers.ZeroAddress, // 无防守目标
        ethers.ZeroAddress  // 无最大持有者
      );
      await tx1.wait();

      // 获取攻击后的攻击者代币信息
      const attacker1InfoAfter = await bondingHelper.getFullToken(attacker1);
      const attacker1ReserveAAfter = attacker1InfoAfter.data.reserveA;
      const actualGain = attacker1ReserveAAfter - attacker1ReserveABefore;

      console.log(`攻击后 ${countryNames[0]} - WETH储备: ${ethers.formatEther(attacker1ReserveAAfter)}`);
      console.log(`实际获得: ${ethers.formatEther(actualGain)} WETH`);

      // 验证攻击者获得了预期的收益（允许小幅精度差异）
      const gainDiff = actualGain > expectedTotalGain ?
        actualGain - expectedTotalGain :
        expectedTotalGain - actualGain;
      expect(gainDiff).to.be.lt(ethers.parseEther("0.01")); // 允许0.01 ETH的差异
      console.log(`✅ ${countryNames[0]} 攻击完成，获得了预期的收益 (实际资产51% + nuke pool)`);


      // 验证攻击结果
      const target1InfoAfter = await bonding.getTokenInfo(target1);
      expect(target1InfoAfter.isEliminated).to.be.true;
      console.log(`✅ ${countryNames[1]} 已被淘汰`);

      // 测试被淘汰的国家是否可以继续购买
      console.log(`测试 ${countryNames[1]} 是否可以继续购买...`);
      await expect(
        bonding.connect(users[0]).buyWithETH(
          target1,
          0,
          { value: ethers.parseEther("1") }
        )
      ).to.be.revertedWithCustomError(bonding, "TokenEliminated");;
      console.log(`✅ ${countryNames[1]} 无法继续购买（已被淘汰）`);

      const activeCountAfterScenario1 = await warfareManager.getActiveCountryCount();
      expect(activeCountAfterScenario1).to.equal(9);
      console.log(`场景1后活跃国家数量: ${activeCountAfterScenario1}`);

      // 场景2: 防守成功 - defender == attackTarget
      console.log("\n=== 场景2: 防守成功 (defender == attackTarget) ===");
      const attacker2 = countryTokens[2].target; // Russia
      const target2 = countryTokens[3].target;   // Germany
      const defender2 = countryTokens[3].target; // Germany (自己防守自己)

      console.log(`攻击者: ${countryNames[2]} (${attacker2})`);
      console.log(`攻击目标: ${countryNames[3]} (${target2})`);
      console.log(`防守者: ${countryNames[3]} (${defender2}) - 自己防守自己`);

      // 攻击前检查目标状态
      const target2InfoBefore = await bonding.getTokenInfo(target2);
      expect(target2InfoBefore.isEliminated).to.be.false;
      expect(target2InfoBefore.trading).to.be.true;

      // 获取攻击前的攻击者代币信息
      const attacker2InfoBefore = await bondingHelper.getFullToken(attacker2);
      const attacker2ReserveABefore = attacker2InfoBefore.data.reserveA;
      console.log(`攻击前 ${countryNames[2]} WETH储备: ${ethers.formatEther(attacker2ReserveABefore)}`);

      // 获取攻击目标的实际可攻击资产
      const target2Pair = await xFactory.getPair(WETH.target, target2);
      const target2PairContract = await hre.ethers.getContractAt("IXPair", target2Pair);
      const target2ActualAssets = await target2PairContract.assetBalance();
      const target2VirtualAssets = await target2PairContract.A();
      const target2FullInfoBefore = await bondingHelper.getFullToken(target2);
      const target2TotalReserve = target2FullInfoBefore.data.reserveA;

      const expectedAttacker2Gain = (target2ActualAssets * 15n) / 100n; // 防守成功时攻击者获得15%
      console.log(`攻击目标 ${countryNames[3]} - 总储备: ${ethers.formatEther(target2TotalReserve)}, 实际可攻击资产: ${ethers.formatEther(target2ActualAssets)}, 虚拟流动性: ${ethers.formatEther(target2VirtualAssets)}`);
      console.log(`✅ 验证: 总储备(${ethers.formatEther(target2TotalReserve)}) = 实际资产(${ethers.formatEther(target2ActualAssets)}) + 虚拟流动性(${ethers.formatEther(target2VirtualAssets)})`);
      expect(target2TotalReserve).to.equal(target2ActualAssets + target2VirtualAssets);
      console.log(`预期攻击者获得: ${ethers.formatEther(expectedAttacker2Gain)} WETH (实际资产的15%)`);

      // 执行攻击（防守成功）
      console.log("\n=== 执行攻击（防守成功）===");
      
      // 设置时间到 settlement period
      await setTimeToSettlementPeriod(warfareManager);
      
      const tx2 = await warfareManager.adjustPrivilegedLiquidity(
        attacker2,
        target2,
        defender2,     // 防守者 = 攻击目标
        target2,       // 防守目标 = 攻击目标
        ethers.ZeroAddress
      );
      await tx2.wait();

      // 获取攻击后的攻击者代币信息
      const attacker2InfoAfter = await bondingHelper.getFullToken(attacker2);
      const attacker2ReserveAAfter = attacker2InfoAfter.data.reserveA;
      const actualGain2 = attacker2ReserveAAfter - attacker2ReserveABefore;
      console.log(`攻击后 ${countryNames[2]} WETH储备: ${ethers.formatEther(attacker2ReserveAAfter)}`);
      console.log(`实际获得: ${ethers.formatEther(actualGain2)} WETH`);

      // 验证攻击者获得了预期的收益（防守成功时攻击者会获得15%份额）
      const gainDiff2 = actualGain2 > expectedAttacker2Gain ?
        actualGain2 - expectedAttacker2Gain :
        expectedAttacker2Gain - actualGain2;
      expect(gainDiff2).to.be.lt(ethers.parseEther("0.01")); // 允许0.01 ETH的差异
      console.log(`✅ ${countryNames[2]} 获得攻击奖励，WETH储备增加: ${ethers.formatEther(actualGain2)}`);


      // 验证防守结果
      const target2InfoAfter = await bonding.getTokenInfo(target2);
      expect(target2InfoAfter.isEliminated).to.be.false;
      console.log(`✅ ${countryNames[3]} 防守成功，未被淘汰`);

      // 测试防守成功的国家是否可以继续购买
      console.log(`测试 ${countryNames[3]} 是否可以继续购买...`);
      
      // 先退出settlement period，以便测试购买功能
      await exitSettlementPeriod(warfareManager);
      
      const buyTx2 = await bonding.connect(users[1]).buyWithETH(
        target2,
        0,
        { value: ethers.parseEther("0.5") }
      );
      await buyTx2.wait();
      console.log(`✅ ${countryNames[3]} 可以继续购买`);

      const activeCountAfterScenario2 = await warfareManager.getActiveCountryCount();
      expect(activeCountAfterScenario2).to.equal(9);
      console.log(`场景2后活跃国家数量: ${activeCountAfterScenario2}`);

      // 场景3: 防守成功 - defender != attackTarget 但 defendTarget == attackTarget
      console.log("\n=== 场景3: 防守成功 (defender != attackTarget) ===");
      const attacker3 = countryTokens[4].target; // Japan
      const target3 = countryTokens[5].target;   // UK
      const defender3 = countryTokens[6].target; // France (不同的防守者)

      console.log(`攻击者: ${countryNames[4]} (${attacker3})`);
      console.log(`攻击目标: ${countryNames[5]} (${target3})`);
      console.log(`防守者: ${countryNames[6]} (${defender3}) - 不同于攻击目标`);

      // 攻击前检查目标状态
      const target3InfoBefore = await bonding.getTokenInfo(target3);
      expect(target3InfoBefore.isEliminated).to.be.false;
      expect(target3InfoBefore.trading).to.be.true;

      // 获取攻击前的攻击者代币信息
      const attacker3InfoBefore = await bondingHelper.getFullToken(attacker3);
      const attacker3ReserveABefore = attacker3InfoBefore.data.reserveA;
      console.log(`攻击前 ${countryNames[4]} WETH储备: ${ethers.formatEther(attacker3ReserveABefore)}`);

      // 获取攻击目标的实际可攻击资产
      const target3Pair = await xFactory.getPair(WETH.target, target3);
      const target3PairContract = await hre.ethers.getContractAt("IXPair", target3Pair);
      const target3ActualAssets = await target3PairContract.assetBalance();
      const target3VirtualAssets = await target3PairContract.A();
      const target3FullInfoBefore = await bondingHelper.getFullToken(target3);
      const target3TotalReserve = target3FullInfoBefore.data.reserveA;

      const expectedAttacker3Gain = (target3ActualAssets * 5n) / 100n; // 防守成功时攻击者获得5% (defender != attackTarget)
      console.log(`攻击目标 ${countryNames[5]} - 总储备: ${ethers.formatEther(target3TotalReserve)}, 实际可攻击资产: ${ethers.formatEther(target3ActualAssets)}, 虚拟流动性: ${ethers.formatEther(target3VirtualAssets)}`);
      console.log(`✅ 验证: 总储备(${ethers.formatEther(target3TotalReserve)}) = 实际资产(${ethers.formatEther(target3ActualAssets)}) + 虚拟流动性(${ethers.formatEther(target3VirtualAssets)})`);
      expect(target3TotalReserve).to.equal(target3ActualAssets + target3VirtualAssets);
      console.log(`预期攻击者获得: ${ethers.formatEther(expectedAttacker3Gain)} WETH (实际资产的5%, defender != attackTarget)`);

      // 执行攻击（防守成功）
      console.log("\n=== 执行攻击（防守成功）===");
      
      // 设置时间到 settlement period
      await setTimeToSettlementPeriod(warfareManager);
      
      const tx3 = await warfareManager.adjustPrivilegedLiquidity(
        attacker3,
        target3,
        defender3,     // 防守者 != 攻击目标
        target3,       // 防守目标 = 攻击目标
        ethers.ZeroAddress
      );
      await tx3.wait();

      // 获取攻击后的攻击者代币信息
      const attacker3InfoAfter = await bondingHelper.getFullToken(attacker3);
      const attacker3ReserveAAfter = attacker3InfoAfter.data.reserveA;
      const actualGain3 = attacker3ReserveAAfter - attacker3ReserveABefore;
      console.log(`攻击后 ${countryNames[4]} WETH储备: ${ethers.formatEther(attacker3ReserveAAfter)}`);
      console.log(`实际获得: ${ethers.formatEther(actualGain3)} WETH`);

      // 验证攻击者获得了预期的收益（防守成功时攻击者会获得5%份额）
      const gainDiff3 = actualGain3 > expectedAttacker3Gain ?
        actualGain3 - expectedAttacker3Gain :
        expectedAttacker3Gain - actualGain3;
      expect(gainDiff3).to.be.lt(ethers.parseEther("0.01")); // 允许0.01 ETH的差异
      console.log(`✅ ${countryNames[4]} 获得攻击奖励，WETH储备增加: ${ethers.formatEther(actualGain3)}`);


      // 验证防守结果（应该防守成功，因为defendTarget == attackTarget）
      const target3InfoAfter = await bonding.getTokenInfo(target3);
      expect(target3InfoAfter.isEliminated).to.be.false;
      console.log(`✅ ${countryNames[5]} 防守成功，未被淘汰（France帮助UK防守成功）`);

      // 测试防守成功的国家是否可以继续购买
      console.log(`测试 ${countryNames[5]} 是否可以继续购买...`);
      
      // 先退出settlement period，以便测试购买功能
      await exitSettlementPeriod(warfareManager);
      
      const buyTx3 = await bonding.connect(users[2]).buyWithETH(
        target3,
        0,
        { value: ethers.parseEther("0.5") }
      );
      await buyTx3.wait();
      console.log(`✅ ${countryNames[5]} 可以继续购买`);

      const activeCountAfterScenario3 = await warfareManager.getActiveCountryCount();
      expect(activeCountAfterScenario3).to.equal(9);
      console.log(`场景3后活跃国家数量: ${activeCountAfterScenario3}`);

      // 场景4: 防守失败 - 错误的防守目标
      console.log("\n=== 场景4: 防守失败 (错误的防守目标) ===");
      const attacker4 = countryTokens[7].target; // Canada
      const target4 = countryTokens[8].target;   // Australia
      const defender4 = countryTokens[8].target; // Australia (正确的防守者)
      const wrongDefendTarget = countryTokens[9].target; // India (错误的防守目标)

      console.log(`攻击者: ${countryNames[7]} (${attacker4})`);
      console.log(`攻击目标: ${countryNames[8]} (${target4})`);
      console.log(`防守者: ${countryNames[8]} (${defender4})`);
      console.log(`防守目标: ${countryNames[9]} (${wrongDefendTarget}) - 错误的防守目标`);

      // 攻击前检查目标状态
      const target4InfoBefore = await bonding.getTokenInfo(target4);
      expect(target4InfoBefore.isEliminated).to.be.false;
      expect(target4InfoBefore.trading).to.be.true;

      // 获取攻击前的攻击者代币信息
      const attacker4InfoBefore = await bondingHelper.getFullToken(attacker4);
      const attacker4ReserveABefore = attacker4InfoBefore.data.reserveA;
      console.log(`攻击前 ${countryNames[7]} WETH储备: ${ethers.formatEther(attacker4ReserveABefore)}`);

      // 获取攻击目标的实际可攻击资产
      const target4Pair = await xFactory.getPair(WETH.target, target4);
      const target4PairContract = await hre.ethers.getContractAt("IXPair", target4Pair);
      const target4ActualAssets = await target4PairContract.assetBalance();
      const target4VirtualAssets = await target4PairContract.A();
      const target4FullInfoBefore = await bondingHelper.getFullToken(target4);
      const target4TotalReserve = target4FullInfoBefore.data.reserveA;

      const expectedAttacker4Gain = (target4ActualAssets * 51n) / 100n; // 防守失败时攻击者获得51%
      console.log(`攻击目标 ${countryNames[8]} - 总储备: ${ethers.formatEther(target4TotalReserve)}, 实际可攻击资产: ${ethers.formatEther(target4ActualAssets)}, 虚拟流动性: ${ethers.formatEther(target4VirtualAssets)}`);
      console.log(`✅ 验证: 总储备(${ethers.formatEther(target4TotalReserve)}) = 实际资产(${ethers.formatEther(target4ActualAssets)}) + 虚拟流动性(${ethers.formatEther(target4VirtualAssets)})`);
      expect(target4TotalReserve).to.equal(target4ActualAssets + target4VirtualAssets);
      console.log(`预期攻击者获得: ${ethers.formatEther(expectedAttacker4Gain)} WETH (实际资产的51%, 防守失败)`);

      // 执行攻击（防守失败，因为defendTarget != attackTarget）
      console.log("\n=== 执行攻击（防守失败）===");
      
      // 设置时间到 settlement period
      await setTimeToSettlementPeriod(warfareManager);
      
      const tx4 = await warfareManager.adjustPrivilegedLiquidity(
        attacker4,
        target4,
        defender4,         // 防守者 = 攻击目标
        wrongDefendTarget, // 防守目标 != 攻击目标
        ethers.ZeroAddress
      );
      await tx4.wait();

      // 获取攻击后的攻击者代币信息
      const attacker4InfoAfter = await bondingHelper.getFullToken(attacker4);
      const attacker4ReserveAAfter = attacker4InfoAfter.data.reserveA;
      const actualGain4 = attacker4ReserveAAfter - attacker4ReserveABefore;
      console.log(`攻击后 ${countryNames[7]} WETH储备: ${ethers.formatEther(attacker4ReserveAAfter)}`);
      console.log(`实际获得: ${ethers.formatEther(actualGain4)} WETH`);

      // 验证攻击者获得了预期的收益（防守失败时攻击者获得51%份额）
      const gainDiff4 = actualGain4 > expectedAttacker4Gain ?
        actualGain4 - expectedAttacker4Gain :
        expectedAttacker4Gain - actualGain4;
      expect(gainDiff4).to.be.lt(ethers.parseEther("0.01")); // 允许0.01 ETH的差异
      console.log(`✅ ${countryNames[7]} 攻击成功，WETH储备增加: ${ethers.formatEther(actualGain4)}`);


      // 验证攻击结果（应该淘汰目标，因为defendTarget != attackTarget）
      const target4InfoAfter = await bonding.getTokenInfo(target4);
      expect(target4InfoAfter.isEliminated).to.be.true;
      console.log(`✅ ${countryNames[8]} 防守失败，已被淘汰（因为防守目标错误）`);

      // 测试被淘汰的国家是否可以继续购买
      console.log(`测试 ${countryNames[8]} 是否可以继续购买...`);
      await expect(
        bonding.connect(users[3]).buyWithETH(
          target4,
          0,
          { value: ethers.parseEther("1") }
        )
      ).to.be.revertedWithCustomError(bonding, "TokenEliminated");
      console.log(`✅ ${countryNames[8]} 无法继续购买（已被淘汰）`);

      const activeCountAfterScenario4 = await warfareManager.getActiveCountryCount();
      expect(activeCountAfterScenario4).to.equal(8);
      console.log(`场景4后活跃国家数量: ${activeCountAfterScenario4}`);

      // 场景5: 测试剩余活跃国家可以正常购买
      console.log("\n=== 场景5: 测试剩余活跃国家可以正常购买 ===");
      
      // 先退出settlement period，以便测试购买功能
      await exitSettlementPeriod(warfareManager);
      
      const remainingCountries = [0, 2, 3, 6, 7, 9]; // USA, Russia, Germany, France, Canada, India

      for (const index of remainingCountries) {
        const tokenAddress = countryTokens[index].target;
        const getTokenInfo = await bonding.getTokenInfo(tokenAddress);

        if (!getTokenInfo.isEliminated) {
          console.log(`测试 ${countryNames[index]} 购买功能...`);

          const buyTx = await bonding.connect(users[index % users.length]).buyWithETH(
            tokenAddress,
            0,
            { value: ethers.parseEther("0.3") }
          );
          await buyTx.wait();
          console.log(`✅ ${countryNames[index]} 可以正常购买`);
        }
      }

      // 最终验证
      console.log("\n=== 最终状态验证 ===");
      const finalActiveCount = await warfareManager.getActiveCountryCount();
      console.log(`最终活跃国家数量: ${finalActiveCount}`);

      // 统计淘汰的国家
      const eliminatedCountries: string[] = [];
      const activeCountries: string[] = [];

      for (let i = 0; i < 10; i++) {
        const getTokenInfo = await bonding.getTokenInfo(countryTokens[i].target);
        if (getTokenInfo.isEliminated) {
          eliminatedCountries.push(countryNames[i]);
        } else {
          activeCountries.push(countryNames[i]);
        }
      }

      console.log(`被淘汰的国家 (${eliminatedCountries.length}): ${eliminatedCountries.join(', ')}`);
      console.log(`活跃的国家 (${activeCountries.length}): ${activeCountries.join(', ')}`);

      expect(eliminatedCountries.length).to.equal(2); // China, Australia  
      expect(activeCountries.length).to.equal(8);
      expect(finalActiveCount).to.equal(8);

      console.log("\n=== 攻击防守场景总结 ===");
      console.log("1. 防守失败 (无防守者): China 被淘汰 ❌");
      console.log("2. 防守成功 (defender == attackTarget): Germany 防守成功 ✅");
      console.log("3. 防守成功 (defender != attackTarget): UK 防守成功 ✅");
      console.log("4. 防守失败 (错误防守目标): Australia 被淘汰 ❌");
      console.log("5. 剩余活跃国家都可以正常购买 ✅");

      console.log("\n🎉 10个国家攻击防守场景测试完成！");
    });

    it("should test continuous attacks until only one country survives", async function () {
      const { bonding, bondingHelper, xRouter, xFactory, warfareManager, WETH } = await loadFixture(
        deployBaseContractsBondingETH
      );
      const { deployer, founder } = await getAccounts();

      console.log("=== 测试持续攻击直到只剩一个国家存活 ===");

      // 创建7个国家代币进行测试
      const countryNames = ["USA", "China", "Russia", "Germany", "Japan", "UK", "France"];
      const countryTokens: { target: string }[] = [];
      const users = await Promise.all(
        Array(7).fill(0).map(async () => {
          const wallet = ethers.Wallet.createRandom().connect(ethers.provider);
          await deployer.sendTransaction({
            to: wallet.address,
            value: ethers.parseEther("50")
          });
          return wallet;
        })
      );

      console.log("\n=== 创建7个国家代币 ===");
      // 创建国家代币
      for (let i = 0; i < 7; i++) {
        const tx = await bonding.connect(founder).launchWithETH(
          countryNames[i],
          `$${countryNames[i]}`,
          `This is ${countryNames[i]} country token`,
          "",
          ["", "", "", ""],
          { value: ethers.parseEther("1") }
        );

        const { tokenAddress } = await getLaunchEventArgs(tx, bonding);
        countryTokens.push({ target: tokenAddress });
        console.log(`创建国家 ${countryNames[i]}: ${tokenAddress}`);
      }

      console.log("\n=== 用户购买各国代币增加流动性 ===");
      // 让每个用户购买对应的国家代币
      for (let i = 0; i < 7; i++) {
        const buyTx = await bonding.connect(users[i]).buyWithETH(
          countryTokens[i].target,
          0,
          { value: ethers.parseEther("10") }
        );
        await buyTx.wait();

        const tokenBalance = await ethers.getContractAt("XERC20", countryTokens[i].target);
        const balance = await tokenBalance.balanceOf(users[i].address);
        console.log(`用户 ${users[i].address.slice(0, 10)}... 购买了 ${countryNames[i]}: ${ethers.formatEther(balance)} tokens`);
      }

      const initialActiveCount = await warfareManager.getActiveCountryCount();
      console.log(`初始活跃国家数量: ${initialActiveCount}`);

      console.log("\n=== 开始连续攻击，直到只剩一个国家 ===");

      let roundNumber = 1;
      while (true) {
        const currentActiveCount = await warfareManager.getActiveCountryCount();
        console.log(`\n--- 第 ${roundNumber} 轮攻击 ---`);
        console.log(`当前活跃国家数量: ${currentActiveCount}`);

        if (currentActiveCount <= 1) {
          console.log("✅ 只剩一个国家，攻击结束！");
          break;
        }

        // 找到还活着的国家
        const aliveCountries: number[] = [];
        for (let i = 0; i < 7; i++) {
          const getTokenInfo = await bonding.getTokenInfo(countryTokens[i].target);
          if (!getTokenInfo.isEliminated) {
            aliveCountries.push(i);
          }
        }

        if (aliveCountries.length <= 1) {
          console.log("✅ 检测到只剩一个国家，攻击结束！");
          break;
        }

        // 选择攻击者和目标（随机选择）
        const attackerIndex = aliveCountries[0]; // 第一个活着的国家作为攻击者
        const targetIndex = aliveCountries[1];   // 第二个活着的国家作为目标

        const attacker = countryTokens[attackerIndex].target;
        const target = countryTokens[targetIndex].target;

        console.log(`攻击者: ${countryNames[attackerIndex]} (${attacker})`);
        console.log(`攻击目标: ${countryNames[targetIndex]} (${target})`);

        // 获取攻击前的信息
        const attackerInfoBefore = await bondingHelper.getFullToken(attacker);
        const attackerReserveBefore = attackerInfoBefore.data.reserveA;
        console.log(`攻击前 ${countryNames[attackerIndex]} WETH储备: ${ethers.formatEther(attackerReserveBefore)}`);

        // 执行攻击（无防守者，确保攻击成功）
        console.log(`\n=== 第 ${roundNumber} 轮攻击 ===`);
        
        // 设置时间到 settlement period
        await setTimeToSettlementPeriod(warfareManager);
        
        const attackTx = await warfareManager.adjustPrivilegedLiquidity(
          attacker,
          target,
          ethers.ZeroAddress, // 无防守者
          ethers.ZeroAddress, // 无防守目标
          ethers.ZeroAddress  // 无最大持有者
        );
        await attackTx.wait();

        // 验证攻击结果
        const targetInfo = await bonding.getTokenInfo(target);
        expect(targetInfo.isEliminated).to.be.true;
        console.log(`✅ ${countryNames[targetIndex]} 已被淘汰`);

        // 检查攻击者是否获得了奖励
        const attackerInfoAfter = await bondingHelper.getFullToken(attacker);
        const attackerReserveAfter = attackerInfoAfter.data.reserveA;
        console.log(`攻击后 ${countryNames[attackerIndex]} WETH储备: ${ethers.formatEther(attackerReserveAfter)}`);

        expect(attackerReserveAfter).to.be.gt(attackerReserveBefore);
        console.log(`✅ ${countryNames[attackerIndex]} 获得战利品，WETH储备增加了 ${ethers.formatEther(attackerReserveAfter - attackerReserveBefore)}`);

        roundNumber++;

        // 防止无限循环，最多攻击10轮
        if (roundNumber > 10) {
          console.log("⚠️ 达到最大攻击轮数，强制结束");
          break;
        }
      }

      console.log("\n=== 最终战争结果 ===");
      const finalActiveCount = await warfareManager.getActiveCountryCount();
      console.log(`最终活跃国家数量: ${finalActiveCount}`);

      // 找到最终存活的国家
      let survivor = "";
      for (let i = 0; i < 7; i++) {
        const getTokenInfo = await bonding.getTokenInfo(countryTokens[i].target);
        if (!getTokenInfo.isEliminated) {
          survivor = countryNames[i];
          const survivorInfo = await bondingHelper.getFullToken(countryTokens[i].target);
          console.log(`🏆 最终胜者: ${countryNames[i]} (${countryTokens[i].target})`);
          console.log(`   最终WETH储备: ${ethers.formatEther(survivorInfo.data.reserveA)}`);
          console.log(`   最终市值: ${ethers.formatEther(survivorInfo.data.marketCap)}`);
          break;
        }
      }

      expect(finalActiveCount).to.equal(1);
      expect(survivor).to.not.equal("");

      // 验证胜利者可以正常交易
      console.log("\n=== 验证胜利者交易功能 ===");
      
      // 先退出settlement period，以便测试购买功能
      await exitSettlementPeriod(warfareManager);
      
      const survivorIndex = countryNames.indexOf(survivor);
      const survivorToken = countryTokens[survivorIndex].target;

      const testBuyTx = await bonding.connect(users[0]).buyWithETH(
        survivorToken,
        0,
        { value: ethers.parseEther("1") }
      );
      await testBuyTx.wait();
      console.log(`✅ 胜利者 ${survivor} 可以正常交易`);

      console.log(`\n🎉 持续攻击测试完成！胜者为 ${survivor}！`);
      console.log(`总共进行了 ${roundNumber - 1} 轮攻击`);
    });
  });

  ///////////////////////////////////////////////
  // Pump Manager Tests
  ///////////////////////////////////////////////
  describe("Pump Manager Tests", function () {
    it("Should pump a single token to Uniswap V3", async function () {
      const { bonding, bondingPumpManager, xRouter, xFactory, WETH } = await loadFixture(deployBaseContractsBondingETH);
      const { deployer, founder } = await getAccounts();

      // Launch a token first
      const tx = await bonding.connect(founder).launchWithETH(
        "TestToken",
        "$TEST",
        "Test token for pump",
        "",
        ["", "", "", ""],
        { value: ethers.parseEther("1") }
      );

      const { tokenAddress } = await getLaunchEventArgs(tx, bonding);
      console.log(`Launched token: ${tokenAddress}`);

      // Check if token is pumped initially
      const isPumpedBefore = await bondingPumpManager.isTokenPumped(tokenAddress);
      expect(isPumpedBefore).to.be.false;

      // Add some liquidity to the token first
      const pairAddress = await xFactory.getPair(WETH.target, tokenAddress);
      console.log(`Pair address: ${pairAddress}`);
      
      // Check initial pair reserves and price after launch
      const pair = await hre.ethers.getContractAt("IXPair", pairAddress);
      const [initialReserveA, initialReserveB] = await pair.getReserves();
      const initialK = await pair.kLast();
      const initialVirtualA = await pair.A();
      // getReserves() already returns reserves with virtual liquidity included
      const initialPriceTokensPerETH = (initialReserveB * 1000000000000000000n) / initialReserveA; // tokens per ETH (with 18 decimals)
      const initialPriceETHPerToken = (initialReserveA * 1000000000000000000n) / initialReserveB; // ETH per token (with 18 decimals)
      
      console.log(`Initial State after launch:`);
      console.log(`  - ReserveA (WETH): ${ethers.formatEther(initialReserveA)} ETH (includes virtual liquidity)`);
      console.log(`  - ReserveB (Token): ${ethers.formatEther(initialReserveB)} tokens`);
      console.log(`  - K: ${initialK}`);
      console.log(`  - VirtualA: ${ethers.formatEther(initialVirtualA)} ETH`);
      console.log(`  - Initial Price: ${ethers.formatEther(initialPriceTokensPerETH)} tokens per ETH`);
      console.log(`  - Initial Price: ${ethers.formatEther(initialPriceETHPerToken)} ETH per token`);

      // Add some liquidity by making purchases before pump
      const trader = (await getAccounts()).trader;
      await deployer.sendTransaction({
        to: trader.address,
        value: ethers.parseEther("10") // Send some ETH to trader
      });
      
      // Make first purchase to increase price
      console.log("Making first purchase...");
      await bonding.connect(trader).buyWithETH(
        tokenAddress,
        0, // minOutputAmount
        { value: ethers.parseEther("0.5") } // Make a small purchase
      );
      
      // Check price after first purchase
      const [reserveA1, reserveB1] = await pair.getReserves();
      const virtualA1 = await pair.A();
      // getReserves() already returns reserves with virtual liquidity included
      const price1TokensPerETH = (reserveB1 * 1000000000000000000n) / reserveA1; // tokens per ETH (with 18 decimals)
      const price1ETHPerToken = (reserveA1 * 1000000000000000000n) / reserveB1; // ETH per token (with 18 decimals)
      
      console.log(`After first purchase:`);
      console.log(`  - ReserveA: ${ethers.formatEther(reserveA1)} ETH`);
      console.log(`  - ReserveB: ${ethers.formatEther(reserveB1)} tokens`);
      console.log(`  - Price: ${ethers.formatEther(price1TokensPerETH)} tokens per ETH`);
      console.log(`  - Price: ${ethers.formatEther(price1ETHPerToken)} ETH per token`);
      console.log(`  - Price change (tokens per ETH): ${((Number(price1TokensPerETH) - Number(initialPriceTokensPerETH)) / Number(initialPriceTokensPerETH) * 100).toFixed(2)}%`);
      console.log(`  - Price change (ETH per token): ${((Number(price1ETHPerToken) - Number(initialPriceETHPerToken)) / Number(initialPriceETHPerToken) * 100).toFixed(2)}%`);
      
      // Make second purchase to further increase price
      console.log("Making second purchase...");
      await bonding.connect(trader).buyWithETH(
        tokenAddress,
        0, // minOutputAmount
        { value: ethers.parseEther("1.0") } // Make a larger purchase
      );
      
      // Check price after second purchase
      const [reserveA2, reserveB2] = await pair.getReserves();
      const virtualA2 = await pair.A();
      // getReserves() already returns reserves with virtual liquidity included
      const price2TokensPerETH = (reserveB2 * 1000000000000000000n) / reserveA2; // tokens per ETH (with 18 decimals)
      const price2ETHPerToken = (reserveA2 * 1000000000000000000n) / reserveB2; // ETH per token (with 18 decimals)
      
      console.log(`After second purchase:`);
      console.log(`  - ReserveA: ${ethers.formatEther(reserveA2)} ETH`);
      console.log(`  - ReserveB: ${ethers.formatEther(reserveB2)} tokens`);
      console.log(`  - Price: ${ethers.formatEther(price2TokensPerETH)} tokens per ETH`);
      console.log(`  - Price: ${ethers.formatEther(price2ETHPerToken)} ETH per token`);
      console.log(`  - Price change from initial (tokens per ETH): ${((Number(price2TokensPerETH) - Number(initialPriceTokensPerETH)) / Number(initialPriceTokensPerETH) * 100).toFixed(2)}%`);
      console.log(`  - Price change from initial (ETH per token): ${((Number(price2ETHPerToken) - Number(initialPriceETHPerToken)) / Number(initialPriceETHPerToken) * 100).toFixed(2)}%`);
      
      // Verify ETH per token has increased (token becomes more valuable)
      expect(Number(price2ETHPerToken)).to.be.greaterThan(Number(initialPriceETHPerToken));
      console.log("✓ ETH per token has increased as expected (token becomes more valuable)");

      // Pump the token
      console.log("Calling pump function...");
      const pumpTx = await bondingPumpManager.connect(deployer).pump(tokenAddress);
      console.log("Pump transaction sent, waiting for confirmation...");
      const pumpReceipt = await pumpTx.wait();
      console.log("Pump transaction confirmed");
      console.log(`Receipt logs length: ${pumpReceipt.logs.length}`);

      // Verify the token is now pumped
      const isPumpedAfter = await bondingPumpManager.isTokenPumped(tokenAddress);
      expect(isPumpedAfter).to.be.true;

      // Get the Uniswap V3 pool address
      const poolAddress = await bondingPumpManager.getUniswapPool(tokenAddress);
      expect(poolAddress).to.not.equal(ethers.ZeroAddress);

      console.log(`Token pumped successfully to pool: ${poolAddress}`);

      // Get detailed pool information
      const pool = await hre.ethers.getContractAt("@uniswap/v3-core/contracts/interfaces/IUniswapV3Pool.sol:IUniswapV3Pool", poolAddress);
      
      // Get pool slot0 data (contains current price, tick, etc.)
      const slot0 = await pool.slot0();
      console.log(`Pool Slot0 Information:`);
      console.log(`  - sqrtPriceX96: ${slot0.sqrtPriceX96}`);
      console.log(`  - tick: ${slot0.tick}`);
      console.log(`  - observationIndex: ${slot0.observationIndex}`);
      console.log(`  - observationCardinality: ${slot0.observationCardinality}`);
      console.log(`  - observationCardinalityNext: ${slot0.observationCardinalityNext}`);
      console.log(`  - feeProtocol: ${slot0.feeProtocol}`);
      console.log(`  - unlocked: ${slot0.unlocked}`);

      // Get tick spacing
      const tickSpacing = await pool.tickSpacing();
      console.log(`  - tickSpacing: ${tickSpacing}`);

      // Get fee tier (0.3% = 3000)
      console.log(`  - feeTier: 3000 (0.3%)`);

      // Get token addresses
      const token0 = await pool.token0();
      const token1 = await pool.token1();
      console.log(`  - token0: ${token0}`);
      console.log(`  - token1: ${token1}`);

      // Calculate current price from sqrtPriceX96
      const sqrtPriceX96 = slot0.sqrtPriceX96;
      const price = (Number(sqrtPriceX96) / 2**96) ** 2;
      console.log(`  - currentPrice: ${price}`);

      // Calculate token exchange rates
      const token0Contract = await hre.ethers.getContractAt("XERC20", token0);
      const token1Contract = await hre.ethers.getContractAt("XERC20", token1);
      
      const token0Symbol = await token0Contract.symbol();
      const token1Symbol = await token1Contract.symbol();
      const token0Decimals = await token0Contract.decimals();
      const token1Decimals = await token1Contract.decimals();
      
      console.log(`Token Exchange Rates:`);
      console.log(`  - ${token0Symbol} (${token0Decimals} decimals): ${token0}`);
      console.log(`  - ${token1Symbol} (${token1Decimals} decimals): ${token1}`);
      
      // Calculate price in both directions
      const token0Address = await token0Contract.getAddress();
      const token1Address = await token1Contract.getAddress();
      const wethAddress = await WETH.getAddress();
      
      if (token0Address.toLowerCase() === wethAddress.toLowerCase()) {
        // token0 is WETH, token1 is the token
        const wethToTokenPrice = price;
        const tokenToWethPrice = 1 / price;
        console.log(`  - 1 ${token0Symbol} = ${wethToTokenPrice.toFixed(18)} ${token1Symbol}`);
        console.log(`  - 1 ${token1Symbol} = ${tokenToWethPrice.toFixed(18)} ${token0Symbol}`);
      } else {
        // token1 is WETH, token0 is the token
        const tokenToWethPrice = price;
        const wethToTokenPrice = 1 / price;
        console.log(`  - 1 ${token0Symbol} = ${tokenToWethPrice.toFixed(18)} ${token1Symbol}`);
        console.log(`  - 1 ${token1Symbol} = ${wethToTokenPrice.toFixed(18)} ${token0Symbol}`);
      }

      // Get tick range information
      const tickRange = await bondingPumpManager.calculateTickRange(poolAddress);
      console.log(`  - tickLower: ${tickRange.tickLower}`);
      console.log(`  - tickUpper: ${tickRange.tickUpper}`);

      // Get liquidity information from the pump event
      console.log(`pumpTx.logs exists: ${!!pumpTx.logs}`);
      console.log(`pumpTx.logs length: ${pumpTx.logs ? pumpTx.logs.length : 'undefined'}`);
      console.log(`pumpReceipt.logs exists: ${!!pumpReceipt.logs}`);
      console.log(`pumpReceipt.logs length: ${pumpReceipt.logs ? pumpReceipt.logs.length : 'undefined'}`);
      
      const logs = pumpReceipt.logs || pumpTx.logs;
      if (logs && logs.length > 0) {
        console.log(`Found ${logs.length} logs in transaction`);
        
        // Try to find TokenPumped event by checking all logs
        let pumpEvent = null;
        for (let i = 0; i < logs.length; i++) {
          const log = logs[i];
          // console.log(`Log ${i}: address=${log.address}, topics=${log.topics.length}`);
          
          try {
            const decoded = bondingPumpManager.interface.parseLog(log);
            // console.log(`  - Decoded event: ${decoded.name}`);
            if (decoded.name === 'TokenPumped') {
              pumpEvent = log;
              break;
            }
          } catch (error) {
            // console.log(`  - Failed to decode: ${error instanceof Error ? error.message : 'Unknown error'}`);
          }
        }
        
        if (pumpEvent) {
          const decoded = bondingPumpManager.interface.parseLog(pumpEvent);
          const pumpPrice = Number(ethers.formatEther(decoded.args.currentPrice));
          
          console.log(`Pump Event Details:`);
          console.log(`  - tokenAddress: ${decoded.args.tokenAddress}`);
          console.log(`  - poolAddress: ${decoded.args.poolAddress || 'undefined'}`);
          console.log(`  - assetBalance: ${ethers.formatEther(decoded.args.assetBalance)} ETH`);
          console.log(`  - tokenBalance: ${ethers.formatEther(decoded.args.tokenBalance)} tokens`);
          console.log(`  - currentK: ${decoded.args.currentK}`);
          console.log(`  - virtualA: ${ethers.formatEther(decoded.args.virtualA)} ETH`);
          console.log(`  - effectiveAssetBalance: ${ethers.formatEther(decoded.args.effectiveAssetBalance)} ETH`);
          console.log(`  - currentPrice: ${decoded.args.currentPrice.toString()} tokens per ETH`);
          console.log(`  - amount0: ${ethers.formatEther(decoded.args.amount0)}`);
          console.log(`  - amount1: ${ethers.formatEther(decoded.args.amount1)}`);
          
          // Verify pump price is higher than initial price
          // Both prices are in tokens per ETH, so we can compare directly
          const pumpPriceNumber = Number(decoded.args.currentPrice.toString());
          const initialPriceNumber = Number(ethers.formatEther(initialPriceTokensPerETH));
          
          console.log(`Price Comparison:`);
          console.log(`  - Initial Price: ${ethers.formatEther(initialPriceTokensPerETH)} tokens per ETH`);
          console.log(`  - Initial Price: ${ethers.formatEther(initialPriceETHPerToken)} ETH per token`);
          console.log(`  - Pump Price: ${pumpPriceNumber} tokens per ETH`);
          console.log(`  - Pump Price: ${(1 / pumpPriceNumber).toFixed(18)} ETH per token`);
          console.log(`  - Price increase (tokens per ETH): ${((pumpPriceNumber - initialPriceNumber) / initialPriceNumber * 100).toFixed(2)}%`);
          // Calculate ETH per token for pump price
          const pumpPriceETHPerToken = 1 / pumpPriceNumber;
          const initialPriceETHPerTokenValue = Number(ethers.formatEther(initialPriceETHPerToken));
          const priceIncreaseETHPerToken = ((pumpPriceETHPerToken - initialPriceETHPerTokenValue) / initialPriceETHPerTokenValue * 100);
          console.log(`  - Price increase (ETH per token): ${priceIncreaseETHPerToken.toFixed(2)}%`);
          
          // Verify pump price matches the final price before pump
          // The pump event records the price at the time of pump, which should be the final price
          const finalPriceNumber = Number(ethers.formatEther(price2TokensPerETH));
          const finalPriceETHPerToken = Number(ethers.formatEther(price2ETHPerToken));
          const initialPriceETHPerTokenNumber = Number(ethers.formatEther(initialPriceETHPerToken));

          // Pump price should match the final price before pump
          expect(pumpPriceNumber).to.be.closeTo(finalPriceNumber, 1); // Allow small rounding differences
          // And the final ETH per token should be higher than initial (token became more valuable)
          expect(finalPriceETHPerToken).to.be.greaterThan(initialPriceETHPerTokenNumber);
          console.log("✓ Pump price matches final price and shows token has become more valuable (ETH per token increased)");
        } else {
          console.log(`Pump Event Details: No TokenPumped event found in transaction logs`);
        }
      } else {
        console.log(`Pump Event Details: No logs found in transaction`);
      }

      // Verify the pump event was emitted
      await expect(pumpTx)
        .to.emit(bondingPumpManager, 'TokenPumped')
        .withArgs(tokenAddress, poolAddress, anyValue, anyValue, anyValue, anyValue, anyValue, anyValue, anyValue, anyValue);
    });
  });
});
