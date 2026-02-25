import React from 'react';
import { Badge } from './ui/Badge';
import type { CrawlProgressPayload } from '@shared/ipc';

interface ProgressBarProps {
  progress: CrawlProgressPayload | null;
  isComplete: boolean;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({ progress, isComplete }) => {
  if (isComplete) {
    return (
      <div className="progress-bar-v2 complete">
        <div className="progress-header-v2">
          <span className="progress-status-v2">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
            Complete!
          </span>
          <Badge variant="success">100%</Badge>
        </div>
        <div className="ui-progress">
          <div className="ui-progress-bar" style={{ width: '100%' }} />
        </div>
      </div>
    );
  }

  if (!progress) {
    return (
      <div className="progress-bar-v2">
        <div className="progress-header-v2">
          <span className="progress-status-v2">
            <div className="loading-spinner" />
            Initializing...
          </span>
          <Badge variant="secondary">0%</Badge>
        </div>
        <div className="ui-progress">
          <div className="progress-fill-indeterminate" />
        </div>
      </div>
    );
  }

  const { current, total, message, percentage, stage, assetsDiscovered } = progress;

  const getStageLabel = (): string => {
    switch (stage) {
      case 'crawling':
        return `Crawling: ${current} pages`;
      case 'processing':
        return `Processing: ${current} pages`;
      case 'complete':
        return 'Complete!';
      default:
        return message || 'Starting...';
    }
  };

  return (
    <div className="progress-bar-v2">
      <div className="progress-header-v2">
        <span className="progress-status-v2">{getStageLabel()}</span>
        <Badge variant="default">{percentage}%</Badge>
      </div>

      <div className="ui-progress">
        <div
          className="ui-progress-bar"
          style={{ width: `${Math.min(percentage, 100)}%` }}
        />
      </div>

      <div className="progress-details-v2">
        {total > 0 && (
          <span className="progress-detail-item">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
            {current}/{total} pages
          </span>
        )}
        {assetsDiscovered !== undefined && assetsDiscovered > 0 && (
          <span className="progress-detail-item">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <circle cx="8.5" cy="8.5" r="1.5" />
              <polyline points="21 15 16 10 5 21" />
            </svg>
            {assetsDiscovered} assets
          </span>
        )}
      </div>
    </div>
  );
};

export default ProgressBar;
