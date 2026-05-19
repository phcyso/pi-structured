/**
 * typecheck tool — run TypeScript type-checking on the entire project.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { isStructuredProject } from "../services/project-detector.js";
import { initialize } from "../services/ts-service.js";

export function registerTypecheckTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "typecheck",
    label: "TypeCheck",
    description:
      "Run TypeScript type-checking on the entire project and return diagnostics. Use this after making changes to verify there are no type errors.",
    parameters: Type.Object({}),

    async execute(_toolCallId, _params, _signal, _onUpdate, ctx) {
      if (!isStructuredProject(ctx.cwd)) {
        return {
          content: [{ type: "text", text: "Not a pi-structured project." }],
          details: {},
        };
      }

      try {
        initialize(ctx.cwd);
        const { getDiagnostics } = await import("../services/ts-service.js");
        const diags = getDiagnostics();

        if (diags.length === 0) {
          return {
            content: [{ type: "text", text: "✓ Type-check passed. No errors or warnings." }],
            details: { passed: true, diagnostics: [] },
          };
        }

        const errors = diags.filter((d) => d.category === "error");
        const warnings = diags.filter((d) => d.category === "warning");
        const suggestions = diags.filter((d) => d.category === "suggestion");

        const lines: string[] = [];

        if (errors.length > 0) {
          lines.push(`### Errors (${errors.length})`);
          for (const d of errors.slice(0, 20)) {
            lines.push(`  ${d.filePath}:${d.line}:${d.column} — ${d.message}`);
          }
          if (errors.length > 20) {
            lines.push(`  ... and ${errors.length - 20} more errors`);
          }
          lines.push("");
        }

        if (warnings.length > 0) {
          lines.push(`### Warnings (${warnings.length})`);
          for (const d of warnings.slice(0, 10)) {
            lines.push(`  ${d.filePath}:${d.line}:${d.column} — ${d.message}`);
          }
          if (warnings.length > 10) {
            lines.push(`  ... and ${warnings.length - 10} more warnings`);
          }
          lines.push("");
        }

        lines.push(
          `Summary: ${errors.length} error(s), ${warnings.length} warning(s), ${suggestions.length} suggestion(s).`,
        );

        return {
          content: [{ type: "text", text: lines.join("\n") }],
          details: { passed: false, errors: errors.length, warnings: warnings.length, diagnostics: diags },
        };
      } catch (err: any) {
        return {
          content: [
            { type: "text", text: `Type-check failed to run: ${err.message}` },
          ],
          details: { error: true },
          isError: true,
        };
      }
    },
  });
}
