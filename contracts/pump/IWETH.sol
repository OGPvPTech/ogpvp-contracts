// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IWETH {
    function deposit() external payable;
    function transfer(address to, uint value) external returns (bool);
    function withdraw(uint) external;
}


// contract WETH is ERC20{
//     // Events: deposit and withdrawal
//     event  Deposit(address indexed dst, uint wad);
//     event  Withdrawal(address indexed src, uint wad);

//     // Constructor, initialize ERC20 name and symbol
//     constructor() ERC20("WETH", "WETH"){
//     }

//     // Fallback function, triggered when users send ETH to WETH contract
//     fallback() external payable {
//         deposit();
//     }
//     // Receive function, triggered when users send ETH to WETH contract
//     receive() external payable {
//         deposit();
//     }

//     // Deposit function, mints WETH equal to the ETH amount sent
//     function deposit() public payable {
//         _mint(msg.sender, msg.value);
//         emit Deposit(msg.sender, msg.value);
//     }

//     // Withdraw function, burns WETH and returns equivalent ETH
//     function withdraw(uint amount) public {
//         require(balanceOf(msg.sender) >= amount);
//         _burn(msg.sender, amount);
//         payable(msg.sender).transfer(amount);
//         emit Withdrawal(msg.sender, amount);
//     }
// }
