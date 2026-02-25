import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { ScrapedProject, ConversionResult, ConversionOptions } from '@shared/ipc';

interface ProjectsPanelProps {
  onSelectProject: (project: ScrapedProject) => void;
  selectedProjectId: string | null;
}

export const ProjectsPanel: React.FC<ProjectsPanelProps> = ({
  onSelectProject,
  selectedProjectId,
}) => {
  const [projects, setProjects] = useState<ScrapedProject[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [convertingProject, setConvertingProject] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Guard для предотвращения двойного вызова в React.StrictMode
  const initialLoadRef = useRef(false);

  // Загрузка списка проектов
  const loadProjects = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const projectList = await window.electronAPI.listProjects();
      setProjects(projectList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load projects');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    // Защита от двойного вызова в React.StrictMode
    if (initialLoadRef.current) return;
    initialLoadRef.current = true;
    loadProjects();
  }, [loadProjects]);

  // Конвертация проекта в React
  const handleConvert = useCallback(async (project: ScrapedProject) => {
    setConvertingProject(project.id);
    setError(null);
    setSuccess(null);

    try {
      const options: ConversionOptions = {
        useTailwind: true,
        projectName: project.id,
        overwrite: false,
      };

      const result: ConversionResult = await window.electronAPI.convertProject(
        project.id,
        options,
      );

      if (result.success) {
        setSuccess(`Converted ${result.componentsCount} components successfully!`);
        // Обновляем список проектов
        await loadProjects();
      } else {
        setError(result.error ?? 'Conversion failed');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion failed');
    } finally {
      setConvertingProject(null);
    }
  }, [loadProjects]);

  // Удаление проекта
  const handleDelete = useCallback(async (projectId: string) => {
    setError(null);
    setSuccess(null);

    try {
      const deleted = await window.electronAPI.deleteProject(projectId);
      if (deleted) {
        setSuccess(`Project "${projectId}" deleted`);
        await loadProjects();
      } else {
        setError('Failed to delete project');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setDeleteConfirm(null);
    }
  }, [loadProjects]);

  // Форматирование размера
  const formatSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  // Форматирование даты
  const formatDate = (dateStr: string): string => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // Автоскрытие сообщений
  useEffect(() => {
    if (error || success) {
      const timer = setTimeout(() => {
        setError(null);
        setSuccess(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [error, success]);

  if (isLoading) {
    return (
      <div className="projects-panel projects-panel-loading">
        <div className="loading-spinner" />
        <span>Loading projects...</span>
      </div>
    );
  }

  return (
    <div className="projects-panel">
      {/* Header */}
      <div className="projects-header">
        <h3>Scraped Projects</h3>
        <button
          className="btn-refresh"
          onClick={loadProjects}
          title="Refresh list"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M23 4v6h-6" />
            <path d="M1 20v-6h6" />
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
          </svg>
        </button>
      </div>

      {/* Messages */}
      {error && (
        <div className="projects-message error">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="10" />
            <line x1="15" y1="9" x2="9" y2="15" />
            <line x1="9" y1="9" x2="15" y2="15" />
          </svg>
          {error}
        </div>
      )}
      {success && (
        <div className="projects-message success">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
            <polyline points="22 4 12 14.01 9 11.01" />
          </svg>
          {success}
        </div>
      )}

      {/* Projects list */}
      {projects.length === 0 ? (
        <div className="projects-empty">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
          </svg>
          <span>No scraped projects yet</span>
          <span className="hint">Start a new crawl to see projects here</span>
        </div>
      ) : (
        <div className="projects-list">
          {projects.map((project) => (
            <div
              key={project.id}
              className={`project-card ${selectedProjectId === project.id ? 'selected' : ''}`}
              onClick={() => onSelectProject(project)}
            >
              {/* Project info */}
              <div className="project-info">
                <div className="project-name">{project.id}</div>
                <div className="project-meta">
                  <span className="meta-item">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                    {project.pagesCount} pages
                  </span>
                  <span className="meta-item">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                      <circle cx="8.5" cy="8.5" r="1.5" />
                      <polyline points="21 15 16 10 5 21" />
                    </svg>
                    {project.assetsCount} assets
                  </span>
                  <span className="meta-item">
                    {formatSize(project.size)}
                  </span>
                </div>
                <div className="project-date">{formatDate(project.createdAt)}</div>
                {project.baseUrl && (
                  <div className="project-url" title={project.baseUrl}>
                    {project.baseUrl}
                  </div>
                )}
              </div>

              {/* React status badge */}
              {project.hasReactComponents && (
                <div className="react-badge" title={`${project.componentsCount} components`}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="2" />
                    <ellipse cx="12" cy="12" rx="10" ry="4" />
                  </svg>
                  {project.componentsCount}
                </div>
              )}

              {/* Actions */}
              <div className="project-actions" onClick={(e) => e.stopPropagation()}>
                {!project.hasReactComponents && (
                  <button
                    className="btn-action convert"
                    onClick={() => handleConvert(project)}
                    disabled={convertingProject === project.id}
                    title="Convert to React"
                  >
                    {convertingProject === project.id ? (
                      <div className="btn-spinner" />
                    ) : (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="2" />
                        <ellipse cx="12" cy="12" rx="10" ry="4" />
                      </svg>
                    )}
                  </button>
                )}

                {deleteConfirm === project.id ? (
                  <div className="delete-confirm">
                    <button
                      className="btn-action confirm"
                      onClick={() => handleDelete(project.id)}
                      title="Confirm delete"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </button>
                    <button
                      className="btn-action cancel"
                      onClick={() => setDeleteConfirm(null)}
                      title="Cancel"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <line x1="18" y1="6" x2="6" y2="18" />
                        <line x1="6" y1="6" x2="18" y2="18" />
                      </svg>
                    </button>
                  </div>
                ) : (
                  <button
                    className="btn-action delete"
                    onClick={() => setDeleteConfirm(project.id)}
                    title="Delete project"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                    </svg>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default ProjectsPanel;
