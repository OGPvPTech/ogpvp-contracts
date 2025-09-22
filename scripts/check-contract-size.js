const fs = require('fs');
const path = require('path');

function getContractSize(contractName) {
  try {
    const artifactPath = path.join(__dirname, '..', 'artifacts', 'contracts');
    
    function findContractArtifact(dir, targetName) {
      const items = fs.readdirSync(dir, { withFileTypes: true });
      
      for (const item of items) {
        const fullPath = path.join(dir, item.name);
        
        if (item.isDirectory()) {
          const result = findContractArtifact(fullPath, targetName);
          if (result) return result;
        } else if (item.name === `${targetName}.json`) {
          return fullPath;
        }
      }
      return null;
    }
    
    const artifactFile = findContractArtifact(artifactPath, contractName);
    
    if (!artifactFile || !fs.existsSync(artifactFile)) {
      return null;
    }
    
    const artifact = JSON.parse(fs.readFileSync(artifactFile, 'utf8'));
    const bytecode = artifact.bytecode;
    
    if (!bytecode || bytecode === '0x') {
      return null;
    }
    
    // Remove 0x prefix and calculate size
    const size = (bytecode.length - 2) / 2;
    return size;
  } catch (error) {
    return null;
  }
}

function getAllContracts() {
  const artifactPath = path.join(__dirname, '..', 'artifacts', 'contracts');
  const contracts = [];
  
  function scanDirectory(dir) {
    const items = fs.readdirSync(dir, { withFileTypes: true });
    
    for (const item of items) {
      const fullPath = path.join(dir, item.name);
      
      if (item.isDirectory()) {
        scanDirectory(fullPath);
      } else if (item.name.endsWith('.json') && !item.name.endsWith('.dbg.json')) {
        const contractName = item.name.replace('.json', '');
        const size = getContractSize(contractName);
        if (size !== null) {
          contracts.push({ name: contractName, size: size });
        }
      }
    }
  }
  
  scanDirectory(artifactPath);
  return contracts;
}

async function main() {
  console.log('📊 合约大小报告');
  console.log('================');
  
  const contracts = getAllContracts();
  
  // 按大小排序
  contracts.sort((a, b) => b.size - a.size);
  
  console.log('| 合约名称 | 字节码大小 | 状态 |');
  console.log('|---------|-----------|------|');
  
  const MAX_CONTRACT_SIZE = 24576; // 24KB limit
  
  for (const contract of contracts) {
    const sizeKB = (contract.size / 1024).toFixed(2);
    const percentage = ((contract.size / MAX_CONTRACT_SIZE) * 100).toFixed(1);
    const status = contract.size > MAX_CONTRACT_SIZE ? '❌ 过大' : '✅ 正常';
    
    console.log(`| ${contract.name} | ${contract.size} bytes (${sizeKB} KB, ${percentage}%) | ${status} |`);
  }
  
  const oversizedContracts = contracts.filter(c => c.size > MAX_CONTRACT_SIZE);
  
  if (oversizedContracts.length > 0) {
    console.log('\n⚠️  以下合约超过 24KB 限制:');
    oversizedContracts.forEach(contract => {
      const excess = contract.size - MAX_CONTRACT_SIZE;
      console.log(`   - ${contract.name}: 超出 ${excess} bytes (${(excess/1024).toFixed(2)} KB)`);
    });
  } else {
    console.log('\n✅ 所有合约都在大小限制内!');
  }
}

main().catch(console.error); 