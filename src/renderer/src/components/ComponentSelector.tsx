import React from 'react';

interface ComponentSelectorProps {
  components: Array<{
    name: string;
    path: string;
    size: number;
    exports: string[];
  }>;
  selectedComponent: string | null;
  onSelect: (componentPath: string) => void;
  isLoading?: boolean;
}

export const ComponentSelector: React.FC<ComponentSelectorProps> = ({
  components,
  selectedComponent,
  onSelect,
  isLoading = false,
}) => {
  if (isLoading) {
    return (
      <div className="component-selector-loading">
        <div className="loading-spinner" />
        <span>Scanning components...</span>
      </div>
    );
  }

  if (components.length === 0) {
    return (
      <div className="component-selector-empty">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <circle cx="12" cy="12" r="2" />
          <ellipse cx="12" cy="12" rx="10" ry="4" />
        </svg>
        <span>No React components found</span>
        <span className="hint">Generate components from scraped HTML first</span>
      </div>
    );
  }

  return (
    <div className="component-selector">
      <div className="component-selector-header">
        <span className="component-count">{components.length} components</span>
      </div>
      <div className="component-list">
        {components.map((component) => (
          <button
            key={component.path}
            className={`component-item ${selectedComponent === component.path ? 'selected' : ''}`}
            onClick={() => onSelect(component.path)}
          >
            <div className="component-icon">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="2" />
                <ellipse cx="12" cy="12" rx="10" ry="4" />
              </svg>
            </div>
            <div className="component-info">
              <span className="component-name">{component.name}</span>
              <span className="component-path">{component.path}</span>
            </div>
            {component.exports.length > 0 && (
              <div className="component-exports">
                {component.exports.slice(0, 2).map((exp) => (
                  <span key={exp} className="export-tag">{exp}</span>
                ))}
                {component.exports.length > 2 && (
                  <span className="export-more">+{component.exports.length - 2}</span>
                )}
              </div>
            )}
          </button>
        ))}
      </div>
    </div>
  );
};

export default ComponentSelector;
