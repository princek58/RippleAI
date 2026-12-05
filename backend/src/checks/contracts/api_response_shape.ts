/**
 * backend/src/checks/contracts/api_response_shape.ts
 *
 * Checks for contract mismatches where frontend API calls access/destructure
 * property keys that the matched backend Express route handler literal response does not provide.
 */

import crypto from 'node:crypto';
import path from 'node:path';
import type { CheckContext, CheckFinding } from '../types.js';

export function checkApiResponseShape(context: CheckContext): CheckFinding[] {
  if (process.env.RESPONSE_SHAPE_CHECK === 'false') {
    return [];
  }

  const { projectId, scanId, nodes } = context;
  const findings: CheckFinding[] = [];

  // Find all backend API nodes
  const apiNodes = nodes.filter((n) => n.type === 'api');

  const checkMethodMatch = (apiMethod: string, callMethod: string): boolean => {
    return apiMethod === 'ANY' || apiMethod === callMethod;
  };

  for (const node of nodes) {
    if (node.level !== 3 || !node.meta_json) continue;

    let meta: any;
    try {
      meta = JSON.parse(node.meta_json);
    } catch {
      continue;
    }

    if (!meta || typeof meta !== 'object' || !Array.isArray(meta.apiCalls) || meta.apiCalls.length === 0) {
      continue;
    }

    const frontFile = node.path;

    for (const call of meta.apiCalls) {
      if (!call || typeof call !== 'object') continue;
      // Must be a static string URL with accessed keys
      if (!call.url || typeof call.url !== 'string') continue;
      if (!Array.isArray(call.accessedKeys) || call.accessedKeys.length === 0) continue;

      const trimmedUrl = call.url.trim();
      if (trimmedUrl.startsWith('http://') || trimmedUrl.startsWith('https://')) {
        continue;
      }

      const callMethod = (call.method || 'GET').toUpperCase();
      const normUrl = trimmedUrl.replace(/\/+$/, '') || '/';

      const candidateUrls = [normUrl];
      if (!normUrl.startsWith('/api') && apiNodes.some((a) => a.path.startsWith('/api'))) {
        candidateUrls.push(path.posix.join('/api', normUrl));
      }

      let matchedApiNode: any = null;

      for (const cand of candidateUrls) {
        // 1. Exact match
        const exact = apiNodes.find((api) => {
          let apiMethod = 'ANY';
          try {
            const m = JSON.parse(api.meta_json || '{}');
            if (m.method) apiMethod = m.method.toUpperCase();
          } catch {}
          const normApiPath = api.path.trim().replace(/\/+$/, '') || '/';
          return normApiPath === cand && checkMethodMatch(apiMethod, callMethod);
        });
        if (exact) {
          matchedApiNode = exact;
          break;
        }

        // 2. Parametric match
        const param = apiNodes.find((api) => {
          if (!api.path.includes(':')) return false;
          let apiMethod = 'ANY';
          try {
            const m = JSON.parse(api.meta_json || '{}');
            if (m.method) apiMethod = m.method.toUpperCase();
          } catch {}
          if (!checkMethodMatch(apiMethod, callMethod)) return false;
          const regexStr = '^' + api.path.replace(/:[a-zA-Z0-9_]+/g, '[^/]+') + '$';
          return new RegExp(regexStr).test(cand);
        });
        if (param) {
          matchedApiNode = param;
          break;
        }
      }

      if (!matchedApiNode) continue;

      let apiMeta: any = {};
      try {
        apiMeta = JSON.parse(matchedApiNode.meta_json || '{}');
      } catch {}

      if (!apiMeta || typeof apiMeta !== 'object') continue;

      const returnLiteral = apiMeta.returnLiteral;
      // Skip if route does not return an analyzed static object literal
      if (!returnLiteral || !Array.isArray(returnLiteral.keys)) continue;

      // Skip when handler returns spreads, dynamic keys, or multiple unknown paths
      if (returnLiteral.hasSpreadOrDynamic) continue;

      const backendKeys: string[] = returnLiteral.keys;
      const backendFile = apiMeta.handlerFile || matchedApiNode.path;
      const backendLine = returnLiteral.line || matchedApiNode.line_start || 1;
      const routePath = matchedApiNode.path;

      for (const acc of call.accessedKeys) {
        if (!acc || typeof acc !== 'object' || typeof acc.key !== 'string') continue;
        // Skip keys nested beyond depth 2
        if (acc.depth > 2) continue;

        // Flag missing keys: backend object literal does not contain this property
        if (!backendKeys.includes(acc.key)) {
          const evidence = [
            {
              file: frontFile,
              line_start: acc.line || call.line || 1,
              line_end: acc.line || call.line || 1,
              specifier: `${acc.key} (read in frontend)`,
              backendRoute: routePath,
              accessedKey: acc.key,
            },
            {
              file: backendFile,
              line_start: backendLine,
              line_end: backendLine,
              specifier: `${callMethod} ${routePath} returns keys: [${backendKeys.join(', ')}]`,
            },
          ];

          findings.push({
            id: crypto.randomUUID(),
            project_id: projectId,
            scan_id: scanId,
            rule_id: 'api_response_shape' as any,
            title: `Frontend reads '${acc.key}' that this route may not return`,
            summary: `Frontend in ${frontFile}:${acc.line || call.line || 1} accesses property "${acc.key}" on the response of "${callMethod} ${routePath}", but the backend route handler in ${backendFile}:${backendLine} returns an object literal without this key.`,
            severity: 'low',
            confidence: 'hypothesis',
            verification: 'not_tested',
            evidence_json: JSON.stringify(evidence),
            node_ids_json: JSON.stringify([node.id, matchedApiNode.id]),
            likely_cause: `Frontend expects property "${acc.key}" in the response payload, but the backend route handler explicitly defines keys: [${backendKeys.join(', ')}].`,
            not_confirmed: 'A response transformer, serializer, or runtime middleware may attach this property dynamically.',
          });
        }
      }
    }
  }

  return findings;
}
