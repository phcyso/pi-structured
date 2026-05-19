/**
 * delete_symbol tool — removes a symbol file, its barrel re-export,
 * and reports all remaining references that need manual cleanup.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { isStructuredProject } from "../services/project-detector.js";
import { generateCodeMap } from "../services/code-map.js";
import { findSymbolFile } from "../utils/imports.js";
import { removeFromBarrel } from "../utils/barrel.js";
import { initialize } from "../services/ts-service.js";
import { refreshService } from "../utils/service-refresh.js";

export function registerDeleteSymbolTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "delete_symbol",
    label: "Delete Symbol",
    description:
      "Remove a symbol file and its barrel re-export. Reports all remaining references so you can update them. Does NOT auto-fix references — you must update those manually.",
    parameters: Type.Object({
      name: Type.String({ description: "Name of the symbol to delete" }),
    }),

    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      if (!isStructuredProject(ctx.cwd)) {
        return {
          content: [{ type: "text", text: "Not a pi-structured project." }],
          details: {},
        };
      }

      const map = generateCodeMap(ctx.cwd);
      const filePath = findSymbolFile(params.name as string, map);

      if (!filePath) {
        return {
          content: [{ type: "text", text: `Symbol "${params.name}" not found.` }],
          details: { found: false },
        };
      }

      // Determine kind from file path
      const relDir = path.relative(path.join(ctx.cwd, "src"), path.dirname(filePath));
      const kind = Object.entries({
        function: "functions",
        class: "classes",
        interface: "interfaces",
        type: "types",
        enum: "enums",
        const: "consts",
      }).find(([_, dir]) => dir === relDir)?.[0];

      if (!kind) {
        return {
          content: [{ type: "text", text: `Cannot determine symbol kind for "${params.name}".` }],
          details: { error: "unknown_kind" },
        };
      }

      // Find remaining references first
      let refs: Array<{ filePath: string; line: number; column: number; context: string }> = [];
      try {
        initialize(ctx.cwd);
        const { findReferences } = await import("../services/ts-service.js");
        refs = findReferences(filePath, params.name as string);
        // Filter out the declaration itself and the barrel re-export
        refs = refs.filter((r) => r.filePath !== path.relative(ctx.cwd, filePath) && !r.filePath.includes("index.ts"));
      } catch {
        // References lookup failed — still proceed with deletion
      }

      try {
        // Delete the file
        fs.unlinkSync(filePath);
        const relPath = path.relative(ctx.cwd, filePath);

        // Remove from barrel
        removeFromBarrel(ctx.cwd, kind as any, params.name as string);

        // Refresh TS service
        try {
          refreshService(ctx.cwd);
        } catch {
          // Non-fatal
        }

        const lines = [`✓ Deleted "${params.name}"`, `  Removed: ${relPath}`, `  Barrel: updated`];

        if (refs.length > 0) {
          lines.push("");
          lines.push(`⚠️  ${refs.length} reference(s) still exist — you must update them:`);
          for (const ref of refs.slice(0, 15)) {
            lines.push(`  ${ref.filePath}:${ref.line} — ${ref.context}`);
          }
          if (refs.length > 15) {
            lines.push(`  ... and ${refs.length - 15} more`);
          }
        }

        return {
          content: [{ type: "text", text: lines.join("\n") }],
          details: { name: params.name, kind, deletedPath: relPath, remainingReferences: refs.length },
        };
      } catch (err: any) {
        return {
          content: [{ type: "text", text: `Failed to delete symbol: ${err.message}` }],
          details: { error: true },
          isError: true,
        };
      }
    },
  });
}
