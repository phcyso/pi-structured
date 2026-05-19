/**
 * get_symbol tool — returns the full source body and imports of a single exported symbol.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { generateCodeMap } from "../services/code-map.js";
import { isStructuredProject } from "../services/project-detector.js";
import { findSymbolFile, parseImports } from "../utils/imports.js";

export function registerGetSymbolTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "get_symbol",
    label: "Get Symbol",
    description:
      "Read the full source body of an exported symbol, including its import declarations. This replaces 'read' for symbol files. Returns the complete file content with imports parsed out.",
    parameters: Type.Object({
      name: Type.String({ description: "Name of the symbol (must match exported name exactly)" }),
    }),

    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      if (!isStructuredProject(ctx.cwd)) {
        return {
          content: [{ type: "text", text: "Not a pi-structured project." }],
          details: {},
        };
      }

      const map = generateCodeMap(ctx.cwd);
      const filePath = findSymbolFile(params.name, map);

      if (!filePath) {
        // Suggest close matches
        const allSymbols = Object.values(map.symbols).flat();
        const lowerSearch = params.name.toLowerCase();
        const suggestions = allSymbols
          .filter((s) => s.name.toLowerCase().includes(lowerSearch) || lowerSearch.includes(s.name.toLowerCase()))
          .slice(0, 5)
          .map((s) => `"${s.name}" (${s.kind})`);

        const suggestionText =
          suggestions.length > 0
            ? `\n\nDid you mean one of: ${suggestions.join(", ")}?`
            : '\n\nUse find_symbol("query") to search for symbols.';

        return {
          content: [
            {
              type: "text",
              text: `Symbol "${params.name}" not found.${suggestionText}`,
            },
          ],
          details: { name: params.name, found: false },
        };
      }

      try {
        const content = fs.readFileSync(filePath, "utf-8");
        const imports = parseImports(content);

        // Get doc comment from code map
        const symInfo = Object.values(map.symbols).flat().find((s) => s.name === params.name);
        const docComment = symInfo?.docComment;

        // Try to get reference count (don't fail if TS service not available)
        let refCount: number | undefined;
        try {
          const mod = await import("../services/ts-service.js");
          mod.initialize(ctx.cwd);
          const refs = mod.findReferences(filePath, params.name as string);
          refCount = refs.filter((r: { filePath: string }) =>
            r.filePath !== path.relative(ctx.cwd, filePath) &&
            !r.filePath.endsWith("index.ts")
          ).length;
        } catch {
          // TS service not available — skip ref count
        }

        return {
          content: [
            {
              type: "text",
              text: formatSymbolOutput(params.name as string, filePath, content, imports, docComment, refCount),
            },
          ],
          details: {
            name: params.name,
            filePath,
            body: content,
            imports,
            docComment,
            refCount,
          },
        };
      } catch (err: any) {
        return {
          content: [
            {
              type: "text",
              text: `Error reading ${filePath}: ${err.message}`,
            },
          ],
          details: { error: true },
          isError: true,
        };
      }
    },
  });
}

function formatSymbolOutput(
  name: string,
  filePath: string,
  content: string,
  imports: Array<{ names: string[]; modulePath: string; isDefault: boolean; isTypeOnly: boolean }>,
  docComment?: string,
  refCount?: number,
): string {
  const parts: string[] = [];

  parts.push(`## ${name}`);
  if (docComment) parts.push(`> ${docComment}`);
  if (refCount !== undefined) parts.push(`Referenced by: ${refCount} other symbol(s)`);
  parts.push("");

  if (imports.length > 0) {
    parts.push("### Imports");
    for (const imp of imports) {
      const prefix = imp.isTypeOnly ? "import type " : "import ";
      const namesStr = imp.isDefault ? imp.names[0] : `{ ${imp.names.join(", ")} }`;
      parts.push(`  ${prefix}${namesStr} from "${imp.modulePath}";`);
    }
    parts.push("");
  }

  parts.push("### Body");
  parts.push("```typescript");
  parts.push(content.trim());
  parts.push("```");
  parts.push("");

  // Warn on oversized symbols
  const lineCount = content.trim().split("\n").length;
  if (lineCount > 150) {
    parts.push(`⚠️  This symbol is ${lineCount} lines — large symbols are hard to modify atomically.`);
    parts.push("Consider using create_symbol() to make helper functions, then update_symbol()");
    parts.push("to delegate work to them. For route files, create registerXxxRoutes(app) functions");
    parts.push("and call them from here.");
    parts.push("");
  }

  parts.push("───");
  parts.push('To modify: update_symbol("' + name + '", newBody)');
  parts.push('To find usages: get_references("' + name + '")');
  parts.push('To delete: delete_symbol("' + name + '")');

  return parts.join("\n");
}
