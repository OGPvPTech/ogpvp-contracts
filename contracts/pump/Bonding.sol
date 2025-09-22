// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";
import "@openzeppelin/contracts-upgradeable/access/OwnableUpgradeable.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts-upgradeable/security/ReentrancyGuardUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol";
import "@openzeppelin/contracts-upgradeable/token/ERC721/IERC721ReceiverUpgradeable.sol";

import "./XFactory.sol";
import "./IXPair.sol";
import "./XRouter.sol";
import "./XERC20.sol";
import "./libraries/FullMath.sol";
import "./WarfareManager.sol";
import "./TokenStructs.sol";

/**
 * @title Bonding
 * @dev Core contract for token issuance, trading, and warfare mechanics using bonding curves
 */
contract Bonding is
    Initializable,
    UUPSUpgradeable,
    ReentrancyGuardUpgradeable,
    OwnableUpgradeable,
    IERC721ReceiverUpgradeable
{
    using SafeERC20 for IERC20;

    address private _feeTo;

    XFactory public factory;
    XRouter internal router;
    WarfareManager internal warfareManager;
    uint256 internal initialSupply; // S: default initial supply 1000000000 (TOKEN)
    uint256 internal initialOffset; // A: default offset 30 (ETH)

    uint256 internal fee;
    uint256 internal maxTx;

    address public preWarStakingContract;
    address public bondingPumpManager;

    // Track all launched tokens
    address[] public allTokens;
    mapping(address => uint256) internal tokenIndex;

    mapping(address => Token) internal tokenInfo;

    event Launch(address indexed token, address indexed pair);

    event Trade(
        address indexed user,
        address indexed tokenAddress,
        bool isBuy,
        uint256 reserveA,
        uint256 reserveB,
        uint256 newReserveA,
        uint256 newReserveB
    );
    event CountryEliminated(
        address indexed country,
        address indexed eliminator
    );

    error InvalidPurchaseAmount();
    error InsufficientAmount();
    error InvalidMsgValue();
    error TokenEliminated();
    error TokenNotTrading();
    error InSettlementPeriod();
    error TokenNotFound();
    error OnlyWarfareManager();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    /**
     * @dev Initializes the contract with essential addresses and parameters
     * @param factory_ Address of the XFactory contract
     * @param router_ Address of the XRouter contract
     * @param feeTo_ Address to receive fees
     * @param fee_ Fee percentage for token creation
     * @param initialSupply_ Initial token supply
     * @param initialOffset_ Initial offset
     * @param maxTx_ Maximum transaction amount
     * @param warfareManager_ Address of the warfare manager contract
     */
    function initialize(
        address factory_,
        address router_,
        address feeTo_,
        uint256 fee_,
        uint256 initialSupply_,
        uint256 initialOffset_,
        uint256 maxTx_,
        address warfareManager_,
        address bondingPumpManager_
    ) external initializer {
        __Ownable_init();
        __ReentrancyGuard_init();
        __UUPSUpgradeable_init();

        factory = XFactory(factory_);
        router = XRouter(payable(router_));

        _feeTo = feeTo_;
        fee = fee_;

        initialSupply = initialSupply_; // 1000000000 TOKEN
        initialOffset = initialOffset_ * 1 ether; // 30 ETH

        maxTx = maxTx_;

        warfareManager = WarfareManager(warfareManager_);
        bondingPumpManager = bondingPumpManager_;
    }

    // UUPS upgrade authorization
    function _authorizeUpgrade(
        address newImplementation
    ) internal override onlyOwner {}

    /**
     * @dev Sets the warfare manager address
     * @param _manager Address of the new warfare manager
     */
    function setWarfareManager(address _manager) public onlyOwner {
        warfareManager = WarfareManager(_manager);
    }

    /**
     * @dev Sets the PreWarStaking contract address
     * @param _preWarStaking Address of the PreWarStaking contract
     */
    function setPreWarStakingContract(address _preWarStaking) public onlyOwner {
        preWarStakingContract = _preWarStaking;
    }

    /**
     * @dev Adds an address to the whitelist of a token owned by this contract
     * @param tokenAddress Address of the token
     * @param user Address to add to whitelist
     */
    function addTokenToWhitelist(address tokenAddress, address user) external {
        require(msg.sender == address(warfareManager) || msg.sender == owner() || msg.sender == preWarStakingContract, "Not authorized");
        XERC20(tokenAddress).addToWhitelist(user);
    }

    function setTokenPumpStatus(address tokenAddress, bool status) external {
        require(msg.sender == bondingPumpManager || msg.sender == owner(), "Only PumpManager or owner");
        XERC20(tokenAddress).setPump(status);
    }
    /**
     * @dev Sets the initial token supply
     * @param newSupply New initial supply value
     */
    function setInitialSupply(uint256 newSupply) public onlyOwner {
        initialSupply = newSupply;
    }

    /**
     * @dev Sets the fee percentage and recipient address
     * @param newFee New fee percentage
     * @param newFeeTo New fee recipient address
     */
    function setFee(uint256 newFee, address newFeeTo) public onlyOwner {
        fee = newFee;
        _feeTo = newFeeTo;
    }

    /**
     * @dev Gets the current fee amount
     * @return Current fee in wei
     */
    function getFee() public view returns (uint256) {
        return fee;
    }

    /**
     * @dev Sets the maximum transaction amount
     * @param maxTx_ New maximum transaction amount
     */
    function setMaxTx(uint256 maxTx_) public onlyOwner {
        maxTx = maxTx_;
    }

    /**
     * @dev Internal function to handle token creation and initial setup
     * @param _name Name of the token
     * @param _ticker Ticker symbol of the token
     * @param desc Description of the token
     * @param img Image URL for the token
     * @param urls Social media and website URLs
     * @param assetToken Address of the asset token (WETH or assetToken)
     * @return Address of the new token and its pair
     */
    function _createToken(
        string memory _name,
        string memory _ticker,
        string memory desc,
        string memory img,
        string[4] memory urls,
        address assetToken
    ) internal returns (address, address) {
        XERC20 token = new XERC20(_name, _ticker, initialSupply, maxTx);
        uint256 supply = token.totalSupply(); // initialSupply with decimals

        address _pair = factory.createPair(assetToken, address(token));

        IERC20(token).forceApprove(address(router), supply);

        token.addToWhitelist(_pair);
        token.addToWhitelist(address(this));
        token.transferOwnership(address(this));

        router.addInitialLiquidity(
            address(token),
            initialOffset, // 30 ETH
            supply // 1000000000 TOKEN * 10 ** 18
        );

        CoreData memory _data = CoreData({
            token: address(token),
            name: _name,
            ticker: _ticker,
            supply: supply,
            volume: 0,
            eliminatedAt: 0,
            eliminatedBy: address(0)
        });
        Token memory tmpToken = Token({
            creator: msg.sender,
            token: address(token),
            pair: _pair,
            data: _data,
            description: desc,
            image: img,
            twitter: urls[0],
            telegram: urls[1],
            youtube: urls[2],
            website: urls[3],
            trading: true,
            isEliminated: false
        });
        tokenInfo[address(token)] = tmpToken;

        // Track the newly launched token
        tokenIndex[address(token)] = allTokens.length;
        allTokens.push(address(token));

        emit Launch(address(token), _pair);

        return (address(token), _pair);
    }

    /**
     * @dev Internal function to handle initial purchase and volume tracking
     * @param token Address of the token
     * @param pair Address of the pair
     * @param initialPurchase Amount to purchase
     * @param useETH Whether to use ETH for purchase
     */
    function _handleInitialPurchase(
        address token,
        address pair,
        uint256 initialPurchase,
        bool useETH
    ) internal {
        if (initialPurchase > 0) {
            IXPair pairContract = IXPair(pair);
            (uint256 reserveA, uint256 reserveB) = pairContract.getReserves();

            uint256 tokenPurchase;

            if (useETH) {
                router.buyWithETH{value: initialPurchase}(
                    token,
                    address(this),
                    0
                );
            } else {
                address assetToken = router.assetToken();
                IERC20(assetToken).forceApprove(
                    address(router),
                    initialPurchase
                );
                router.buy(initialPurchase, token, address(this), 0);
            }

            // Get purchased amount and transfer to sender
            tokenPurchase = XERC20(token).balanceOf(address(this));
            XERC20(token).transfer(msg.sender, tokenPurchase);

            // Update volume
            tokenInfo[token].data.volume += initialPurchase;

            // Get reserves after purchase for event
            (uint256 newReserveA, uint256 newReserveB) = pairContract
                .getReserves();

            emit Trade(
                msg.sender,
                token,
                true,
                reserveA,
                reserveB,
                newReserveA,
                newReserveB
            );
        }
    }

    /**
     * @dev Internal function to handle token launching logic with ERC20 tokens
     * @param _name Name of the token
     * @param _ticker Ticker symbol of the token
     * @param desc Description of the token
     * @param img Image URL for the token
     * @param urls Social media and website URLs
     * @param purchaseAmount Amount of tokens to purchase initially
     * @return Address of the new token and its pair
     */
    function _launch(
        string memory _name,
        string memory _ticker,
        string memory desc,
        string memory img,
        string[4] memory urls,
        uint256 purchaseAmount
    ) internal returns (address, address) {
        if (purchaseAmount < fee) {
            revert InvalidPurchaseAmount();
        }

        address assetToken = router.assetToken();
        if (IERC20(assetToken).balanceOf(msg.sender) < purchaseAmount) {
            revert InsufficientAmount();
        }

        // Transfer fee
        IERC20(assetToken).safeTransferFrom(msg.sender, _feeTo, fee);

        uint256 initialPurchase = purchaseAmount - fee;
        if (initialPurchase > 0) {
            IERC20(assetToken).safeTransferFrom(
                msg.sender,
                address(this),
                initialPurchase
            );
        }

        // Create token
        (address token, address pair) = _createToken(
            _name,
            _ticker,
            desc,
            img,
            urls,
            assetToken
        );

        // Handle initial purchase
        _handleInitialPurchase(token, pair, initialPurchase, false);

        return (token, pair);
    }

    /**
     * @dev Launches a new token with initial liquidity using ERC20 tokens
     * @param _name Name of the token
     * @param _ticker Ticker symbol of the token
     * @param desc Description of the token
     * @param img Image URL for the token
     * @param urls Social media and website URLs
     * @param purchaseAmount Amount of tokens to purchase initially
     * @return Address of the new token and its pair
     */
    function launch(
        string memory _name,
        string memory _ticker,
        string memory desc,
        string memory img,
        string[4] memory urls,
        uint256 purchaseAmount
    ) public nonReentrant returns (address, address) {
        return _launch(_name, _ticker, desc, img, urls, purchaseAmount);
    }

    /**
     * @dev Launches a new token with initial liquidity using ETH
     * @param _name Name of the token
     * @param _ticker Ticker symbol of the token
     * @param desc Description of the token
     * @param img Image URL for the token
     * @param urls Social media and website URLs
     * @return Address of the new token and its pair
     */
    function launchWithETH(
        string memory _name,
        string memory _ticker,
        string memory desc,
        string memory img,
        string[4] memory urls
    ) public payable nonReentrant returns (address, address) {
        if (msg.value < fee) {
            revert InvalidMsgValue();
        }

        // Transfer fee
        payable(_feeTo).transfer(fee);

        uint256 initialPurchase = msg.value - fee;

        // Create token
        (address token, address pair) = _createToken(
            _name,
            _ticker,
            desc,
            img,
            urls,
            router.WETH()
        );

        // Handle initial purchase with ETH
        _handleInitialPurchase(token, pair, initialPurchase, true);

        return (token, pair);
    }

    /**
     * @dev Internal function to handle token selling logic
     * @param amountIn Amount of tokens to sell
     * @param tokenAddress Address of the token to sell
     * @param to Recipient address
     * @param forETH Whether to receive ETH instead of asset token
     * @param minOutputAmount Minimum amount of asset tokens expected
     * @return True if the sale is successful
     */
    function _sell(
        uint256 amountIn,
        address tokenAddress,
        address to,
        bool forETH,
        uint256 minOutputAmount
    ) internal returns (bool) {
        if (tokenInfo[tokenAddress].isEliminated) {
            revert TokenEliminated();
        }
        if (!tokenInfo[tokenAddress].trading) {
            revert TokenNotTrading();
        }
        if (warfareManager.isSettlementPeriod()) {
            revert InSettlementPeriod();
        }

        address assetToken = forETH ? router.WETH() : router.assetToken();
        address pairAddress = factory.getPair(assetToken, tokenAddress);
        IXPair pair = IXPair(pairAddress);
        (uint256 reserveA, uint256 reserveB) = pair.getReserves();

        (uint256 amount1In, uint256 amount0Out) = forETH
            ? router.sellForETH(amountIn, tokenAddress, to, minOutputAmount)
            : router.sell(amountIn, tokenAddress, to, minOutputAmount);

        tokenInfo[tokenAddress].data.volume += amount0Out;

        emit Trade(
            to,
            tokenAddress,
            false,
            reserveA,
            reserveB,
            reserveA - amount0Out,
            reserveB + amount1In
        );
        return true;
    }

    /**
     * @dev Sells tokens for the asset token
     * @param amountIn Amount of tokens to sell
     * @param tokenAddress Address of the token to sell
     * @param minOutputAmount Minimum amount of asset tokens expected
     * @return True if the sale is successful
     */
    function sell(
        uint256 amountIn,
        address tokenAddress,
        uint256 minOutputAmount
    ) public nonReentrant returns (bool) {
        return
            _sell(amountIn, tokenAddress, msg.sender, false, minOutputAmount);
    }

    /**
     * @dev Sells tokens for ETH directly
     * @param amountIn Amount of tokens to sell
     * @param tokenAddress Address of the token to sell
     * @param minOutputAmount Minimum amount of ETH expected
     * @return True if the sale is successful
     */
    function sellForETH(
        uint256 amountIn,
        address tokenAddress,
        uint256 minOutputAmount
    ) public nonReentrant returns (bool) {
        return _sell(amountIn, tokenAddress, msg.sender, true, minOutputAmount);
    }

    /**
     * @dev Internal function to handle token buying logic
     * @param amountIn Amount of asset tokens to spend
     * @param tokenAddress Address of the token to buy
     * @param to Recipient address
     * @param useETH Whether to use ETH directly
     * @param minOutputAmount Minimum amount of tokens expected
     * @return True if the purchase is successful
     */
    function _buy(
        uint256 amountIn,
        address tokenAddress,
        address to,
        bool useETH,
        uint256 minOutputAmount
    ) internal returns (bool) {
        if (tokenInfo[tokenAddress].isEliminated) {
            revert TokenEliminated();
        }
        if (!tokenInfo[tokenAddress].trading) {
            revert TokenNotTrading();
        }
        if (warfareManager.isSettlementPeriod()) {
            revert InSettlementPeriod();
        }

        address assetToken = useETH ? router.WETH() : router.assetToken();
        address pairAddress = factory.getPair(assetToken, tokenAddress);
        IXPair pair = IXPair(pairAddress);
        (uint256 reserveA, uint256 reserveB) = pair.getReserves();

        (uint256 amount0In, uint256 amount1Out) = useETH
            ? router.buyWithETH{value: amountIn}(
                tokenAddress,
                to,
                minOutputAmount
            )
            : router.buy(amountIn, tokenAddress, to, minOutputAmount);

        tokenInfo[tokenAddress].data.volume += amount1Out;

        emit Trade(
            to,
            tokenAddress,
            true,
            reserveA,
            reserveB,
            reserveA + amount0In,
            reserveB - amount1Out
        );
        return true;
    }

    /**
     * @dev Buys tokens with the asset token
     * @param amountIn Amount of asset tokens to spend
     * @param tokenAddress Address of the token to buy
     * @param minOutputAmount Minimum amount of tokens expected
     * @return True if the purchase is successful
     */
    function buy(
        uint256 amountIn,
        address tokenAddress,
        uint256 minOutputAmount
    ) public nonReentrant returns (bool) {
        return _buy(amountIn, tokenAddress, msg.sender, false, minOutputAmount);
    }

    /**
     * @dev Buys tokens with ETH directly
     * @param tokenAddress Address of the token to buy
     * @param minOutputAmount Minimum amount of tokens expected
     * @return True if the purchase is successful
     */
    function buyWithETH(
        address tokenAddress,
        uint256 minOutputAmount
    ) public payable nonReentrant returns (bool) {
        if (msg.value <= 0) {
            revert InvalidMsgValue();
        }
        return _buy(msg.value, tokenAddress, msg.sender, true, minOutputAmount);
    }

    /**
     * @dev Buys tokens with ETH directly to a specified recipient
     * @param tokenAddress Address of the token to buy
     * @param to Recipient address to receive the tokens
     * @param minOutputAmount Minimum amount of tokens expected
     * @return True if the purchase is successful
     */
    function buyWithETHTo(
        address tokenAddress,
        address to,
        uint256 minOutputAmount
    ) public payable nonReentrant returns (bool) {
        if (msg.value <= 0) {
            revert InvalidMsgValue();
        }
        return _buy(msg.value, tokenAddress, to, true, minOutputAmount);
    }

    /**
     * @dev Sets the bonding pump manager address
     * @param _bondingPumpManager Address of the new bonding pump manager
     */
    function setBondingPumpManager(address _bondingPumpManager) public onlyOwner {
        bondingPumpManager = _bondingPumpManager;
    }

    function onERC721Received(
        address /* operator */,
        address /* from */,
        uint256 /* tokenId */,
        bytes calldata /* data */
    ) external pure override returns (bytes4) {
        return this.onERC721Received.selector;
    }

    // Getter for allTokens length
    function allTokensLength() external view returns (uint256) {
        return allTokens.length;
    }

    // Getter for tokenInfo (returns only the struct, not the mapping)
    function getTokenInfo(address token) external view returns (Token memory) {
        return tokenInfo[token];
    }

    // Getter for router address
    function getRouter() external view returns (address) {
        return address(router);
    }

    function eliminateCountry(
        address tokenAddress,
        address eliminator
    ) external {
        if (msg.sender != address(warfareManager)) {
            revert OnlyWarfareManager();
        }
        tokenInfo[tokenAddress].isEliminated = true;
        tokenInfo[tokenAddress].data.eliminatedAt = block.timestamp;
        tokenInfo[tokenAddress].data.eliminatedBy = eliminator;
        emit CountryEliminated(tokenAddress, eliminator);
    }
}
