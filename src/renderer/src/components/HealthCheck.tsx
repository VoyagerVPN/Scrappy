import React, { useEffect, useRef } from 'react';
import type { LogEntry } from '@shared/ipc';

interface HealthCheckProps {
  logs: LogEntry[];
  onClear: () => void;
}

export const HealthCheck: React.FC<HealthCheckProps> = ({ logs, onClear }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  // Автоскролл к последней записи
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [logs]);

  const formatTime = (timestamp: string): string => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const errorCount = logs.filter(l => l.level === 'error').length;
  const warnCount = logs.filter(l => l.level === 'warn').length;

  return (
    <div className="health-check">
      <div className="health-check-header">
        <span className="health-check-title">Health Check</span>
        <div className="health-check-stats">
          {errorCount > 0 && <span className="error-count">{errorCount} errors</span>}
          {warnCount > 0 && <span className="warn-count">{warnCount} warnings</span>}
        </div>
        <button className="btn btn-sm" onClick={onClear} title="Clear">
          Clear
        </button>
      </div>
      <div className="health-check-content" ref={containerRef}>
        {logs.length === 0 ? (
          <div className="health-check-empty">No issues detected</div>
        ) : (
          logs.map((entry, index) => (
            <div key={index} className={`health-check-line level-${entry.level}`}>
              <span className="health-check-time">{formatTime(entry.timestamp)}</span>
              <span className="health-check-level">[{entry.level.toUpperCase()}]</span>
              <span className="health-check-message">{entry.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
