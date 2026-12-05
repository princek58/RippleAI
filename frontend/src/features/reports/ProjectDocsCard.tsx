import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  FileText,
  Copy,
  Download,
  Check,
  BookOpen,
  Code2,
  KeyRound,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { Button } from '../../components/ui/Button.js';
import { Skeleton } from '../../components/ui/Skeleton.js';
import { SafeMarkdown } from '../../lib/markdownRenderer.js';
import { api, ApiClientError, getFriendlyErrorMessage } from '../../lib/api.js';

export type DocKind = 'readme' | 'api' | 'env';
export type DocLang = 'en' | 'hi';

export interface ProjectDocsCardProps {
  projectId: string | null;
  projectName?: string;
  isNeverScanned?: boolean;
}

export const ProjectDocsCard: React.FC<ProjectDocsCardProps> = ({
  projectId,
  projectName = 'project',
  isNeverScanned = false,
}) => {
  const [kind, setKind] = useState<DocKind>('readme');
  const [lang, setLang] = useState<DocLang>('en');
  const [docContent, setDocContent] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isDisabled, setIsDisabled] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const fetchDoc = useCallback(
    async (targetKind: DocKind, targetLang: DocLang) => {
      if (!projectId) {
        setDocContent('');
        setIsDisabled(false);
        return;
      }

      if (isNeverScanned) {
        setError('Project requires a completed scan to generate documentation');
        setDocContent('');
        setIsDisabled(false);
        return;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsLoading(true);
      setIsDisabled(false);
      setError(null);

      try {
        const res = await api.getProjectDocs(projectId, targetKind, targetLang, controller.signal);
        if (!controller.signal.aborted) {
          setDocContent(res.markdown);
          setIsLoading(false);
        }
      } catch (err: any) {
        if (!controller.signal.aborted) {
          if (
            (err instanceof ApiClientError && err.code === 'DOCS_GEN_DISABLED') ||
            err?.code === 'DOCS_GEN_DISABLED' ||
            (typeof err?.message === 'string' && err.message.includes('DOCS_GEN_DISABLED'))
          ) {
            setIsDisabled(true);
            setIsLoading(false);
            return;
          }
          setError(getFriendlyErrorMessage(err) || 'Failed to load project documentation');
          setIsLoading(false);
        }
      }
    },
    [projectId, isNeverScanned]
  );

  useEffect(() => {
    fetchDoc(kind, lang);
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [fetchDoc, kind, lang]);

  if (isDisabled) {
    return null;
  }

  const handleCopy = async () => {
    if (!docContent) return;
    try {
      await navigator.clipboard.writeText(docContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
      const el = document.createElement('textarea');
      el.value = docContent;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    if (!docContent) return;
    const blob = new Blob([docContent], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${projectName.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${kind}-${lang}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <section
      data-testid="project-docs-card"
      className="p-5 bg-theme-surface border border-theme-border rounded-xl space-y-4"
    >
      {/* Header and Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-theme-accent" aria-hidden="true" />
          <h2 className="font-heading font-semibold text-base text-theme-text">Project Documentation</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Language Toggle (EN / Hinglish) */}
          <div className="inline-flex rounded-lg border border-theme-border p-0.5 bg-theme-bg" role="group">
            <button
              type="button"
              data-testid="doc-lang-en"
              onClick={() => setLang('en')}
              className={`min-h-[40px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                lang === 'en'
                  ? 'bg-forest text-cream dark:bg-lime dark:text-forest shadow-sm'
                  : 'text-theme-text-muted hover:text-theme-text'
              }`}
            >
              English
            </button>
            <button
              type="button"
              data-testid="doc-lang-hi"
              onClick={() => setLang('hi')}
              className={`min-h-[40px] sm:min-h-0 px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                lang === 'hi'
                  ? 'bg-forest text-cream dark:bg-lime dark:text-forest shadow-sm'
                  : 'text-theme-text-muted hover:text-theme-text'
              }`}
            >
              Hinglish
            </button>
          </div>

          {/* Copy Button */}
          <Button
            variant="secondary"
            size="sm"
            onClick={handleCopy}
            disabled={isLoading || !docContent}
            data-testid="copy-doc-button"
            className="gap-1.5"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-theme-accent" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{copied ? 'Copied!' : 'Copy Markdown'}</span>
          </Button>

          {/* Download Button */}
          <Button
            variant="secondary"
            size="sm"
            onClick={handleDownload}
            disabled={isLoading || !docContent}
            data-testid="download-doc-button"
            className="gap-1.5"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Download .md</span>
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-theme-border pb-2 text-sm">
        <button
          type="button"
          data-testid="doc-tab-readme"
          onClick={() => setKind('readme')}
          className={`min-h-[40px] sm:min-h-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            kind === 'readme'
              ? 'bg-theme-nav-active-bg text-theme-nav-active-text font-semibold'
              : 'text-theme-text-muted hover:text-theme-text hover:bg-theme-bg'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>README Draft</span>
        </button>

        <button
          type="button"
          data-testid="doc-tab-api"
          onClick={() => setKind('api')}
          className={`min-h-[40px] sm:min-h-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            kind === 'api'
              ? 'bg-theme-nav-active-bg text-theme-nav-active-text font-semibold'
              : 'text-theme-text-muted hover:text-theme-text hover:bg-theme-bg'
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>API Reference</span>
        </button>

        <button
          type="button"
          data-testid="doc-tab-env"
          onClick={() => setKind('env')}
          className={`min-h-[40px] sm:min-h-0 flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
            kind === 'env'
              ? 'bg-theme-nav-active-bg text-theme-nav-active-text font-semibold'
              : 'text-theme-text-muted hover:text-theme-text hover:bg-theme-bg'
          }`}
        >
          <KeyRound className="w-3.5 h-3.5" />
          <span>ENV Reference</span>
        </button>
      </div>

      {/* Privacy Line */}
      <div
        data-testid="docs-privacy-note"
        className="text-xs text-theme-text-muted italic flex items-center gap-1.5"
      >
        <span>Based on a static scan; nothing was run. Secret values are never shown.</span>
      </div>

      {/* Content Area */}
      {isLoading ? (
        <div data-testid="docs-loading" className="space-y-3 py-4">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-32 w-full rounded-lg" />
        </div>
      ) : error ? (
        <div
          data-testid="docs-error"
          className="p-6 text-center border border-dashed border-theme-border rounded-lg space-y-3"
        >
          <AlertCircle className="w-6 h-6 text-severity-medium mx-auto" />
          <p className="text-xs text-theme-text-muted">{error}</p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchDoc(kind, lang)}
            className="gap-1.5 mx-auto"
            data-testid="docs-retry-button"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry</span>
          </Button>
        </div>
      ) : !projectId ? (
        <div data-testid="docs-empty" className="py-8 text-center text-xs text-theme-text-muted">
          Select a project to preview project documentation.
        </div>
      ) : (
        <div
          data-testid="doc-preview"
          className="p-4 sm:p-5 bg-theme-bg border border-theme-border rounded-lg text-sm text-theme-text max-h-[520px] overflow-y-auto overflow-x-hidden leading-relaxed"
        >
          <SafeMarkdown content={docContent} headingOffset={1} />
        </div>
      )}
    </section>
  );
};
