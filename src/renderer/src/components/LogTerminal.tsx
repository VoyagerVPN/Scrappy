import React, { useEffect, useRef } from 'react';
import type { LogEntry } from '@shared/ipc';

interface LogTerminalProps {
  logs: LogEntry[];
  onClear: () => void;
}

export const LogTerminal: React.FC<LogTerminalProps> = ({ logs, onClear }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  // Автоскролл к последней записи
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [logs]);

  const getLevelClass = (level: LogEntry['level']): string => {
    switch (level) {
      case 'error':
        return 'log-error';
      case 'warn':
        return 'log-warn';
      default:
        return 'log-info';
    }
  };

  const formatTime = (timestamp: string): string => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  return (
    <div className="log-terminal">
      <div className="log-terminal-header">
        <span className="log-terminal-title">Terminal</span>
        <span className="log-terminal-count">{logs.length} entries</span>
        <button className="btn btn-sm" onClick={onClear} title="Clear logs">
          Clear
        </button>
      </div>
      <div className="log-terminal-content" ref={containerRef}>
        {logs.length === 0 ? (
          <div className="log-empty">Waiting for logs...</div>
        ) : (
          logs.map((entry, index) => (
            <div key={index} className={`log-line ${getLevelClass(entry.level)}`}>
              <span className="log-time">{formatTime(entry.timestamp)}</span>
              <span className="log-level">[{entry.level.toUpperCase()}]</span>
              <span className="log-message">{entry.message}</span>
              {entry.meta && (
                <span className="log-meta">{JSON.stringify(entry.meta)}</span>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
