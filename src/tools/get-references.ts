/**
 * get_references tool — find all usages of a symbol using the TS LanguageService.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { generateCodeMap } from "../services/code-map.js";
import { isStructuredProject } from "../services/project-detector.js";
import { initialize } from "../services/ts-service.js";
import { findSymbolFile } from "../utils/imports.js";

export function registerGetReferencesTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "get_references",
    label: "Get References",
    description:
      "Find all places a symbol is referenced across the project using TypeScript's language service. Returns file paths, line numbers, and surrounding context for each reference.",
    parameters: Type.Object({
      name: Type.String({ description: "Name of the symbol to find references for" }),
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
        return {
          content: [{ type: "text", text: `Symbol "${params.name}" not found.` }],
          details: { found: false },
        };
      }

      try {
        // Ensure TS service is initialized
        initialize(ctx.cwd);

        // Dynamic import to avoid top-level dependency
        const { findReferences } = await import("../services/ts-service.js");
        const refs = findReferences(filePath, params.name);

        if (refs.length === 0) {
          return {
            content: [{ type: "text", text: `No references found for "${params.name}".` }],
            details: { name: params.name, references: [] },
          };
        }

        const lines = [
          `Found ${refs.length} reference(s) for "${params.name}":`,
          "",
        ];

        for (const ref of refs) {
          lines.push(`  ${ref.filePath}:${ref.line}:${ref.column}`);
          lines.push(`    ${ref.context}`);
          lines.push("");
        }

        return {
          content: [{ type: "text", text: lines.join("\n") }],
          details: { name: params.name, references: refs },
        };
      } catch (err: any) {
        return {
          content: [
            { type: "text", text: `Failed to resolve references: ${err.message}` },
          ],
          details: { error: true },
          isError: true,
        };
      }
    },
  });
}
