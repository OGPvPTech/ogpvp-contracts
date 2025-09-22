// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ReentrancyGuard} from "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IRewardPool} from "./IRewardPool.sol";
import "hardhat/console.sol";

contract PumpStakingForTest is ReentrancyGuard, Ownable {
    using SafeERC20 for IERC20;

    // common
    enum Action {
        stake,
        withdraw,
        claim
    }
    IERC20 public immutable stakeToken;
    uint48 public startTime;
    uint48 public withdrawTime;
    address public rewardPool;
    bool public emergencyStatus;

    uint256 public stakeFinishTime;
    uint256 private _totalStakeAmount;
    mapping(address => uint256) public userStakeAmount;
    mapping(address => uint256) public userStakeTime;

    // native
    uint256 public immutable SECONDS_PER_CYCLE;

    uint48 public nativeRewardFinishTime;
    address public nativeRewardUpdater;

    uint256 public nativeRewardLastUpdateTime;
    uint256 public nativeRewardAmount;

    struct NativeRewardInfo {
        uint256 totalReward;
        uint256 totalIntegral;
        bool updated;
    }
    mapping(uint256 day => NativeRewardInfo) public nativeRewardInfo;

    struct NativeRewardUserInfo {
        uint256 lastStakeAmount;
        uint256 lastUpdateTIme;
    }
    mapping(address => NativeRewardUserInfo) public nativeRewardUserInfo;

    struct NativeRewardUserIntegralInfo {
        uint256 integral;
        uint256 reward;
        bool claimed;
    }
    mapping(address => mapping(uint256 day => NativeRewardUserIntegralInfo))
        public nativeRewardUserIntegralInfo;

    // erc20
    IERC20 public immutable erc20RewardToken;

    uint48 public erc20RewardDuration;
    uint48 public erc20RewardFinishTime;
    address public erc20RewardVaultAddress;

    uint256 public erc20RewardLastUpdateTime;

    uint256 public erc20RewardAmount;
    uint256 public erc20RewardRate;
    uint256 public erc20RwardPerTokenStored;

    mapping(address => uint256) public userErc20RewardPerTokenPaid;
    mapping(address => uint256) public userErc20RewardDebt;
    mapping(address => uint256) public userErc20RewardPaid;

    event XPumpStake(
        address indexed user,
        address indexed tokenAddress,
        uint256 amount
    );
    event XPumpWithdraw(
        address indexed user,
        address indexed tokenAddress,
        uint256 amount
    );
    event XPumpWithdrawAndClaim(
        address indexed user,
        address indexed tokenAddress,
        uint256 amount,
        uint256 Erc20Reward,
        uint256 NativeReward
    );
    event XPumpEmergencyWithdraw(address indexed user, uint256 amount);
    event XPumpClaimErc20(address indexed user, uint256 reward);
    event XPumpClaimNative(address indexed user, uint256 day, uint256 reward);

    event XPumpUpdateErc20RewardVaultAddress(address erc20RewardVaultAddress);
    event XPumpUpdateStakeFinishTime(uint256 stakeFinishTime);
    event XPumpUpdateNativeRewardFinishTime(uint48 nativeRewardFinishTime);
    event XPumpUpdateNativeRewardUpdater(address nativeRewardUpdater);
    event XPumpUpdateNativeReward(uint256 day, uint256 nativeReward);
    event XPumpUpdateRewardPool(address rewardPool);
    event XPumpUpdateWithdrawTime(uint256 withdrawTime);

    constructor(
        address _owner,
        address _stakeToken,
        address _erc20RewardToken,
        uint48 _startTime,
        uint48 _withdrawTime,
        uint48 _erc20RewardDuration,
        uint256 _erc20RewardAmount,
        uint256 _secondsPerCycle,
        address _rewardPool,
        address _rewardUpdater
    ) Ownable() {
        require(_owner != address(0), "PumpStaking: owner address is zero");
        require(
            _stakeToken != address(0),
            "PumpStaking: stakeToken address is zero"
        );
        require(
            _erc20RewardToken != address(0),
            "PumpStaking: erc20RewardToken address is zero"
        );
        require(_startTime > block.timestamp, "PumpStaking: invalid startTime");
        require(
            _erc20RewardDuration > 0,
            "PumpStaking: invalid erc20RewardDuration"
        );
        require(
            _erc20RewardAmount > 0,
            "PumpStaking: invalid erc20RewardAmount"
        );
        require(
            _rewardPool != address(0),
            "PumpStaking: rewardPool address is zero"
        );
        require(
            _rewardUpdater != address(0),
            "PumpStaking: rewardUpdater address is zero"
        );

        transferOwnership(_owner);
        nativeRewardUpdater = _rewardUpdater;

        stakeToken = IERC20(_stakeToken);
        erc20RewardToken = IERC20(_erc20RewardToken);

        startTime = _startTime;
        erc20RewardLastUpdateTime = _startTime;
        nativeRewardLastUpdateTime = _startTime;

        withdrawTime = _withdrawTime;

        erc20RewardDuration = _erc20RewardDuration;

        erc20RewardFinishTime = _startTime + _erc20RewardDuration;

        erc20RewardAmount = _erc20RewardAmount;
        erc20RewardRate = _erc20RewardAmount / _erc20RewardDuration;

        SECONDS_PER_CYCLE = _secondsPerCycle;

        rewardPool = _rewardPool;
    }

    receive() external payable {}

    modifier updateErc20Reward(address _user) {
        erc20RwardPerTokenStored = erc20RewardPerToken();
        erc20RewardLastUpdateTime = erc20RewardLastTimeApplicable();
        if (_user != address(0)) {
            userErc20RewardDebt[_user] = getUserPendingErc20Reward(_user);
            userErc20RewardPerTokenPaid[_user] = erc20RwardPerTokenStored;
        }

        _;
    }

    function stake(
        uint256 _amount
    ) external nonReentrant updateErc20Reward(msg.sender) {
        require(
            block.timestamp >= startTime,
            "PumpStaking: haven't started yet"
        );
        // com
        if (stakeFinishTime != 0) {
            require(
                block.timestamp <= stakeFinishTime,
                "PumpStaking: it's already finished"
            );
        }
        require(_amount > 0, "PumpStaking: can't stake 0");

        _updateTotalIntegral();
        _updateUserIntegral(msg.sender, _amount, Action.stake);
        // com
        _totalStakeAmount += _amount;
        userStakeAmount[msg.sender] += _amount;
        if (userStakeTime[msg.sender] == 0) {
            userStakeTime[msg.sender] = block.timestamp;
        }

        stakeToken.safeTransferFrom(msg.sender, address(this), _amount);

        emit XPumpStake(msg.sender, address(stakeToken), _amount);
    }

    function withdrawAndClaim() external {
        uint256 withdrawAmount = userStakeAmount[msg.sender];
        withdraw(withdrawAmount);

        uint256 totalErc20Reward = userErc20RewardDebt[msg.sender];
        claimErc20(totalErc20Reward);

        uint256 totalNativeReward = claimNative();

        emit XPumpWithdrawAndClaim(
            msg.sender,
            address(stakeToken),
            withdrawAmount,
            totalErc20Reward,
            totalNativeReward
        );
    }

    // without rewards
    function emergencyWithdraw() external {
        require(emergencyStatus, "PumpStaking: can't withdraw");
        uint256 stakeAmount = userStakeAmount[msg.sender];
        _totalStakeAmount -= stakeAmount;
        delete userStakeAmount[msg.sender];
        stakeToken.safeTransfer(msg.sender, stakeAmount);
        emit XPumpEmergencyWithdraw(msg.sender, stakeAmount);
    }

    function withdrawToken(
        address tokenAddress,
        uint256 amount
    ) external onlyOwner {
        if (tokenAddress == address(stakeToken)) {
            uint256 balance = stakeToken.balanceOf(address(this));
            require(
                amount <= balance - _totalStakeAmount,
                "PumpStaking: invalid amount"
            );
        }
        IERC20(tokenAddress).safeTransfer(msg.sender, amount);
        emit XPumpEmergencyWithdraw(msg.sender, amount);
    }

    function updateEmergencyStatus(bool _emergencyStatus) external onlyOwner {
        emergencyStatus = _emergencyStatus;
    }

    function updateErc20RewardVaultAddress(
        address _erc20RewardVaultAddress
    ) external onlyOwner {
        erc20RewardVaultAddress = _erc20RewardVaultAddress;

        emit XPumpUpdateErc20RewardVaultAddress(_erc20RewardVaultAddress);
    }

    function updateStakeFinishTime(
        uint256 _stakeFinishTime
    ) external onlyOwner {
        require(
            _stakeFinishTime >= erc20RewardFinishTime &&
                _stakeFinishTime >= nativeRewardFinishTime,
            "PumpStaking: invalid stakeFinishTime"
        );
        stakeFinishTime = _stakeFinishTime;

        emit XPumpUpdateStakeFinishTime(_stakeFinishTime);
    }

    function updateNativeRewardFinishTime(
        uint48 _nativeRewardFinishTime
    ) external onlyOwner {
        require(
            _nativeRewardFinishTime >= startTime,
            "PumpStaking: invalid nativeRewardFinishTime"
        );

        nativeRewardFinishTime = _nativeRewardFinishTime;

        emit XPumpUpdateNativeRewardFinishTime(_nativeRewardFinishTime);
    }

    function updateNativeRewardUpdater(
        address _nativeRewardUpdater
    ) external onlyOwner {
        nativeRewardUpdater = _nativeRewardUpdater;

        emit XPumpUpdateNativeRewardUpdater(_nativeRewardUpdater);
    }

    function updateNativeReward(uint256 _day, uint256 _nativeReward) external {
        require(
            msg.sender == nativeRewardUpdater,
            "PumpStaking: invalid updater"
        );
        require(_day != 0, "PumpStaking: day is zero");
        require(
            !nativeRewardInfo[_day].updated,
            "PumpStaking: native reward has updated"
        );

        _updateTotalIntegral();
        nativeRewardAmount += _nativeReward;
        nativeRewardInfo[_day].totalReward = _nativeReward;
        nativeRewardInfo[_day].updated = true;
        emit XPumpUpdateNativeReward(_day, _nativeReward);
    }

    function updateRewardPool(address _rewardPool) external onlyOwner {
        rewardPool = _rewardPool;

        emit XPumpUpdateRewardPool(_rewardPool);
    }

    function updateWithdrawTime(uint48 _withdrawTime) external onlyOwner {
        withdrawTime = _withdrawTime;

        emit XPumpUpdateWithdrawTime(_withdrawTime);
    }

    function erc20RewardPerToken() public view returns (uint256) {
        if (_totalStakeAmount == 0) {
            return erc20RwardPerTokenStored;
        }

        return
            erc20RwardPerTokenStored +
            (erc20RewardRate *
                (erc20RewardLastTimeApplicable() - erc20RewardLastUpdateTime) *
                1e18) /
            _totalStakeAmount;
    }

    function erc20RewardLastTimeApplicable() public view returns (uint256) {
        return
            block.timestamp < erc20RewardFinishTime
                ? block.timestamp
                : erc20RewardFinishTime;
    }

    function getUserPendingErc20Reward(
        address _user
    ) public view returns (uint256) {
        return
            ((userStakeAmount[_user] *
                (erc20RewardPerToken() - userErc20RewardPerTokenPaid[_user])) /
                1e18) + userErc20RewardDebt[_user];
    }

    function getUserErc20TotalReward(
        address _user
    ) external view returns (uint256) {
        return getUserPendingErc20Reward(_user) + userErc20RewardPaid[_user];
    }

    function getUserPendingNativeReward(
        address _user
    ) public view returns (uint256[] memory, uint256) {
        uint256 currentTime = block.timestamp;
        if (currentTime < startTime) {
            return (new uint256[](0), 0);
        }
        if (nativeRewardFinishTime != 0) {
            if (currentTime >= nativeRewardFinishTime) {
                currentTime = nativeRewardFinishTime;
            }
        }
        NativeRewardUserInfo memory user = nativeRewardUserInfo[_user];
        uint256 dayLength = (currentTime - startTime) / SECONDS_PER_CYCLE + 1;
        uint256[] memory dayIntegral = new uint256[](dayLength);

        // calculate user integral
        uint256 _startTime = startTime;
        uint256 stakeTime = user.lastUpdateTIme;
        // never stake
        if (stakeTime < _startTime) {
            return (new uint256[](0), 0);
        }
        while (stakeTime < currentTime) {
            uint256 stakeDay = (stakeTime - _startTime) / SECONDS_PER_CYCLE;
            uint256 stakeDayStart = _startTime + (stakeDay * SECONDS_PER_CYCLE);
            uint256 stakeDayEnd = stakeDayStart + SECONDS_PER_CYCLE;

            uint256 timeInDay;
            if (stakeDayEnd > currentTime) {
                // one day
                timeInDay = currentTime - stakeTime;
            } else {
                // more days
                timeInDay = stakeDayEnd - stakeTime;
            }

            uint256 integral = timeInDay * user.lastStakeAmount;
            dayIntegral[stakeDay] = integral;

            // next day
            stakeTime = stakeDayEnd;
        }

        uint256[] memory dayReward = new uint256[](dayLength - 1);

        uint256 totalNativeReward = 0;
        for (uint256 i = 1; i < dayLength; i++) {
            if (
                nativeRewardInfo[i].totalReward == 0 ||
                nativeRewardInfo[i].totalIntegral == 0
            ) {
                dayReward[i - 1] = 0;
                continue;
            }

            if (nativeRewardUserIntegralInfo[_user][i].claimed) {
                dayReward[i - 1] = 0;
                continue;
            }

            if (nativeRewardUserIntegralInfo[_user][i].integral != 0) {
                // update by self
                dayIntegral[i - 1] += nativeRewardUserIntegralInfo[_user][i]
                    .integral;
            }

            dayReward[i - 1] +=
                (nativeRewardInfo[i].totalReward * dayIntegral[i - 1]) /
                nativeRewardInfo[i].totalIntegral;

            totalNativeReward += dayReward[i - 1];
        }
        return (dayReward, totalNativeReward);
    }

    function getUserNativeTotalReward(
        address _user
    ) external view returns (uint256) {
        uint256 currentTime = block.timestamp;
        if (currentTime < startTime) {
            return 0;
        }
        if (nativeRewardFinishTime != 0) {
            if (currentTime >= nativeRewardFinishTime) {
                currentTime = nativeRewardFinishTime;
            }
        }
        uint256 dayLength = (currentTime - startTime) / SECONDS_PER_CYCLE + 1;
        uint256 totalNativeReward = 0;
        for (uint256 i = 1; i <= dayLength; i++) {
            totalNativeReward += nativeRewardUserIntegralInfo[_user][i].reward;
        }
        return totalNativeReward;
    }

    function getTotalStakeAmount() external view returns (uint256) {
        return _totalStakeAmount;
    }

    function getTimeInfoForUpdateNativeReward()
        public
        view
        returns (uint256, uint256, uint256, uint256)
    {
        uint256 currentNumber = block.number;
        uint256 currentTime = block.timestamp;
        if (currentTime < startTime) {
            return (0, 0, currentTime, currentNumber);
        }

        uint256 currentDay = (currentTime - startTime) / SECONDS_PER_CYCLE;
        uint256 currentDayEndTime = startTime +
            (currentDay * SECONDS_PER_CYCLE);
        return (currentDay, currentDayEndTime, block.timestamp, currentNumber);
    }

    function getTimesInfoForUpdateNativeReward()
        public
        view
        returns (
            uint256[] memory daysNumber,
            uint256[] memory daysEndTime,
            bool[] memory daysUpdate,
            uint256,
            uint256
        )
    {
        uint256 currentNumber = block.number;
        uint256 currentTime = block.timestamp;
        if (currentTime < startTime) {
            return (
                new uint256[](0),
                new uint256[](0),
                new bool[](0),
                currentTime,
                currentNumber
            );
        }

        uint256 dayLength = (currentTime - startTime) / SECONDS_PER_CYCLE;
        if (dayLength == 0) {
            return (
                new uint256[](0),
                new uint256[](0),
                new bool[](0),
                currentTime,
                currentNumber
            );
        }

        daysNumber = new uint256[](dayLength);
        daysEndTime = new uint256[](dayLength);
        daysUpdate = new bool[](dayLength);
        for (uint256 i = 1; i <= dayLength; i++) {
            uint256 dayEndTime = startTime + (i * SECONDS_PER_CYCLE);
            daysNumber[i - 1] = i;
            daysEndTime[i - 1] = dayEndTime;
            daysUpdate[i - 1] = nativeRewardInfo[i].updated;
        }
        return (
            daysNumber,
            daysEndTime,
            daysUpdate,
            block.timestamp,
            currentNumber
        );
    }

    function getTotalFeeAmount() external view returns (uint256) {
        return
            IRewardPool(rewardPool).getTotalFeeAmountByTokenAddress(
                address(stakeToken)
            );
    }

    function getYesterdayRewardInfo()
        external
        view
        returns (uint256 erc20AllReward, uint256 nativeAllReward)
    {
        (uint256 yesterday, , , ) = getTimeInfoForUpdateNativeReward();
        if (yesterday == 0) {
            return (0, 0);
        }
        if (block.timestamp <= erc20RewardFinishTime + SECONDS_PER_CYCLE) {
            erc20AllReward = erc20RewardRate * SECONDS_PER_CYCLE;
        }
        nativeAllReward = nativeRewardInfo[yesterday].totalReward;
    }

    function getUserStakeInfo(
        address _user
    )
        external
        view
        returns (
            uint256 stakeAmount,
            uint256 stakeTime,
            uint48 userWithdrawTime,
            bool canWithdraw,
            uint256 erc20Reward,
            uint256 nativeReward
        )
    {
        stakeAmount = userStakeAmount[_user];
        stakeTime = userStakeTime[_user];
        userWithdrawTime = withdrawTime;
        if (stakeTime != 0) {
            canWithdraw = block.timestamp - stakeTime >= userWithdrawTime;
        }
        erc20Reward = getUserPendingErc20Reward(_user);
        (, nativeReward) = getUserPendingNativeReward(_user);
    }

    function withdraw(
        uint256 _amount
    ) public nonReentrant updateErc20Reward(msg.sender) {
        require(
            block.timestamp - userStakeTime[msg.sender] >= withdrawTime,
            "PumpStaking: can't withdraw before withdrawTime"
        );
        require(_amount > 0, "PumpStaking: can't withdraw 0");

        _updateTotalIntegral();
        _updateUserIntegral(msg.sender, _amount, Action.withdraw);
        //com
        _totalStakeAmount -= _amount;
        userStakeAmount[msg.sender] -= _amount;

        stakeToken.safeTransfer(msg.sender, _amount);

        delete userStakeTime[msg.sender];

        emit XPumpWithdraw(msg.sender, address(stakeToken), _amount);
    }

    function claimErc20(
        uint256 _amount
    ) public nonReentrant updateErc20Reward(msg.sender) {
        if (_amount > 0) {
            uint256 reward = userErc20RewardDebt[msg.sender];
            require(reward >= _amount, "PumpStaking: insufficient reward");

            userErc20RewardDebt[msg.sender] -= _amount;
            userErc20RewardPaid[msg.sender] += _amount;

            if (erc20RewardVaultAddress == address(0)) {
                erc20RewardToken.safeTransfer(msg.sender, _amount);
            } else {
                erc20RewardToken.safeTransferFrom(
                    erc20RewardVaultAddress,
                    msg.sender,
                    _amount
                );
            }

            emit XPumpClaimErc20(msg.sender, _amount);
        }
    }

    function claimNative()
        public
        nonReentrant
        returns (uint256 totalNativeReward)
    {
        _updateTotalIntegral();
        _updateUserIntegral(msg.sender, 0, Action.claim);

        uint256 currentTime = block.timestamp;
        if (nativeRewardFinishTime != 0) {
            if (currentTime >= nativeRewardFinishTime) {
                currentTime = nativeRewardFinishTime;
            }
        }
        uint256 dayLength = (currentTime - startTime) / SECONDS_PER_CYCLE + 1;
        for (uint256 i = 1; i <= dayLength; ) {
            NativeRewardInfo storage rewardInfo = nativeRewardInfo[i];
            if (rewardInfo.totalReward != 0 && rewardInfo.totalIntegral != 0) {
                NativeRewardUserIntegralInfo
                    storage userIntegral = nativeRewardUserIntegralInfo[
                        msg.sender
                    ][i];
                if (!userIntegral.claimed) {
                    userIntegral.claimed = true;
                    uint256 dayReward = (rewardInfo.totalReward *
                        userIntegral.integral) / rewardInfo.totalIntegral;
                    userIntegral.reward = dayReward;

                    totalNativeReward += dayReward;
                    if (dayReward > 0) {
                        emit XPumpClaimNative(msg.sender, i, dayReward);
                    }
                }
            }

            unchecked {
                ++i;
            }
        }

        if (totalNativeReward > 0) {
            // IRewardPool(rewardPool).claimReward(
            //     address(stakeToken),
            //     totalNativeReward
            // );

            (bool success, ) = msg.sender.call{value: totalNativeReward}("");
            require(success, "PumpStaking: failed to send reward");
        }
    }

    function _updateUserIntegral(
        address _user,
        uint256 _amount,
        Action action
    ) private {
        uint256 currentTime = block.timestamp;
        if (nativeRewardFinishTime != 0) {
            if (currentTime >= nativeRewardFinishTime) {
                if (action == Action.stake) {
                    // ending
                    return;
                }
                currentTime = nativeRewardFinishTime;
            }
        }

        NativeRewardUserInfo storage user = nativeRewardUserInfo[_user];

        if (user.lastUpdateTIme == 0) {
            user.lastStakeAmount = _amount;
            // first
            user.lastUpdateTIme = currentTime;
            return;
        }

        if (user.lastStakeAmount == 0) {
            // after withdraw all and continue stake
            user.lastStakeAmount = _amount;
            user.lastUpdateTIme = currentTime;
            return;
        }

        // ending
        if (user.lastUpdateTIme == nativeRewardFinishTime) {
            return;
        }

        // more
        // split for day
        uint256 _startTime = startTime;
        uint256 stakeTime = user.lastUpdateTIme;
        while (stakeTime < currentTime) {
            uint256 stakeDay = (stakeTime - _startTime) / SECONDS_PER_CYCLE;
            uint256 stakeDayStart = _startTime + (stakeDay * SECONDS_PER_CYCLE);
            uint256 stakeDayEnd = stakeDayStart + SECONDS_PER_CYCLE;

            uint256 timeInDay;
            if (stakeDayEnd > currentTime) {
                // one day
                timeInDay = currentTime - stakeTime;
            } else {
                // more days
                timeInDay = stakeDayEnd - stakeTime;
            }

            uint256 integral = timeInDay * user.lastStakeAmount;
            if (action == Action.withdraw) {
                uint256 latestDay = (currentTime - _startTime) /
                    SECONDS_PER_CYCLE;
                if (latestDay == stakeDay && timeInDay < SECONDS_PER_CYCLE) {
                    integral = 0;
                }
            }
            // start with 1 instead of 0
            nativeRewardUserIntegralInfo[_user][stakeDay + 1]
                .integral += integral;

            // next day
            stakeTime = stakeDayEnd;
        }

        if (action != Action.claim) {
            uint256 prevAmount = user.lastStakeAmount;
            uint256 currentAmount = prevAmount;
            if (action == Action.stake) {
                currentAmount += _amount;
            }
            if (action == Action.withdraw) {
                currentAmount -= _amount;
            }
            user.lastStakeAmount = currentAmount;
        }

        user.lastUpdateTIme = currentTime;
    }

    function _updateTotalIntegral() private {
        uint256 currentTime = block.timestamp;
        if (nativeRewardFinishTime != 0) {
            if (currentTime >= nativeRewardFinishTime) {
                currentTime = nativeRewardFinishTime;
            }
        }

        if (_totalStakeAmount == 0) {
            nativeRewardLastUpdateTime = currentTime;
            return;
        }

        // ending
        if (nativeRewardLastUpdateTime == nativeRewardFinishTime) {
            return;
        }

        uint256 _startTime = startTime;
        uint256 stakeTime = nativeRewardLastUpdateTime;
        while (stakeTime < currentTime) {
            uint256 stakeDay = (stakeTime - _startTime) / SECONDS_PER_CYCLE;
            uint256 stakeDayStart = _startTime + (stakeDay * SECONDS_PER_CYCLE);
            uint256 stakeDayEnd = stakeDayStart + SECONDS_PER_CYCLE;

            uint256 timeInDay;
            if (stakeDayEnd > currentTime) {
                // one day
                timeInDay = currentTime - stakeTime;
            } else {
                // more days
                timeInDay = stakeDayEnd - stakeTime;
            }
            uint256 integral = timeInDay * _totalStakeAmount;
            nativeRewardInfo[stakeDay + 1].totalIntegral += integral;
            stakeTime = stakeDayEnd;
        }

        nativeRewardLastUpdateTime = currentTime;
    }
}
