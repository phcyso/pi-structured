/**
 * manage_imports tool — sets the import declarations for a symbol file.
 * Replaces all existing imports with the new set.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { isStructuredProject } from "../services/project-detector.js";
import { generateCodeMap } from "../services/code-map.js";
import { findSymbolFile, parseImports } from "../utils/imports.js";
import { refreshService } from "../utils/service-refresh.js";
import type { ImportDecl } from "../types.js";

const ImportDeclSchema = Type.Object({
  names: Type.Array(Type.String(), { description: "Names to import" }),
  modulePath: Type.String({ description: "Module path, e.g. \"../types/User\" or \"express\"" }),
  isDefault: Type.Optional(Type.Boolean({ description: "True for default imports", default: false })),
  isTypeOnly: Type.Optional(Type.Boolean({ description: "True for type-only imports", default: false })),
});

export function registerManageImportsTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "manage_imports",
    label: "Manage Imports",
    description:
      "Set the import declarations for a symbol file. Replaces ALL existing imports with the provided list. Pass an empty array to remove all imports. For default imports (e.g. 'import express from \"express\"'), set isDefault: true and names: [\"express\"]. For named imports (e.g. 'import { User } from \"../types/User\"'), set isDefault: false and names: [\"User\"].",
    parameters: Type.Object({
      symbolName: Type.String({ description: "Name of the symbol to manage imports for" }),
      imports: Type.Array(ImportDeclSchema, { description: "Complete list of import declarations for this file" }),
    }),

    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      if (!isStructuredProject(ctx.cwd)) {
        return {
          content: [{ type: "text", text: "Not a pi-structured project." }],
          details: {},
        };
      }

      const map = generateCodeMap(ctx.cwd);
      const filePath = findSymbolFile(params.symbolName as string, map);

      if (!filePath) {
        return {
          content: [{ type: "text", text: `Symbol "${params.symbolName}" not found.` }],
          details: { found: false },
        };
      }

      const newImports = params.imports as ImportDecl[];

      // Validate default import names before processing
      for (const imp of newImports) {
        if (imp.isDefault) {
          const name = imp.names[0];
          if (!name || name === "default" || !/^[A-Za-z_$][\w$]*$/.test(name)) {
            return {
              content: [
                {
                  type: "text",
                  text: [
                    `Invalid default import: names[0] is "${name}".`,
                    `For default imports, names[0] must be the binding name, not "default".`,
                    `Example: { names: ["express"], modulePath: "express", isDefault: true }`,
                    `  → produces: import express from "express"`,
                  ].join("\n"),
                },
              ],
              details: { error: "invalid_default_import", name },
            };
          }
        }
      }

      try {
        const content = fs.readFileSync(filePath, "utf-8");

        // Strip existing imports, keep only the body
        const bodyOnly = stripImports(content);

        // Build new content
        const importBlock = newImports
          .map((imp) => {
            const prefix = imp.isTypeOnly ? "import type " : "import ";
            if (imp.isDefault) {
              return `${prefix}${imp.names[0]} from "${imp.modulePath}";`;
            }
            return `${prefix}{ ${imp.names.join(", ")} } from "${imp.modulePath}";`;
          })
          .join("\n");

        const newContent = (importBlock ? importBlock + "\n" : "") + bodyOnly;

        fs.writeFileSync(filePath, newContent.trim() + "\n", "utf-8");

        // Refresh TS service
        try {
          refreshService(ctx.cwd);
        } catch {
          // Non-fatal
        }

        const relPath = path.relative(ctx.cwd, filePath);
        return {
          content: [
            {
              type: "text",
              text: [
                `✓ Updated imports for "${params.symbolName}"`,
                `  ${newImports.length} declaration(s)`,
                newImports.length === 0 ? "  (all imports removed)" : "",
                "",
                "Use typecheck() to verify.",
              ].filter(Boolean).join("\n"),
            },
          ],
          details: { symbolName: params.symbolName, imports: newImports },
        };
      } catch (err: any) {
        return {
          content: [{ type: "text", text: `Failed to manage imports: ${err.message}` }],
          details: { error: true },
          isError: true,
        };
      }
    },
  });
}

/**
 * Remove ALL import-related content from source text.
 * Handles both single-line and multi-line imports, including orphaned
 * continuation lines from previous corrupted writes.
 */
function stripImports(source: string): string {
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

      // Orphaned continuation from corrupted import
      if (/^[\w$_,\s]+$/.test(trimmed) || /^\} from/.test(trimmed) || /^\}.*;$/.test(trimmed)) {
        continue;
      }

      if (trimmed === "") continue;

      inImportZone = false;
    }
    result.push(line);
  }

  return result.join("\n");
}
