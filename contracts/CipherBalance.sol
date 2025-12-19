pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract CipherPortfolioRebalancer is ZamaEthereumConfig {
    
    struct PortfolioData {
        string portfolioId;                    
        euint32 encryptedWeights;        
        uint256 publicValue1;          
        uint256 publicValue2;          
        string strategy;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedWeights; 
        bool isVerified; 
    }
    

    mapping(string => PortfolioData) public portfolioData;
    
    string[] public portfolioIds;
    
    event PortfolioDataCreated(string indexed portfolioId, address indexed creator);
    event DecryptionVerified(string indexed portfolioId, uint32 decryptedWeights);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createPortfolioData(
        string calldata portfolioId,
        string calldata strategy,
        externalEuint32 encryptedWeights,
        bytes calldata inputProof,
        uint256 publicValue1,
        uint256 publicValue2
    ) external {
        require(bytes(portfolioData[portfolioId].portfolioId).length == 0, "Portfolio data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedWeights, inputProof)), "Invalid encrypted input");
        
        portfolioData[portfolioId] = PortfolioData({
            portfolioId: portfolioId,
            encryptedWeights: FHE.fromExternal(encryptedWeights, inputProof),
            publicValue1: publicValue1,
            publicValue2: publicValue2,
            strategy: strategy,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedWeights: 0,
            isVerified: false
        });
        
        FHE.allowThis(portfolioData[portfolioId].encryptedWeights);
        
        FHE.makePubliclyDecryptable(portfolioData[portfolioId].encryptedWeights);
        
        portfolioIds.push(portfolioId);
        
        emit PortfolioDataCreated(portfolioId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata portfolioId, 
        bytes memory abiEncodedClearWeights,
        bytes memory decryptionProof
    ) external {
        require(bytes(portfolioData[portfolioId].portfolioId).length > 0, "Portfolio data does not exist");
        require(!portfolioData[portfolioId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(portfolioData[portfolioId].encryptedWeights);
        
        FHE.checkSignatures(cts, abiEncodedClearWeights, decryptionProof);
        
        uint32 decodedWeights = abi.decode(abiEncodedClearWeights, (uint32));
        
        portfolioData[portfolioId].decryptedWeights = decodedWeights;
        portfolioData[portfolioId].isVerified = true;
        
        emit DecryptionVerified(portfolioId, decodedWeights);
    }
    
    function getEncryptedWeights(string calldata portfolioId) external view returns (euint32) {
        require(bytes(portfolioData[portfolioId].portfolioId).length > 0, "Portfolio data does not exist");
        return portfolioData[portfolioId].encryptedWeights;
    }
    
    function getPortfolioData(string calldata portfolioId) external view returns (
        string memory strategy,
        uint256 publicValue1,
        uint256 publicValue2,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedWeights
    ) {
        require(bytes(portfolioData[portfolioId].portfolioId).length > 0, "Portfolio data does not exist");
        PortfolioData storage data = portfolioData[portfolioId];
        
        return (
            data.strategy,
            data.publicValue1,
            data.publicValue2,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedWeights
        );
    }
    
    function getAllPortfolioIds() external view returns (string[] memory) {
        return portfolioIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}