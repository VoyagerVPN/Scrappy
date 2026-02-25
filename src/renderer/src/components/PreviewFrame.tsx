import React, { useRef } from 'react';

interface PreviewFrameProps {
  url: string;
  onRefresh: () => void;
  onNewWindow: () => void;
  mode?: 'static' | 'react';
}

export const PreviewFrame: React.FC<PreviewFrameProps> = ({ 
  url, 
  onRefresh,
  onNewWindow,
  mode = 'static'
}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  return (
    <div className="preview-container">
      <div className="preview-toolbar">
        <div className="preview-url-bar">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            value={url}
            readOnly
            className="url-input"
          />
          {mode === 'react' && (
            <span className="preview-mode-badge react">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="2" />
                <ellipse cx="12" cy="12" rx="10" ry="4" />
              </svg>
              React
            </span>
          )}
        </div>
        <div className="preview-actions">
          <button 
            className="toolbar-btn" 
            onClick={onRefresh} 
            title="Refresh"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M23 4v6h-6" />
              <path d="M1 20v-6h6" />
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
            </svg>
          </button>
          <button 
            className="toolbar-btn" 
            onClick={onNewWindow} 
            title="Open in Browser"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <polyline points="15 3 21 3 21 9" />
              <line x1="10" y1="14" x2="21" y2="3" />
            </svg>
          </button>
        </div>
      </div>

      <div className="preview-frame-wrapper">
        <iframe
          ref={iframeRef}
          src={url}
          className="preview-frame"
          title="Preview"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
        />
      </div>
    </div>
  );
};

export default PreviewFrame;
