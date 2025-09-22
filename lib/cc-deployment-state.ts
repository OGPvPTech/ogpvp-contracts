import fs from 'fs';
import path from 'path';
import { colorize, Color } from './utils';

export interface DeploymentState {
  network: string;
  deployMode: string;
  timestamp: number;
  status: 'in_progress' | 'completed' | 'failed';
  currentStep: number;
  totalSteps: number;
  deployedContracts: {
    [key: string]: {
      address: string;
      implementationAddress?: string;
      transactionHash?: string;
      blockNumber?: number;
      gasUsed?: string;
      deployedAt: number;
    };
  };
  deploymentParams: {
    treasury: string;
    assetToken: string;
    wethAddress: string;
    fee: string;
    initialSupply: number;
    initialOffset: number;
    maxTx: number;
    warPeriodUnit: number;
    warStartTime: number;
    preWarStartTime: number;
    pumpStakingStartTime: number;
    pumpStakingWithdrawTime: number;
    pumpStakingDuration: number;
    pumpStakingAmount: string;
    pumpStakingSecondsPerCycle: number;
    pumpStakingRewardUpdater: string;
    executorAddress: string;
    nonfungiblePositionManager: string;
  };
  error?: {
    step: number;
    message: string;
    timestamp: number;
  };
}

export class DeploymentStateManager {
  private stateFile: string;
  private state: DeploymentState | null = null;

  constructor(network: string, deployMode: string) {
    const stateDir = path.join(process.cwd(), 'deployment-states');
    if (!fs.existsSync(stateDir)) {
      fs.mkdirSync(stateDir, { recursive: true });
    }
    this.stateFile = path.join(stateDir, `${network}-${deployMode}-deployment.json`);
  }

  /**
   * 初始化部署状态
   */
  initializeState(params: any): void {
    this.state = {
      network: params.network,
      deployMode: params.deployMode,
      timestamp: Date.now(),
      status: 'in_progress',
      currentStep: 0,
      totalSteps: 3, // Bonding系统、PreWarStaking系统、PumpStaking参数设置
      deployedContracts: {},
      deploymentParams: {
        treasury: params.treasury,
        assetToken: params.assetToken,
        wethAddress: params.wethAddress,
        fee: params.fee,
        initialSupply: params.initialSupply,
        initialOffset: params.initialOffset,
        maxTx: params.maxTx,
        warPeriodUnit: params.warPeriodUnit,
        warStartTime: params.warStartTime,
        preWarStartTime: params.preWarStartTime,
        pumpStakingStartTime: params.pumpStakingStartTime,
        pumpStakingWithdrawTime: params.pumpStakingWithdrawTime,
        pumpStakingDuration: params.pumpStakingDuration,
        pumpStakingAmount: params.pumpStakingAmount,
        pumpStakingSecondsPerCycle: params.pumpStakingSecondsPerCycle,
        pumpStakingRewardUpdater: params.pumpStakingRewardUpdater,
        executorAddress: params.executorAddress,
        nonfungiblePositionManager: params.nonfungiblePositionManager,
      },
    };
    this.saveState();
  }

  /**
   * 加载已存在的部署状态
   */
  loadState(): DeploymentState | null {
    if (fs.existsSync(this.stateFile)) {
      try {
        const data = fs.readFileSync(this.stateFile, 'utf8');
        this.state = JSON.parse(data);
        return this.state;
      } catch (error) {
        console.warn(colorize(Color.yellow, `⚠️ 无法加载部署状态文件: ${error}`));
        return null;
      }
    }
    return null;
  }

  /**
   * 保存部署状态
   */
  saveState(): void {
    if (this.state) {
      try {
        fs.writeFileSync(this.stateFile, JSON.stringify(this.state, null, 2));
      } catch (error) {
        console.warn(colorize(Color.yellow, `⚠️ 无法保存部署状态: ${error}`));
      }
    }
  }

  /**
   * 更新当前步骤
   */
  updateStep(step: number, stepName: string): void {
    if (this.state) {
      this.state.currentStep = step;
      console.info(colorize(Color.blue, `📝 更新部署步骤: ${step}/${this.state.totalSteps} - ${stepName}`));
      this.saveState();
    }
  }

  /**
   * 记录已部署的合约
   */
  recordDeployedContract(
    name: string,
    address: string,
    implementationAddress?: string,
    transactionHash?: string,
    blockNumber?: number,
    gasUsed?: string
  ): void {
    if (this.state) {
      this.state.deployedContracts[name] = {
        address,
        implementationAddress,
        transactionHash,
        blockNumber,
        gasUsed,
        deployedAt: Date.now(),
      };
      console.info(colorize(Color.green, `✅ 记录已部署合约: ${name} @ ${address}`));
      this.saveState();
    }
  }

  /**
   * 获取已部署的合约地址
   */
  getDeployedContract(name: string): string | null {
    if (this.state && this.state.deployedContracts[name]) {
      return this.state.deployedContracts[name].address;
    }
    return null;
  }

  /**
   * 获取所有已部署的合约
   */
  getAllDeployedContracts(): { [key: string]: string } {
    const contracts: { [key: string]: string } = {};
    if (this.state) {
      for (const [name, contract] of Object.entries(this.state.deployedContracts)) {
        contracts[name] = contract.address;
      }
    }
    return contracts;
  }

  /**
   * 检查合约是否已部署
   */
  isContractDeployed(name: string): boolean {
    return this.getDeployedContract(name) !== null;
  }

  /**
   * 记录错误
   */
  recordError(step: number, message: string): void {
    if (this.state) {
      this.state.status = 'failed';
      this.state.error = {
        step,
        message,
        timestamp: Date.now(),
      };
      this.saveState();
    }
  }

  /**
   * 标记部署完成
   */
  markCompleted(): void {
    if (this.state) {
      this.state.status = 'completed';
      this.state.currentStep = this.state.totalSteps;
      this.saveState();
    }
  }

  /**
   * 获取部署状态摘要
   */
  getStatusSummary(): string {
    if (!this.state) {
      return '无部署状态';
    }

    const deployedCount = Object.keys(this.state.deployedContracts).length;
    const statusText = this.state.status === 'completed' ? '✅ 已完成' : 
                     this.state.status === 'failed' ? '❌ 失败' : '🔄 进行中';

    return `${statusText} - 步骤: ${this.state.currentStep}/${this.state.totalSteps} - 已部署合约: ${deployedCount}`;
  }

  /**
   * 打印部署状态详情
   */
  printStatusDetails(): void {
    if (!this.state) {
      console.info(colorize(Color.yellow, '无部署状态'));
      return;
    }

    console.info(colorize(Color.blue, `\n📊 部署状态详情:`));
    console.info(colorize(Color.cyan, `网络: ${this.state.network}`));
    console.info(colorize(Color.cyan, `模式: ${this.state.deployMode}`));
    console.info(colorize(Color.cyan, `状态: ${this.state.status}`));
    console.info(colorize(Color.cyan, `进度: ${this.state.currentStep}/${this.state.totalSteps}`));
    console.info(colorize(Color.cyan, `时间: ${new Date(this.state.timestamp).toLocaleString()}`));

    if (this.state.error) {
      console.info(colorize(Color.red, `错误: ${this.state.error.message}`));
      console.info(colorize(Color.red, `错误步骤: ${this.state.error.step}`));
    }

    console.info(colorize(Color.blue, `\n📋 已部署合约:`));
    for (const [name, contract] of Object.entries(this.state.deployedContracts)) {
      console.info(colorize(Color.green, `  ${name}: ${contract.address}`));
      if (contract.implementationAddress) {
        console.info(colorize(Color.blue, `    实现: ${contract.implementationAddress}`));
      }
      if (contract.transactionHash) {
        console.info(colorize(Color.blue, `    交易: ${contract.transactionHash}`));
      }
    }
  }

  /**
   * 清理部署状态
   */
  clearState(): void {
    if (fs.existsSync(this.stateFile)) {
      fs.unlinkSync(this.stateFile);
      console.info(colorize(Color.green, '✅ 部署状态已清理'));
    }
    this.state = null;
  }

  /**
   * 检查是否可以继续部署
   */
  canResume(): boolean {
    return this.state !== null && this.state.status === 'in_progress';
  }

  /**
   * 获取下一步应该执行的步骤
   */
  getNextStep(): number {
    if (this.state) {
      return this.state.currentStep + 1;
    }
    return 1;
  }

  /**
   * 检查特定步骤是否已完成
   */
  isStepCompleted(step: number): boolean {
    if (!this.state) return false;
    
    switch (step) {
      case 1: // Bonding系统
        return this.isContractDeployed('bonding') && 
               this.isContractDeployed('xFactory') && 
               this.isContractDeployed('rewardPool');
      case 2: // PreWarStaking系统
        return this.isContractDeployed('preWarStaking') && 
               this.isContractDeployed('pumpStakingFactory');
      case 3: // PumpStaking参数设置
        return this.state.currentStep >= 3;
      default:
        return false;
    }
  }
}

/**
 * 创建部署状态管理器实例
 */
export function createDeploymentStateManager(network: string, deployMode: string): DeploymentStateManager {
  return new DeploymentStateManager(network, deployMode);
}

/**
 * 检查是否有未完成的部署
 */
export function checkForIncompleteDeployment(network: string, deployMode: string): DeploymentState | null {
  const manager = new DeploymentStateManager(network, deployMode);
  const state = manager.loadState();
  
  if (state && state.status === 'in_progress') {
    console.info(colorize(Color.yellow, `\n⚠️ 发现未完成的部署:`));
    manager.printStatusDetails();
    
    return state;
  }
  
  return null;
}
