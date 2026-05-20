import React from 'react';
import { Settings, Layers } from 'lucide-react';

interface HeaderProps {
  apiConnected: boolean;
  onOpenSettings: () => void;
}

export const Header: React.FC<HeaderProps> = ({ apiConnected, onOpenSettings }) => {
  return (
    <header className="header-wrapper">
      <div className="brand-section">
        <div className="brand-icon">
          <Layers size={22} strokeWidth={2.5} />
        </div>
        <div>
          <span className="brand-title">NexusRAG</span>
          <span style={{ marginLeft: '10px' }} className="brand-tag">NVIDIA NIM</span>
        </div>
      </div>
      
      <div className="header-actions">
        <div className="api-badge" onClick={onOpenSettings} title="Click to configure API credentials">
          <span className={`status-dot ${apiConnected ? 'active' : 'inactive'}`} />
          <span>{apiConnected ? 'Connected to NIM' : 'Keys Required'}</span>
        </div>
        
        <button 
          className="btn-glass" 
          onClick={onOpenSettings}
          style={{ padding: '8px 14px' }}
        >
          <Settings size={16} />
          <span>Config</span>
        </button>
      </div>
    </header>
  );
};
