// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IXPair {
    event Mint(uint256 reserve0, uint256 reserve1);
    event Swap(
        uint256 amount0In,
        uint256 amount0Out,
        uint256 amount1In,
        uint256 amount1Out
    );
    event ReservesUpdated(
        uint256 reserve0,
        uint256 reserve1,
        uint256 k
    );

    function A() external view returns (uint256);
    function S() external view returns (uint256);
    function getReserves()
        external
        view
        returns (uint256 reserve0, uint256 reserve1);
    function kLast() external view returns (uint256);

    function mint(
        uint256 initialOffset_, // A reserve0 WETH
        uint256 initialSupply_ // S reserve1 TOKEN
    ) external returns (bool);

    function swap(
        uint256 amount0In,
        uint256 amount0Out,
        uint256 amount1In,
        uint256 amount1Out
    ) external returns (bool);

    function updateReservesAndParams(
        uint256 newReserve0,
        uint256 newReserve1
    ) external;

    function approval(
        address _user,
        address _token,
        uint256 amount
    ) external returns (bool);

    function transferAsset(address recipient, uint256 amount) external;

    function transferTo(address recipient, uint256 amount) external;

    function balance() external view returns (uint256);
    function assetBalance() external view returns (uint256);
}
