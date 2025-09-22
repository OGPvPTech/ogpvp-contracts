# 断点续传部署系统使用说明

## 概述

断点续传部署系统允许您在部署过程中出现错误时，从上次失败的地方继续部署，而不需要重新部署已经成功的合约。这大大节省了时间和 Gas 费用。

## 文件结构

```
lib/
├── cc-deployment-state.ts       # 部署状态管理器
scripts/deploy/
├── deploy-cc-complete-system.ts                 # 原始部署脚本
├── deploy-cc-complete-system-with-resume.ts     # 支持断点续传的部署脚本
└── README-cc-resume-deployment.md               # 断点续传说明（本文件）

deployment-states/              # 部署状态文件存储目录
├── sepolia-ETH-deployment.json # Sepolia 网络 ETH 模式部署状态
├── mainnet-ETH-deployment.json # 主网 ETH 模式部署状态
└── ...
```

## 核心功能

### 1. 部署状态管理

- **自动保存**：每个部署步骤完成后自动保存状态
- **状态恢复**：支持从上次中断的地方继续部署
- **错误记录**：记录失败的具体步骤和错误信息
- **进度跟踪**：实时显示部署进度和已完成的步骤

### 2. 断点续传

- **智能检测**：自动检测是否有未完成的部署
- **选择性部署**：只部署未完成的步骤
- **合约复用**：使用已部署的合约地址，避免重复部署
- **状态验证**：验证已部署合约的有效性

### 3. 状态文件

部署状态保存在 `deployment-states/` 目录下，文件名格式为：
```
{网络名}-{部署模式}-deployment.json
```

例如：
- `sepolia-ETH-deployment.json`
- `mainnet-XTER-deployment.json`

## 使用方法

### 1. 首次部署

```bash
# 设置环境变量
export HARDHAT_NETWORK=sepolia
export executorAddress=0xYourExecutorAddress
export warStartTime=1754910010
export preWarStartTime=1757502000
export pumpStakingStartTime=1757502000
export deployMode=ETH

# 运行支持断点续传的部署脚本
npx hardhat run scripts/deploy/deploy-cc-complete-system-with-resume.ts --network sepolia
```

### 2. 恢复中断的部署

如果部署过程中出现错误，直接重新运行相同的命令：

```bash
npx hardhat run scripts/deploy/deploy-cc-complete-system-with-resume.ts --network sepolia
```

脚本会自动检测到未完成的部署并询问是否继续：

```
⚠️ 发现未完成的部署！

📊 部署状态详情:
网络: sepolia
模式: ETH
状态: in_progress
进度: 2/3
时间: 2024-01-15 14:30:00

📋 已部署合约:
  xFactory: 0x1234...
  rewardPool: 0x5678...
  xRouter: 0x9abc...
  warfareManager: 0xdef0...
  bonding: 0x1111...
  preWarStaking: 0x2222...

是否继续之前的部署？(y) 或重新开始？(n): y
```

### 3. 强制重新开始

如果您想忽略之前的部署状态并重新开始：

```bash
# 设置强制重启环境变量
export forceRestart=true

# 运行部署脚本
npx hardhat run scripts/deploy/deploy-cc-complete-system-with-resume.ts --network sepolia
```

## 部署步骤

系统将部署过程分为三个主要步骤：

### 第一步：Bonding 系统部署
- XFactory
- RewardPool
- XRouter
- WarfareManager
- BondingPumpManager
- Bonding
- BondingHelper
- 设置合约关联关系
- 设置执行者权限

### 第二步：PreWarStaking 系统部署
- PreWarStaking
- PumpStakingFactory
- 设置 PumpStakingFactory 到 PreWarStaking
- 设置 PreWarStaking 到 Bonding
- 设置执行者权限

### 第三步：PumpStaking 参数设置
- 验证管理员权限
- 设置 PumpStaking 参数
- 验证参数设置结果

## 状态文件格式

```json
{
  "network": "sepolia",
  "deployMode": "ETH",
  "timestamp": 1705312200000,
  "status": "in_progress",
  "currentStep": 2,
  "totalSteps": 3,
  "deployedContracts": {
    "xFactory": {
      "address": "0x1234...",
      "implementationAddress": "0x5678...",
      "transactionHash": "0x9abc...",
      "blockNumber": 12345,
      "gasUsed": "5000000",
      "deployedAt": 1705312200000
    }
  },
  "deploymentParams": {
    "treasury": "0x...",
    "assetToken": "0x...",
    "wethAddress": "0x...",
    "fee": "10000000000000000",
    "initialSupply": 100000,
    "initialOffset": 2,
    "maxTx": 100,
    "warPeriodUnit": 86400,
    "warStartTime": 1754910010,
    "preWarStartTime": 1757502000,
    "pumpStakingStartTime": 1757502000,
    "pumpStakingWithdrawTime": 600,
    "pumpStakingDuration": 432000,
    "pumpStakingAmount": "4320",
    "pumpStakingSecondsPerCycle": 3600,
    "pumpStakingRewardUpdater": "0xF4Ae736B14a7B5FDb803172B242074D6DFe655bb",
    "executorAddress": "0x...",
    "nonfungiblePositionManager": "0x..."
  },
  "error": {
    "step": 2,
    "message": "Transaction failed: insufficient funds",
    "timestamp": 1705312200000
  }
}
```

## 常见场景

### 场景1：网络超时

```bash
# 部署过程中网络超时
❌ 部署失败: Transaction timed out

# 重新运行脚本
npx hardhat run scripts/deploy/deploy-cc-complete-system-with-resume.ts --network sepolia

# 脚本会自动检测并继续部署
✅ 第一步已完成，跳过 Bonding 系统部署
🔄 继续第二步：部署 PreWarStaking 系统
```

### 场景2：Gas 不足

```bash
# 部署过程中 Gas 不足
❌ 部署失败: insufficient funds

# 补充 ETH 后重新运行
npx hardhat run scripts/deploy/deploy-cc-complete-system-with-resume.ts --network sepolia

# 脚本会从失败的地方继续
```

### 场景3：合约验证失败

```bash
# 合约验证失败，但部署成功
⚠️ XFactory 验证失败: Already verified

# 脚本会继续执行，不影响后续步骤
✅ 所有合约部署完成
```

## 管理部署状态

### 查看部署状态

```bash
# 查看当前网络的部署状态
ls deployment-states/

# 查看特定部署的详细信息
cat deployment-states/sepolia-ETH-deployment.json
```

### 清理部署状态

```bash
# 删除特定网络的部署状态
rm deployment-states/sepolia-ETH-deployment.json

# 或者使用脚本中的清理功能
# 在脚本中设置 forceRestart=true
```

### 手动修改状态

如果需要手动修改部署状态（不推荐），可以编辑 JSON 文件：

```json
{
  "status": "in_progress",  // 改为 "in_progress" 继续部署
  "currentStep": 1,         // 设置当前步骤
  "error": null             // 清除错误信息
}
```

## 最佳实践

### 1. 定期备份

```bash
# 备份部署状态文件
cp -r deployment-states/ deployment-states-backup/
```

### 2. 监控部署进度

```bash
# 在另一个终端监控部署状态
watch -n 5 "ls -la deployment-states/"
```

### 3. 错误处理

- 如果遇到网络问题，等待网络恢复后重新运行
- 如果遇到 Gas 问题，调整 Gas 设置后重新运行
- 如果遇到权限问题，检查账户权限后重新运行

### 4. 状态验证

部署完成后，验证所有合约地址：

```bash
# 检查所有合约是否已部署
npx hardhat run scripts/interact/verify-deployment.ts --network sepolia
```

## 故障排除

### 问题1：状态文件损坏

```bash
# 删除损坏的状态文件
rm deployment-states/sepolia-ETH-deployment.json

# 重新开始部署
npx hardhat run scripts/deploy/deploy-cc-complete-system-with-resume.ts --network sepolia
```

### 问题2：合约地址不匹配

```bash
# 检查合约地址是否正确
npx hardhat run scripts/interact/check-contract-addresses.ts --network sepolia
```

### 问题3：权限问题

```bash
# 检查账户权限
npx hardhat run scripts/interact/check-permissions.ts --network sepolia
```

## 环境变量

### 必需的环境变量

```bash
export HARDHAT_NETWORK=sepolia
export executorAddress=0xYourExecutorAddress
export warStartTime=1754910010
export preWarStartTime=1757502000
export pumpStakingStartTime=1757502000
export deployMode=ETH
```

### 可选的环境变量

```bash
export forceRestart=true          # 强制重新开始
export skipVerify=false           # 跳过合约验证
export treasury=0xYourTreasury    # 自定义国库地址
export fee=10000000000000000      # 自定义手续费
```

## 注意事项

1. **状态文件安全**：不要删除或修改状态文件，除非您知道自己在做什么
2. **网络一致性**：确保使用相同的网络和部署模式
3. **账户权限**：确保使用具有足够权限的账户
4. **Gas 费用**：确保账户有足够的 ETH 支付 Gas 费用
5. **时间设置**：确保所有时间戳都是正确的

## 支持

如果遇到问题，请检查：

1. 网络连接是否正常
2. 账户余额是否充足
3. 环境变量是否正确设置
4. 状态文件是否存在且有效
5. 合约地址是否正确

更多帮助请参考项目文档或联系开发团队。
