import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useState, useEffect } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface PortfolioData {
  id: string;
  name: string;
  encryptedValue: number;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified?: boolean;
  decryptedValue?: number;
}

interface ChartData {
  labels: string[];
  datasets: {
    label: string;
    data: number[];
    backgroundColor: string;
  }[];
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [portfolios, setPortfolios] = useState<PortfolioData[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingPortfolio, setCreatingPortfolio] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newPortfolioData, setNewPortfolioData] = useState({ 
    name: "", 
    value: "", 
    weight: ""
  });
  const [selectedPortfolio, setSelectedPortfolio] = useState<PortfolioData | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [announcements, setAnnouncements] = useState<string[]>([
    "System Update: Enhanced FHE encryption protocols deployed",
    "New Feature: Portfolio rebalancing analytics now available",
    "Maintenance: System maintenance scheduled for next Tuesday"
  ]);
  const [chartData, setChartData] = useState<ChartData>({
    labels: [],
    datasets: [{
      label: "Portfolio Values",
      data: [],
      backgroundColor: "#0af"
    }]
  });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevm = async () => {
      if (isConnected && !isInitialized) {
        try {
          await initialize();
        } catch (error) {
          console.error("FHEVM init error:", error);
        }
      }
    };
    initFhevm();
  }, [isConnected, isInitialized, initialize]);

  useEffect(() => {
    loadPortfolios();
  }, [isConnected]);

  const loadPortfolios = async () => {
    setLoading(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setPortfolios([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const portfoliosList: PortfolioData[] = [];
      
      for (const businessId of businessIds) {
        try {
          const data = await contract.getBusinessData(businessId);
          portfoliosList.push({
            id: businessId,
            name: data.name,
            encryptedValue: 0,
            publicValue1: Number(data.publicValue1),
            publicValue2: Number(data.publicValue2),
            description: data.description,
            creator: data.creator,
            timestamp: Number(data.timestamp),
            isVerified: data.isVerified,
            decryptedValue: Number(data.decryptedValue) || 0
          });
        } catch (e) {
          console.error("Error loading portfolio:", e);
        }
      }
      
      setPortfolios(portfoliosList);
      updateChartData(portfoliosList);
      
      if (portfoliosList.length > 0) {
        addHistory("Loaded portfolio data from blockchain");
      }
    } catch (error) {
      console.error("Failed to load portfolios:", error);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load portfolio data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally {
      setLoading(false);
    }
  };

  const updateChartData = (data: PortfolioData[]) => {
    const labels = data.map(p => p.name.substring(0, 10) + (p.name.length > 10 ? "..." : ""));
    const values = data.map(p => p.publicValue1);
    
    setChartData({
      labels,
      datasets: [{
        label: "Portfolio Weights",
        data: values,
        backgroundColor: "#0af"
      }]
    });
  };

  const addHistory = (action: string) => {
    const timestamp = new Date().toLocaleTimeString();
    setHistory(prev => [`${timestamp}: ${action}`, ...prev.slice(0, 9)]);
  };

  const handleCreatePortfolio = async () => {
    if (!isConnected || !address) {
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM not initialized" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingPortfolio(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating encrypted portfolio..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      
      const value = parseInt(newPortfolioData.value) || 0;
      const businessId = `portfolio-${Date.now()}`;
      
      const encryptedResult = await encrypt(await contract.getAddress(), address, value);
      
      const tx = await contract.createBusinessData(
        businessId,
        newPortfolioData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newPortfolioData.weight) || 0,
        0,
        "Encrypted portfolio allocation"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Portfolio created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      addHistory(`Created portfolio: ${newPortfolioData.name}`);
      await loadPortfolios();
      setShowCreateModal(false);
      setNewPortfolioData({ name: "", value: "", weight: "" });
    } catch (error: any) {
      const message = error.message?.includes("rejected") 
        ? "Transaction rejected" 
        : "Creation failed";
      setTransactionStatus({ visible: true, status: "error", message });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally {
      setCreatingPortfolio(false);
    }
  };

  const handleDecryptPortfolio = async (portfolio: PortfolioData) => {
    if (!isConnected || !address) {
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM not initialized" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (portfolio.isVerified) {
      setTransactionStatus({ visible: true, status: "success", message: "Already verified on-chain" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      return;
    }
    
    try {
      setTransactionStatus({ visible: true, status: "pending", message: "Decrypting with FHE..." });
      
      const contractRead = await getContractReadOnly();
      const contractWrite = await getContractWithSigner();
      if (!contractRead || !contractWrite) throw new Error("No contract");
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(portfolio.id);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        await contractRead.getAddress(),
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(portfolio.id, abiEncodedClearValues, decryptionProof)
      );
      
      await loadPortfolios();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted and verified!" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      
      addHistory(`Decrypted portfolio: ${portfolio.name}`);
      
    } catch (error: any) {
      if (error.message?.includes("already verified")) {
        setTransactionStatus({ visible: true, status: "success", message: "Already verified" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
        await loadPortfolios();
        return;
      }
      
      setTransactionStatus({ visible: true, status: "error", message: "Decryption failed" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const handleCheckAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ visible: true, status: "success", message: "FHE system available" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
        addHistory("Checked FHE system availability");
      }
    } catch (error) {
      console.error("Check available error:", error);
    }
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Initializing CipherBalance...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>CipherBalance</h1>
          <p className="tagline">FHE Portfolio Rebalancer</p>
        </div>
        
        <div className="header-controls">
          <button 
            onClick={handleCheckAvailable}
            className="action-btn"
          >
            Check FHE Status
          </button>
          
          <button 
            onClick={() => setShowCreateModal(true)}
            className="primary-btn"
            disabled={!isConnected || !isInitialized}
          >
            + New Portfolio
          </button>
          
          <div className="wallet-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-layout">
        <div className="panel left-panel">
          <div className="panel-header">
            <h2>Portfolio Dashboard</h2>
            <button onClick={loadPortfolios} className="refresh-btn">Refresh</button>
          </div>
          
          <div className="chart-container">
            <div className="chart-header">
              <h3>Asset Distribution</h3>
              <span className="chart-badge">{portfolios.length} portfolios</span>
            </div>
            <div className="chart">
              {chartData.labels.length > 0 ? (
                <div className="chart-bars">
                  {chartData.datasets[0].data.map((value, index) => (
                    <div key={index} className="chart-bar-container">
                      <div className="chart-bar-label">{chartData.labels[index]}</div>
                      <div className="chart-bar-wrapper">
                        <div 
                          className="chart-bar" 
                          style={{ height: `${Math.min(value * 10, 100)}%` }}
                        >
                          <span className="chart-value">{value}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="empty-chart">No portfolio data</div>
              )}
            </div>
          </div>
          
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-icon">🔐</div>
              <div className="stat-content">
                <div className="stat-value">{portfolios.filter(p => p.isVerified).length}</div>
                <div className="stat-label">Verified Portfolios</div>
              </div>
            </div>
            
            <div className="stat-card">
              <div className="stat-icon">⚖️</div>
              <div className="stat-content">
                <div className="stat-value">{portfolios.length}</div>
                <div className="stat-label">Total Portfolios</div>
              </div>
            </div>
            
            <div className="stat-card">
              <div className="stat-icon">🔄</div>
              <div className="stat-content">
                <div className="stat-value">
                  {portfolios.reduce((sum, p) => sum + p.publicValue1, 0)}
                </div>
                <div className="stat-label">Total Weight</div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="panel center-panel">
          <div className="panel-header">
            <h2>Portfolio List</h2>
            <div className="panel-actions">
              <span className="info-badge">
                {isConnected ? "🔓 Wallet Connected" : "🔐 Connect Wallet"}
              </span>
            </div>
          </div>
          
          <div className="portfolio-list">
            {portfolios.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">📊</div>
                <h3>No Portfolios</h3>
                <p>Create your first encrypted portfolio to begin</p>
                <button 
                  onClick={() => setShowCreateModal(true)}
                  className="primary-btn"
                  disabled={!isConnected || !isInitialized}
                >
                  Create Portfolio
                </button>
              </div>
            ) : (
              portfolios.map((portfolio) => (
                <div 
                  key={portfolio.id} 
                  className={`portfolio-item ${portfolio.isVerified ? 'verified' : ''}`}
                  onClick={() => setSelectedPortfolio(portfolio)}
                >
                  <div className="portfolio-header">
                    <h3>{portfolio.name}</h3>
                    <div className="portfolio-status">
                      {portfolio.isVerified ? (
                        <span className="status-badge verified">✅ Verified</span>
                      ) : (
                        <span className="status-badge encrypted">🔐 Encrypted</span>
                      )}
                    </div>
                  </div>
                  
                  <div className="portfolio-details">
                    <div className="detail-row">
                      <span>Weight:</span>
                      <strong>{portfolio.publicValue1}%</strong>
                    </div>
                    <div className="detail-row">
                      <span>Creator:</span>
                      <code>{portfolio.creator.substring(0, 6)}...{portfolio.creator.substring(38)}</code>
                    </div>
                    <div className="detail-row">
                      <span>Created:</span>
                      <span>{new Date(portfolio.timestamp * 1000).toLocaleDateString()}</span>
                    </div>
                  </div>
                  
                  <div className="portfolio-actions">
                    <button 
                      className={`action-btn ${portfolio.isVerified ? 'secondary' : 'primary'}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDecryptPortfolio(portfolio);
                      }}
                      disabled={!isConnected || !isInitialized || portfolio.isVerified}
                    >
                      {portfolio.isVerified ? 'Verified' : 'Decrypt & Verify'}
                    </button>
                    <button 
                      className="action-btn outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedPortfolio(portfolio);
                      }}
                    >
                      Details
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
        
        <div className="panel right-panel">
          <div className="sub-panel">
            <div className="panel-header">
              <h3>Operation History</h3>
            </div>
            <div className="history-list">
              {history.length === 0 ? (
                <div className="empty-history">No history yet</div>
              ) : (
                history.map((entry, index) => (
                  <div key={index} className="history-item">
                    <div className="history-time">{entry.split(": ")[0]}</div>
                    <div className="history-action">{entry.split(": ").slice(1).join(": ")}</div>
                  </div>
                ))
              )}
            </div>
          </div>
          
          <div className="sub-panel announcements">
            <div className="panel-header">
              <h3>Announcements</h3>
              <span className="badge">{announcements.length}</span>
            </div>
            <div className="announcement-list">
              {announcements.map((announcement, index) => (
                <div key={index} className="announcement-item">
                  <div className="announcement-icon">📢</div>
                  <div className="announcement-text">{announcement}</div>
                </div>
              ))}
            </div>
          </div>
          
          <div className="sub-panel fhe-info">
            <div className="panel-header">
              <h3>FHE Process</h3>
            </div>
            <div className="process-steps">
              <div className="process-step">
                <div className="step-number">1</div>
                <div className="step-content">
                  <strong>Encrypt Integer</strong>
                  <p>Portfolio values encrypted with FHE</p>
                </div>
              </div>
              <div className="process-step">
                <div className="step-number">2</div>
                <div className="step-content">
                  <strong>On-chain Storage</strong>
                  <p>Encrypted data stored on blockchain</p>
                </div>
              </div>
              <div className="process-step">
                <div className="step-number">3</div>
                <div className="step-content">
                  <strong>Decrypt & Verify</strong>
                  <p>Client-side decryption with proof</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="modal">
            <div className="modal-header">
              <h2>Create Encrypted Portfolio</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-btn">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="form-group">
                <label>Portfolio Name</label>
                <input 
                  type="text" 
                  value={newPortfolioData.name}
                  onChange={(e) => setNewPortfolioData({...newPortfolioData, name: e.target.value})}
                  placeholder="Enter portfolio name"
                  className="form-input"
                />
              </div>
              
              <div className="form-group">
                <label>Encrypted Value (Integer)</label>
                <input 
                  type="number" 
                  value={newPortfolioData.value}
                  onChange={(e) => setNewPortfolioData({...newPortfolioData, value: e.target.value})}
                  placeholder="Enter integer value"
                  className="form-input"
                  min="0"
                  step="1"
                />
                <div className="input-note">Will be FHE encrypted</div>
              </div>
              
              <div className="form-group">
                <label>Allocation Weight (1-100)</label>
                <input 
                  type="number" 
                  value={newPortfolioData.weight}
                  onChange={(e) => setNewPortfolioData({...newPortfolioData, weight: e.target.value})}
                  placeholder="Enter weight percentage"
                  className="form-input"
                  min="1"
                  max="100"
                />
                <div className="input-note">Public data (not encrypted)</div>
              </div>
              
              {!isConnected && (
                <div className="warning-box">
                  🔐 Connect wallet to enable FHE encryption
                </div>
              )}
              
              {isConnected && !isInitialized && (
                <div className="warning-box">
                  ⏳ Initializing FHE system...
                </div>
              )}
            </div>
            
            <div className="modal-footer">
              <button 
                onClick={() => setShowCreateModal(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button 
                onClick={handleCreatePortfolio}
                disabled={!isConnected || !isInitialized || creatingPortfolio || isEncrypting || !newPortfolioData.name || !newPortfolioData.value || !newPortfolioData.weight}
                className="btn-primary"
              >
                {creatingPortfolio || isEncrypting ? "Encrypting..." : "Create Portfolio"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedPortfolio && (
        <div className="modal-overlay">
          <div className="modal detail-modal">
            <div className="modal-header">
              <h2>Portfolio Details</h2>
              <button onClick={() => setSelectedPortfolio(null)} className="close-btn">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="detail-section">
                <h3>{selectedPortfolio.name}</h3>
                <div className="detail-grid">
                  <div className="detail-item">
                    <span>Status</span>
                    <strong className={selectedPortfolio.isVerified ? "verified" : "encrypted"}>
                      {selectedPortfolio.isVerified ? "✅ Verified" : "🔐 Encrypted"}
                    </strong>
                  </div>
                  <div className="detail-item">
                    <span>Weight</span>
                    <strong>{selectedPortfolio.publicValue1}%</strong>
                  </div>
                  <div className="detail-item">
                    <span>Created</span>
                    <strong>{new Date(selectedPortfolio.timestamp * 1000).toLocaleString()}</strong>
                  </div>
                  <div className="detail-item">
                    <span>Creator</span>
                    <code>{selectedPortfolio.creator}</code>
                  </div>
                </div>
              </div>
              
              <div className="detail-section">
                <h3>Encrypted Data</h3>
                <div className="encrypted-data">
                  <div className="data-item">
                    <span>FHE Encrypted Value:</span>
                    <div className="encrypted-value">
                      {selectedPortfolio.isVerified ? (
                        <span className="decrypted">
                          {selectedPortfolio.decryptedValue} (Decrypted)
                        </span>
                      ) : (
                        <span className="encrypted">🔐 ENCRYPTED</span>
                      )}
                    </div>
                  </div>
                  <div className="data-item">
                    <span>Public Value:</span>
                    <strong>{selectedPortfolio.publicValue1}</strong>
                  </div>
                </div>
                
                {!selectedPortfolio.isVerified && isConnected && (
                  <div className="decrypt-section">
                    <button 
                      onClick={() => handleDecryptPortfolio(selectedPortfolio)}
                      disabled={!isInitialized || isDecrypting}
                      className="decrypt-btn"
                    >
                      {isDecrypting ? "Decrypting..." : "🔓 Decrypt & Verify"}
                    </button>
                    <p className="hint">Performs FHE decryption and on-chain verification</p>
                  </div>
                )}
              </div>
              
              <div className="detail-section">
                <h3>Description</h3>
                <p>{selectedPortfolio.description}</p>
              </div>
            </div>
            
            <div className="modal-footer">
              <button 
                onClick={() => setSelectedPortfolio(null)}
                className="btn-secondary"
              >
                Close
              </button>
              {!selectedPortfolio.isVerified && isConnected && (
                <button 
                  onClick={() => handleDecryptPortfolio(selectedPortfolio)}
                  disabled={!isInitialized || isDecrypting}
                  className="btn-primary"
                >
                  Verify on-chain
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="toast" data-status={transactionStatus.status}>
          <div className="toast-content">
            <div className="toast-icon">
              {transactionStatus.status === "pending" && "⏳"}
              {transactionStatus.status === "success" && "✅"}
              {transactionStatus.status === "error" && "❌"}
            </div>
            <div className="toast-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;