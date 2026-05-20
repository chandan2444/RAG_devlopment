import React, { useState } from 'react';
import { X, Key, Database, RefreshCw, Eye, EyeOff } from 'lucide-react';

interface ConfigState {
  nvidiaKey: string;
  pineconeKey: string;
  pineconeIndexName: string;
}

interface ConfigPanelProps {
  isOpen: boolean;
  onClose: () => void;
  config: ConfigState;
  onSave: (cfg: ConfigState) => void;
  apiConnected: boolean;
  setApiConnected: (status: boolean) => void;
  addToast: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export const ConfigPanel: React.FC<ConfigPanelProps> = ({
  isOpen,
  onClose,
  config,
  onSave,
  apiConnected,
  setApiConnected,
  addToast
}) => {
  const [nvidiaKey, setNvidiaKey] = useState(config.nvidiaKey);
  const [pineconeKey, setPineconeKey] = useState(config.pineconeKey);
  const [indexName, setIndexName] = useState(config.pineconeIndexName);
  
  const [showNvidia, setShowNvidia] = useState(false);
  const [showPinecone, setShowPinecone] = useState(false);
  
  const [isValidating, setIsValidating] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const handleValidateAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    // Allow empty keys only if backend already has ENV credentials active
    if (!apiConnected && (!nvidiaKey.trim() || !pineconeKey.trim())) {
      addToast('Please enter both NVIDIA and Pinecone API keys.', 'error');
      return;
    }

    setIsValidating(true);
    addToast('Verifying connection credentials...', 'info');

    try {
      const response = await fetch('http://localhost:8000/api/validate-keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          nvidia_key: nvidiaKey.trim(),
          pinecone_key: pineconeKey.trim(),
          index_name: indexName.trim() || 'nexus-rag',
        }),
      });

      const data = await response.json();

      if (response.ok) {
        setApiConnected(true);
        onSave({
          nvidiaKey: nvidiaKey.trim(),
          pineconeKey: pineconeKey.trim(),
          pineconeIndexName: indexName.trim() || 'nexus-rag'
        });
        addToast('Connection established! Keys successfully verified.', 'success');
      } else {
        setApiConnected(false);
        addToast(data.detail || 'Validation failed. Check your API keys.', 'error');
      }
    } catch (err: any) {
      setApiConnected(false);
      addToast('Failed to connect to the backend server. Make sure it is running on port 8000.', 'error');
    } finally {
      setIsValidating(false);
    }
  };

  const handleResetDB = async () => {
    if (!window.confirm('Are you sure you want to clear your vector database index? This will permanently delete all indexed chunks.')) {
      return;
    }

    setIsResetting(true);
    addToast('Clearing vector database...', 'info');

    try {
      const response = await fetch('http://localhost:8000/api/reset', {
        method: 'POST',
        headers: {
          'nvidia-key': nvidiaKey.trim(),
          'pinecone-key': pineconeKey.trim(),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          index_name: indexName.trim() || 'nexus-rag'
        })
      });

      const data = await response.json();

      if (response.ok) {
        addToast('Vector index successfully cleared! You can now upload new documents.', 'success');
      } else {
        addToast(data.detail || 'Failed to clear index.', 'error');
      }
    } catch (err) {
      addToast('Could not clear index. Check backend connection.', 'error');
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <>
      <div 
        className={`config-drawer-overlay ${isOpen ? 'open' : ''}`} 
        onClick={onClose} 
      />
      <div className={`config-drawer ${isOpen ? 'open' : ''}`}>
        <div className="drawer-header">
          <h2 className="drawer-title">API Credentials</h2>
          <button className="btn-close" onClick={onClose}>
            <X size={24} />
          </button>
        </div>

        <form onSubmit={handleValidateAndSave} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {/* Banner shown when backend .env has credentials */}
          {apiConnected && !nvidiaKey && !pineconeKey && (
            <div style={{
              background: 'rgba(99, 102, 241, 0.12)',
              border: '1px solid rgba(99, 102, 241, 0.35)',
              borderRadius: '10px',
              padding: '12px 14px',
              fontSize: '12.5px',
              color: 'var(--text-muted)',
              lineHeight: 1.6
            }}>
              ✅ <strong style={{ color: 'var(--primary)' }}>Backend credentials active.</strong> Keys are loaded from
              the server <code>.env</code> file. You can override them here, or leave blank to use the server defaults.
            </div>
          )}
          <div className="form-group">
            <label className="form-label">
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Key size={14} color="#6366f1" /> NVIDIA API KEY
              </span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type={showNvidia ? 'text' : 'password'}
                className="form-input"
                style={{ width: '100%', paddingRight: '40px' }}
                placeholder={apiConnected && !nvidiaKey ? '(using backend .env key)' : 'nvapi-xxxxxxxxxxxxxxxx'}
                value={nvidiaKey}
                onChange={(e) => setNvidiaKey(e.target.value)}
              />
              <button
                type="button"
                className="btn-close"
                style={{ position: 'absolute', right: '12px', top: '12px' }}
                onClick={() => setShowNvidia(!showNvidia)}
              >
                {showNvidia ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <span className="form-input-help">
              NVIDIA Developer API key. 100% Free with Llama-3.1 hosted inference.
            </span>
          </div>

          <div className="form-group">
            <label className="form-label">
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Key size={14} color="#14b8a6" /> Pinecone API KEY
              </span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type={showPinecone ? 'text' : 'password'}
                className="form-input"
                style={{ width: '100%', paddingRight: '40px' }}
                placeholder={apiConnected && !pineconeKey ? '(using backend .env key)' : 'pcsk_xxxxxxxx...'}
                value={pineconeKey}
                onChange={(e) => setPineconeKey(e.target.value)}
              />
              <button
                type="button"
                className="btn-close"
                style={{ position: 'absolute', right: '12px', top: '12px' }}
                onClick={() => setShowPinecone(!showPinecone)}
              >
                {showPinecone ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <span className="form-input-help">
              Pinecone API Key. Obtained free under your Pinecone Dashboard.
            </span>
          </div>

          <div className="form-group">
            <label className="form-label">
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Database size={14} /> PINECONE INDEX NAME
              </span>
            </label>
            <input
              type="text"
              className="form-input"
              placeholder="nexus-rag"
              value={indexName}
              onChange={(e) => setIndexName(e.target.value)}
            />
            <span className="form-input-help">
              Index identifier (defaults to "nexus-rag"). Automatically created if it doesn't exist.
            </span>
          </div>

          <button
            type="submit"
            className="btn-primary"
            style={{ width: '100%', justifyContent: 'center', padding: '12px', marginTop: '10px' }}
            disabled={isValidating}
          >
            {isValidating ? (
              <>
                <RefreshCw size={16} className="spinner" />
                <span>Verifying Connection...</span>
              </>
            ) : (
              <span>Save & Connect Platform</span>
            )}
          </button>
        </form>

        <div style={{ borderTop: '1px solid var(--border-color)', marginTop: '20px', paddingTop: '20px' }}>
          <h3 className="form-label" style={{ marginBottom: '12px', color: 'var(--error)' }}>Danger Zone</h3>
          <p className="form-input-help" style={{ marginBottom: '14px' }}>
            To clear existing search data or start a completely fresh document session, wipe the remote vector database.
          </p>
          <button
            onClick={handleResetDB}
            className="btn-glass"
            style={{ width: '100%', justifyContent: 'center', borderColor: 'rgba(239, 68, 68, 0.3)', color: '#ef4444' }}
            disabled={isResetting || !apiConnected}
          >
            {isResetting ? (
              <>
                <RefreshCw size={16} className="spinner" color="#ef4444" />
                <span>Clearing Vectors...</span>
              </>
            ) : (
              <span>Reset Vector Space</span>
            )}
          </button>
        </div>
      </div>
    </>
  );
};
