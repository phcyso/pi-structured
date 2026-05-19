/**
 * Auto-import resolver — parses a symbol body, detects all external
 * identifier references, and resolves them to project symbols or npm packages.
 *
 * This eliminates the need for the agent to manually specify imports.
 * The agent just writes the body, and imports are added automatically.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import * as ts from "typescript";
import type { CodeMap, ImportDecl } from "../types.js";
import { computeImportPath } from "./imports.js";

// ─── Built-in globals that should never be imported ──────────────

const JS_BUILTINS = new Set([
  // Globals
  "console", "process", "global", "globalThis", "undefined", "null",
  // Types
  "string", "number", "boolean", "void", "any", "never", "unknown",
  "bigint", "symbol", "object", "true", "false",
  // Constructors
  "Array", "Map", "Set", "WeakMap", "WeakSet", "Date", "RegExp",
  "Promise", "Error", "TypeError", "SyntaxError", "RangeError",
  "Object", "Function", "String", "Number", "Boolean", "Symbol",
  "BigInt", "Math", "JSON", "Intl", "Reflect", "Proxy",
  "ArrayBuffer", "DataView", "Uint8Array", "Int32Array", "Float64Array",
  "Buffer", "URL", "URLSearchParams", "FormData", "Headers",
  "Request", "Response", "AbortController", "AbortSignal",
  "crypto", "TextEncoder", "TextDecoder", "atob", "btoa",
  "parseInt", "parseFloat", "isNaN", "isFinite", "encodeURI",
  "decodeURI", "setTimeout", "setInterval", "clearTimeout", "clearInterval",
  "structuredClone", "fetch", "performance",
  // JS keywords used as identifiers in type positions
  "keyof", "typeof", "in", "of", "as", "new", "class", "function",
  "interface", "type", "enum", "const", "let", "var", "export",
  "import", "from", "default", "extends", "implements", "abstract",
  "static", "private", "public", "protected", "readonly",
  // React (must come from imports, but don't confuse with local)
]);

// ─── Public API ──────────────────────────────────────────────────

/**
 * Analyze a symbol body and determine what imports are needed.
 * Returns the full set of imports that should be present for this body
 * to compile correctly, combining with any existing imports.
 */
export function resolveAutoImports(
  body: string,
  existingImports: ImportDecl[],
  codeMap: CodeMap,
  projectDir: string,
): ImportDecl[] {
  const refs = extractExternalReferences(body);
  const newImports: ImportDecl[] = [...existingImports];

  for (const ref of refs) {
    // Skip if already imported
    if (isAlreadyImported(ref, existingImports)) continue;

    // Try to find in code map
    const resolved = resolveSymbol(ref, codeMap, projectDir);
    if (resolved) {
      // Avoid duplicate (same module path + same name)
      if (!newImports.some((imp) => imp.modulePath === resolved.modulePath &&
        imp.names.includes(ref))) {
        // Try to merge into an existing import from same module
        const existing = newImports.find((imp) => imp.modulePath === resolved.modulePath &&
          !imp.isDefault && !imp.isTypeOnly);
        if (existing) {
          if (!existing.names.includes(ref)) {
            existing.names.push(ref);
          }
        } else {
          newImports.push(resolved);
        }
      }
      continue;
    }

    // Try to find in package.json dependencies (npm packages)
    const pkgImport = resolveNpmPackage(ref, projectDir);
    if (pkgImport) {
      if (!newImports.some((imp) => imp.modulePath === pkgImport.modulePath && imp.isDefault)) {
        newImports.push(pkgImport);
      }
    }
  }

  return newImports;
}

// ─── Identifier extraction ───────────────────────────────────────

/**
 * Extract all externally-referenced identifiers from a TypeScript body.
 * Excludes: keywords, built-ins, locally-declared names, and the symbol itself.
 */
function extractExternalReferences(body: string): string[] {
  // Wrap in a function so we can parse it as a statement
  const sourceText = `function __scope__() {\n${body}\n}`;

  let sourceFile: ts.SourceFile;
  try {
    sourceFile = ts.createSourceFile("__body__.ts", sourceText, ts.ScriptTarget.Latest, true);
  } catch {
    return [];
  }

  const references = new Set<string>();
  const localDecls = new Set<string>();

  function visit(node: ts.Node): void {
    // Track local declarations
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      localDecls.add(node.name.text);
    }
    if (ts.isParameter(node) && ts.isIdentifier(node.name)) {
      localDecls.add(node.name.text);
    }
    if (ts.isFunctionDeclaration(node) && node.name) {
      localDecls.add(node.name.text);
    }
    if (ts.isClassDeclaration(node) && node.name) {
      localDecls.add(node.name.text);
    }
    if (ts.isInterfaceDeclaration(node) && node.name) {
      localDecls.add(node.name.text);
    }
    if (ts.isBindingElement(node) && ts.isIdentifier(node.name)) {
      localDecls.add(node.name.text);
    }
    // Catch clause
    if (ts.isCatchClause(node) && node.variableDeclaration && ts.isIdentifier(node.variableDeclaration.name)) {
      localDecls.add(node.variableDeclaration.name.text);
    }

    // Track references to identifiers
    if (ts.isIdentifier(node)) {
      const name = node.text;
      // Skip if it's a property access (obj.prop — only "obj" is a reference)
      const parent = node.parent;
      if (parent && ts.isPropertyAccessExpression(parent) && parent.name === node) {
        // This is the property part of obj.prop — skip
      } else if (parent && ts.isQualifiedName(parent) && parent.right === node) {
        // Qualified name like A.B — skip the 'B' part
      } else if (!ts.isDeclaration(node) && !ts.isTypeReferenceNode(parent)) {
        // Type references like `let x: User` — the User identifier is a declaration name
        // in the type reference node, not a regular reference. We handle type refs below.
      } else if (parent && ts.isTypeReferenceNode(parent) && parent.typeName === node) {
        // This IS a type reference — `User` in `let x: User`
        references.add(name);
      }

      // Also add non-declaration identifiers and type positions
      if (!ts.isDeclaration(node)) {
        // Check for import-like usage (already imported)
        // We also check: the identifier used in type position via TypeReference
        if (parent && !ts.isTypeReferenceNode(parent)) {
          references.add(name);
        }
        // Regular references (function calls, variable usage)
        if (parent && !ts.isPropertyAccessExpression(parent) &&
          !ts.isQualifiedName(parent)) {
          references.add(name);
        }
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);

  // Remove locally-declared names and built-ins
  const result: string[] = [];
  for (const ref of references) {
    if (localDecls.has(ref)) continue;
    if (JS_BUILTINS.has(ref)) continue;
    // Skip single-character names (likely generics like T, K, V)
    if (ref.length <= 1 && ref === ref.toUpperCase()) continue;
    // Skip numeric-looking
    if (/^\d/.test(ref)) continue;
    result.push(ref);
  }

  return [...new Set(result)];
}

/**
 * Strip ALL import-related content from the beginning of source text.
 * Handles multiline imports, orphaned continuation lines.
 */
export function stripImportsFromBody(source: string): string {
  const lines = source.split("\n");
  const result: string[] = [];
  let inImportZone = true;
  let braceDepth = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (inImportZone) {
      if (trimmed.startsWith("import ") || trimmed.startsWith("import type ")) {
        if (trimmed.includes(";")) {
          if (trimmed.includes("{") && !trimmed.includes("}")) braceDepth = 1;
          continue;
        }
        braceDepth = (trimmed.match(/\{/g) || []).length - (trimmed.match(/\}/g) || []).length;
        continue;
      }
      if (braceDepth > 0) {
        braceDepth += (trimmed.match(/\{/g) || []).length;
        braceDepth -= (trimmed.match(/\}/g) || []).length;
        continue;
      }
      if (/^[\w$_,\s]+$/.test(trimmed) || /^\} from/.test(trimmed) || /^\}.*;$/.test(trimmed)) continue;
      if (trimmed === "") continue;
      inImportZone = false;
    }
    result.push(line);
  }
  return result.join("\n");
}

// ─── Resolution ──────────────────────────────────────────────────

function isAlreadyImported(name: string, imports: ImportDecl[]): boolean {
  return imports.some((imp) => imp.names.includes(name));
}

function resolveSymbol(name: string, codeMap: CodeMap, _projectDir: string): ImportDecl | null {
  for (const syms of Object.values(codeMap.symbols)) {
    for (const sym of syms) {
      if (sym.name === name) {
        // Compute relative import path from src/{kind}/{name}.ts to the target
        // Since all imports go through the barrel (../index), we import from there
        return {
          names: [name],
          modulePath: "../index",
          isDefault: false,
          isTypeOnly: false,
        };
      }
    }
  }
  return null;
}

function resolveNpmPackage(name: string, projectDir: string): ImportDecl | null {
  // Check if it's in dependencies or devDependencies
  try {
    const pkgPath = path.join(projectDir, "package.json");
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };

    // Check if the name matches a package directly
    if (deps[name]) {
      return {
        names: [name],
        modulePath: name,
        isDefault: true,
        isTypeOnly: false,
      };
    }

    // Check common package-to-import mappings
    const packageMappings: Record<string, string> = {
      "express": "express",
      "react": "react",
      "React": "react",
      "useState": "react",
      "useEffect": "react",
    };

    if (packageMappings[name] && deps[packageMappings[name]]) {
      // For React hooks and such, we need named imports
      if (name !== packageMappings[name]) {
        return {
          names: [name],
          modulePath: packageMappings[name],
          isDefault: false,
          isTypeOnly: false,
        };
      }
      return {
        names: [name],
        modulePath: name,
        isDefault: true,
        isTypeOnly: false,
      };
    }
  } catch {
    // No package.json or unreadable
  }

  return null;
}
