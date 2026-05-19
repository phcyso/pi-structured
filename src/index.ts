/**
 * pi-structured — Semantic code editing extension for pi.
 *
 * Replaces text-based read/edit/write/grep tools with LSP-backed symbol-level tools
 * for TypeScript projects organized as file-per-symbol.
 *
 * Designed for greenfield projects scaffolded by this extension.
 *
 * Usage:
 *   pi -e ~/dev/pi-structured/src/index.ts
 *
 * See DESIGN.md for full architecture and rationale.
 */

import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { isStructuredProject } from "./services/project-detector.js";
import { generateCodeMap, formatCodeMap } from "./services/code-map.js";

// Tools
import { registerCodeMapTool } from "./tools/code-map.js";
import { registerFindSymbolTool } from "./tools/find-symbol.js";
import { registerGetSymbolTool } from "./tools/get-symbol.js";
import { registerGetReferencesTool } from "./tools/get-references.js";
import { registerTypecheckTool } from "./tools/typecheck.js";
import { registerCreateSymbolTool } from "./tools/create-symbol.js";
import { registerUpdateSymbolTool } from "./tools/update-symbol.js";
import { registerDeleteSymbolTool } from "./tools/delete-symbol.js";
import { registerManageImportsTool } from "./tools/manage-imports.js";
import { registerAddDependencyTool } from "./tools/add-dependency.js";
import { registerBatchTool } from "./tools/batch.js";

// Overrides
import { registerReadOverride } from "./overrides/read.js";
import { registerEditWriteOverrides } from "./overrides/edit-write.js"; // write override only

// Scaffolding
import { registerScaffoldCommands } from "./scaffold/index.js";
import { registerPlanTool, markStepCompleted, recordAttempt, clearPlan, getStuckSteps } from "./tools/plan.js";

// ─── Path helpers ───────────────────────────────────────────────

const SYMBOL_DIRS = ["functions", "classes", "types", "interfaces", "enums", "consts", "components"];

function isInSymbolDir(filePath: string, cwd: string): boolean {
  const srcDir = path.join(cwd, "src");
  const absolute = path.resolve(cwd, filePath);
  const rel = path.relative(srcDir, absolute);
  if (rel.startsWith("..")) return false;
  const firstSegment = rel.split(path.sep)[0];
  return SYMBOL_DIRS.includes(firstSegment);
}

/** Detect if a bash command references files in symbol directories */
function detectSourceFileAccess(command: string, cwd: string): string[] {
  const srcDir = path.join(cwd, "src");
  const accessed: string[] = [];

  // Common commands that access files: cat, echo >, rm, mv, cp, touch, sed, etc.
  const fileArgs = command.match(/(?:cat|echo\s+[^|>&]+>|rm|mv|cp|touch|sed\s+-i)\s+([^\s|;&><]+)/g);
  if (!fileArgs) return [];

  for (const frag of fileArgs) {
    // Extract the file path
    const parts = frag.split(/\s+/);
    for (const part of parts.slice(1)) {
      if (part.startsWith("-")) continue;
      const cleaned = part.replace(/^["']|["']$/g, "");
      if (cleaned.endsWith(".ts") || cleaned.endsWith(".tsx")) {
        const absPath = path.resolve(cwd, cleaned);
        const rel = path.relative(srcDir, absPath);
        if (!rel.startsWith("..") && SYMBOL_DIRS.includes(rel.split(path.sep)[0])) {
          accessed.push(absPath);
        }
      }
    }
  }
  return accessed;
}

// ─── Extension entry point ───────────────────────────────────────

export default function (pi: ExtensionAPI) {
  // ── Register semantic tools ──────────────────────────────────
  registerCodeMapTool(pi);
  registerFindSymbolTool(pi);
  registerGetSymbolTool(pi);
  registerGetReferencesTool(pi);
  registerTypecheckTool(pi);
  registerCreateSymbolTool(pi);
  registerUpdateSymbolTool(pi);
  registerDeleteSymbolTool(pi);
  registerManageImportsTool(pi);
  registerAddDependencyTool(pi);
  registerBatchTool(pi);
  registerPlanTool(pi);

  // ── Register overrides ────────────────────────────────────────
  registerReadOverride(pi);
  registerEditWriteOverrides(pi);

  // ── Register scaffold commands ────────────────────────────────
  registerScaffoldCommands(pi);

  // ── Session lifecycle ─────────────────────────────────────────
  pi.on("session_start", async (_event, ctx) => {
    if (!isStructuredProject(ctx.cwd)) {
      return;
    }

    // Generate and inject the code map as a hidden message
    try {
      const map = generateCodeMap(ctx.cwd);
      const text = formatCodeMap(map, ctx.cwd);

      pi.sendMessage(
        {
          customType: "pi-structured-code-map",
          content: text,
          display: false,
        },
        { deliverAs: "nextTurn" },
      );
    } catch (err: any) {
      ctx.ui.notify(`pi-structured: code map failed — ${err.message}`, "warning");
    }
  });

  // ── Per-turn reminder ────────────────────────────────────────
  // Inject a brief mode reminder before each agent turn so the
  // agent doesn't forget and reach for read/edit out of habit.
  pi.on("before_agent_start", async (_event, ctx) => {
    if (!isStructuredProject(ctx.cwd)) return;

    return {
      message: {
        customType: "pi-structured-reminder",
        content: [
          "[PI-STRUCTURED] Use semantic tools: get_symbol, update_symbol, create_symbol, code_map.",
          "Raw read/edit/write/grep on source files is blocked. typecheck() after changes.",
        ].join(" "),
        display: false,
      },
    };
  });

  // ── Tool call guardrails + plan tracking ───────────────────
  pi.on("tool_call", async (event, ctx) => {
    // Track plan attempts before execution
    if (event.toolName === "create_symbol" || event.toolName === "update_symbol" || event.toolName === "delete_symbol") {
      const symbolName = (event.input as any)?.name || (event.input as any)?.symbolName;
      if (symbolName) recordAttempt(symbolName);
    }

    // Block raw write/edit to symbol directories.
    // The write tool is overridden with our own implementation.
    // The edit tool is NOT overridden — we block it here and let
    // the built-in edit handle non-symbol files.
    if (event.toolName === "write" || event.toolName === "edit") {
      const filePath = (event.input as any)?.path || (event.input as any)?.file_path;
      if (filePath && isInSymbolDir(filePath, ctx.cwd)) {
        const symName = path.basename(filePath, ".ts");

        return {
          block: true,
          reason: [
            `⛔ BLOCKED — Direct file modification is disabled for source code.`,
            "",
            `Replace your ${event.toolName}() call with the appropriate semantic tool:`,
            `  create_symbol("${symName}", ...)  — create new symbol`,
            `  update_symbol("${symName}", ...)  — modify symbol body`,
            `  delete_symbol("${symName}")       — remove symbol`,
          ].join("\n"),
        };
      }
    }

    // Redirect grep for symbol directories — suggest find_symbol
    if (event.toolName === "grep") {
      const grepPath = (event.input as any)?.path;
      if (grepPath && isInSymbolDir(grepPath, ctx.cwd)) {
        const pattern = (event.input as any)?.pattern || "symbol";
        return {
          block: true,
          reason: [
            `⛔ BLOCKED — grep is disabled for source code in pi-structured projects.`,
            "",
            `Replace your grep() call with:`,
            `  find_symbol("partial name")  — search symbols by name`,
            `  get_references("name")       — find all usages of a symbol`,
            "",
            "Grep is available for config files, test files, and docs.",
          ].join("\n"),
        };
      }
    }

    // Intercept bash commands that read, write, or delete source files.
    // We don't block them outright (bash is too general), but we inject
    // a strong warning into the command output after it runs.
    if (event.toolName === "bash") {
      const command = (event.input as any)?.command || "";
      const affected = detectSourceFileAccess(command, ctx.cwd);
      if (affected.length > 0) {
        // Mutate the command to append a warning to its output
        const symNames = affected.map((f) => path.basename(f, ".ts")).join(", ");
        const warningCmd = [
          `echo ""`,
          `echo "⚠️  WARNING: This bash command accessed source files: ${symNames}"`,
          `echo "In pi-structured projects, use semantic tools instead:"`,
          `echo "  get_symbol(\"name\")  — read a symbol"`,
          `echo "  update_symbol(\"name\", body)  — modify a symbol"`,
          `echo "  create_symbol(...)  — create a symbol"`,
        ].join(" && ");

        // Use a subshell to run the original command AND the warning
        (event.input as any).command = `(${command}); ${warningCmd}`;
      }
    }
  });

  // ── Plan progress tracking ──────────────────────────────────
  pi.on("tool_result", async (event, ctx) => {
    if (event.toolName === "create_symbol" || event.toolName === "update_symbol" || event.toolName === "delete_symbol") {
      if (!event.isError) {
        const symbolName = (event.input as any)?.name || (event.input as any)?.symbolName;
        if (symbolName) markStepCompleted(symbolName);
      }

      // Check for stuck steps and warn
      const stuck = getStuckSteps();
      if (stuck.length > 0 && ctx.hasUI) {
        const names = stuck.map((s) => `"${s.symbol}" (${s.attempts}x)`).join(", ");
        ctx.ui.setStatus("plan-warn", ctx.ui.theme.fg("warning", `⚠️ Stuck: ${names} — try delete+recreate`));
      }
    }
  });

  // ── Clear plan on new session ───────────────────────────────
  pi.on("session_start", () => {
    clearPlan();
  });

  // ── @symbol references in user input ────────────────────────
  // Intercept user messages and resolve @symbolName to proper
  // semantic tool calls, so users can type "fix @lendBook" instead
  // of "fix src/functions/lendBook.ts".
  pi.on("input", async (event, ctx) => {
    if (!isStructuredProject(ctx.cwd)) return { action: "continue" };

    const text = event.text;
    const atRefs = text.match(/@([\w$]+)/g);
    if (!atRefs || atRefs.length === 0) return { action: "continue" };

    // Resolve each @symbol to confirm it exists
    const map = generateCodeMap(ctx.cwd);
    const resolved: string[] = [];
    const unresolved: string[] = [];

    for (const ref of atRefs) {
      const name = ref.slice(1); // remove @
      const found = Object.values(map.symbols).flat().find((s) => s.name === name);
      if (found) {
        resolved.push(name);
      } else {
        unresolved.push(name);
      }
    }

    if (unresolved.length > 0) {
      ctx.ui.notify(
        `@${unresolved.join(", @")} not found. Try find_symbol() to search.`,
        "warning",
      );
    }

    // Replace @references with semantic tool hints
    if (resolved.length > 0) {
      let newText = text;
      for (const name of resolved) {
        newText = newText.replace(`@${name}`, `get_symbol("${name}")`);
      }
      return { action: "transform", text: newText };
    }

    return { action: "continue" };
  });
}
