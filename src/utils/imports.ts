/**
 * Import utilities — parse import declarations from source text,
 * find symbol files, and compute relative import paths.
 */

import * as path from "node:path";
import type { CodeMap, ImportDecl } from "../types.js";

/**
 * Parse import declarations from TypeScript source text.
 * Handles: default imports, named imports, type-only imports.
 */
export function parseImports(source: string): ImportDecl[] {
  const imports: ImportDecl[] = [];

  // Match import statements (not in comments — simple regex approach)
  // import X from "y"
  // import { X, Y } from "y"
  // import type { X } from "y"
  // import X, { Y } from "y"
  const importRegex = /^import\s+(type\s+)?(\{[\s\S]*?\}|[\w$]+)?\s*(,\s*\{[\s\S]*?\})?\s*from\s*["']([^"']+)["']\s*;?\s*$/gm;

  let match: RegExpExecArray | null;
  while ((match = importRegex.exec(source)) !== null) {
    const isTypeOnly = match[1]?.trim() === "type";
    const names = extractImportNames(match[2] || match[3] || "");
    const modulePath = match[4];
    const isDefault = !!(match[2] && !match[2].startsWith("{"));

    if (names.length > 0 || isDefault) {
      imports.push({
        names: names.length > 0 ? names : ["default"],
        modulePath,
        isDefault,
        isTypeOnly,
      });
    }
  }

  return imports;
}

function extractImportNames(clause: string): string[] {
  // Handle { X, Y } format
  const braceMatch = clause.match(/\{([\s\S]*?)\}/);
  if (braceMatch) {
    return braceMatch[1]
      .split(",")
      .map((n) => n.replace(/as\s+.*$/, "").trim())
      .filter(Boolean);
  }
  // Handle single default import
  const trimmed = clause.replace(/^type\s+/, "").trim();
  if (trimmed) {
    return [trimmed];
  }
  return [];
}

/**
 * Find the absolute file path for a symbol by name.
 * Scans all symbol kinds in the code map.
 */
export function findSymbolFile(name: string, map: CodeMap): string | null {
  for (const syms of Object.values(map.symbols)) {
    for (const sym of syms) {
      if (sym.name === name) {
        return sym.absolutePath;
      }
    }
  }
  return null;
}

/**
 * Compute the relative import path from one file to another.
 * E.g., from "src/classes/UserService.ts" to "src/types/User.ts"
 * returns "../types/User"
 */
export function computeImportPath(fromFile: string, toFile: string): string {
  const fromDir = path.dirname(fromFile);
  let rel = path.relative(fromDir, toFile).replace(/\.ts$/, "");

  // Ensure ./ or ../ prefix
  if (!rel.startsWith(".")) {
    rel = "./" + rel;
  }

  // Use forward slashes
  return rel.replace(/\\/g, "/");
}
