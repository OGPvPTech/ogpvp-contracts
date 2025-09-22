import hre from "hardhat";
import { DeploymentStateManager, checkForIncompleteDeployment } from "../../lib/cc-deployment-state";
import { colorize, Color } from "../../lib/utils";

const main = async () => {
  const network = hre.network.name;
  const deployMode = process.env.deployMode || "ETH";

  console.info(colorize(Color.blue, `🔍 检查部署状态`));
  console.info(colorize(Color.yellow, `网络: ${network}`));
  console.info(colorize(Color.yellow, `模式: ${deployMode}`));

  // 检查是否有未完成的部署
  const incompleteDeployment = checkForIncompleteDeployment(network, deployMode);

  if (incompleteDeployment) {
    console.info(colorize(Color.yellow, `\n⚠️ 发现未完成的部署:`));
    
    const stateManager = new DeploymentStateManager(network, deployMode);
    stateManager.printStatusDetails();

    console.info(colorize(Color.blue, `\n📋 部署状态摘要:`));
    console.info(colorize(Color.cyan, stateManager.getStatusSummary()));

    console.info(colorize(Color.blue, `\n🔄 要恢复部署，请运行:`));
    console.info(colorize(Color.yellow, `npx hardhat run scripts/deploy/deploy-cc-complete-system-with-resume.ts --network ${network}`));

    console.info(colorize(Color.blue, `\n🔄 要强制重新开始，请运行:`));
    console.info(colorize(Color.yellow, `export forceRestart=true`));
    console.info(colorize(Color.yellow, `npx hardhat run scripts/deploy/deploy-cc-complete-system-with-resume.ts --network ${network}`));
  } else {
    console.info(colorize(Color.green, `\n✅ 没有发现未完成的部署`));
    
    // 检查是否有已完成的部署
    const stateManager = new DeploymentStateManager(network, deployMode);
    const state = stateManager.loadState();
    
    if (state && state.status === 'completed') {
      console.info(colorize(Color.green, `\n🎉 发现已完成的部署:`));
      stateManager.printStatusDetails();
    } else {
      console.info(colorize(Color.blue, `\n📝 没有发现任何部署记录`));
      console.info(colorize(Color.blue, `要开始新部署，请运行:`));
      console.info(colorize(Color.yellow, `npx hardhat run scripts/deploy/deploy-cc-complete-system-with-resume.ts --network ${network}`));
    }
  }

  // 列出所有部署状态文件
  console.info(colorize(Color.blue, `\n📁 所有部署状态文件:`));
  const fs = require('fs');
  const path = require('path');
  const stateDir = path.join(process.cwd(), 'deployment-states');
  
  if (fs.existsSync(stateDir)) {
    const files = fs.readdirSync(stateDir);
    if (files.length > 0) {
      for (const file of files) {
        if (file.endsWith('-deployment.json')) {
          const filePath = path.join(stateDir, file);
          const stats = fs.statSync(filePath);
          const size = (stats.size / 1024).toFixed(2);
          console.info(colorize(Color.cyan, `  ${file} (${size} KB) - ${stats.mtime.toLocaleString()}`));
        }
      }
    } else {
      console.info(colorize(Color.gray, `  无部署状态文件`));
    }
  } else {
    console.info(colorize(Color.gray, `  部署状态目录不存在`));
  }
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
