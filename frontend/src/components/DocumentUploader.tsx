import React, { useRef, useState } from 'react';
import { UploadCloud, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';

interface FileState {
  id: string;
  name: string;
  size: number;
  status: 'idle' | 'uploading' | 'indexed' | 'failed';
  chunks?: number;
  error?: string;
}

interface DocumentUploaderProps {
  nvidiaKey: string;
  pineconeKey: string;
  pineconeIndexName: string;
  apiConnected: boolean;
  addToast: (msg: string, type: 'success' | 'error' | 'info') => void;
  onUploadSuccess: () => void;
}

export const DocumentUploader: React.FC<DocumentUploaderProps> = ({
  nvidiaKey,
  pineconeKey,
  pineconeIndexName,
  apiConnected,
  addToast,
  onUploadSuccess
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [files, setFiles] = useState<FileState[]>([]);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (apiConnected) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    
    if (!apiConnected) {
      addToast('Please enter and verify your API keys in the config panel first.', 'error');
      return;
    }

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(e.dataTransfer.files);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(e.target.files);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const processFiles = async (selectedFiles: FileList) => {
    const newFiles: FileState[] = [];
    const filesToUpload: File[] = [];

    for (let i = 0; i < selectedFiles.length; i++) {
      const file = selectedFiles[i];
      const fileId = `${file.name}-${Date.now()}`;
      
      newFiles.push({
        id: fileId,
        name: file.name,
        size: file.size,
        status: 'uploading'
      });
      filesToUpload.push(file);
    }

    setFiles(prev => [...newFiles, ...prev]);

    // Upload each file
    for (let i = 0; i < filesToUpload.length; i++) {
      const rawFile = filesToUpload[i];
      const trackerFile = newFiles[i];

      const formData = new FormData();
      formData.append('files', rawFile);
      formData.append('nvidia_key', nvidiaKey);
      formData.append('pinecone_key', pineconeKey);
      formData.append('index_name', pineconeIndexName);

      try {
        const response = await fetch('http://localhost:8000/api/upload', {
          method: 'POST',
          body: formData,
        });

        const data = await response.json();

        if (response.ok) {
          const fileResult = data.processed_files[0];
          if (fileResult.status === 'success') {
            setFiles(prev => prev.map(f => 
              f.id === trackerFile.id 
                ? { ...f, status: 'indexed', chunks: fileResult.chunks_count } 
                : f
            ));
            addToast(`Successfully vectorized and indexed "${rawFile.name}"!`, 'success');
            onUploadSuccess();
          } else {
            setFiles(prev => prev.map(f => 
              f.id === trackerFile.id 
                ? { ...f, status: 'failed', error: fileResult.error } 
                : f
            ));
            addToast(`Error indexing "${rawFile.name}": ${fileResult.error}`, 'error');
          }
        } else {
          setFiles(prev => prev.map(f => 
            f.id === trackerFile.id 
              ? { ...f, status: 'failed', error: data.detail || 'Upload failed' } 
              : f
          ));
          addToast(`Failed uploading "${rawFile.name}": ${data.detail || 'Internal Error'}`, 'error');
        }
      } catch (err: any) {
        setFiles(prev => prev.map(f => 
          f.id === trackerFile.id 
            ? { ...f, status: 'failed', error: 'Network Error' } 
            : f
        ));
        addToast(`Connection error uploading "${rawFile.name}"`, 'error');
      }
    }
  };

  const triggerFileSelect = () => {
    if (!apiConnected) {
      addToast('Please enter and verify your API keys in the config panel first.', 'error');
      return;
    }
    fileInputRef.current?.click();
  };

  return (
    <div className="glass-card uploader-card">
      <h3 className="uploader-title">Document Space</h3>
      
      <div 
        className={`drag-zone ${isDragging ? 'dragging' : ''} ${!apiConnected ? 'disabled' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={triggerFileSelect}
        style={{ opacity: apiConnected ? 1 : 0.55 }}
      >
        <input 
          type="file" 
          ref={fileInputRef} 
          style={{ display: 'none' }} 
          multiple 
          accept=".pdf,.docx,.doc,.txt,.md,.csv"
          onChange={handleFileChange}
          disabled={!apiConnected}
        />
        <div className="drag-icon-container">
          <UploadCloud size={32} />
        </div>
        <div>
          <p className="drag-text-main">
            {apiConnected ? 'Drag & Drop Documents' : 'API Connection Needed'}
          </p>
          <p className="drag-text-sub">
            {apiConnected ? 'PDF, DOCX, TXT, MD up to 20MB' : 'Add credentials to start uploads'}
          </p>
        </div>
      </div>

      {files.length > 0 && (
        <div className="file-list-container">
          {files.map(file => (
            <div key={file.id} className="file-item">
              <div className="file-status-indicator">
                {file.status === 'uploading' && (
                  <RefreshCw size={16} className="spinner" />
                )}
                {file.status === 'indexed' && (
                  <CheckCircle2 size={16} color="var(--success)" />
                )}
                {file.status === 'failed' && (
                  <AlertCircle size={16} color="var(--error)" />
                )}
              </div>
              <div className="file-item-info">
                <div className="file-name" title={file.name}>{file.name}</div>
                <div className="file-meta">
                  <span>{formatFileSize(file.size)}</span>
                  {file.status === 'indexed' && file.chunks && (
                    <span style={{ color: 'var(--secondary)' }}>
                      {file.chunks} vector chunks
                    </span>
                  )}
                  {file.status === 'failed' && (
                    <span style={{ color: 'var(--error)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap', maxWidth: '140px' }} title={file.error}>
                      Error: {file.error || 'Parsing error'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
