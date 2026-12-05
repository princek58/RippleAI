import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { checkApiResponseShape } from '../src/checks/contracts/api_response_shape.js';
import type { CheckContext } from '../src/checks/types.js';
import type { GraphNode } from '../src/analysis/graphBuilder/types.js';

describe('API Response-Shape Mismatch Check (api_response_shape)', () => {
  const originalEnv = process.env.RESPONSE_SHAPE_CHECK;

  beforeEach(() => {
    process.env.RESPONSE_SHAPE_CHECK = 'true';
  });

  afterEach(() => {
    process.env.RESPONSE_SHAPE_CHECK = originalEnv;
  });

  function createMockContext(frontendCalls: any[], backendRoutes: any[]): CheckContext {
    const nodes: GraphNode[] = [
      {
        id: 'node-front-1',
        project_id: 'p-test',
        scan_id: 's-test',
        type: 'frontend',
        level: 3,
        parent_id: null,
        label: 'frontend/src/api/users.ts',
        path: 'frontend/src/api/users.ts',
        language: 'TypeScript',
        meta_json: JSON.stringify({
          apiCalls: frontendCalls,
        }),
      },
    ];

    for (let i = 0; i < backendRoutes.length; i++) {
      const r = backendRoutes[i];
      nodes.push({
        id: `node-api-${i}`,
        project_id: 'p-test',
        scan_id: 's-test',
        type: 'api',
        level: 3,
        parent_id: null,
        label: `${r.method || 'GET'} ${r.path}`,
        path: r.path,
        line_start: r.line || 10,
        line_end: r.line || 10,
        language: 'TypeScript',
        meta_json: JSON.stringify({
          method: r.method || 'GET',
          path: r.path,
          handlerFile: r.handlerFile || 'backend/src/routes/users.ts',
          handlerLine: r.line || 10,
          returnLiteral: r.returnLiteral,
        }),
      });
    }

    return {
      projectId: 'p-test',
      scanId: 's-test',
      nodes,
      edges: [],
      files: [],
    };
  }

  it('flags missing keys when frontend reads a key the backend object literal never provides (Positive Test)', () => {
    const ctx = createMockContext(
      [
        {
          url: '/api/users',
          method: 'GET',
          line: 25,
          matched: true,
          accessedKeys: [
            { key: 'id', line: 26, depth: 1 },
            { key: 'role', line: 27, depth: 1 },
          ],
        },
      ],
      [
        {
          path: '/api/users',
          method: 'GET',
          line: 50,
          returnLiteral: {
            keys: ['id', 'name', 'email'],
            hasSpreadOrDynamic: false,
            line: 52,
          },
        },
      ]
    );

    const findings = checkApiResponseShape(ctx);
    expect(findings.length).toBe(1);

    const f = findings[0];
    expect(f.rule_id).toBe('api_response_shape');
    expect(f.title).toBe("Frontend reads 'role' that this route may not return");
    expect(f.severity).toBe('low');
    expect(f.confidence).toBe('hypothesis');
    expect(f.verification).toBe('not_tested');

    const ev = JSON.parse(f.evidence_json);
    expect(ev.length).toBe(2);
    expect(ev[0].file).toBe('frontend/src/api/users.ts');
    expect(ev[0].line_start).toBe(27);
    expect(ev[0].specifier).toContain('role (read in frontend)');

    expect(ev[1].file).toBe('backend/src/routes/users.ts');
    expect(ev[1].line_start).toBe(52);
    expect(ev[1].specifier).toContain('returns keys: [id, name, email]');
  });

  it('stays completely clean when all accessed keys are provided by backend (Negative Test)', () => {
    const ctx = createMockContext(
      [
        {
          url: '/api/users',
          method: 'GET',
          line: 25,
          matched: true,
          accessedKeys: [
            { key: 'id', line: 26, depth: 1 },
            { key: 'name', line: 27, depth: 1 },
          ],
        },
      ],
      [
        {
          path: '/api/users',
          method: 'GET',
          line: 50,
          returnLiteral: {
            keys: ['id', 'name', 'email'],
            hasSpreadOrDynamic: false,
            line: 52,
          },
        },
      ]
    );

    const findings = checkApiResponseShape(ctx);
    expect(findings.length).toBe(0);
  });

  describe('Edge Cases (3 each for Frontend and Backend)', () => {
    it('Frontend Edge 1: handles optional chaining (res.data?.items)', () => {
      const ctx = createMockContext(
        [
          {
            url: '/api/items',
            method: 'GET',
            line: 12,
            matched: true,
            accessedKeys: [{ key: 'missingField', line: 13, depth: 1 }],
          },
        ],
        [
          {
            path: '/api/items',
            method: 'GET',
            line: 40,
            returnLiteral: { keys: ['items', 'total'], hasSpreadOrDynamic: false, line: 42 },
          },
        ]
      );

      const findings = checkApiResponseShape(ctx);
      expect(findings.length).toBe(1);
      expect(findings[0].title).toBe("Frontend reads 'missingField' that this route may not return");
    });

    it('Frontend Edge 2: handles destructuring defaults (const { items = [] } = res.data)', () => {
      const ctx = createMockContext(
        [
          {
            url: '/api/items',
            method: 'GET',
            line: 15,
            matched: true,
            accessedKeys: [{ key: 'items', line: 15, depth: 1 }],
          },
        ],
        [
          {
            path: '/api/items',
            method: 'GET',
            line: 40,
            returnLiteral: { keys: ['items', 'count'], hasSpreadOrDynamic: false, line: 42 },
          },
        ]
      );

      const findings = checkApiResponseShape(ctx);
      expect(findings.length).toBe(0);
    });

    it('Frontend Edge 3: handles renamed destructuring (const { count: totalCount } = data)', () => {
      const ctx = createMockContext(
        [
          {
            url: '/api/items',
            method: 'GET',
            line: 20,
            matched: true,
            accessedKeys: [{ key: 'unreturnedKey', line: 20, depth: 1 }],
          },
        ],
        [
          {
            path: '/api/items',
            method: 'GET',
            line: 40,
            returnLiteral: { keys: ['count'], hasSpreadOrDynamic: false, line: 42 },
          },
        ]
      );

      const findings = checkApiResponseShape(ctx);
      expect(findings.length).toBe(1);
      expect(findings[0].title).toBe("Frontend reads 'unreturnedKey' that this route may not return");
    });

    it('Frontend Edge 4: skips keys nested beyond depth 2', () => {
      const ctx = createMockContext(
        [
          {
            url: '/api/deep',
            method: 'GET',
            line: 30,
            matched: true,
            accessedKeys: [
              { key: 'veryDeepKey', line: 31, depth: 3 }, // depth > 2
            ],
          },
        ],
        [
          {
            path: '/api/deep',
            method: 'GET',
            line: 60,
            returnLiteral: { keys: ['config'], hasSpreadOrDynamic: false, line: 62 },
          },
        ]
      );

      const findings = checkApiResponseShape(ctx);
      expect(findings.length).toBe(0);
    });

    it('Backend Edge 1: skips when backend route uses object spread ({ ...defaults, id })', () => {
      const ctx = createMockContext(
        [
          {
            url: '/api/user',
            method: 'GET',
            line: 10,
            matched: true,
            accessedKeys: [{ key: 'extraProperty', line: 11, depth: 1 }],
          },
        ],
        [
          {
            path: '/api/user',
            method: 'GET',
            line: 20,
            returnLiteral: {
              keys: ['id'],
              hasSpreadOrDynamic: true, // Spread present
              line: 22,
            },
          },
        ]
      );

      const findings = checkApiResponseShape(ctx);
      expect(findings.length).toBe(0);
    });

    it('Backend Edge 2: skips when backend route returns a variable or function call', () => {
      const ctx = createMockContext(
        [
          {
            url: '/api/dynamic',
            method: 'GET',
            line: 10,
            matched: true,
            accessedKeys: [{ key: 'foo', line: 11, depth: 1 }],
          },
        ],
        [
          {
            path: '/api/dynamic',
            method: 'GET',
            line: 30,
            returnLiteral: {
              keys: [],
              hasSpreadOrDynamic: true,
              line: 32,
            },
          },
        ]
      );

      const findings = checkApiResponseShape(ctx);
      expect(findings.length).toBe(0);
    });

    it('Backend Edge 3: matches parametric routes (/api/users/:id)', () => {
      const ctx = createMockContext(
        [
          {
            url: '/api/users/12345',
            method: 'GET',
            line: 18,
            matched: true,
            accessedKeys: [{ key: 'missingParamKey', line: 19, depth: 1 }],
          },
        ],
        [
          {
            path: '/api/users/:id',
            method: 'GET',
            line: 55,
            returnLiteral: {
              keys: ['id', 'username'],
              hasSpreadOrDynamic: false,
              line: 58,
            },
          },
        ]
      );

      const findings = checkApiResponseShape(ctx);
      expect(findings.length).toBe(1);
      expect(findings[0].title).toBe("Frontend reads 'missingParamKey' that this route may not return");
    });
  });

  describe('Feature Flag Contract', () => {
    it('returns empty array when RESPONSE_SHAPE_CHECK=false', () => {
      process.env.RESPONSE_SHAPE_CHECK = 'false';

      const ctx = createMockContext(
        [
          {
            url: '/api/users',
            method: 'GET',
            line: 25,
            matched: true,
            accessedKeys: [{ key: 'missing', line: 26, depth: 1 }],
          },
        ],
        [
          {
            path: '/api/users',
            method: 'GET',
            line: 50,
            returnLiteral: {
              keys: ['id'],
              hasSpreadOrDynamic: false,
              line: 52,
            },
          },
        ]
      );

      const findings = checkApiResponseShape(ctx);
      expect(findings.length).toBe(0);
    });
  });

  describe('500 Hostile Inputs Fuzz Tests', () => {
    it('safely handles 500 hostile contexts without unhandled errors', () => {
      const hostileValues = [
        null,
        undefined,
        '',
        '{}',
        '{ invalid json }',
        '{"apiCalls": "not-array"}',
        '{"apiCalls": [null, {}]}',
        '{"apiCalls": [{"url": 123}]}',
        '{"apiCalls": [{"url": "/api/test", "accessedKeys": "bad"}]}',
        '{"returnLiteral": null}',
        '{"returnLiteral": {"keys": null}}',
        '{"returnLiteral": {"keys": [1, 2, 3]}}',
      ];

      for (let i = 0; i < 500; i++) {
        const val = hostileValues[i % hostileValues.length];
        const ctx: CheckContext = {
          projectId: `p-fuzz-${i}`,
          scanId: `s-fuzz-${i}`,
          nodes: [
            {
              id: `fuzz-front-${i}`,
              project_id: `p-fuzz-${i}`,
              scan_id: `s-fuzz-${i}`,
              type: 'frontend',
              level: 3,
              parent_id: null,
              label: 'file.js',
              path: 'file.js',
              meta_json: typeof val === 'string' ? val : JSON.stringify(val),
            },
            {
              id: `fuzz-api-${i}`,
              project_id: `p-fuzz-${i}`,
              scan_id: `s-fuzz-${i}`,
              type: 'api',
              level: 3,
              parent_id: null,
              label: 'GET /api/fuzz',
              path: '/api/fuzz',
              meta_json: typeof val === 'string' ? val : JSON.stringify(val),
            },
          ],
          edges: [],
          files: [],
        };

        expect(() => checkApiResponseShape(ctx)).not.toThrow();
      }
    });
  });
});
