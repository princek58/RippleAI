import React, { useState, useCallback, useId } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  RotateCcw,
  Sparkles,
  ExternalLink,
  ShieldAlert,
  HelpCircle,
  FileCode,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { api, ApiClientError } from '../../lib/api.js';
import type {
  ErrorAnalysisResult,
  ErrorGroup,
  AnalyzedErrorBlock,
  MappingStatus,
} from '../../../../shared/types.js';

interface ErrorAnalyzePanelProps {
  projectId: string;
  onSelectFinding?: (findingId: string) => void;
}

const MAX_CHARS = 20000;

export const ErrorAnalyzePanel: React.FC<ErrorAnalyzePanelProps> = ({
  projectId,
  onSelectFinding,
}) => {
  const navigate = useNavigate();
  const inputId = useId();

  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState('');
  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<ErrorAnalysisResult | null>(null);
  const [copiedExplanation, setCopiedExplanation] = useState(false);
  const [expandedUnmapped, setExpandedUnmapped] = useState<Record<number, boolean>>({});

  const handleAnalyze = useCallback(async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setErrorMsg('Please paste a stack trace or error message to analyze');
      return;
    }
    if (trimmed.length > MAX_CHARS) {
      setErrorMsg(`Text exceeds maximum allowed length of ${MAX_CHARS.toLocaleString()} characters`);
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);

    try {
      const res = await api.analyzeErrors(projectId, trimmed, lang);
      setAnalysisResult(res);
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setErrorMsg(err.message);
      } else if (err instanceof Error) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('An unexpected error occurred during error analysis');
      }
    } finally {
      setIsLoading(false);
    }
  }, [projectId, text, lang]);

  const handleLanguageToggle = useCallback(
    async (newLang: 'en' | 'hi') => {
      setLang(newLang);
      if (analysisResult && text.trim()) {
        setIsLoading(true);
        setErrorMsg(null);
        try {
          const res = await api.analyzeErrors(projectId, text.trim(), newLang);
          setAnalysisResult(res);
        } catch (err: unknown) {
          if (err instanceof ApiClientError) {
            setErrorMsg(err.message);
          }
        } finally {
          setIsLoading(false);
        }
      }
    },
    [analysisResult, text, projectId]
  );

  const handleClear = useCallback(() => {
    setText('');
    setAnalysisResult(null);
    setErrorMsg(null);
    setExpandedUnmapped({});
  }, []);

  const handleCopyExplanation = useCallback(() => {
    if (!analysisResult?.explanation) return;
    navigator.clipboard.writeText(analysisResult.explanation).then(() => {
      setCopiedExplanation(true);
      setTimeout(() => setCopiedExplanation(false), 2000);
    });
  }, [analysisResult]);

  const toggleUnmapped = useCallback((blockIndex: number) => {
    setExpandedUnmapped((prev) => ({
      ...prev,
      [blockIndex]: !prev[blockIndex],
    }));
  }, []);

  const charCount = text.length;
  const isOverLimit = charCount > MAX_CHARS;

  return (
    <div
      data-testid="error-analyze-panel"
      className="rounded-xl border border-theme-border bg-theme-surface overflow-hidden shadow-xs shrink-0"
    >
      {/* Header bar / Toggle */}
      <button
        type="button"
        data-testid="toggle-error-panel-btn"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="w-full px-4 py-3 flex items-center justify-between text-xs font-medium text-theme-text hover:bg-theme-surface-active transition-colors text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-forest dark:focus-visible:ring-lime"
      >
        <div className="flex items-center gap-2 min-w-0">
          <FileCode className="w-4 h-4 text-theme-text-muted shrink-0" aria-hidden="true" />
          <span className="font-semibold text-theme-text shrink-0">Paste an error</span>
          <span className="text-theme-text-muted hidden sm:inline">·</span>
          <span className="text-theme-text-muted font-normal truncate">
            Map stack traces to origin files, correlated findings and dependencies
          </span>
          {analysisResult && (
            <span
              data-testid="analysis-active-badge"
              className="ml-2 px-2 py-0.5 rounded-full text-[11px] font-medium bg-forest text-white dark:bg-lime dark:text-near-black-green"
            >
              {analysisResult.summary.blocks} analyzed
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-theme-text-muted shrink-0 ml-2">
          <span className="text-xs font-normal hidden md:inline">
            {isOpen ? 'Collapse' : 'Expand'}
          </span>
          {isOpen ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </div>
      </button>

      {/* Collapsible Content */}
      {isOpen && (
        <div className="p-4 border-t border-theme-border space-y-4 bg-theme-bg">
          {/* Input Area */}
          <div className="space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label
                htmlFor={inputId}
                className="text-xs font-medium text-theme-text"
              >
                Paste stack trace or error message
              </label>

              <div className="flex items-center gap-2">
                {/* Language Toggle */}
                <div
                  role="group"
                  aria-label="Explanation language"
                  className="flex items-center p-0.5 rounded-lg border border-theme-border bg-theme-surface text-xs"
                >
                  <button
                    type="button"
                    data-testid="lang-en-btn"
                    onClick={() => handleLanguageToggle('en')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      lang === 'en'
                        ? 'bg-forest text-white dark:bg-lime dark:text-near-black-green font-semibold'
                        : 'text-theme-text-muted hover:text-theme-text'
                    }`}
                  >
                    English
                  </button>
                  <button
                    type="button"
                    data-testid="lang-hi-btn"
                    onClick={() => handleLanguageToggle('hi')}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      lang === 'hi'
                        ? 'bg-forest text-white dark:bg-lime dark:text-near-black-green font-semibold'
                        : 'text-theme-text-muted hover:text-theme-text'
                    }`}
                  >
                    Hinglish
                  </button>
                </div>

                {/* Character Counter */}
                <span
                  data-testid="char-counter"
                  className={`text-xs tabular-nums ${
                    isOverLimit ? 'text-severity-critical font-bold' : 'text-theme-text-muted'
                  }`}
                >
                  {charCount.toLocaleString()} / {MAX_CHARS.toLocaleString()}
                </span>
              </div>
            </div>

            <textarea
              id={inputId}
              data-testid="error-input-textarea"
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste a JavaScript or TypeScript stack trace (Node, Vite, Webpack, Firefox, Safari)..."
              className="w-full p-3 font-mono text-xs rounded-lg border border-theme-border bg-theme-surface text-theme-text placeholder:text-theme-text-muted focus:outline-none focus:ring-2 focus:ring-forest dark:focus:ring-lime resize-y transition-shadow"
            />

            {/* Actions & Privacy Line */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <p
                data-testid="privacy-notice"
                className="text-[11px] text-theme-text-muted flex items-center gap-1.5"
              >
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-forest dark:bg-lime shrink-0" />
                The text is analysed in memory and never stored.
              </p>

              <div className="flex items-center gap-2 self-end sm:self-auto">
                {text && (
                  <button
                    type="button"
                    data-testid="clear-error-btn"
                    onClick={handleClear}
                    disabled={isLoading}
                    className="px-3 py-1.5 rounded-lg border border-theme-border bg-theme-surface hover:bg-theme-surface-active text-xs font-medium text-theme-text transition-colors flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  data-testid="analyze-error-btn"
                  onClick={handleAnalyze}
                  disabled={isLoading || !text.trim() || isOverLimit}
                  className="px-4 py-1.5 rounded-lg bg-forest text-white dark:bg-lime dark:text-near-black-green hover:opacity-90 disabled:opacity-50 text-xs font-semibold transition-opacity flex items-center gap-1.5 shadow-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  {isLoading ? 'Analyzing...' : 'Analyze'}
                </button>
              </div>
            </div>
          </div>

          {/* Error Message Alert */}
          {errorMsg && (
            <div
              data-testid="error-alert"
              role="alert"
              className="p-3 rounded-lg border border-severity-critical/30 bg-severity-critical/10 text-severity-critical text-xs flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold">Analysis Failed</p>
                <p className="mt-0.5">{errorMsg}</p>
              </div>
            </div>
          )}

          {/* Results Display */}
          {analysisResult && (
            <div
              data-testid="error-results-container"
              aria-live="polite"
              className="space-y-4 pt-2 border-t border-theme-border"
            >
              {/* Summary Chips */}
              <div className="flex flex-wrap items-center gap-2">
                <span
                  data-testid="error-summary-blocks"
                  className="px-2.5 py-1 rounded-full text-xs font-medium border border-theme-border bg-theme-surface text-theme-text"
                >
                  {analysisResult.summary.blocks} error{analysisResult.summary.blocks !== 1 ? 's' : ''} found
                </span>
                <span
                  data-testid="error-summary-mapped"
                  className="px-2.5 py-1 rounded-full text-xs font-medium border border-theme-border bg-theme-surface text-theme-text"
                >
                  {analysisResult.summary.mapped} mapped to your project
                </span>
                <span
                  data-testid="error-summary-unknown"
                  className="px-2.5 py-1 rounded-full text-xs font-medium border border-theme-border bg-theme-surface text-theme-text"
                >
                  {analysisResult.summary.unknown} unknown
                </span>
                <span
                  data-testid="error-summary-groups"
                  className="px-2.5 py-1 rounded-full text-xs font-medium border border-theme-border bg-theme-surface text-theme-text"
                >
                  {analysisResult.summary.groups} group{analysisResult.summary.groups !== 1 ? 's' : ''}
                </span>
              </div>

              {/* Truncated Notice */}
              {analysisResult.truncated && (
                <div
                  data-testid="truncated-notice"
                  className="p-2.5 rounded-lg border border-severity-medium/30 bg-severity-medium/10 text-severity-medium text-xs flex items-center gap-2"
                >
                  <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Notice: Input was truncated at 50 error blocks or 200 frames per block.</span>
                </div>
              )}

              {/* Explanation Card */}
              {analysisResult.explanation && (
                <div
                  data-testid="error-explanation-card"
                  className="p-3.5 rounded-xl border border-theme-border bg-theme-surface space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-theme-text flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-forest dark:text-lime" aria-hidden="true" />
                      Explanation ({lang === 'hi' ? 'Hinglish' : 'English'})
                    </span>
                    <button
                      type="button"
                      data-testid="copy-explanation-btn"
                      onClick={handleCopyExplanation}
                      className="text-xs text-theme-text-muted hover:text-theme-text flex items-center gap-1 transition-colors"
                    >
                      {copiedExplanation ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-forest dark:text-lime" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p
                    data-testid="explanation-text"
                    className="text-xs text-theme-text leading-relaxed whitespace-pre-wrap font-sans"
                  >
                    {analysisResult.explanation}
                  </p>
                </div>
              )}

              {/* Error Groups List */}
              <div
                data-testid="error-groups-list"
                className="space-y-3"
              >
                {analysisResult.groups.map((group, groupIdx) => (
                  <GroupCard
                    key={group.groupId || `group-${groupIdx}`}
                    group={group}
                    allBlocks={analysisResult.blocks}
                    expandedUnmapped={expandedUnmapped}
                    onToggleUnmapped={toggleUnmapped}
                    onSelectFinding={onSelectFinding}
                    onOpenImpact={(nodeId) => navigate(`/app/impact?nodeId=${nodeId}`)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface GroupCardProps {
  group: ErrorGroup;
  allBlocks: AnalyzedErrorBlock[];
  expandedUnmapped: Record<number, boolean>;
  onToggleUnmapped: (blockIndex: number) => void;
  onSelectFinding?: (findingId: string) => void;
  onOpenImpact: (nodeId: string) => void;
}

const GroupCard: React.FC<GroupCardProps> = ({
  group,
  allBlocks,
  expandedUnmapped,
  onToggleUnmapped,
  onSelectFinding,
  onOpenImpact,
}) => {
  const memberBlocks = group.memberBlockIndexes
    .map((idx) => allBlocks[idx])
    .filter(Boolean);

  return (
    <div
      data-testid={`error-group-${group.groupId}`}
      className="p-4 rounded-xl border border-theme-border bg-theme-surface space-y-3 shadow-xs"
    >
      {/* Group Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-theme-border">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-theme-text-muted shrink-0" aria-hidden="true" />
          <span className="text-xs font-semibold text-theme-text">
            Group {group.groupId}
          </span>
          <span className="text-xs text-theme-text-muted">·</span>
          <span className="text-xs text-theme-text-muted font-normal">
            {group.reason}
          </span>
        </div>

        {/* Shared Root Badge */}
        {group.sharedRoot && (
          <div
            data-testid="shared-root-info"
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border border-theme-border bg-theme-bg text-theme-text"
          >
            <span className="text-theme-text-muted">Shared root:</span>
            <span className="font-mono font-semibold">{group.sharedRoot.path}</span>
          </div>
        )}
      </div>

      {/* Member Blocks */}
      <div className="space-y-3">
        {memberBlocks.map((block) => (
          <BlockCard
            key={block.blockIndex}
            block={block}
            isUnmappedExpanded={Boolean(expandedUnmapped[block.blockIndex])}
            onToggleUnmapped={() => onToggleUnmapped(block.blockIndex)}
            onSelectFinding={onSelectFinding}
            onOpenImpact={onOpenImpact}
          />
        ))}
      </div>
    </div>
  );
};

interface BlockCardProps {
  block: AnalyzedErrorBlock;
  isUnmappedExpanded: boolean;
  onToggleUnmapped: () => void;
  onSelectFinding?: (findingId: string) => void;
  onOpenImpact: (nodeId: string) => void;
}

const BlockCard: React.FC<BlockCardProps> = ({
  block,
  isUnmappedExpanded,
  onToggleUnmapped,
  onSelectFinding,
  onOpenImpact,
}) => {
  const origin = block.origin;
  const status: MappingStatus = origin?.status || 'Unknown';

  return (
    <div
      data-testid={`error-block-${block.blockIndex}`}
      className="p-3 rounded-lg border border-theme-border bg-theme-bg space-y-2.5"
    >
      {/* Block Title & Status Badge */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-xs font-bold text-theme-text truncate">
            {block.errorType || 'Error'}: {block.message}
          </p>
        </div>

        {/* Status Badge */}
        <StatusBadge status={status} />
      </div>

      {/* Likely Origin Card */}
      {origin && (
        <div
          data-testid="likely-origin-card"
          className="p-2.5 rounded-lg border border-theme-border bg-theme-surface flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <div className="min-w-0">
            <span className="text-[11px] font-medium text-theme-text-muted block">
              Likely origin
            </span>
            <div className="flex items-center gap-1.5 flex-wrap font-mono text-xs font-semibold text-theme-text mt-0.5">
              <span>{origin.mappedPath || origin.frame.rawPath || 'unknown'}</span>
              {origin.frame.line && (
                <span className="text-theme-text-muted">:{origin.frame.line}</span>
              )}
              {origin.frame.col && (
                <span className="text-theme-text-muted">:{origin.frame.col}</span>
              )}
            </div>
            {origin.dependentFileCount > 0 && (
              <span className="text-[11px] text-theme-text-muted mt-0.5 block">
                {origin.dependentFileCount} dependent file{origin.dependentFileCount !== 1 ? 's' : ''} in project
              </span>
            )}
          </div>

          {/* Open Impact Button */}
          {origin.nodeId && (
            <button
              type="button"
              data-testid="open-impact-btn"
              onClick={() => onOpenImpact(origin.nodeId!)}
              className="px-2.5 py-1 rounded-md text-xs font-medium border border-theme-border hover:bg-theme-surface-active text-theme-text flex items-center gap-1 transition-colors shrink-0"
            >
              <span>Open impact</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {/* Candidates list for Likely status */}
      {status === 'Likely' && origin && origin.frame.candidates.length > 1 && (
        <div data-testid="candidates-list" className="p-2 rounded-lg bg-theme-surface text-xs space-y-1">
          <span className="font-medium text-theme-text-muted text-[11px]">
            Candidate matches ({origin.frame.candidates.length}):
          </span>
          <ul className="list-disc list-inside font-mono text-xs text-theme-text space-y-0.5">
            {origin.frame.candidates.map((cand, i) => (
              <li key={i}>{cand}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Project Call Path */}
      {block.callPath.length > 0 && (
        <div data-testid="project-call-path" className="space-y-1">
          <span className="text-[11px] font-medium text-theme-text-muted block">
            Project call path ({block.callPath.length} frames)
          </span>
          <div className="space-y-1 font-mono text-xs">
            {block.callPath.map((frame, frameIdx) => (
              <div
                key={frameIdx}
                className="flex items-center gap-1.5 text-theme-text text-[11px]"
              >
                <ArrowRight className="w-3 h-3 text-theme-text-muted shrink-0" />
                <span className="text-theme-text-muted font-normal">{frame.fn || 'anonymous'}</span>
                <span className="font-semibold">{frame.mappedPath}</span>
                {frame.line && <span className="text-theme-text-muted">:{frame.line}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Related Findings */}
      {block.relatedFindings.length > 0 && (
        <div data-testid="related-findings-list" className="space-y-1.5 pt-1">
          <span className="text-[11px] font-medium text-theme-text-muted block">
            Related findings ({block.relatedFindings.length})
          </span>
          <div className="space-y-1">
            {block.relatedFindings.map((finding) => (
              <div
                key={finding.id}
                data-testid={`related-finding-item-${finding.id}`}
                className="p-2 rounded-md border border-theme-border bg-theme-surface flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <SeverityChip severity={finding.severity} />
                  <span className="font-medium text-theme-text truncate">
                    {finding.title}
                  </span>
                  {finding.line && (
                    <span className="text-theme-text-muted font-mono text-[11px] shrink-0">
                      line {finding.line}
                    </span>
                  )}
                </div>

                {onSelectFinding && (
                  <button
                    type="button"
                    data-testid={`related-finding-link-${finding.id}`}
                    onClick={() => onSelectFinding(finding.id)}
                    className="text-xs font-medium text-forest dark:text-lime hover:underline shrink-0"
                  >
                    View finding
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Keyword Hints */}
      {block.hints.length > 0 && (
        <div data-testid="error-hints-list" className="space-y-1">
          {block.hints.map((hint, hintIdx) => (
            <div
              key={hintIdx}
              className="text-[11px] text-theme-text-muted flex items-center gap-1"
            >
              <HelpCircle className="w-3 h-3 text-theme-text-muted shrink-0" />
              <span>
                "{hint.evidenceWord}": <span className="text-theme-text font-medium">{hint.hint}</span>
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Unmapped Frames (Collapsible) */}
      {block.unmappedFrames.length > 0 && (
        <div data-testid="unmapped-frames-container" className="pt-1">
          <button
            type="button"
            data-testid="toggle-unmapped-btn"
            onClick={onToggleUnmapped}
            className="text-[11px] font-medium text-theme-text-muted hover:text-theme-text flex items-center gap-1 transition-colors"
          >
            {isUnmappedExpanded ? (
              <ChevronUp className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
            <span>
              outside your project / node_modules ({block.unmappedFrames.length} frames)
            </span>
          </button>

          {isUnmappedExpanded && (
            <div
              data-testid="unmapped-frames-list"
              className="mt-1.5 p-2 rounded-md bg-theme-surface font-mono text-[11px] space-y-1 text-theme-text-muted max-h-48 overflow-y-auto"
            >
              {block.unmappedFrames.map((uFrame, uIdx) => (
                <div key={uIdx} className="truncate">
                  at {uFrame.fn || 'anonymous'} ({uFrame.rawPath}
                  {uFrame.line ? `:${uFrame.line}` : ''}
                  {uFrame.col ? `:${uFrame.col}` : ''})
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const StatusBadge: React.FC<{ status: MappingStatus }> = ({ status }) => {
  if (status === 'Detected') {
    return (
      <span
        data-testid="badge-detected"
        className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-forest text-white dark:bg-lime dark:text-near-black-green shrink-0"
      >
        Detected
      </span>
    );
  }
  if (status === 'Likely') {
    return (
      <span
        data-testid="badge-likely"
        className="px-2 py-0.5 rounded-full text-[11px] font-semibold border border-theme-border bg-theme-surface text-theme-text shrink-0"
      >
        Likely
      </span>
    );
  }
  return (
    <span
      data-testid="badge-unknown"
      className="px-2 py-0.5 rounded-full text-[11px] font-semibold border border-theme-border bg-theme-surface text-theme-text-muted shrink-0"
    >
      Unknown
    </span>
  );
};

const SeverityChip: React.FC<{ severity: string }> = ({ severity }) => {
  const norm = (severity || 'unknown').toLowerCase();
  let colorClass = 'border-theme-border text-theme-text-muted';

  if (norm === 'critical') {
    colorClass = 'border-severity-critical/40 text-severity-critical font-bold';
  } else if (norm === 'high') {
    colorClass = 'border-severity-high/40 text-severity-high font-semibold';
  } else if (norm === 'medium') {
    colorClass = 'border-severity-medium/40 text-severity-medium font-medium';
  }

  return (
    <span
      className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-mono border ${colorClass} shrink-0`}
    >
      {severity}
    </span>
  );
};
