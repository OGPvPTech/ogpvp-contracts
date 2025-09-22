import hre from "hardhat";
import { Color, colorize } from "../../lib/utils";
import { inputConfirm } from "../../lib/input";
import { deployPumpStaking } from "../../lib/deploy";
import { ContractOrAddrName, getAddressForNetwork, getTxOverridesForNetwork } from "../../lib/constant";

const main = async () => {
    const [deployer] = await hre.ethers.getSigners();
    let address = process.env.verifyAddress;
    const skipVerify = process.env.skipVerify || false;

    const owner = process.env.owner || getAddressForNetwork(ContractOrAddrName.SafeManager, hre.network.name);
    const stakeToken = process.env.stakeToken || hre.ethers.ZeroAddress;
    const erc20RewardToken = process.env.erc20RewardToken || hre.ethers.ZeroAddress;
    const startTime = Number.parseInt(process.env.startTime || "0");
    const withdrawTime = Number.parseInt(process.env.withdrawTime || "0");
    const erc20RewardDuration = Number.parseInt(process.env.erc20RewardDuration || "0");
    const erc20RewardAmount = process.env.erc20RewardAmount;
    const secondsPerCycle = Number.parseInt(process.env.secondsPerCycle || "0");
    const rewardPool = process.env.rewardPool || hre.ethers.ZeroAddress;
    const rewardUpdater = process.env.rewardUpdater || hre.ethers.ZeroAddress;

    // fetch decimals for stakeToken and erc20RewardToken
    let erc20RewardTokenDecimals;
    if (erc20RewardToken == hre.ethers.ZeroAddress) {
        // reward on another chain, specify the decimals mannually
        erc20RewardTokenDecimals = Number.parseInt(process.env.erc20RewardTokenDecimals || "0")
        if (!erc20RewardTokenDecimals) {
            throw new Error("erc20RewardTokenDecimals not set");
        }
    } else {
        const erc20RewardTokenContract = await hre.ethers.getContractAt("ERC20", erc20RewardToken);
        erc20RewardTokenDecimals = await erc20RewardTokenContract.decimals();
    }

    if (!startTime) {
        throw new Error("startTime not set");
    }
    if (!withdrawTime) {
        throw new Error("withdrawTime not set");
    }
    if (!erc20RewardDuration) {
        throw new Error("erc20RewardDuration not set");
    }
    if (!erc20RewardAmount) {
        throw new Error("erc20RewardAmount not set");
    }
    if (!secondsPerCycle) {
        throw new Error("secondsPerCycle not set");
    }

    const rewardAmountRaw = hre.ethers.parseUnits(erc20RewardAmount, erc20RewardTokenDecimals);

    if (!address) {
        console.info(colorize(Color.blue, `Deploy PumpStaking`));
        console.info(colorize(Color.yellow, `Network: ${hre.network.name}, Deployer: ${deployer.address}`));
        console.info(colorize(Color.yellow, `Owner: ${owner}`));
        console.info(colorize(Color.yellow, `stakeToken: ${stakeToken}`));
        console.info(colorize(Color.yellow, `erc20RewardToken: ${erc20RewardToken}`));
        console.info(colorize(Color.yellow, `startTime: ${new Date(startTime * 1000)}`));
        console.info(colorize(Color.yellow, `withdrawTime: ${withdrawTime}`));
        console.info(colorize(Color.yellow, `launchpool endTime: ${new Date((startTime + erc20RewardDuration) * 1000)}`));
        console.info(colorize(Color.yellow, `erc20RewardDuration: ${erc20RewardDuration}`));
        console.info(colorize(Color.yellow, `erc20RewardAmount: ${erc20RewardAmount}, raw: ${rewardAmountRaw.toString()}`));
        console.info(colorize(Color.yellow, `secondsPerCycle: ${secondsPerCycle}`));
        console.info(colorize(Color.yellow, `rewardPool: ${rewardPool}`));
        console.info(colorize(Color.yellow, `rewardUpdater: ${rewardUpdater}`));

        if (!inputConfirm("Confirm? ")) {
            console.warn("Abort");
            return;
        }

        console.info(`=========================================================`);
        console.info(`===================== Deploy PumpStaking =================`);
        console.info(`=========================================================`);
        const PumpStaking = await deployPumpStaking(
            owner,
            stakeToken,
            erc20RewardToken,
            startTime,
            withdrawTime,
            erc20RewardDuration,
            rewardAmountRaw,
            secondsPerCycle,
            rewardPool,
            rewardUpdater,
            getTxOverridesForNetwork(hre.network.name)
        );

        address = await PumpStaking.getAddress();
        console.info(`PumpStaking @ ${address}`);
    }

    if (!skipVerify) {
        try {
            await hre.run("verify:verify", {
                address: address,
                contract: "contracts/pump/PumpStaking.sol:PumpStaking",
                constructorArguments: [owner, stakeToken, erc20RewardToken, startTime, withdrawTime, erc20RewardDuration, rewardAmountRaw, secondsPerCycle, rewardPool, rewardUpdater],
            });
        } catch (e) {
            console.warn(`Verify failed: ${e}`);
        }
    }
};

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(error);
        process.exit(1);
    });