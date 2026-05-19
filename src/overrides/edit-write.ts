/**
 * Edit & Write tool overrides — block edits/writes to symbol directories,
 * redirect the agent to use semantic tools instead.
 * Allow normal writes to config files, test files, docs, and assets.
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
  if (rel.startsWith("..")) return false;
  const firstSegment = rel.split(path.sep)[0];
  return SYMBOL_DIRS.includes(firstSegment);
}

/** Build the redirect message for symbol file access */
function redirectMessage(filePath: string): string {
  const symName = path.basename(filePath, ".ts");
  return [
    `⚠️  This is a symbol file (${filePath}). Use semantic tools instead:`,
    "",
    `  get_symbol("${symName}")       — read the full symbol body`,
    `  update_symbol("${symName}", ...) — modify the symbol body`,
    `  manage_imports("${symName}", ...) — update its imports`,
    "",
    "Use write/edit only for config files, test files, docs, and assets.",
  ].join("\n");
}

export function registerEditWriteOverrides(pi: ExtensionAPI): void {
  // NOTE: We do NOT override the built-in 'edit' tool — doing so would
  // break editing for non-symbol files. Instead, the tool_call guard
  // in index.ts blocks edit attempts targeting symbol directories,
  // while allowing edits to config files, test files, and docs.
  //
  // The write override below handles actual file writing for non-symbol
  // files, since we DO override write (which is simpler to reimplement).

  // Override write
  pi.registerTool({
    name: "write",
    label: "write",
    description:
      "Create or overwrite files. For symbol files, use create_symbol() instead.",
    parameters: Type.Object({
      path: Type.String({ description: "Path to the file to write (relative or absolute)" }),
      content: Type.String({ description: "Content to write to the file" }),
    }),

    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      const absolutePath = path.resolve(ctx.cwd, params.path as string);

      if (isInSymbolDir(absolutePath, ctx.cwd)) {
        return {
          content: [{ type: "text", text: redirectMessage(params.path as string) }],
          details: { blocked: true, redirect: "create_symbol" },
        };
      }

      // Allow write to non-symbol files — but we still return a message
      // because the actual write will happen if the guard doesn't block it.
      // Actually, since we registered with the same name, our implementation
      // replaces the built-in. So we need to actually write the file.

      try {
        const dir = path.dirname(absolutePath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(absolutePath, params.content as string, "utf-8");

        const relPath = path.relative(ctx.cwd, absolutePath);
        return {
          content: [{ type: "text", text: `✓ Wrote ${relPath}` }],
          details: { path: relPath },
        };
      } catch (err: any) {
        return {
          content: [{ type: "text", text: `Failed to write file: ${err.message}` }],
          details: { error: true },
          isError: true,
        };
      }
    },
  });
}
