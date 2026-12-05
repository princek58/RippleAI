/**
 * backend/src/analysis/parser/responseShapeExtractor.ts
 *
 * Extracts:
 * 1. Frontend response property accesses and destructuring from fetch/axios calls.
 * 2. Backend Express route handler literal return object keys.
 */

import { Node, SyntaxKind, type CallExpression, type ObjectBindingPattern } from 'ts-morph';
import type { ResponseAccessKey, RouteReturnLiteral } from './types.js';

/**
 * Extracts accessed property keys on the response of a fetch or axios call expression.
 * Capped at depth 2 (depth > 2 is skipped).
 */
export function extractAccessedKeysFromCall(callExpr: CallExpression): ResponseAccessKey[] {
  const accessed: ResponseAccessKey[] = [];
  const visitedKeys = new Set<string>();

  const addKey = (key: string, line: number, depth: number) => {
    if (!key || depth > 2) return;
    const compound = `${key}:${line}:${depth}`;
    if (visitedKeys.has(compound)) return;
    visitedKeys.add(compound);
    accessed.push({ key, line, depth });
  };

  const extractFromBindingPattern = (pattern: ObjectBindingPattern, baseDepth: number) => {
    for (const elem of pattern.getElements()) {
      const propNode = elem.getPropertyNameNode();
      const nameNode = elem.getNameNode();
      const rawKey = propNode ? propNode.getText().trim() : nameNode.getText().trim();
      const line = elem.getStartLineNumber();

      if (rawKey && !rawKey.startsWith('...')) {
        addKey(rawKey, line, baseDepth);
      }

      // If nested destructuring: const { user: { name } } = data
      if (Node.isObjectBindingPattern(nameNode) && baseDepth < 2) {
        extractFromBindingPattern(nameNode, baseDepth + 1);
      }
    }
  };

  // Determine enclosing function or source file scope
  const scope =
    callExpr.getFirstAncestorByKind(SyntaxKind.FunctionDeclaration) ||
    callExpr.getFirstAncestorByKind(SyntaxKind.ArrowFunction) ||
    callExpr.getFirstAncestorByKind(SyntaxKind.FunctionExpression) ||
    callExpr.getFirstAncestorByKind(SyntaxKind.MethodDeclaration) ||
    callExpr.getSourceFile();

  if (!scope) return accessed;

  // Pattern 1: Direct destructuring on assignment:
  // const { a, b } = await (await fetch(...)).json()
  // const { data } = await axios.get(...)
  let parent = callExpr.getParent();
  if (Node.isAwaitExpression(parent)) {
    parent = parent.getParent();
  }

  let assignedVarName: string | null = null;

  if (parent && Node.isVariableDeclaration(parent)) {
    const nameNode = parent.getNameNode();
    if (Node.isObjectBindingPattern(nameNode)) {
      extractFromBindingPattern(nameNode, 1);
    } else if (Node.isIdentifier(nameNode)) {
      assignedVarName = nameNode.getText().trim();
    }
  }

  // If assigned to a variable (e.g. const res = await fetch(...)), look for usages in scope
  if (assignedVarName) {
    const references = scope.getDescendantsOfKind(SyntaxKind.Identifier).filter((id) => {
      return id.getText() === assignedVarName && id !== parent?.getFirstDescendantByKind(SyntaxKind.Identifier);
    });

    for (const ref of references) {
      const refParent = ref.getParent();
      if (!refParent) continue;

      // Check: const data = await res.json() OR const { a, b } = await res.json()
      if (Node.isPropertyAccessExpression(refParent) && refParent.getName() === 'json') {
        const jsonCall = refParent.getParent();
        if (jsonCall && Node.isCallExpression(jsonCall)) {
          let jsonAssignParent = jsonCall.getParent();
          if (Node.isAwaitExpression(jsonAssignParent)) {
            jsonAssignParent = jsonAssignParent.getParent();
          }
          if (jsonAssignParent && Node.isVariableDeclaration(jsonAssignParent)) {
            const jsonNameNode = jsonAssignParent.getNameNode();
            if (Node.isObjectBindingPattern(jsonNameNode)) {
              extractFromBindingPattern(jsonNameNode, 1);
            } else if (Node.isIdentifier(jsonNameNode)) {
              const dataVar = jsonNameNode.getText().trim();
              inspectDataVarUsages(scope, dataVar, addKey, extractFromBindingPattern);
            }
          }
        }
      }

      // Check for axios response: res.data
      if (Node.isPropertyAccessExpression(refParent) && refParent.getName() === 'data') {
        let dataAssignParent = refParent.getParent();
        if (Node.isVariableDeclaration(dataAssignParent)) {
          const dNameNode = dataAssignParent.getNameNode();
          if (Node.isObjectBindingPattern(dNameNode)) {
            extractFromBindingPattern(dNameNode, 1);
          } else if (Node.isIdentifier(dNameNode)) {
            const dataVar = dNameNode.getText().trim();
            inspectDataVarUsages(scope, dataVar, addKey, extractFromBindingPattern);
          }
        } else if (Node.isPropertyAccessExpression(dataAssignParent)) {
          // res.data.fieldName
          const key = dataAssignParent.getName();
          addKey(key, dataAssignParent.getStartLineNumber(), 1);
        }
      }
    }
  }

  // Pattern 3: Promise chains: .then((res) => res.json()).then(({ a, b }) => ...)
  const chainCall = callExpr.getParent();
  if (chainCall && Node.isPropertyAccessExpression(chainCall) && chainCall.getName() === 'then') {
    const thenCall = chainCall.getParent();
    if (thenCall && Node.isCallExpression(thenCall)) {
      const thenArgs = thenCall.getArguments();
      if (thenArgs.length > 0) {
        const callback = thenArgs[0];
        if (Node.isArrowFunction(callback) || Node.isFunctionExpression(callback)) {
          const params = callback.getParameters();
          if (params.length > 0) {
            const param0 = params[0];
            const pNameNode = param0.getNameNode();
            if (Node.isObjectBindingPattern(pNameNode)) {
              extractFromBindingPattern(pNameNode, 1);
            } else if (Node.isIdentifier(pNameNode)) {
              inspectDataVarUsages(callback, pNameNode.getText().trim(), addKey, extractFromBindingPattern);
            }
          }
        }
      }
    }
  }

  return accessed;
}

function inspectDataVarUsages(
  scope: Node,
  dataVarName: string,
  addKey: (key: string, line: number, depth: number) => void,
  extractFromBindingPattern: (pattern: ObjectBindingPattern, baseDepth: number) => void
) {
  const identifiers = scope.getDescendantsOfKind(SyntaxKind.Identifier).filter((id) => id.getText() === dataVarName);
  for (const id of identifiers) {
    const parent = id.getParent();
    if (!parent) continue;

    // Destructuring: const { x, y } = data
    if (Node.isVariableDeclaration(parent) && parent.getInitializer() === id) {
      const nameNode = parent.getNameNode();
      if (Node.isObjectBindingPattern(nameNode)) {
        extractFromBindingPattern(nameNode, 1);
      }
    }

    // Property access: data.x or data?.x
    if (Node.isPropertyAccessExpression(parent) && parent.getExpression() === id) {
      const key = parent.getName();
      const line = parent.getStartLineNumber();

      // Check depth 2: data.x.y
      const grandParent = parent.getParent();
      if (grandParent && Node.isPropertyAccessExpression(grandParent) && grandParent.getExpression() === parent) {
        // Depth 2
        addKey(key, line, 1);
        // Check if there is a depth 3: data.x.y.z
        const greatGrandParent = grandParent.getParent();
        if (greatGrandParent && Node.isPropertyAccessExpression(greatGrandParent) && greatGrandParent.getExpression() === grandParent) {
          // Depth 3: skip nested paths beyond depth 2
          continue;
        }
      } else {
        addKey(key, line, 1);
      }
    }
  }
}

/**
 * Extracts literal object return keys from an Express route handler call expression.
 * If the handler returns variables, spreads, function calls, or multiple contradictory returns,
 * returns { keys: [], hasSpreadOrDynamic: true, line }.
 */
export function extractRouteReturnLiteral(routeCall: CallExpression): RouteReturnLiteral | null {
  const args = routeCall.getArguments();
  if (args.length < 2) return null;

  // The last argument is typically the route handler
  const handler = args[args.length - 1];
  if (!Node.isArrowFunction(handler) && !Node.isFunctionExpression(handler)) {
    return null;
  }

  const calls = handler.getDescendantsOfKind(SyntaxKind.CallExpression);
  for (const call of calls) {
    const callExpr = call.getExpression();
    if (!Node.isPropertyAccessExpression(callExpr)) continue;

    const methodName = callExpr.getName();
    if (methodName !== 'json' && methodName !== 'send') continue;

    const caller = callExpr.getExpression();
    let isRes = false;
    if (caller.getText() === 'res') {
      isRes = true;
    } else if (Node.isCallExpression(caller)) {
      const statusExpr = caller.getExpression();
      if (Node.isPropertyAccessExpression(statusExpr) && statusExpr.getExpression().getText() === 'res') {
        isRes = true;
      }
    }

    if (!isRes) continue;

    const callArgs = call.getArguments();
    if (callArgs.length === 0) continue;

    const payload = callArgs[0];
    const line = call.getStartLineNumber();

    if (Node.isObjectLiteralExpression(payload)) {
      const keys: string[] = [];
      let hasSpreadOrDynamic = false;

      for (const prop of payload.getProperties()) {
        if (Node.isPropertyAssignment(prop) || Node.isShorthandPropertyAssignment(prop)) {
          const name = prop.getName();
          if (name) keys.push(name);
        } else if (Node.isSpreadAssignment(prop)) {
          hasSpreadOrDynamic = true;
        } else {
          hasSpreadOrDynamic = true;
        }
      }

      return {
        keys,
        hasSpreadOrDynamic,
        line,
      };
    } else {
      // Returned a variable, array, call, or primitive
      return {
        keys: [],
        hasSpreadOrDynamic: true,
        line,
      };
    }
  }

  return null;
}
