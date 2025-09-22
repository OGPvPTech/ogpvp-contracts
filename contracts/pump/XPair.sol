// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/security/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

import "./IXPair.sol";

contract XPair is IXPair, ReentrancyGuard {
    using SafeERC20 for IERC20;

    address public immutable router;
    address public immutable tokenA;
    address public immutable tokenB;

    // Bonding Curve parameters
    uint256 public A; // initial A parameter = offset 30 (ETH)
    uint256 public S; // initial supply 1000000000 (TOKEN)

    struct Pool {
        uint256 reserve0; // tokenA reserve (ETH)
        uint256 reserve1; // tokenB reserve (TOKEN)
        uint256 k; // constant product
        uint256 lastUpdated;
    }

    Pool private _pool;

    constructor(address router_, address token0, address token1) {
        require(router_ != address(0), "Zero addresses are not allowed.");
        require(token0 != address(0), "Zero addresses are not allowed.");
        require(token1 != address(0), "Zero addresses are not allowed.");

        router = router_;
        tokenA = token0;
        tokenB = token1;
    }

    modifier onlyRouter() {
        require(msg.sender == router, "Only router can call this function");
        _;
    }

    // initialize liquidity pool and set Bonding Curve parameters
    function mint(
        uint256 reserve0, // A reserve0 WETH
        uint256 reserve1 // S reserve1 TOKEN
    ) external onlyRouter returns (bool) {
        require(_pool.lastUpdated == 0, "Already minted");

        // calculate initial k value
        uint256 initialK = reserve0 * reserve1;

        _pool = Pool({
            reserve0: reserve0,
            reserve1: reserve1,
            k: initialK,
            lastUpdated: block.timestamp
        });

        // set Bonding Curve parameters
        A = reserve0;
        S = reserve1;

        emit Mint(reserve0, reserve1);
        emit ReservesUpdated(reserve0, reserve1, initialK);

        return true;
    }

    // update reserves and Bonding Curve parameters
    function updateReservesAndParams(
        uint256 newReserve0,
        uint256 newReserve1
    ) external onlyRouter {
        // calculate new k value using correct bonding curve formula
        uint256 newK = newReserve0 * newReserve1;

        _pool.reserve0 = newReserve0;
        _pool.reserve1 = newReserve1;
        _pool.k = newK;
        _pool.lastUpdated = block.timestamp;

        emit ReservesUpdated(newReserve0, newReserve1, newK);
    }

    function swap(
        uint256 amount0In,
        uint256 amount0Out,
        uint256 amount1In,
        uint256 amount1Out
    ) public onlyRouter returns (bool) {
        uint256 _reserve0 = (_pool.reserve0 + amount0In) - amount0Out;
        uint256 _reserve1 = (_pool.reserve1 + amount1In) - amount1Out;

        _pool = Pool({
            reserve0: _reserve0,
            reserve1: _reserve1,
            k: _pool.k,
            lastUpdated: block.timestamp
        });

        return true;
    }

    function getReserves() public view returns (uint256, uint256) {
        return (_pool.reserve0, _pool.reserve1);
    }

    function kLast() public view returns (uint256) {
        return _pool.k;
    }

    function priceALast() public view returns (uint256) {
        return _pool.reserve0 / _pool.reserve1;
    }

    function priceBLast() public view returns (uint256) {
        return _pool.reserve1 / _pool.reserve0;
    }

    // 授权其他地址使用代币
    function approval(
        address _user,
        address _token,
        uint256 amount
    ) external override onlyRouter returns (bool) {
        require(_user != address(0), "Zero addresses are not allowed.");
        require(_token != address(0), "Zero addresses are not allowed.");

        IERC20(_token).approve(_user, amount);
        return true;
    }

    // 转移资产代币 WETH
    function transferAsset(
        address recipient,
        uint256 amount
    ) external override onlyRouter {
        require(recipient != address(0), "Zero addresses are not allowed.");
        IERC20(tokenA).safeTransfer(recipient, amount);
    }

    // 转移代币 TOKEN
    function transferTo(
        address recipient,
        uint256 amount
    ) external override onlyRouter {
        require(recipient != address(0), "Zero addresses are not allowed.");
        IERC20(tokenB).safeTransfer(recipient, amount);
    }

    // 返回代币 TOKEN 余额
    function balance() external view override returns (uint256) {
        return IERC20(tokenB).balanceOf(address(this));
    }

    // 返回资产代币 WETH 余额
    function assetBalance() external view override returns (uint256) {
        return IERC20(tokenA).balanceOf(address(this));
    }
}
