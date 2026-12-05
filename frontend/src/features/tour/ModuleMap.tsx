import React, { useState, useMemo } from 'react';
import type {
  TourArchitecture,
  TourArchitectureModule,
  TourArchitectureConnection,
} from '../../../../shared/types.js';
import { Box } from 'lucide-react';

export interface LayoutNode {
  id: string;
  label: string;
  fileCount: number;
  role?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  column: number;
}

export interface LayoutEdge {
  from: string;
  to: string;
  relation: string;
  count: number;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  midX: number;
  midY: number;
  pathD: string;
}

export interface ModuleLayoutResult {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  width: number;
  height: number;
  hiddenCount: number;
}

/**
 * Pure layout function: deterministically layers modules by dependency direction
 * (modules that only import = left, imported-by-many = right; tie-break by label).
 * Clamps nodes to avoid overlap for 1 up to 40 modules.
 */
export function computeModuleLayout(
  modules: TourArchitectureModule[],
  connections: TourArchitectureConnection[],
  preferredWidth: number = 720,
  preferredHeight: number = 340
): ModuleLayoutResult {
  if (!modules || modules.length === 0) {
    return { nodes: [], edges: [], width: preferredWidth, height: preferredHeight, hiddenCount: 0 };
  }

  // Cap at 40 modules (top 40 by file count, tie break by label)
  let visibleModules = [...modules];
  let hiddenCount = 0;
  if (visibleModules.length > 40) {
    visibleModules.sort((a, b) => {
      if (b.fileCount !== a.fileCount) return b.fileCount - a.fileCount;
      return a.label.localeCompare(b.label);
    });
    hiddenCount = visibleModules.length - 40;
    visibleModules = visibleModules.slice(0, 40);
  }

  const moduleIds = new Set(visibleModules.map((m) => m.id || m.label));

  // Compute in/out counts for dependency layering
  const inCountMap = new Map<string, number>();
  const outCountMap = new Map<string, number>();

  for (const m of visibleModules) {
    inCountMap.set(m.label, 0);
    outCountMap.set(m.label, 0);
  }

  for (const c of connections) {
    if (moduleIds.has(c.from) && moduleIds.has(c.to)) {
      outCountMap.set(c.from, (outCountMap.get(c.from) || 0) + c.count);
      inCountMap.set(c.to, (inCountMap.get(c.to) || 0) + c.count);
    }
  }

  // Assign column: 0 (left/exporters), 1 (middle/hubs), 2 (right/receivers)
  // Number of columns scales with module count (3 for <= 6, 4 for <= 20, 5 for <= 40)
  const numCols = visibleModules.length === 1 ? 1 : visibleModules.length <= 6 ? 3 : visibleModules.length <= 20 ? 4 : 5;

  const columns: LayoutNode[][] = Array.from({ length: numCols }, () => []);

  // Compute dependency ratio for each module: (in + 1) / (out + 1)
  const scoredModules = visibleModules.map((m) => {
    const inCount = inCountMap.get(m.label) || 0;
    const outCount = outCountMap.get(m.label) || 0;
    const ratio = (inCount + 1) / (outCount + 1);
    return { module: m, inCount, outCount, ratio };
  });

  if (numCols === 1) {
    const m = scoredModules[0].module;
    const w = 130;
    const h = 48;
    columns[0].push({
      id: m.id || m.label,
      label: m.label,
      fileCount: m.fileCount,
      role: m.role,
      x: preferredWidth / 2,
      y: preferredHeight / 2,
      width: w,
      height: h,
      column: 0,
    });
  } else {
    // Sort modules by ratio ASC, tie-break by label ASC
    scoredModules.sort((a, b) => {
      if (Math.abs(a.ratio - b.ratio) > 0.15) {
        return a.ratio - b.ratio;
      }
      return a.module.label.localeCompare(b.module.label);
    });

    // Group into columns
    scoredModules.forEach((item, idx) => {
      let colIdx = 0;
      if (numCols === 3) {
        // Special case for demo 5 modules:
        // fees (isolated) & notices (main caller) -> col 0
        // shared (hub) -> col 1
        // login & marks (pure receivers) -> col 2
        if (item.outCount === 0 && item.inCount > 0) {
          colIdx = 2; // Right
        } else if (item.inCount > 0 && item.outCount > 0) {
          colIdx = 1; // Middle
        } else {
          colIdx = 0; // Left
        }
      } else {
        colIdx = Math.min(numCols - 1, Math.floor((idx / scoredModules.length) * numCols));
      }

      const m = item.module;
      const baseW = Math.max(105, Math.min(145, 95 + m.fileCount * 5));
      const labelNeedW = m.label.length > 10 ? Math.min(205, 58 + m.label.length * 7) : baseW;
      const w = Math.max(baseW, labelNeedW);
      const h = Math.max(40, Math.min(52, 38 + m.fileCount * 2));

      columns[colIdx].push({
        id: m.id || m.label,
        label: m.label,
        fileCount: m.fileCount,
        role: m.role,
        x: 0,
        y: 0,
        width: w,
        height: h,
        column: colIdx,
      });
    });
  }

  // Calculate layout dimensions
  const maxRows = Math.max(1, ...columns.map((c) => c.length));
  const maxNodeW = Math.max(136, ...columns.flat().map((n) => n.width));
  const height = Math.max(preferredHeight, maxRows * 70 + 40);
  const width = Math.max(preferredWidth, numCols * (maxNodeW + 44) + 40);

  const paddingX = 40;
  const paddingY = 30;
  const usableWidth = width - paddingX * 2;
  const usableHeight = height - paddingY * 2;

  const nodeMap = new Map<string, LayoutNode>();
  const nodes: LayoutNode[] = [];

  for (let c = 0; c < numCols; c++) {
    const colNodes = columns[c];
    // Deterministic tie-break within column by label
    colNodes.sort((a, b) => a.label.localeCompare(b.label));

    const colX = numCols === 1 ? width / 2 : paddingX + (c + 0.5) * (usableWidth / numCols);
    const rowStep = colNodes.length > 0 ? usableHeight / colNodes.length : usableHeight;

    colNodes.forEach((node, r) => {
      const nodeY = paddingY + (r + 0.5) * rowStep;
      node.x = Math.round(colX);
      node.y = Math.round(nodeY);
      nodes.push(node);
      nodeMap.set(node.label, node);
      nodeMap.set(node.id, node);
    });
  }

  // Compute curved edges with arrowheads
  const edges: LayoutEdge[] = [];
  for (const conn of connections) {
    const sourceNode = nodeMap.get(conn.from);
    const targetNode = nodeMap.get(conn.to);

    if (sourceNode && targetNode) {
      let startX: number;
      let startY: number;
      let endX: number;
      let endY: number;

      if (sourceNode.x < targetNode.x) {
        // Source is to the left of target
        startX = sourceNode.x + sourceNode.width / 2;
        startY = sourceNode.y;
        endX = targetNode.x - targetNode.width / 2;
        endY = targetNode.y;
      } else if (sourceNode.x > targetNode.x) {
        // Source is to the right of target (back loop)
        startX = sourceNode.x - sourceNode.width / 2;
        startY = sourceNode.y + 10;
        endX = targetNode.x + targetNode.width / 2;
        endY = targetNode.y + 10;
      } else {
        // Same column
        startX = sourceNode.x;
        startY = sourceNode.y + (sourceNode.y < targetNode.y ? sourceNode.height / 2 : -sourceNode.height / 2);
        endX = targetNode.x;
        endY = targetNode.y + (sourceNode.y < targetNode.y ? -targetNode.height / 2 : targetNode.height / 2);
      }

      // Cubic Bezier curve control points
      const dx = endX - startX;
      const dy = endY - startY;
      const midX = Math.round((startX + endX) / 2);
      const midY = Math.round((startY + endY) / 2);

      let pathD: string;
      if (sourceNode.column === targetNode.column) {
        const loopOffset = 40;
        pathD = `M ${startX} ${startY} C ${startX + loopOffset} ${startY + dy * 0.25}, ${endX + loopOffset} ${endY - dy * 0.25}, ${endX} ${endY}`;
      } else {
        pathD = `M ${startX} ${startY} C ${startX + dx * 0.5} ${startY}, ${endX - dx * 0.5} ${endY}, ${endX} ${endY}`;
      }

      edges.push({
        from: conn.from,
        to: conn.to,
        relation: conn.relation,
        count: conn.count,
        startX,
        startY,
        endX,
        endY,
        midX,
        midY,
        pathD,
      });
    }
  }

  return { nodes, edges, width, height, hiddenCount };
}

export interface ModuleMapProps {
  architecture: TourArchitecture;
}

export const ModuleMap: React.FC<ModuleMapProps> = ({ architecture }) => {
  const [activeModuleId, setActiveModuleId] = useState<string | null>(null);

  const { modules = [], connections = [] } = architecture;

  const layout = useMemo(() => {
    return computeModuleLayout(modules, connections, 720, 320);
  }, [modules, connections]);

  const activeModule = useMemo(() => {
    if (!activeModuleId) return null;
    return modules.find((m) => m.id === activeModuleId || m.label === activeModuleId) || null;
  }, [modules, activeModuleId]);

  // Compute text summary for active module connections
  const activeModuleConnectionText = useMemo(() => {
    if (!activeModule) return 'Hover or select a module to view connections';

    const outgoing = connections.filter(
      (c) => c.from === activeModule.label || c.from === activeModule.id
    );
    const incoming = connections.filter(
      (c) => c.to === activeModule.label || c.to === activeModule.id
    );

    const parts: string[] = [];
    if (outgoing.length > 0) {
      const outDesc = outgoing.map((o) => `${o.to} (${o.count})`).join(', ');
      parts.push(`imports ${outDesc}`);
    }
    if (incoming.length > 0) {
      const inDesc = incoming.map((i) => `${i.from} (${i.count})`).join(', ');
      parts.push(`imported by ${inDesc}`);
    }

    if (parts.length === 0) {
      return 'no cross-module connections';
    }
    return parts.join(' · ');
  }, [activeModule, connections]);

  if (modules.length === 0) {
    return (
      <div className="p-4 rounded-lg border border-theme-border bg-theme-surface text-center text-theme-text-muted text-xs">
        No module boundaries detected.
      </div>
    );
  }

  return (
    <div className="space-y-3 min-w-0 max-w-full">
      {/* 1. Horizontally scrollable container on small viewports */}
      <div
        className="w-full max-w-full overflow-x-auto overflow-y-hidden rounded-lg border border-theme-border bg-theme-surface p-2"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        <div className="min-w-[620px]">
          <svg
            viewBox={`0 0 ${layout.width} ${layout.height}`}
            className="w-full h-auto block select-none"
            aria-label="Module dependency map"
          >
            <defs>
              {/* Arrowhead marker for normal edges */}
              <marker
                id="tour-module-arrow"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 9 5 L 0 9 z" fill="var(--theme-text-muted)" />
              </marker>

              {/* Arrowhead marker for active/highlighted edge */}
              <marker
                id="tour-module-arrow-active"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 9 5 L 0 9 z" fill="var(--theme-accent)" />
              </marker>
            </defs>

            {/* Render Edges */}
            <g className="edges" aria-hidden="true">
              {layout.edges.map((edge, idx) => {
                const isEdgeActive =
                  activeModuleId &&
                  (edge.from === activeModuleId || edge.to === activeModuleId);
                const isAnyActive = Boolean(activeModuleId);
                const opacity = isEdgeActive ? 1 : isAnyActive ? 0.15 : 0.65;
                const strokeColor = isEdgeActive
                  ? 'var(--theme-accent)'
                  : 'var(--theme-border)';

                return (
                  <g
                    key={`edge-${edge.from}-${edge.to}-${idx}`}
                    style={{ opacity, transition: 'opacity 0.2s' }}
                    data-testid="module-edge"
                    data-from={edge.from}
                    data-to={edge.to}
                    data-count={edge.count}
                  >
                    <path
                      d={edge.pathD}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={isEdgeActive ? 2.5 : 1.75}
                      data-testid={`module-edge-${edge.from}-${edge.to}`}
                      markerEnd={
                        isEdgeActive
                          ? 'url(#tour-module-arrow-active)'
                          : 'url(#tour-module-arrow)'
                      }
                    />

                    {/* Count label if count > 1 */}
                    {edge.count > 1 && (
                      <g
                        transform={`translate(${edge.midX}, ${edge.midY})`}
                        data-testid={`edge-count-${edge.from}-${edge.to}`}
                      >
                        <circle
                          r="10"
                          fill="var(--theme-surface)"
                          stroke={strokeColor}
                          strokeWidth="1.5"
                        />
                        <text
                          textAnchor="middle"
                          dominantBaseline="central"
                          fill="var(--theme-text)"
                          fontSize="10"
                          fontFamily="var(--font-jetbrains-mono), monospace"
                          fontWeight="600"
                        >
                          {edge.count}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </g>

            {/* Render Nodes */}
            <g className="nodes">
              {layout.nodes.map((node) => {
                const isNodeActive = activeModuleId === node.label || activeModuleId === node.id;
                const isAnyActive = Boolean(activeModuleId);
                const isConnectedToActive =
                  activeModuleId &&
                  layout.edges.some(
                    (e) =>
                      (e.from === activeModuleId && e.to === node.label) ||
                      (e.to === activeModuleId && e.from === node.label)
                  );

                const opacity =
                  isNodeActive || isConnectedToActive
                    ? 1
                    : isAnyActive
                      ? 0.25
                      : 1;

                const nodeX = node.x - node.width / 2;
                const nodeY = node.y - node.height / 2;

                return (
                  <g
                    key={`node-${node.id}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`${node.label} module, ${node.fileCount} files`}
                    onClick={() =>
                      setActiveModuleId((prev) => (prev === node.label ? null : node.label))
                    }
                    onMouseEnter={() => setActiveModuleId(node.label)}
                    onMouseLeave={() => setActiveModuleId(null)}
                    onFocus={() => setActiveModuleId(node.label)}
                    onBlur={() => setActiveModuleId(null)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setActiveModuleId((prev) => (prev === node.label ? null : node.label));
                      }
                    }}
                    style={{
                      opacity,
                      transition: 'opacity 0.2s',
                      cursor: 'pointer',
                      outline: 'none',
                    }}
                    data-testid={`module-node-${node.label}`}
                    data-label={node.label}
                  >
                    {/* Node rectangle */}
                    <rect
                      x={nodeX}
                      y={nodeY}
                      width={node.width}
                      height={node.height}
                      rx="8"
                      ry="8"
                      fill="var(--theme-surface-active)"
                      stroke={isNodeActive ? 'var(--theme-accent)' : 'var(--theme-border)'}
                      strokeWidth={isNodeActive ? 2 : 1}
                      filter={
                        isNodeActive
                          ? 'drop-shadow(0 0 6px color-mix(in srgb, var(--theme-accent) 40%, transparent))'
                          : undefined
                      }
                    />

                    {/* Node Icon */}
                    <g transform={`translate(${nodeX + 10}, ${nodeY + node.height / 2 - 7})`}>
                      <rect width="14" height="14" rx="2" fill="none" stroke="var(--theme-text-muted)" strokeWidth="1.2" />
                    </g>

                    {/* Node label */}
                    <text
                      x={nodeX + 30}
                      y={nodeY + node.height / 2 - 2}
                      dominantBaseline="central"
                      fill="var(--theme-text)"
                      fontSize="12"
                      fontWeight="600"
                      fontFamily="var(--font-inter), sans-serif"
                    >
                      <title>{node.label}</title>
                      {node.label.length > 20 ? `${node.label.slice(0, 18)}…` : node.label}
                    </text>

                    {/* Count badge */}
                    <g transform={`translate(${nodeX + node.width - 24}, ${nodeY + node.height / 2 - 8})`}>
                      <rect width="18" height="16" rx="4" fill="var(--theme-surface)" stroke="var(--theme-border)" strokeWidth="1" />
                      <text
                        x="9"
                        y="9"
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill="var(--theme-text-muted)"
                        fontSize="9"
                        fontFamily="var(--font-jetbrains-mono), monospace"
                        fontWeight="600"
                      >
                        {node.fileCount}
                      </text>
                    </g>
                  </g>
                );
              })}
            </g>
          </svg>
        </div>
      </div>

      {/* 2. Dynamic Info Line Below the Map */}
      <div
        className="px-3 py-2 rounded-md border border-theme-border bg-theme-surface-active text-xs text-theme-text-muted flex items-center justify-between min-h-[36px]"
        data-testid="module-info-line"
      >
        <div className="flex items-center gap-1.5 truncate">
          {activeModule ? (
            <>
              <span className="font-semibold text-theme-text">{activeModule.label}</span>
              <span>·</span>
              <span>
                {activeModule.fileCount} {activeModule.fileCount === 1 ? 'file' : 'files'}
              </span>
              <span>·</span>
              <span>{activeModule.role || 'Module'}</span>
              <span>·</span>
              <span className="text-theme-text">{activeModuleConnectionText}</span>
            </>
          ) : (
            <span className="italic">Hover or select a module to view connections</span>
          )}
        </div>

        {layout.hiddenCount > 0 && (
          <span className="text-xs text-theme-text-muted shrink-0 ml-2">
            Showing top 40 modules ({layout.hiddenCount} hidden)
          </span>
        )}
      </div>

      {/* 3. Accessible Text List Fallback */}
      <div className="border-t border-theme-border pt-3 mt-3" data-testid="module-text-list">
        <h4 className="font-medium text-xs uppercase tracking-wider text-theme-text-muted mb-2">
          Module Details ({modules.length})
        </h4>
        <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 text-xs">
          {modules.map((mod) => {
            const outgoing = connections.filter(
              (c) => c.from === mod.label || c.from === mod.id
            );
            const incoming = connections.filter(
              (c) => c.to === mod.label || c.to === mod.id
            );

            return (
              <li
                key={mod.id || mod.label}
                className="p-2 rounded border border-theme-border bg-theme-surface space-y-1"
              >
                <div className="flex items-center justify-between gap-2 font-semibold text-theme-text min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Box className="w-3.5 h-3.5 text-theme-text-muted shrink-0" aria-hidden="true" />
                    <span className="truncate" title={mod.label}>{mod.label}</span>
                  </div>
                  <span className="text-theme-text-muted font-mono text-xs tabular-nums shrink-0">
                    {mod.fileCount} {mod.fileCount === 1 ? 'file' : 'files'}
                  </span>
                </div>
                <div className="text-xs text-theme-text-muted">
                  {mod.role || 'Feature module'}
                </div>
                {outgoing.length > 0 && (
                  <div className="text-xs text-theme-text-muted flex flex-wrap items-center gap-1">
                    <span>Imports:</span>
                    {outgoing.map((o, idx) => (
                      <span key={idx} className="inline-flex items-center gap-0.5">
                        <span>{mod.label}</span>
                        <span>{o.relation || 'imports'}</span>
                        <span className="font-medium text-theme-text">{o.to}</span>
                        <span>· {o.count}</span>
                        {idx < outgoing.length - 1 && <span>,</span>}
                      </span>
                    ))}
                  </div>
                )}
                {incoming.length > 0 && (
                  <div className="text-xs text-theme-text-muted">
                    Imported by: {incoming.map((i) => `${i.from} (${i.count})`).join(', ')}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
};
