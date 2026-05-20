import React, { useState, useEffect } from 'react';
import { Header } from './components/Header';
import { ConfigPanel } from './components/ConfigPanel';
import { DocumentUploader } from './components/DocumentUploader';
import { ChatContainer } from './components/ChatContainer';

interface SourceChunk {
  text: string;
  filename: string;
  chunk_index: number;
  score: number;
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  sources?: SourceChunk[];
}

interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
}

export const App: React.FC = () => {
  // Load configuration from localStorage on mount
  // Strip stale placeholder strings saved by older sessions
  const [config, setConfig] = useState(() => {
    const raw_nvidia = localStorage.getItem('nexus_nvidia_key') || '';
    const raw_pinecone = localStorage.getItem('nexus_pinecone_key') || '';
    const savedIndex = localStorage.getItem('nexus_pinecone_index') || 'nexus-rag';
    // Placeholders from old sessions must not be sent as real keys
    const savedNvidia = raw_nvidia.startsWith('ENV_CONFIGURED') ? '' : raw_nvidia;
    const savedPinecone = raw_pinecone.startsWith('ENV_CONFIGURED') ? '' : raw_pinecone;
    if (savedNvidia !== raw_nvidia) localStorage.removeItem('nexus_nvidia_key');
    if (savedPinecone !== raw_pinecone) localStorage.removeItem('nexus_pinecone_key');
    return {
      nvidiaKey: savedNvidia,
      pineconeKey: savedPinecone,
      pineconeIndexName: savedIndex
    };
  });

  const [apiConnected, setApiConnected] = useState(false);
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [documentCount, setDocumentCount] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);

  // Automatically check credentials from local storage or probe backend
  useEffect(() => {
    const fetchCredentialsStatus = async () => {
      // 1. If keys are already saved in localStorage, immediately connect
      if (config.nvidiaKey && config.pineconeKey) {
        setApiConnected(true);
        const count = parseInt(localStorage.getItem('nexus_doc_count') || '0', 10);
        setDocumentCount(count);
        return;
      }

      // 2. Otherwise probe the backend environment status
      try {
        const response = await fetch('http://localhost:8000/api/credentials-status');
        if (response.ok) {
          const data = await response.json();
          if (data.has_nvidia && data.has_pinecone) {
            // Keys live in backend .env — keep them empty here so get_credentials()
            // falls back to .env on every API call. Never store them in the browser.
            setApiConnected(true);
            const indexName = data.index_name || 'nexus-rag';
            setConfig(prev => ({ ...prev, pineconeIndexName: indexName }));
            localStorage.setItem('nexus_pinecone_index', indexName);
            // Use real vector count from Pinecone, not stale localStorage
            if (data.vector_count > 0) {
              setDocumentCount(data.vector_count);
            } else {
              const count = parseInt(localStorage.getItem('nexus_doc_count') || '0', 10);
              setDocumentCount(count);
            }
            addToast('Backend credentials detected! Systems fully activated.', 'success');
          }
        }
      } catch (err) {
        // Backend might not be running yet, fallback silently
      }
    };

    fetchCredentialsStatus();
  }, []);

  const addToast = (message: string, type: 'success' | 'error' | 'info') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts(prev => [...prev, { id, message, type }]);
    
    // Auto remove after 4 seconds
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  };

  const handleSaveConfig = (newConfig: typeof config) => {
    setConfig(newConfig);
    localStorage.setItem('nexus_nvidia_key', newConfig.nvidiaKey);
    localStorage.setItem('nexus_pinecone_key', newConfig.pineconeKey);
    localStorage.setItem('nexus_pinecone_index', newConfig.pineconeIndexName);
  };

  const handleUploadSuccess = () => {
    // Refresh from the backend so the count is always accurate
    fetch('http://localhost:8000/api/credentials-status')
      .then(r => r.json())
      .then(data => {
        if (data.vector_count > 0) {
          setDocumentCount(data.vector_count);
          localStorage.setItem('nexus_doc_count', String(data.vector_count));
        } else {
          setDocumentCount(prev => {
            const next = prev + 1;
            localStorage.setItem('nexus_doc_count', next.toString());
            return next;
          });
        }
      })
      .catch(() => {
        setDocumentCount(prev => {
          const next = prev + 1;
          localStorage.setItem('nexus_doc_count', next.toString());
          return next;
        });
      });
  };

  const handleSendMessage = async (text: string) => {
    const userMessage: Message = {
      id: `${Date.now()}-user`,
      role: 'user',
      text
    };

    setMessages(prev => [...prev, userMessage]);
    setIsLoading(true);

    try {
      const response = await fetch('http://localhost:8000/api/query', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          query: text,
          nvidia_key: config.nvidiaKey,
          pinecone_key: config.pineconeKey,
          index_name: config.pineconeIndexName
        }),
      });

      const data = await response.json();

      if (response.ok) {
        const assistantMessage: Message = {
          id: `${Date.now()}-assistant`,
          role: 'assistant',
          text: data.answer,
          sources: data.sources
        };
        setMessages(prev => [...prev, assistantMessage]);
      } else {
        addToast(data.detail || 'Failed to generate chat response.', 'error');
        const errorMessage: Message = {
          id: `${Date.now()}-assistant-error`,
          role: 'assistant',
          text: `⚠️ **Server Retrieval Error**: ${data.detail || 'Could not fetch response. Please check your credentials.'}`
        };
        setMessages(prev => [...prev, errorMessage]);
      }
    } catch (err) {
      addToast('Backend server connection refused. Check that FastAPI is running.', 'error');
      const errorMessage: Message = {
        id: `${Date.now()}-assistant-error`,
        role: 'assistant',
        text: `⚠️ **Network Connection Failed**: I could not reach the FastAPI backend server. Please verify it is running locally on port 8000.`
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div style={{ position: 'relative', minHeight: '100vh' }}>
      {/* Background neon visual mesh */}
      <div className="app-bg-wrapper">
        <div className="app-bg-glow-1" />
        <div className="app-bg-glow-2" />
      </div>

      <div className="layout-container">
        <Header 
          apiConnected={apiConnected} 
          onOpenSettings={() => setIsConfigOpen(true)} 
        />

        <main className="app-grid">
          <section className="sidebar-panel">
            <DocumentUploader 
              nvidiaKey={config.nvidiaKey}
              pineconeKey={config.pineconeKey}
              pineconeIndexName={config.pineconeIndexName}
              apiConnected={apiConnected}
              addToast={addToast}
              onUploadSuccess={handleUploadSuccess}
            />
            
            <div className="glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
              <h4 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: '15px' }}>
                System Telemetry
              </h4>
              <div style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>NVIDIA LLM:</span>
                  <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>Llama-3.1-70b</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Embeddings:</span>
                  <span style={{ color: 'var(--text-main)', fontWeight: 600 }}>nv-embedqa-e5-v5</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Pinecone Status:</span>
                  <span style={{ color: apiConnected ? 'var(--success)' : 'var(--error)', fontWeight: 600 }}>
                    {apiConnected ? 'Active' : 'Unconfigured'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Indexed Docs:</span>
                  <span style={{ color: 'var(--secondary)', fontWeight: 600 }}>{documentCount} files</span>
                </div>
              </div>
            </div>
          </section>

          <section>
            <ChatContainer 
              messages={messages}
              onSendMessage={handleSendMessage}
              isLoading={isLoading}
              apiConnected={apiConnected}
              documentCount={documentCount}
              addToast={addToast}
            />
          </section>
        </main>
      </div>

      {/* API Drawer panel */}
      <ConfigPanel 
        isOpen={isConfigOpen}
        onClose={() => setIsConfigOpen(false)}
        config={config}
        onSave={handleSaveConfig}
        apiConnected={apiConnected}
        setApiConnected={setApiConnected}
        addToast={addToast}
      />

      {/* Floating toasts Alerts */}
      <div className="toast-container">
        {toasts.map(toast => (
          <div key={toast.id} className={`toast ${toast.type}`}>
            <span>{toast.message}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default App;
