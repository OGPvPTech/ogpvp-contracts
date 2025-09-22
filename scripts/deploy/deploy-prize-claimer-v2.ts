import hre from "hardhat";
import { Color, colorize } from "../../lib/utils";
import { inputConfirm } from "../../lib/input";
import { deployPrizeClaimerV2 } from "../../lib/deploy";
import { ContractOrAddrName, getAddressForNetwork, getTxOverridesForNetwork } from "../../lib/constant";

const main = async () => {
  const [deployer] = await hre.ethers.getSigners();
  let address = process.env.verifyAddress;
  let skipVerify = process.env.skipVerify || false;

  const owner = process.env.owner || getAddressForNetwork(ContractOrAddrName.SafeManager, hre.network.name);
  const gateway = process.env.gateway || getAddressForNetwork(ContractOrAddrName.TokenGateway, hre.network.name);
  const signerAddress = process.env.signerAddress || hre.ethers.ZeroAddress;
  const defaultMaxMintAmount = process.env.defaultMaxMintAmount || 0;

  if (!address) {
    console.info(colorize(Color.blue, `Deploy PrizeClaimerV2`));
    console.info(colorize(Color.yellow, `Network: ${hre.network.name}, Deployer: ${deployer.address}`));
    console.info(colorize(Color.yellow, `Owner: ${owner}`));
    console.info(colorize(Color.yellow, `Gateway: ${gateway}`));
    console.info(colorize(Color.yellow, `SignerAddress: ${signerAddress}`));
    console.info(colorize(Color.yellow, `DefaultMaxMintAmount: ${defaultMaxMintAmount}`));

    if (!inputConfirm("Confirm? ")) {
      console.warn("Abort");
      return;
    }

    console.info(`=========================================================`);
    console.info(`===================== Deploy PrizeClaimerV2 =================`);
    console.info(`=========================================================`);
    const PrizeClaimerV2 = await deployPrizeClaimerV2(
      owner,
      gateway,
      signerAddress,
      defaultMaxMintAmount,
      getTxOverridesForNetwork(hre.network.name)
    );

    address = await PrizeClaimerV2.getAddress();
    console.info(`PrizeClaimerV2 @ ${address}`);
  }

  if (!skipVerify) {
    try {
      await hre.run("verify:verify", {
        address: address,
        contract: "contracts/project-specific/aod/PrizeClaimerV2.sol:PrizeClaimerV2",
        constructorArguments: [owner, gateway, signerAddress, defaultMaxMintAmount],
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
