/**
 * create_symbol tool — creates a new symbol file with imports, updates the barrel,
 * and refreshes the TypeScript LanguageService.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { StringEnum } from "@earendil-works/pi-ai";
import { isStructuredProject } from "../services/project-detector.js";
import { KIND_DIR, type ImportDecl, type SymbolKind } from "../types.js";
import { addToBarrel } from "../utils/barrel.js";
import { generateCodeMap } from "../services/code-map.js";
import { refreshService } from "../utils/service-refresh.js";
import { resolveAutoImports, stripImportsFromBody } from "../utils/auto-imports.js";

/** Deduplicate adjacent identical import lines in content */
function dedupImports(content: string): string {
  const lines = content.split("\n");
  const result: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (trimmed.startsWith("import ")) {
      // Check prior non-blank lines for an identical import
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

const SymbolKindSchema = StringEnum(["function", "class", "interface", "type", "enum", "const"] as const, {
  description: "Kind of symbol to create",
});

const ImportDeclSchema = Type.Object({
  names: Type.Array(Type.String(), { description: "Names to import, e.g. [\"User\", \"Session\"] or [\"default\"]" }),
  modulePath: Type.String({ description: "Module path relative to src/, e.g. \"../types/User\" or \"express\"" }),
  isDefault: Type.Optional(Type.Boolean({ description: "True for default imports like 'import Foo from ...'. Default: false", default: false })),
  isTypeOnly: Type.Optional(Type.Boolean({ description: "True for type-only imports like 'import type { ... }'. Default: false", default: false })),
});

export function registerCreateSymbolTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "create_symbol",
    label: "Create Symbol",
    description:
      "Create a new exported symbol in its own file. Writes to the appropriate src/{kind}s/ directory and updates the barrel. Imports are auto-resolved from your body — you do NOT need to specify them unless you want to override. Just write the code and imports will be added automatically.",
    parameters: Type.Object({
      name: Type.String({ description: "Name of the symbol (PascalCase for classes/interfaces/types/enums, camelCase for functions/consts)" }),
      kind: SymbolKindSchema,
      body: Type.String({ description: "Full source body of the symbol. Imports will be auto-detected and added — no need to specify them separately. Just reference other symbols and packages directly in your code." }),
      imports: Type.Optional(Type.Array(ImportDeclSchema, {
        description: "OPTIONAL — manually specify imports if auto-detection gets it wrong. Normally leave this out and imports are resolved automatically.",
      })),
    }),

    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      if (!isStructuredProject(ctx.cwd)) {
        return {
          content: [{ type: "text", text: "Not a pi-structured project. Use /scaffold to create one first." }],
          details: {},
        };
      }

      const name = params.name as string;
      const kind = params.kind as SymbolKind;
      const body = params.body as string;
      let imports = (params.imports as ImportDecl[] | undefined) ?? [];

      // Auto-resolve imports if not explicitly provided
      if (!params.imports) {
        const map = generateCodeMap(ctx.cwd);
        imports = resolveAutoImports(body, [], map, ctx.cwd);
      }

      // Strip any import statements from the body (auto-imports handles them)
      const cleanBody = stripImportsFromBody(body);

      // Validate name
      if (!/^[A-Za-z_$][\w$]*$/.test(name)) {
        return {
          content: [{ type: "text", text: `Invalid symbol name "${name}". Must be a valid JavaScript identifier.` }],
          details: { error: "invalid_name" },
        };
      }

      // Check for existing symbol
      const srcDir = path.join(ctx.cwd, "src");
      const dirName = KIND_DIR[kind];
      const fileName = `${name}.ts`;
      const filePath = path.join(srcDir, dirName, fileName);
      const relPath = path.relative(ctx.cwd, filePath);

      if (fs.existsSync(filePath)) {
        return {
          content: [
            {
              type: "text",
              text: `Symbol "${name}" already exists. Use update_symbol("${name}", newBody) to modify it.`,
            },
          ],
          details: { error: "already_exists" },
        };
      }

      // Ensure directory exists
      const dirPath = path.join(srcDir, dirName);
      if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
      }

      // Build file content
      const importBlock = buildImportBlock(imports, filePath, ctx.cwd);
      const content = (importBlock ? importBlock + "\n\n" : "") + cleanBody.trim() + "\n";

      // Defensive: remove duplicate adjacent import lines
      const finalContent = dedupImports(content);

      // Write file
      try {
        fs.writeFileSync(filePath, finalContent, "utf-8");

        // Update barrel
        addToBarrel(ctx.cwd, kind, name);

        // Refresh TS service
        try {
          refreshService(ctx.cwd);
        } catch {
          // Non-fatal — typecheck will catch issues
        }

        return {
          content: [
            {
              type: "text",
              text: [
                `✓ Created ${kind} "${name}"`,
                imports.length > 0
                  ? `  Auto-resolved ${imports.length} import(s): ${imports.map((i) => i.names.join(", ")).join("; ")}`
                  : "",
                "  Barrel updated",
                "",
                'Use typecheck() to verify.',
              ].filter(Boolean).join("\n"),
            },
          ],
          details: { name, kind, imports },
        };
      } catch (err: any) {
        return {
          content: [{ type: "text", text: `Failed to create symbol: ${err.message}` }],
          details: { error: true },
          isError: true,
        };
      }
    },
  });
}

function buildImportBlock(imports: ImportDecl[], fromFile: string, projectDir: string): string {
  if (imports.length === 0) return "";

  const lines: string[] = [];

  for (const imp of imports) {
    const prefix = imp.isTypeOnly ? "import type " : "import ";

    if (imp.isDefault) {
      const name = imp.names[0];
      if (!name || name === "default" || !/^[A-Za-z_$][\w$]*$/.test(name)) {
        lines.push(`// ERROR: Invalid default import name "${name}". Use the package/export name, not "default".`);
        continue;
      }
      lines.push(`${prefix}${name} from "${imp.modulePath}";`);
    } else if (imp.names.length === 0) {
      lines.push(`${prefix}{} from "${imp.modulePath}";`);
    } else {
      lines.push(`${prefix}{ ${imp.names.join(", ")} } from "${imp.modulePath}";`);
    }
  }

  return lines.join("\n");
}
