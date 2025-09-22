// SPDX-License-Identifier: MIT

pragma solidity ^0.8.20;
// Basic storage structure
struct CoreData {
    address token;
    string name;
    string ticker;
    uint256 supply;
    uint256 volume;
    uint256 eliminatedAt; // Timestamp when the country was eliminated
    address eliminatedBy; // Address of the attacker who eliminated the country
}

struct Token {
    address creator;
    address token;
    address pair;
    CoreData data;
    string description;
    string image;
    string twitter;
    string telegram;
    string youtube;
    string website;
    bool trading;
    bool isEliminated;
}

// Complete structure for return data
struct Data {
    address token;
    string name;
    string ticker;
    uint256 supply;
    uint256 volume;
    uint256 reserveA; // MEME token reserve
    uint256 reserveB; // XTER reserve
    // calculated values
    uint256 price;
    uint256 marketCap;
    uint256 liquidity;
}

struct FullToken {
    address creator;
    address token;
    address pair;
    Data data;
    string description;
    string image;
    string twitter;
    string telegram;
    string youtube;
    string website;
    bool trading;
    bool isEliminated;
}
