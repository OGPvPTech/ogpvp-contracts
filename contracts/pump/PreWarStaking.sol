// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

interface IBonding {
    function launchWithETH(
        string memory _name,
        string memory _ticker,
        string memory desc,
        string memory img,
        string[4] memory urls
    ) external payable returns (address, address);
    function buyWithETH(
        address tokenAddress,
        uint256 minOutputAmount
    ) external payable returns (bool);
    function buyWithETHTo(
        address tokenAddress,
        address to,
        uint256 minOutputAmount
    ) external payable returns (bool);
    function addTokenToWhitelist(address tokenAddress, address user) external;
}

interface IPumpStakingFactory {
    function createPumpStaking(
        address _owner,
        address _stakeToken,
        address _erc20RewardToken,
        uint48 _withdrawTime,
        uint48 _duration,
        uint256 _amount,
        uint256 _secondsPerCycle,
        address _rewardPool,
        address _rewardUpdater,
        address _erc20RewardVaultAddress
    ) external returns (address);
}

interface IPumpStaking {
    function getTotalStakeAmount() external view returns (uint256);
    function getUserStakeInfo(
        address _user
    ) external view returns (uint256, uint256, uint48, bool, uint256, uint256);
}

/**
 * @title PreWarStaking
 * @dev Pre-war staking/presale contract, UUPS upgradeable, AccessControl-based admin/executor, tracks userCountryStaked and countryTotalStaked
 */
contract PreWarStaking is
    Initializable,
    AccessControlUpgradeable,
    UUPSUpgradeable,
    ReentrancyGuardUpgradeable
{
    uint256 public constant COUNTRY_COUNT = 193;
    uint256 public startTime;
    uint256 public periodUnit; // Unit: seconds
    IBonding public bonding;
    bool public top10Finalized;
    uint256[] public top10Countries; // Top 10 country IDs
    function getTop10Countries() external view returns (uint256[] memory) {
        return top10Countries;
    }

    // user => countryId => staked amount
    mapping(address => mapping(uint256 => uint256)) public userCountryStaked;
    // countryId => total staked amount (frozen at end of phase 1)
    mapping(uint256 => uint256) public countryTotalStakedPhase1;
    // countryId => total staked amount (real-time, changes in phase 2/3)
    mapping(uint256 => uint256) public countryTotalStaked;
    // countryId => ERC20 token received by this contract after buyWithETH
    mapping(uint256 => uint256) public top10TokenReceived;
    // countryId => launched token address
    mapping(uint256 => address) public top10TokenAddress;
    // user => countryId => claimed
    mapping(address => mapping(uint256 => bool)) public hasClaimed;
    // Track how many times adminBuyForFinalist has been called
    uint256 public adminBuyCallCount;

    // New mappings for PumpStaking contracts
    // countryId => PumpStaking contract address
    mapping(uint256 => address) public countryPumpStakingAddress;
    // PumpStaking address => countryId
    mapping(address => uint256) public pumpStakingToCountry;
    // Array of all PumpStaking addresses
    address[] public allPumpStakingAddresses;

    // PumpStaking deployment parameters
    uint48 public pumpStakingWithdrawTime;
    uint48 public pumpStakingDuration;
    uint256 public pumpStakingAmount;
    uint256 public pumpStakingSecondsPerCycle;
    address public pumpStakingRewardPool;
    address public pumpStakingRewardUpdater;

    // IPumpStakingFactory instance
    IPumpStakingFactory public pumpStakingFactory;

    // Store the owner address for PumpStaking deployment
    address public owner;

    bytes32 public constant EXECUTOR_ROLE = keccak256("EXECUTOR_ROLE");

    event Stake(
        address indexed user,
        uint256 indexed countryId,
        uint256 amount,
        uint256 totalUserStaked
    );
    event Switch(
        address indexed user,
        uint256 fromCountryId,
        uint256 toCountryId,
        uint256 amount
    );
    event Withdraw(
        address indexed user,
        uint256 indexed countryId,
        uint256 amount
    );
    event FinalizeTop10(uint256[] top10Countries);
    event AdminBuyForFinalists();
    event TokenLaunch(
        uint256 indexed countryId,
        address tokenAddress,
        address pumpStakingAddress
    );
    event ClaimTop10Token(
        address indexed user,
        uint256 indexed countryId,
        uint256 tokenAmount,
        uint256 ethAmount,
        address tokenAddress
    );
    event PumpStakingDeployed(
        uint256 indexed countryId,
        address tokenAddress,
        address pumpStakingAddress
    );

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @dev Initialize the contract, set periodUnit, bonding address, and start time
     * @param _periodUnit Staking period unit (seconds)
     * @param _bonding Bonding contract address
     * @param _startTime Start time (timestamp)
     */
    function initialize(
        uint256 _periodUnit,
        address _bonding,
        uint256 _startTime
    ) external initializer {
        __AccessControl_init();
        __UUPSUpgradeable_init();
        __ReentrancyGuard_init();
        periodUnit = _periodUnit;
        bonding = IBonding(_bonding);
        startTime = _startTime;
        owner = msg.sender;
        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);
    }

    // UUPS upgrade authorization
    function _authorizeUpgrade(
        address newImplementation
    ) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}

    // Fallback: receive ETH
    receive() external payable {}

    // Get current phase
    function getCurrentPhase() public view returns (uint8) {
        uint256 elapsed = block.timestamp - startTime;
        if (elapsed < (periodUnit * 25) / 10) {
            return 1; // Phase 1
        } else if (elapsed < periodUnit * 3) {
            return 2; // Phase 2
        } else {
            return 3; // Phase 3
        }
    }

    /**
     * @dev Set the PumpStaking factory address
     * @param _pumpStakingFactory The address of the PumpStaking factory contract
     */
    function setPumpStakingFactory(
        address _pumpStakingFactory
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(
            _pumpStakingFactory != address(0),
            "PumpStaking factory address cannot be zero"
        );
        pumpStakingFactory = IPumpStakingFactory(_pumpStakingFactory);
    }

    /**
     * @dev Admin function to set PumpStaking deployment parameters
     */
    function setPumpStakingParameters(
        uint48 _withdrawTime,
        uint48 _duration,
        uint256 _amount,
        uint256 _secondsPerCycle,
        address _rewardPool,
        address _rewardUpdater
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        pumpStakingWithdrawTime = _withdrawTime;
        pumpStakingDuration = _duration;
        pumpStakingAmount = _amount;
        pumpStakingSecondsPerCycle = _secondsPerCycle;
        pumpStakingRewardPool = _rewardPool;
        pumpStakingRewardUpdater = _rewardUpdater;
    }

    /**
     * @dev Admin/executor function to update start time
     * @param _newStartTime New start time (timestamp)
     */
    function setStartTime(uint256 _newStartTime) external {
        require(
            hasRole(EXECUTOR_ROLE, msg.sender) ||
                hasRole(DEFAULT_ADMIN_ROLE, msg.sender),
            "Not executor or admin"
        );
        require(_newStartTime > 0, "Start time must be > 0");
        startTime = _newStartTime;
    }

    /**
     * @dev Admin/executor function to update period unit
     * @param _newPeriodUnit New period unit (seconds)
     */
    function setPeriodUnit(uint256 _newPeriodUnit) external {
        require(
            hasRole(EXECUTOR_ROLE, msg.sender) ||
                hasRole(DEFAULT_ADMIN_ROLE, msg.sender),
            "Not executor or admin"
        );
        require(_newPeriodUnit > 0, "Period unit must be > 0");
        periodUnit = _newPeriodUnit;
    }

    /**
     * @dev Admin function to update bonding contract address
     * @param _newBonding New bonding contract address
     */
    function setBonding(
        address _newBonding
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(_newBonding != address(0), "Bonding address cannot be zero");
        bonding = IBonding(_newBonding);
    }

    // Select top 10 countries by total staked amount in phase 1
    function finalizeTop10() external {
        require(getCurrentPhase() > 1, "Not in finalize phase");
        require(!top10Finalized, "Already finalized");
        uint256[] memory totals = new uint256[](COUNTRY_COUNT);
        for (uint256 i = 0; i < COUNTRY_COUNT; i++) {
            totals[i] = countryTotalStakedPhase1[i]; // Use phase1 snapshot
        }
        uint256[] memory top10 = new uint256[](10);
        for (uint256 k = 0; k < 10; k++) {
            uint256 maxIdx = 0;
            for (uint256 i = 1; i < COUNTRY_COUNT; i++) {
                if (totals[i] > totals[maxIdx]) {
                    maxIdx = i;
                }
            }
            top10[k] = maxIdx;
            totals[maxIdx] = 0;
        }
        top10Countries = top10;
        top10Finalized = true;
        emit FinalizeTop10(top10);
    }

    /**
     * @dev Stake ETH to a specific country
     * @param countryId The country id to stake to
     */
    function stake(uint256 countryId) external payable nonReentrant {
        require(getCurrentPhase() == 1, "Not in staking phase");
        require(countryId < COUNTRY_COUNT, "Invalid countryId");
        require(msg.value > 0 ether, "Must stake > 0 ETH");
        userCountryStaked[msg.sender][countryId] += msg.value;
        countryTotalStaked[countryId] += msg.value;
        countryTotalStakedPhase1[countryId] += msg.value; // Only increases in phase 1
        emit Stake(
            msg.sender,
            countryId,
            msg.value,
            userCountryStaked[msg.sender][countryId]
        );
    }

    /**
     * @dev Switch stake from a non-finalist country to a finalist country during phase 2
     * @param fromCountryId The country id to switch from
     * @param toCountryId The country id to switch to
     */
    function switchStake(
        uint256 fromCountryId,
        uint256 toCountryId
    ) external nonReentrant {
        require(getCurrentPhase() == 2, "Not in switch phase");
        require(top10Finalized, "Not finalized");
        require(
            fromCountryId < COUNTRY_COUNT && toCountryId < COUNTRY_COUNT,
            "Invalid countryId"
        );
        require(!isTop10(fromCountryId), "Cannot switch from top10");
        require(isTop10(toCountryId), "Can only switch to top10");
        uint256 amount = userCountryStaked[msg.sender][fromCountryId];
        require(amount > 0, "Nothing to switch");
        // Remove from original country
        userCountryStaked[msg.sender][fromCountryId] = 0;
        countryTotalStaked[fromCountryId] -= amount;
        // Add to target country
        userCountryStaked[msg.sender][toCountryId] += amount;
        countryTotalStaked[toCountryId] += amount;
        countryTotalStakedPhase1[fromCountryId] -= amount;
        countryTotalStakedPhase1[toCountryId] += amount;
        emit Switch(msg.sender, fromCountryId, toCountryId, amount);
    }

    /**
     * @dev Switch stake after finalize in phase 3 - use staked ETH to buy tokens directly
     * @param fromCountryId The country id to switch from
     * @param toCountryId The country id to switch to (must be top10)
     * @param minOutputAmount Minimum output amount for the token purchase
     */
    function switchStakeAfterFinalize(
        uint256 fromCountryId,
        uint256 toCountryId,
        uint256 minOutputAmount
    ) external nonReentrant {
        require(getCurrentPhase() == 3, "Not in phase 3");
        require(top10Finalized, "Not finalized");
        require(
            fromCountryId < COUNTRY_COUNT && toCountryId < COUNTRY_COUNT,
            "Invalid countryId"
        );
        require(!isTop10(fromCountryId), "Cannot switch from top10");
        require(isTop10(toCountryId), "Can only switch to top10");
        require(
            top10TokenAddress[toCountryId] != address(0),
            "Token not launched"
        );

        uint256 amount = userCountryStaked[msg.sender][fromCountryId];
        require(amount > 0, "Nothing to switch");

        // Remove from original country
        userCountryStaked[msg.sender][fromCountryId] = 0;
        countryTotalStaked[fromCountryId] -= amount;

        // Buy tokens directly using bonding contract
        address tokenAddress = top10TokenAddress[toCountryId];

        bonding.buyWithETHTo{value: amount}(
            tokenAddress,
            msg.sender,
            minOutputAmount
        );

        emit Switch(msg.sender, fromCountryId, toCountryId, amount);
    }

    // Withdraw stake for non-finalist countries during phase 3
    function withdraw(uint256 countryId) external nonReentrant {
        require(getCurrentPhase() == 3, "Not in withdraw phase");
        require(countryId < COUNTRY_COUNT, "Invalid countryId");
        require(!isTop10(countryId), "Top10 cannot withdraw");
        uint256 amount = userCountryStaked[msg.sender][countryId];
        require(amount > 0, "Nothing to withdraw");
        userCountryStaked[msg.sender][countryId] = 0;
        countryTotalStaked[countryId] -= amount;
        (bool sent, ) = msg.sender.call{value: amount}("");
        require(sent, "ETH send failed");
        emit Withdraw(msg.sender, countryId, amount);
    }

    // Check if a country is in the top 10
    function isTop10(uint256 countryId) public view returns (bool) {
        if (!top10Finalized) return false;
        for (uint256 i = 0; i < top10Countries.length; i++) {
            if (top10Countries[i] == countryId) return true;
        }
        return false;
    }

    /**
     * @dev Deploy PumpStaking contract using factory
     * @param countryId The country ID for salt generation
     * @param tokenAddress The token address for the PumpStaking contract
     * @return pumpStakingAddress The deployed PumpStaking contract address
     */
    function _deployPumpStaking(
        uint256 countryId,
        address tokenAddress
    ) internal returns (address pumpStakingAddress) {
        require(
            address(pumpStakingFactory) != address(0),
            "PumpStaking factory not set"
        );

        // Deploy PumpStaking contract using factory
        pumpStakingAddress = pumpStakingFactory.createPumpStaking(
            owner, // owner - use PreWarStaking's owner
            tokenAddress, // stakeToken
            tokenAddress, // erc20RewardToken
            pumpStakingWithdrawTime,
            pumpStakingDuration,
            pumpStakingAmount,
            pumpStakingSecondsPerCycle,
            pumpStakingRewardPool,
            pumpStakingRewardUpdater,
            msg.sender
        );

        // Record the deployment
        countryPumpStakingAddress[countryId] = pumpStakingAddress;
        pumpStakingToCountry[pumpStakingAddress] = countryId;
        allPumpStakingAddresses.push(pumpStakingAddress);

        emit PumpStakingDeployed(countryId, tokenAddress, pumpStakingAddress);
    }

    /**
     * @dev Admin/executor launches and buys token for a finalist country.
     * @param countryId The finalist country id (must be in top10Countries)
     * @param name Token name
     * @param ticker Token ticker
     * @param desc Token description
     * @param img Token image
     * @param urls Token urls
     * @param initialPurchaseAmount ETH amount for launchWithETH
     * @param treasury Treasury address to receive ERC20 tokens (if 0, use msg.sender)
     */
    function adminBuyForFinalist(
        uint256 countryId,
        string memory name,
        string memory ticker,
        string memory desc,
        string memory img,
        string[4] memory urls,
        uint256 initialPurchaseAmount,
        address treasury
    ) external payable nonReentrant {
        require(
            hasRole(EXECUTOR_ROLE, msg.sender) ||
                hasRole(DEFAULT_ADMIN_ROLE, msg.sender),
            "Not executor or admin"
        );
        require(getCurrentPhase() == 3, "Not in admin buy phase");
        require(top10Finalized, "Not finalized");
        require(isTop10(countryId), "Not a top10 country");
        require(initialPurchaseAmount > 0, "Launch amount must be > 0");
        require(
            msg.value == initialPurchaseAmount,
            "ETH must match initialPurchaseAmount"
        );
        require(
            adminBuyCallCount < 10,
            "Maximum 10 adminBuyForFinalist calls allowed"
        );
        address treasuryAddr = treasury == address(0) ? msg.sender : treasury;

        // Launch token
        (address tokenAddress, ) = bonding.launchWithETH{
            value: initialPurchaseAmount
        }(name, ticker, desc, img, urls);
        top10TokenAddress[countryId] = tokenAddress;

        // Deploy PumpStaking contract directly
        address pumpStakingAddress = _deployPumpStaking(
            countryId,
            tokenAddress
        );

        emit TokenLaunch(countryId, tokenAddress, pumpStakingAddress);

        // Add this contract to whitelist for the launched token
        bonding.addTokenToWhitelist(tokenAddress, address(this));

        // Add PumpStaking contract to whitelist for the launched token
        bonding.addTokenToWhitelist(tokenAddress, pumpStakingAddress);

        // Transfer all ERC20 tokens received from launch to treasury
        uint256 tokenBal = IERC20(tokenAddress).balanceOf(address(this));
        if (tokenBal > 0) {
            IERC20(tokenAddress).transfer(treasuryAddr, tokenBal);
        }
        // Use countryTotalStaked[countryId] to buy token
        uint256 buyAmount = countryTotalStaked[countryId];
        if (buyAmount > 0) {
            uint256 before = IERC20(tokenAddress).balanceOf(address(this));
            bonding.buyWithETH{value: buyAmount}(tokenAddress, 0);
            uint256 afterBal = IERC20(tokenAddress).balanceOf(address(this));
            top10TokenReceived[countryId] = afterBal - before;
            countryTotalStaked[countryId] = 0;
        }

        // Increment the call count
        adminBuyCallCount++;

        emit AdminBuyForFinalists();
    }

    /**
     * @dev Get the claimable ERC20 token amount for a user in a top10 country
     * @param countryId The top10 country id
     * @param user The user address
     * @return claimable ERC20 token amount
     */
    function getClaimableTop10Token(
        uint256 countryId,
        address user
    ) public view returns (uint256) {
        if (!isTop10(countryId) || top10TokenReceived[countryId] == 0) return 0;
        uint256 userStake = userCountryStaked[user][countryId];
        uint256 totalStake = countryTotalStakedPhase1[countryId];
        if (userStake == 0 || totalStake == 0) return 0;
        return (top10TokenReceived[countryId] * userStake) / totalStake;
    }

    /**
     * @dev Get all claimable ERC20 token amounts for a user in all top10 countries
     * @param user The user address
     * @return amounts Array of claimable ERC20 token amounts
     * @return tokens Array of token addresses
     * @return countryIds Array of country ids
     */
    function getAllClaimableTop10Tokens(
        address user
    )
        public
        view
        returns (
            uint256[10] memory amounts,
            address[10] memory tokens,
            uint256[10] memory countryIds
        )
    {
        for (uint256 i = 0; i < 10; i++) {
            uint256 cid = top10Countries[i];
            amounts[i] = getClaimableTop10Token(cid, user);
            tokens[i] = top10TokenAddress[cid];
            countryIds[i] = cid;
        }
    }

    /**
     * @dev Get user's claim status for all top10 countries in one query
     * @param user The user address
     * @return countryIds Array of top10 country IDs
     * @return tokenAddresses Array of token addresses for each country
     * @return userStakedAmounts Array of user's staked amounts in each country
     * @return totalStakedAmounts Array of total staked amounts in each country (phase 1 snapshot)
     * @return claimableAmounts Array of claimable token amounts for each country
     * @return hasClaimedStatus Array of boolean indicating if user has claimed for each country
     * @return isTokenLaunched Array of boolean indicating if token is launched for each country
     */
    function getUserClaimStatus(
        address user
    )
        public
        view
        returns (
            uint256[10] memory countryIds,
            address[10] memory tokenAddresses,
            uint256[10] memory userStakedAmounts,
            uint256[10] memory totalStakedAmounts,
            uint256[10] memory claimableAmounts,
            bool[10] memory hasClaimedStatus,
            bool[10] memory isTokenLaunched
        )
    {
        for (uint256 i = 0; i < 10; i++) {
            uint256 cid = top10Countries[i];
            countryIds[i] = cid;
            tokenAddresses[i] = top10TokenAddress[cid];
            userStakedAmounts[i] = userCountryStaked[user][cid];
            totalStakedAmounts[i] = countryTotalStakedPhase1[cid];
            claimableAmounts[i] = getClaimableTop10Token(cid, user);
            hasClaimedStatus[i] = hasClaimed[user][cid];
            isTokenLaunched[i] = top10TokenAddress[cid] != address(0);
        }
    }

    /**
     * @dev Batch query userCountryStaked for multiple country IDs
     * @param user The user address
     * @param countryIds Array of country IDs to query
     * @return amounts Array of staked amounts corresponding to the country IDs
     */
    function batchGetUserCountryStaked(
        address user,
        uint256[] memory countryIds
    ) public view returns (uint256[] memory amounts) {
        amounts = new uint256[](countryIds.length);
        for (uint256 i = 0; i < countryIds.length; i++) {
            amounts[i] = userCountryStaked[user][countryIds[i]];
        }
    }

    /**
     * @dev Get total staked amounts for all top10 countries in one query
     * @return countryIds Array of top10 country IDs
     * @return totalStakedAmounts Array of total staked amounts for each top10 country
     * @return totalStakedPhase1Amounts Array of phase1 snapshot total staked amounts for each top10 country
     */
    function getTop10CountryTotalStaked()
        public
        view
        returns (
            uint256[10] memory countryIds,
            uint256[10] memory totalStakedAmounts,
            uint256[10] memory totalStakedPhase1Amounts
        )
    {
        for (uint256 i = 0; i < 10; i++) {
            uint256 cid = top10Countries[i];
            countryIds[i] = cid;
            totalStakedAmounts[i] = countryTotalStaked[cid];
            totalStakedPhase1Amounts[i] = countryTotalStakedPhase1[cid];
        }
    }

    /**
     * @dev Claim ERC20 tokens for a top10 country in phase 3
     * @param countryId The top10 country id
     */
    function claimTop10Token(uint256 countryId) external nonReentrant {
        require(getCurrentPhase() == 3, "Not in claim phase");
        require(isTop10(countryId), "Not a top10 country");
        require(!hasClaimed[msg.sender][countryId], "Already claimed");

        // Get claimable token amount
        uint256 tokenAmount = getClaimableTop10Token(countryId, msg.sender);
        require(tokenAmount > 0, "Nothing to claim");

        // Get user's original ETH stake amount
        uint256 ethAmount = userCountryStaked[msg.sender][countryId];
        require(ethAmount > 0, "No ETH stake to claim");

        hasClaimed[msg.sender][countryId] = true;

        // Transfer ERC20 tokens to user
        address token = top10TokenAddress[countryId];
        require(token != address(0), "Token not launched");
        IERC20(token).transfer(msg.sender, tokenAmount);

        // Emit event with both token amount and ETH amount
        emit ClaimTop10Token(
            msg.sender,
            countryId,
            tokenAmount,
            ethAmount,
            token
        );
    }

    // New aggregation query methods for PumpStaking contracts

    /**
     * @dev Get all PumpStaking contract addresses for top10 countries
     * @return countryIds Array of top10 country IDs
     * @return tokenAddresses Array of token addresses for each country
     * @return pumpStakingAddresses Array of PumpStaking contract addresses for each country
     */
    function getAllPumpStakingInfo()
        public
        view
        returns (
            uint256[10] memory countryIds,
            address[10] memory tokenAddresses,
            address[10] memory pumpStakingAddresses
        )
    {
        for (uint256 i = 0; i < 10; i++) {
            uint256 cid = top10Countries[i];
            countryIds[i] = cid;
            tokenAddresses[i] = top10TokenAddress[cid];
            pumpStakingAddresses[i] = countryPumpStakingAddress[cid];
        }
    }

    /**
     * @dev Get PumpStaking contract address for a specific country
     * @param countryId The country ID
     * @return pumpStakingAddress The PumpStaking contract address for the country
     */
    function getPumpStakingAddress(
        uint256 countryId
    ) public view returns (address pumpStakingAddress) {
        return countryPumpStakingAddress[countryId];
    }

    /**
     * @dev Get country ID for a specific PumpStaking contract
     * @param pumpStakingAddress The PumpStaking contract address
     * @return countryId The country ID associated with the PumpStaking contract
     */
    function getCountryByPumpStaking(
        address pumpStakingAddress
    ) public view returns (uint256 countryId) {
        return pumpStakingToCountry[pumpStakingAddress];
    }

    /**
     * @dev Get total count of deployed PumpStaking contracts
     * @return count The total number of deployed PumpStaking contracts
     */
    function getPumpStakingCount() public view returns (uint256 count) {
        return allPumpStakingAddresses.length;
    }

    /**
     * @dev Get all PumpStaking contract addresses
     * @return addresses Array of all PumpStaking contract addresses
     */
    function getAllPumpStakingAddresses()
        public
        view
        returns (address[] memory addresses)
    {
        return allPumpStakingAddresses;
    }

    /**
     * @dev Get PumpStaking contracts for specific countries
     * @param countryIds Array of country IDs to query
     * @return pumpStakingAddresses Array of PumpStaking contract addresses for the specified countries
     */
    function batchGetPumpStakingAddresses(
        uint256[] memory countryIds
    ) public view returns (address[] memory pumpStakingAddresses) {
        pumpStakingAddresses = new address[](countryIds.length);
        for (uint256 i = 0; i < countryIds.length; i++) {
            pumpStakingAddresses[i] = countryPumpStakingAddress[countryIds[i]];
        }
    }

    /**
     * @dev Check if a PumpStaking contract exists for a country
     * @param countryId The country ID
     * @return exists True if PumpStaking contract exists for the country
     */
    function hasPumpStaking(
        uint256 countryId
    ) public view returns (bool exists) {
        return countryPumpStakingAddress[countryId] != address(0);
    }

    /**
     * @dev Get comprehensive info for all PumpStaking contracts
     * @return countryIds Array of country IDs
     * @return tokenAddresses Array of token addresses
     * @return pumpStakingAddresses Array of PumpStaking contract addresses
     * @return totalStakedAmounts Array of total staked amounts for each country
     */
    function getComprehensivePumpStakingInfo()
        public
        view
        returns (
            uint256[10] memory countryIds,
            address[10] memory tokenAddresses,
            address[10] memory pumpStakingAddresses,
            uint256[10] memory totalStakedAmounts
        )
    {
        // Initialize arrays with data
        for (uint256 i = 0; i < 10; i++) {
            uint256 cid = top10Countries[i];
            countryIds[i] = cid;
            tokenAddresses[i] = top10TokenAddress[cid];
            pumpStakingAddresses[i] = countryPumpStakingAddress[cid];
            if (countryPumpStakingAddress[cid] != address(0)) {
                totalStakedAmounts[i] = IPumpStaking(
                    countryPumpStakingAddress[cid]
                ).getTotalStakeAmount();
            } else {
                totalStakedAmounts[i] = 0;
            }
        }

        // Sort arrays by totalStakedAmounts in descending order (highest first)
        for (uint256 i = 0; i < 9; i++) {
            for (uint256 j = i + 1; j < 10; j++) {
                if (totalStakedAmounts[j] > totalStakedAmounts[i]) {
                    // Swap amounts
                    uint256 tempAmount = totalStakedAmounts[i];
                    totalStakedAmounts[i] = totalStakedAmounts[j];
                    totalStakedAmounts[j] = tempAmount;

                    // Swap country IDs
                    uint256 tempCountryId = countryIds[i];
                    countryIds[i] = countryIds[j];
                    countryIds[j] = tempCountryId;

                    // Swap token addresses
                    address tempTokenAddress = tokenAddresses[i];
                    tokenAddresses[i] = tokenAddresses[j];
                    tokenAddresses[j] = tempTokenAddress;

                    // Swap pump staking addresses
                    address tempPumpStakingAddress = pumpStakingAddresses[i];
                    pumpStakingAddresses[i] = pumpStakingAddresses[j];
                    pumpStakingAddresses[j] = tempPumpStakingAddress;
                }
            }
        }
    }

    /**
     * @dev Get the top staking country among top10 countries and its staking amount
     * @return topCountryId The country ID with highest staking amount
     * @return topStakingAmount The highest staking amount among top10 countries
     */
    function getTopStakingCountryAmongTop10()
        public
        view
        returns (uint256 topCountryId, uint256 topStakingAmount)
    {
        require(top10Finalized, "Top10 not finalized yet");

        // Initialize with first country's data
        topCountryId = top10Countries[0];
        address pumpStakingAddress = countryPumpStakingAddress[topCountryId];

        // Get staking amount from PumpStaking contract if it exists
        if (pumpStakingAddress != address(0)) {
            topStakingAmount = IPumpStaking(pumpStakingAddress)
                .getTotalStakeAmount();
        } else {
            topStakingAmount = 0;
        }

        // Compare with remaining countries to find the highest
        for (uint256 i = 1; i < 10; i++) {
            uint256 currentCountryId = top10Countries[i];
            address currentPumpStakingAddress = countryPumpStakingAddress[
                currentCountryId
            ];

            uint256 currentStakingAmount;
            if (currentPumpStakingAddress != address(0)) {
                currentStakingAmount = IPumpStaking(currentPumpStakingAddress)
                    .getTotalStakeAmount();
            } else {
                currentStakingAmount = 0;
            }

            if (currentStakingAmount > topStakingAmount) {
                topCountryId = currentCountryId;
                topStakingAmount = currentStakingAmount;
            }
        }
    }

    /**
     * @dev Get user's stake info for all top10 countries in one query
     * @param user The user address
     * @return countryIds Array of top10 country IDs
     * @return tokenAddresses Array of token addresses for each country
     * @return pumpStakingAddresses Array of PumpStaking contract addresses for each country
     * @return stakeAmounts Array of user's stake amounts in each country's PumpStaking contract
     * @return stakeTimes Array of user's stake times in each country's PumpStaking contract
     * @return withdrawTimes Array of withdraw times for each country's PumpStaking contract
     * @return canWithdraws Array of boolean indicating if user can withdraw from each country's PumpStaking contract
     * @return erc20Rewards Array of user's pending ERC20 rewards in each country's PumpStaking contract
     * @return nativeRewards Array of user's pending native rewards in each country's PumpStaking contract
     */
    function getUserStakeInfoForTop10Countries(
        address user
    )
        public
        view
        returns (
            uint256[10] memory countryIds,
            address[10] memory tokenAddresses,
            address[10] memory pumpStakingAddresses,
            uint256[10] memory stakeAmounts,
            uint256[10] memory stakeTimes,
            uint48[10] memory withdrawTimes,
            bool[10] memory canWithdraws,
            uint256[10] memory erc20Rewards,
            uint256[10] memory nativeRewards
        )
    {
        require(top10Finalized, "Top10 not finalized yet");

        for (uint256 i = 0; i < 10; i++) {
            uint256 cid = top10Countries[i];
            countryIds[i] = cid;
            tokenAddresses[i] = top10TokenAddress[cid];
            pumpStakingAddresses[i] = countryPumpStakingAddress[cid];

            // If PumpStaking contract exists, get user's stake info
            if (countryPumpStakingAddress[cid] != address(0)) {
                (
                    uint256 stakeAmount,
                    uint256 stakeTime,
                    uint48 withdrawTime,
                    bool canWithdraw,
                    uint256 erc20Reward,
                    uint256 nativeReward
                ) = IPumpStaking(countryPumpStakingAddress[cid])
                        .getUserStakeInfo(user);

                stakeAmounts[i] = stakeAmount;
                stakeTimes[i] = stakeTime;
                withdrawTimes[i] = withdrawTime;
                canWithdraws[i] = canWithdraw;
                erc20Rewards[i] = erc20Reward;
                nativeRewards[i] = nativeReward;
            } else {
                // If no PumpStaking contract, return zeros
                stakeAmounts[i] = 0;
                stakeTimes[i] = 0;
                withdrawTimes[i] = 0;
                canWithdraws[i] = false;
                erc20Rewards[i] = 0;
                nativeRewards[i] = 0;
            }
        }
    }

    /**
     * @dev Get user's stake amounts for specific token addresses
     * @param user The user address
     * @param tokenAddresses Array of token addresses to query
     * @return stakeAmounts Array of user's stake amounts in corresponding PumpStaking contracts
     */
    function getUserStakeAmountsByTokenAddresses(
        address user,
        address[] memory tokenAddresses
    ) public view returns (uint256[] memory stakeAmounts) {
        stakeAmounts = new uint256[](tokenAddresses.length);
        
        for (uint256 i = 0; i < tokenAddresses.length; i++) {
            address tokenAddress = tokenAddresses[i];
            
            // Find the country ID for this token address
            uint256 countryId = type(uint256).max; // Initialize with invalid value
            for (uint256 j = 0; j < 10; j++) {
                if (top10TokenAddress[top10Countries[j]] == tokenAddress) {
                    countryId = top10Countries[j];
                    break;
                }
            }
            
            // If token address found and PumpStaking contract exists, get stake amount
            if (countryId != type(uint256).max && countryPumpStakingAddress[countryId] != address(0)) {
                (uint256 stakeAmount, , , , , ) = IPumpStaking(countryPumpStakingAddress[countryId])
                    .getUserStakeInfo(user);
                stakeAmounts[i] = stakeAmount;
            } else {
                stakeAmounts[i] = 0;
            }
        }
    }
}
