/**
 * find_symbol tool — search for symbols by name (prefix/fuzzy match).
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { StringEnum } from "@earendil-works/pi-ai";
import { generateCodeMap } from "../services/code-map.js";
import { isStructuredProject } from "../services/project-detector.js";
import type { SymbolKind } from "../types.js";
import { KIND_DIR } from "../types.js";

const SymbolKindSchema = StringEnum(["function", "class", "interface", "type", "enum", "const"] as const, {
  description: "Filter by symbol kind (optional)",
  optional: true,
});

export function registerFindSymbolTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "find_symbol",
    label: "Find Symbol",
    description:
      "Search for exported symbols by name. Supports prefix and substring matching. Optionally filter by kind (function, class, interface, type, enum, const).",
    parameters: Type.Object({
      query: Type.String({ description: "Search query — matches if symbol name contains this (case-insensitive)" }),
      kind: Type.Optional(SymbolKindSchema),
    }),

    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      if (!isStructuredProject(ctx.cwd)) {
        return {
          content: [{ type: "text", text: "Not a pi-structured project." }],
          details: {},
        };
      }

      const map = generateCodeMap(ctx.cwd);
      const query = params.query.toLowerCase();
      const kindFilter = params.kind as SymbolKind | undefined;

      const results: Array<{ name: string; kind: string; file: string; doc?: string }> = [];

      for (const [kind, syms] of Object.entries(map.symbols) as [SymbolKind, typeof map.symbols.function][]) {
        if (kindFilter && kind !== kindFilter) continue;
        for (const sym of syms) {
          if (sym.name.toLowerCase().includes(query)) {
            results.push({
              name: sym.name,
              kind,
              file: sym.filePath,
              doc: sym.docComment,
            });
          }
        }
      }

      if (results.length === 0) {
        const allKinds = Object.values(KIND_DIR).join(", ");
        return {
          content: [
            {
              type: "text",
              text: `No symbols found matching "${params.query}". Try a different query. Available categories: ${allKinds}`,
            },
          ],
          details: { query: params.query, results: [] },
        };
      }

      // Sort by name for readability
      results.sort((a, b) => a.name.localeCompare(b.name));

      const lines = [`Found ${results.length} symbol(s) matching "${params.query}":`, ""];
      for (const r of results) {
        const docStr = r.doc ? ` — ${r.doc}` : "";
        lines.push(`  [${r.kind}] ${r.name}${docStr}`);
      }
      lines.push("", 'Use get_symbol("name") to read a symbol\'s full body.');

      return {
        content: [{ type: "text", text: lines.join("\n") }],
        details: { query: params.query, results },
      };
    },
  });
}
