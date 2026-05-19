/**
 * Read tool override — blocks reads to symbol directories,
 * redirects the agent to use get_symbol() instead.
 * Allows normal file reads for config files, test files, docs, and assets.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";

const SYMBOL_DIRS = ["functions", "classes", "types", "interfaces", "enums", "consts", "components"];

function isInSymbolDir(filePath: string, cwd: string): boolean {
  const srcDir = path.join(cwd, "src");
  const absolute = path.resolve(cwd, filePath);
  const rel = path.relative(srcDir, absolute);

  // If outside src/, allow
  if (rel.startsWith("..")) return false;

  // Check if the first path segment is a symbol directory
  const firstSegment = rel.split(path.sep)[0];
  return SYMBOL_DIRS.includes(firstSegment);
}

export function registerReadOverride(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "read",
    label: "read",
    description:
      "Read the contents of a file. For symbol files (under src/functions/, src/classes/, etc.), use get_symbol() instead. This tool works for config files, test files, docs, and assets.",
    parameters: Type.Object({
      path: Type.String({ description: "Path to the file to read (relative or absolute)" }),
      offset: Type.Optional(Type.Number({ description: "Line number to start reading from (1-indexed)" })),
      limit: Type.Optional(Type.Number({ description: "Maximum number of lines to read" })),
    }),

    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const absolutePath = path.resolve(ctx.cwd, params.path);

      // Check if this is a symbol file — if so, redirect
      if (isInSymbolDir(absolutePath, ctx.cwd)) {
        const symName = path.basename(absolutePath, ".ts");
        return {
          content: [
            {
              type: "text",
              text: [
                "⛔ BLOCKED — Source files cannot be read directly.",
                "",
                "Replace your read() call with:",
                "",
                `  get_symbol("${symName}")`,
                "",
                "Do NOT try bash (cat, etc.) to read source files — it bypasses the",
                "code map. Use get_symbol() for all source code access.",
                "",
                "read is only for: package.json, tsconfig.json, *.md, test files, assets.",
              ].join("\n"),
            },
          ],
          details: { blocked: true, redirect: "get_symbol", symbol: symName },
        };
      }

      // Normal file read for non-symbol files
      try {
        await fs.promises.access(absolutePath, fs.constants.R_OK);
        const content = await fs.promises.readFile(absolutePath, "utf-8");
        const lines = content.split("\n");

        const startLine = params.offset ? Math.max(0, params.offset - 1) : 0;
        let endLine = params.limit ? startLine + params.limit : lines.length;
        if (endLine > lines.length) endLine = lines.length;

        const selectedLines = lines.slice(startLine, endLine);
        let text = selectedLines.join("\n");

        // 50KB truncation
        const maxBytes = 50 * 1024;
        if (Buffer.byteLength(text, "utf-8") > maxBytes) {
          text = text.slice(0, maxBytes) + "\n\n[Output truncated at 50KB]";
        }

        return {
          content: [{ type: "text", text: text || "(empty file)" }],
          details: { lines: lines.length },
        };
      } catch (error: any) {
        return {
          content: [{ type: "text", text: `Error reading file: ${error.message}` }],
          details: { error: true },
        };
      }
    },
  });
}
