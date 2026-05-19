/**
 * update_symbol tool — replaces the body of an existing symbol,
 * preserving its import declarations.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { isStructuredProject } from "../services/project-detector.js";
import { generateCodeMap } from "../services/code-map.js";
import { findSymbolFile, parseImports } from "../utils/imports.js";
import { refreshService } from "../utils/service-refresh.js";
import { resolveAutoImports } from "../utils/auto-imports.js";

function dedupImports(content: string): string {
  const lines = content.split("\n");
  const result: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("import ")) {
      let duplicate = false;
      for (let j = i - 1; j >= 0; j--) {
        if (lines[j].trim() === "") continue;
        if (lines[j].trim().startsWith("import ") && lines[j] === lines[i]) duplicate = true;
        break;
      }
      if (duplicate) continue;
    }
    result.push(lines[i]);
  }
  return result.join("\n");
}

export function registerUpdateSymbolTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "update_symbol",
    label: "Update Symbol",
    description:
      "Replace the body of an existing exported symbol. Imports are auto-resolved — any new external references in your body will be detected and added automatically. You do NOT need to specify imports separately. Just write the new code.",
    parameters: Type.Object({
      name: Type.String({ description: "Name of the symbol to update" }),
      newBody: Type.String({ description: "New body for the symbol (WITHOUT import statements)" }),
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
          content: [{ type: "text", text: `Symbol "${params.name}" not found. Use find_symbol() to search.` }],
          details: { found: false },
        };
      }

      try {
        const oldContent = fs.readFileSync(filePath, "utf-8");
        const existingImports = parseImports(oldContent);

        // Strip imports from the new body (they're auto-resolved)
        const cleanBody = stripImports(params.newBody as string);

        // Auto-resolve: detect new references, merge with existing imports
        const map = generateCodeMap(ctx.cwd);
        const resolvedImports = resolveAutoImports(cleanBody, existingImports, map, ctx.cwd);
        const importBlock = buildImportBlock(resolvedImports);
        const newContent = (importBlock ? importBlock + "\n\n" : "") + cleanBody.trim() + "\n";

        fs.writeFileSync(filePath, dedupImports(newContent), "utf-8");

        // Refresh TS service
        try {
          refreshService(ctx.cwd);
        } catch {
          // Non-fatal
        }

        const relPath = path.relative(ctx.cwd, filePath);
        const newImportCount = resolvedImports.length - existingImports.length;
        return {
          content: [
            {
              type: "text",
              text: [
                `✓ Updated "${params.name}"`,
                newImportCount > 0 ? `  Auto-added ${newImportCount} new import(s)` : "",
                "",
                "Use typecheck() to verify.",
              ].filter(Boolean).join("\n"),
            },
          ],
          details: { name: params.name, importsResolved: resolvedImports.length, newImports: newImportCount },
        };
      } catch (err: any) {
        return {
          content: [{ type: "text", text: `Failed to update symbol: ${err.message}` }],
          details: { error: true },
          isError: true,
        };
      }
    },
  });
}

function buildImportBlock(imports: Array<{ names: string[]; modulePath: string; isDefault: boolean; isTypeOnly: boolean }>): string {
  if (imports.length === 0) return "";

  return imports
    .map((imp) => {
      const prefix = imp.isTypeOnly ? "import type " : "import ";
      if (imp.isDefault) {
        const name = imp.names[0];
        // Validate: the name for a default import must be a valid identifier,
        // not the word "default" itself (which is a reserved keyword)
        if (!name || name === "default" || !/^[A-Za-z_$][\w$]*$/.test(name)) {
          throw new Error(
            `Invalid default import name "${name}". For default imports, names[0] must be the binding name (e.g. "express"), not "default".`,
          );
        }
        return `${prefix}${name} from "${imp.modulePath}";`;
      }
      return `${prefix}{ ${imp.names.join(", ")} } from "${imp.modulePath}";`;
    })
    .join("\n");
}

/**
 * Strip ALL import-related content from the beginning of source text.
 * Handles both single-line and multi-line imports, including malformed
 * continuation lines left over from a previous corrupted write.
 */
function stripImports(source: string): string {
  // Strategy: walk through lines. While in "import zone" (haven't hit
  // a real code line yet), skip anything that looks like import syntax,
  // continuation lines (indented names, closing braces), and blank lines.
  const lines = source.split("\n");
  const result: string[] = [];
  let inImportZone = true;
  let braceDepth = 0;

  for (const line of lines) {
    const trimmed = line.trim();

    if (inImportZone) {
      // Full import statement start
      if (trimmed.startsWith("import ") || trimmed.startsWith("import type ")) {
        // Check if it's a single-line import (ends with semicolon)
        if (trimmed.includes(";")) {
          if (trimmed.includes("{") && !trimmed.includes("}")) {
            // Single-line with opening brace but no closing — malformed
            braceDepth = 1;
          }
          continue;
        }
        // Multi-line import — count braces
        braceDepth = (trimmed.match(/\{/g) || []).length - (trimmed.match(/\}/g) || []).length;
        continue;
      }

      // Inside a multi-line import block (braceDepth > 0)
      if (braceDepth > 0) {
        braceDepth += (trimmed.match(/\{/g) || []).length;
        braceDepth -= (trimmed.match(/\}/g) || []).length;
        continue;
      }

      // Orphaned continuation lines from a previous corrupted import
      // (indented names, closing braces without matching open, "} from" fragments)
      if (
        /^[\w$_,\s]+$/.test(trimmed) || // just identifiers/commas
        /^\} from/.test(trimmed) ||       // closing brace from statement
        /^\}.*;$/.test(trimmed)           // closing brace with semicolon
      ) {
        continue;
      }

      // Blank lines
      if (trimmed === "") {
        continue;
      }

      // First real code line — exit import zone
      inImportZone = false;
    }

    result.push(line);
  }

  return result.join("\n");
}
