import React, { useState, useCallback } from 'react';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import type { CrawlErrorPayload } from '@shared/ipc';

interface ConfigPanelProps {
  onStartCrawl: (url: string, depth: number, output: string) => void;
  isLoading: boolean;
  error: CrawlErrorPayload | null;
}

export const ConfigPanel: React.FC<ConfigPanelProps> = ({
  onStartCrawl,
  isLoading,
  error,
}) => {
  const [url, setUrl] = useState('');
  const [depth, setDepth] = useState(3);
  const [validationError, setValidationError] = useState<string | null>(null);

  const validateUrl = useCallback((value: string): boolean => {
    if (!value.trim()) {
      setValidationError(null);
      return false;
    }
    try {
      const parsed = new URL(value);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        setValidationError('URL must start with http:// or https://');
        return false;
      }
      setValidationError(null);
      return true;
    } catch {
      setValidationError('Please enter a valid URL');
      return false;
    }
  }, []);

  const handleUrlChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setUrl(value);
      if (value) {
        validateUrl(value);
      } else {
        setValidationError(null);
      }
    },
    [validateUrl],
  );

  const handleDepthChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const value = parseInt(e.target.value, 10);
    if (value >= 1 && value <= 10) {
      setDepth(value);
    }
  }, []);

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();

      if (!url.trim()) {
        setValidationError('URL is required');
        return;
      }

      if (!validateUrl(url)) {
        return;
      }

      onStartCrawl(url, depth, '');
    },
    [url, depth, onStartCrawl, validateUrl],
  );

  return (
    <form onSubmit={handleSubmit} className="config-form-v2">
      <Input
        label="Website URL"
        id="url"
        type="text"
        value={url}
        onChange={handleUrlChange}
        placeholder="https://example.com"
        disabled={isLoading}
        error={validationError ?? undefined}
      />

      <div className="form-group-v2">
        <label htmlFor="depth" className="ui-input-label">
          Crawl Depth: <span className="depth-value">{depth}</span>
        </label>
        <input
          id="depth"
          type="range"
          min="1"
          max="10"
          value={depth}
          onChange={handleDepthChange}
          disabled={isLoading}
          className="ui-slider"
        />
      </div>

      {error && (
        <div className="error-banner-v2">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>{error.message}</span>
        </div>
      )}

      <Button
        type="submit"
        variant="default"
        size="lg"
        className="btn-block-v2"
        disabled={isLoading || !!validationError}
        isLoading={isLoading}
      >
        {isLoading ? 'Scraping...' : 'Start Scraping'}
      </Button>
    </form>
  );
};

export default ConfigPanel;
