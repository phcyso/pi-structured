/**
 * batch tool — perform multiple create/update/delete operations
 * in a single turn. Cuts turn count for multi-symbol changes.
 *
 * Example:
 *   batch([
 *     { action: "create", name: "Review", kind: "interface", body: "..." },
 *     { action: "update", name: "Book", newBody: "..." },
 *     { action: "delete", name: "oldHelper" },
 *   ])
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { StringEnum } from "@earendil-works/pi-ai";
import { isStructuredProject } from "../services/project-detector.js";
import { generateCodeMap } from "../services/code-map.js";
import { KIND_DIR, type SymbolKind } from "../types.js";
import { addToBarrel, removeFromBarrel } from "../utils/barrel.js";
import { findSymbolFile, parseImports } from "../utils/imports.js";
import { refreshService } from "../utils/service-refresh.js";
import { resolveAutoImports } from "../utils/auto-imports.js";
import { markStepCompleted } from "./plan.js";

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

const BatchAction = StringEnum(["create", "update", "delete"] as const);

const BatchItem = Type.Object({
  action: BatchAction,
  name: Type.String({ description: "Symbol name" }),
  kind: Type.Optional(StringEnum(["function", "class", "interface", "type", "enum", "const"] as const, {
    description: "Kind — required for 'create'",
  })),
  body: Type.Optional(Type.String({ description: "Body — required for 'create' and 'update'" })),
  newBody: Type.Optional(Type.String({ description: "New body — alias for body in 'update' action" })),
});

const BatchParams = Type.Object({
  operations: Type.Array(BatchItem, { description: "Ordered list of operations to perform" }),
});

interface BatchResult {
  action: string;
  name: string;
  success: boolean;
  error?: string;
}

export function registerBatchTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "batch",
    label: "Batch",
    description: [
      "Perform multiple create/update/delete operations in a single call.",
      "Each operation is applied in order. Imports are auto-resolved for create/update.",
      "Operations that fail don't stop the batch — check the results for errors.",
      "Use this when making several related changes at once to save turns.",
    ].join(" "),
    parameters: BatchParams,

    async execute(_toolCallId, params, _signal, onUpdate, ctx) {
      if (!isStructuredProject(ctx.cwd)) {
        return { content: [{ type: "text", text: "Not a pi-structured project." }], details: {} };
      }

      const operations = params.operations as Array<{
        action: string;
        name: string;
        kind?: string;
        body?: string;
        newBody?: string;
      }>;

      const results: BatchResult[] = [];
      let map = generateCodeMap(ctx.cwd);
      const srcDir = path.join(ctx.cwd, "src");

      for (let i = 0; i < operations.length; i++) {
        const op = operations[i];
        const body = op.body || op.newBody;

        // Re-generate code map after each create so subsequent
        // operations in the batch can find newly-created symbols
        if (i > 0 && operations[i - 1].action === "create") {
          map = generateCodeMap(ctx.cwd);
        }

        try {
          if (op.action === "create") {
            if (!op.kind) {
              results.push({ action: "create", name: op.name, success: false, error: "kind is required for create" });
              continue;
            }

            const kind = op.kind as SymbolKind;
            const dirPath = path.join(srcDir, KIND_DIR[kind]);
            const filePath = path.join(dirPath, `${op.name}.ts`);

            if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
            if (fs.existsSync(filePath)) {
              results.push({ action: "create", name: op.name, success: false, error: "already exists" });
              continue;
            }

            const cleanBody = (body || "").trim();
            const imports = resolveAutoImports(cleanBody, [], map, ctx.cwd);
            const importBlock = imports.map((imp) => {
              if (imp.isDefault) return `import ${imp.names[0]} from "${imp.modulePath}";`;
              return `import { ${imp.names.join(", ")} } from "${imp.modulePath}";`;
            }).join("\n");

            const content = (importBlock ? importBlock + "\n\n" : "") + cleanBody + "\n";
            fs.writeFileSync(filePath, dedupImports(content), "utf-8");
            addToBarrel(ctx.cwd, kind, op.name);
            markStepCompleted(op.name);

            results.push({ action: "create", name: op.name, success: true });

          } else if (op.action === "update") {
            const filePath = findSymbolFile(op.name, map);
            if (!filePath) {
              results.push({ action: "update", name: op.name, success: false, error: "not found" });
              continue;
            }

            const oldContent = fs.readFileSync(filePath, "utf-8");
            const existingImports = parseImports(oldContent);
            const cleanBody = (body || "").trim();

            // Strip imports from body
            const lines = cleanBody.split("\n");
            const bodyLines: string[] = [];
            let inImport = true;
            let braceDepth = 0;
            for (const line of lines) {
              const t = line.trim();
              if (inImport) {
                if (t.startsWith("import ")) {
                  braceDepth = (t.match(/\{/g) || []).length - (t.match(/\}/g) || []).length;
                  continue;
                }
                if (braceDepth > 0) { braceDepth += (t.match(/\{/g) || []).length; braceDepth -= (t.match(/\}/g) || []).length; continue; }
                if (/^[\w$_,\s]+$/.test(t) || /^\} from/.test(t)) continue;
                if (t === "") continue;
                inImport = false;
              }
              bodyLines.push(line);
            }
            const strippedBody = bodyLines.join("\n");

            const resolvedImports = resolveAutoImports(strippedBody, existingImports, map, ctx.cwd);
            const importBlock = resolvedImports.map((imp) => {
              if (imp.isDefault) return `import ${imp.names[0]} from "${imp.modulePath}";`;
              return `import { ${imp.names.join(", ")} } from "${imp.modulePath}";`;
            }).join("\n");

            const content = (importBlock ? importBlock + "\n\n" : "") + strippedBody.trim() + "\n";
            fs.writeFileSync(filePath, dedupImports(content), "utf-8");
            markStepCompleted(op.name);

            results.push({ action: "update", name: op.name, success: true });

          } else if (op.action === "delete") {
            const filePath = findSymbolFile(op.name, map);
            if (!filePath) {
              results.push({ action: "delete", name: op.name, success: false, error: "not found" });
              continue;
            }

            const relDir = path.relative(srcDir, path.dirname(filePath));
            const kind = Object.entries(KIND_DIR).find(([_, dir]) => dir === relDir)?.[0] as SymbolKind | undefined;
            if (!kind) {
              results.push({ action: "delete", name: op.name, success: false, error: "unknown kind" });
              continue;
            }

            fs.unlinkSync(filePath);
            removeFromBarrel(ctx.cwd, kind, op.name);
            markStepCompleted(op.name);
            results.push({ action: "delete", name: op.name, success: true });
          }

          // Progress update
          if (onUpdate) {
            const done = results.filter((r) => r.success).length;
            onUpdate({
              content: [{ type: "text", text: `Batch: ${done}/${i + 1} done...` }],
              details: { results },
            });
          }
        } catch (err: any) {
          results.push({ action: op.action, name: op.name, success: false, error: err.message });
        }
      }

      // Refresh TS service
      try { refreshService(ctx.cwd); } catch { /* non-fatal */ }

      const succeeded = results.filter((r) => r.success).length;
      const failed = results.filter((r) => !r.success).length;

      const summary: string[] = [];
      summary.push(`Batch complete: ${succeeded} succeeded, ${failed} failed`);
      summary.push("");

      for (const r of results) {
        const icon = r.success ? "✓" : "✗";
        const err = r.error ? ` — ${r.error}` : "";
        summary.push(`  ${icon} ${r.action} ${r.name}${err}`);
      }

      if (failed > 0) {
        summary.push("");
        summary.push("Fix failures manually, then run typecheck().");
      } else {
        summary.push("");
        summary.push("Run typecheck() to verify everything compiles.");
      }

      return {
        content: [{ type: "text", text: summary.join("\n") }],
        details: { results, succeeded, failed },
        isError: failed > 0,
      };
    },
  });
}
