import React, { useState, useRef, useEffect } from 'react';
import { Send, Sparkles, MessageSquare, ChevronDown, ChevronUp, FileText, Database } from 'lucide-react';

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

interface ChatContainerProps {
  messages: Message[];
  onSendMessage: (text: string) => void;
  isLoading: boolean;
  apiConnected: boolean;
  documentCount: number;
  addToast: (msg: string, type: 'success' | 'error' | 'info') => void;
}

export const ChatContainer: React.FC<ChatContainerProps> = ({
  messages,
  onSendMessage,
  isLoading,
  apiConnected,
  documentCount,
  addToast
}) => {
  const [inputValue, setInputValue] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  
  // Track which message's sources drawer is open
  const [openSourcesIdx, setOpenSourcesIdx] = useState<Record<string, boolean>>({});

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiConnected) {
      addToast('Please input and connect your API Keys first.', 'error');
      return;
    }
    if (!inputValue.trim() || isLoading) return;
    
    onSendMessage(inputValue.trim());
    setInputValue('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const toggleSources = (msgId: string) => {
    setOpenSourcesIdx(prev => ({
      ...prev,
      [msgId]: !prev[msgId]
    }));
  };

  const handleSuggestionClick = (text: string) => {
    if (!apiConnected) {
      addToast('Please input and connect your API Keys first.', 'error');
      return;
    }
    setInputValue(text);
  };

  // Custom rendering engine for Markdown structures inside bubbles
  const renderInlineMarkdown = (text: string) => {
    // Render bold (**text**) and inline code (`code`)
    const boldParts = text.split(/(\*\*.*?\*\*)/g);
    return boldParts.map((bPart, idx) => {
      if (bPart.startsWith('**') && bPart.endsWith('**')) {
        return <strong key={idx}>{bPart.slice(2, -2)}</strong>;
      }
      
      const codeParts = bPart.split(/(`.*?`)/g);
      return codeParts.map((cPart, cIdx) => {
        if (cPart.startsWith('`') && cPart.endsWith('`')) {
          return <code key={cIdx}>{cPart.slice(1, -1)}</code>;
        }
        return cPart;
      });
    });
  };

  const renderMarkdown = (text: string) => {
    if (!text) return null;
    
    // Split by code blocks
    const parts = text.split(/(```[\s\S]*?```)/g);
    return parts.map((part, index) => {
      if (part.startsWith('```') && part.endsWith('```')) {
        const match = part.match(/```(\w*)\n([\s\S]*?)```/);
        const codeText = match ? match[2] : part.slice(3, -3);
        return (
          <pre key={index}>
            <code>{codeText.trim()}</code>
          </pre>
        );
      }
      
      const lines = part.split('\n');
      return lines.map((line, lIdx) => {
        const trimmed = line.trim();
        // Bullet lists
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <ul key={`${index}-${lIdx}`} style={{ margin: '4px 0 4px 16px' }}>
              <li>{renderInlineMarkdown(trimmed.substring(2))}</li>
            </ul>
          );
        }
        // Number lists
        if (/^\d+\.\s/.test(trimmed)) {
          const content = trimmed.replace(/^\d+\.\s/, '');
          return (
            <ol key={`${index}-${lIdx}`} style={{ margin: '4px 0 4px 16px' }}>
              <li>{renderInlineMarkdown(content)}</li>
            </ol>
          );
        }
        // standard line
        return line ? (
          <p key={`${index}-${lIdx}`} style={{ marginBottom: '6px' }}>
            {renderInlineMarkdown(line)}
          </p>
        ) : (
          <div key={`${index}-${lIdx}`} style={{ height: '8px' }} />
        );
      });
    });
  };

  const sampleSuggestions = [
    "Provide a detailed summary of the uploaded documents.",
    "What are the core action items mentioned in these files?",
    "Highlight any critical metrics, costs, or numbers.",
    "Are there any safety warnings or liabilities outlined?"
  ];

  return (
    <div className="chat-panel">
      <div className="chat-header">
        <div className="chat-header-info">
          <MessageSquare size={20} color="var(--primary)" />
          <div>
            <h4 className="chat-header-title">NexusRAG Chat Console</h4>
            <span className="chat-header-subtitle">
              {documentCount > 0 
                ? `Querying ${documentCount} indexed document${documentCount > 1 ? 's' : ''}` 
                : 'Waiting for document uploads...'}
            </span>
          </div>
        </div>
      </div>

      <div className="messages-container">
        {messages.length === 0 ? (
          <div className="empty-chat">
            <div className="empty-chat-icon">
              <Sparkles size={28} />
            </div>
            <h3 className="empty-chat-title">Intelligent Context Engine</h3>
            <p className="empty-chat-text">
              {apiConnected 
                ? documentCount > 0 
                  ? "Upload completed! Input a query below or select a suggested topic to explore your knowledge base." 
                  : "Vector database index is currently empty. Drop your documents in the left panel to begin retrieval!"
                : "Configure your NVIDIA and Pinecone API credentials in the top-right slider to start querying."
              }
            </p>
            {apiConnected && documentCount > 0 && (
              <div className="empty-chat-suggestions">
                {sampleSuggestions.map((sug, i) => (
                  <button 
                    key={i} 
                    className="suggestion-chip"
                    onClick={() => handleSuggestionClick(sug)}
                  >
                    {sug}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`message-bubble-wrapper ${msg.role}`}>
              <div className={`avatar ${msg.role}`}>
                {msg.role === 'user' ? 'U' : <Sparkles size={16} />}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div className="message-bubble">
                  {renderMarkdown(msg.text)}
                  
                  {/* Retrieved context display drawer */}
                  {msg.role === 'assistant' && msg.sources && msg.sources.length > 0 && (
                    <div className="sources-toggle-container">
                      <button 
                        className="sources-toggle-btn" 
                        onClick={() => toggleSources(msg.id)}
                      >
                        <Database size={12} />
                        <span>Semantic Retrieval Sources ({msg.sources.length})</span>
                        {openSourcesIdx[msg.id] ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                      </button>
                      
                      {openSourcesIdx[msg.id] && (
                        <div className="sources-list">
                          {msg.sources.map((src, sIdx) => (
                            <div key={sIdx} className="source-item-card">
                              <div className="source-item-header">
                                <span className="source-item-file" title={src.filename}>
                                  <FileText size={10} style={{ display: 'inline', marginRight: '4px' }} />
                                  {src.filename} (Chunk {src.chunk_index})
                                </span>
                                <span className="source-item-score">
                                  Match: {Math.round(src.score * 100)}%
                                </span>
                              </div>
                              <p className="source-item-text">
                                "{src.text.length > 200 ? src.text.slice(0, 200) + '...' : src.text}"
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))
        )}

        {isLoading && (
          <div className="message-bubble-wrapper assistant">
            <div className="avatar assistant">
              <Sparkles size={16} />
            </div>
            <div className="message-bubble" style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '16px' }}>
              <div className="status-dot active" style={{ animation: 'pulse 1.5s infinite' }} />
              <span style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: 600 }}>
                Synthesizing semantic context and brainstorming answers...
              </span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={handleSubmit} className="chat-input-wrapper">
        <textarea
          className="chat-input-field"
          placeholder={apiConnected 
            ? "Ask a question about your documents... (Shift+Enter for new line)" 
            : "Connect your APIs in the Config Panel first..."
          }
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isLoading || !apiConnected}
        />
        <button 
          type="submit" 
          className="btn-send"
          disabled={!inputValue.trim() || isLoading || !apiConnected}
        >
          <Send size={18} />
        </button>
      </form>
    </div>
  );
};
