/**
 * Code map generator — scans the project filesystem to build a structural overview.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import type { CodeMap, SymbolInfo, SymbolKind } from "../types.js";
import { ALL_SYMBOL_DIRS, KIND_DIR } from "../types.js";

/**
 * Scan the project and generate a code map.
 * Crawls src/{functions,classes,types,interfaces,enums,consts}/ for exported symbols.
 */
export function generateCodeMap(projectDir: string): CodeMap {
  const pkgJson = readPackageJson(projectDir);
  const srcDir = path.join(projectDir, "src");

  const symbols: Record<SymbolKind, SymbolInfo[]> = {
    function: [],
    class: [],
    interface: [],
    type: [],
    enum: [],
    const: [],
  };

  for (const kind of Object.keys(KIND_DIR) as SymbolKind[]) {
    const dir = path.join(srcDir, KIND_DIR[kind]);
    if (!fs.existsSync(dir)) continue;

    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".ts") || entry.name.endsWith(".d.ts")) continue;

      const filePath = path.join(dir, entry.name);
      const symbolName = entry.name.replace(/\.ts$/, "");

      // Skip index files and barrel files
      if (symbolName === "index") continue;

      try {
        const content = fs.readFileSync(filePath, "utf-8");
        const docComment = extractFirstDocComment(content);

        symbols[kind].push({
          name: symbolName,
          kind,
          filePath: path.relative(projectDir, filePath),
          absolutePath: filePath,
          docComment,
        });
      } catch {
        // Skip unreadable files
      }
    }
  }

  // Heuristic entrypoints: look for a "main" function
  const entrypoints = symbols.function.filter((s) => s.name === "main");

  return {
    projectName: pkgJson?.name ?? path.basename(projectDir),
    dependencies: pkgJson?.dependencies ?? {},
    entrypoints,
    symbols,
  };
}

function readPackageJson(dir: string): { name?: string; dependencies?: Record<string, string> } | null {
  try {
    const pkgPath = path.join(dir, "package.json");
    return JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
  } catch {
    return null;
  }
}

/** Extract the first JSDoc comment before the main export */
function extractFirstDocComment(content: string): string | undefined {
  const match = content.match(/\/\*\*[\s\S]*?\*\//);
  if (!match) return undefined;
  // Clean up: remove leading * and whitespace
  return match[0]
    .split("\n")
    .map((line) => line.replace(/^\s*\/?\*+\/?\s*/, "").trim())
    .filter(Boolean)
    .join(" ")
    .trim();
}

/** Format the code map as a human-readable text block for the LLM */
export function formatCodeMap(map: CodeMap, projectDir: string): string {
  const lines: string[] = [];

  // ── CRITICAL: Mode establishment (MUST come first, before symbol listing) ──
  lines.push("[PI-STRUCTURED MODE ACTIVE]");
  lines.push("You are in a semantic-code-editing project. The usual file tools are REPLACED:");
  lines.push("");
  lines.push("  Instead of:           Use:");
  lines.push('  ─────────────────────────────────────────────────────');
  lines.push('  read a source file     get_symbol("name")');
  lines.push('  edit a source file     update_symbol("name", newBody)');
  lines.push('  write a new file       create_symbol(name, kind, body, imports?)');
  lines.push('  grep / search code     find_symbol("query")  or  get_references("name")');
  lines.push('  manage imports         manage_imports("name", imports[])');
  lines.push("");
  lines.push("read/edit/write/grep on source files under src/ WILL FAIL. Do not try them.");
  lines.push("Do NOT use bash (cat, echo >, mv, rm) to bypass this — it breaks the project.");
  lines.push("");
  lines.push("Allowed: bash for npm/tsc/git, read/write for config files (package.json, tsconfig.json).");
  lines.push("");
  lines.push("───");
  lines.push("");

  lines.push(`Project: ${map.projectName}`);

  // Dependencies
  const deps = Object.entries(map.dependencies);
  if (deps.length > 0) {
    const depStr = deps
      .map(([name, version]) => `${name}@${version}`)
      .join(", ");
    lines.push(`Dependencies: ${depStr}`);
  }

  // Entrypoints
  if (map.entrypoints.length > 0) {
    lines.push("");
    lines.push("Entrypoints:");
    for (const ep of map.entrypoints) {
      lines.push(`  ${ep.name}()${ep.docComment ? ` — "${ep.docComment}"` : ""}`);
    }
  }

  // Symbols by kind
  const kindLabels: Record<SymbolKind, string> = {
    function: "Functions",
    class: "Classes",
    interface: "Interfaces",
    type: "Types",
    enum: "Enums",
    const: "Constants",
  };

  // Build import graph for impact analysis
  const importedBy = buildImportGraph(map);

  let totalSymbols = 0;
  for (const [kind, label] of Object.entries(kindLabels) as [SymbolKind, string][]) {
    const syms = map.symbols[kind];
    if (syms.length === 0) continue;
    totalSymbols += syms.length;
    lines.push("");
    lines.push(`${label} (${syms.length}):`);
    for (const sym of syms) {
      const doc = sym.docComment ? ` — "${sym.docComment}"` : "";
      const importers = importedBy.get(sym.name);
      const impact = importers && importers.length > 0
        ? ` [imported by: ${importers.slice(0, 4).join(", ")}${importers.length > 4 ? ` +${importers.length - 4}` : ""}]`
        : "";
      lines.push(`  ${sym.name}${doc}${impact}`);
    }
  }

  lines.push("");

  // Impact warnings
  const highImpact: Array<{ name: string; count: number }> = [];
  for (const [name, importers] of importedBy) {
    if (importers.length >= 5) {
      highImpact.push({ name, count: importers.length });
    }
  }
  if (highImpact.length > 0) {
    highImpact.sort((a, b) => b.count - a.count);
    lines.push("⚠️  High-impact symbols (modify with care — affects many files):");
    for (const hi of highImpact) {
      lines.push(`  ${hi.name} — imported by ${hi.count} symbols`);
    }
    lines.push("");
  }

  // ── Data Model (compact shapes to avoid 8+ get_symbol calls) ──
  const model = buildDataModel(map);
  if (model) {
    lines.push("");
    lines.push("───");
    lines.push("Data model (use get_symbol for full bodies):");
    lines.push(model);
  }

  lines.push("───");
  lines.push("Quick reference:");
  lines.push("  code_map()              — Refresh this overview");
  lines.push('  find_symbol("query")    — Search for a symbol by name');
  lines.push('  get_symbol("name")      — Read a symbol\'s full source body and imports');
  lines.push('  get_references("name")  — Find all places a symbol is used');
  lines.push("  typecheck()             — Run TypeScript type-checking");
  lines.push('  create_symbol(name, kind, body) — Create new symbol (imports auto-resolved)');
  lines.push("  update_symbol(name, newBody)    — Replace symbol body (imports auto-resolved)");
  lines.push("  delete_symbol(name)             — Remove symbol");
  lines.push('  add_dependency("pkg-name")      — npm install a package');
  lines.push("");
  lines.push("You never need file paths — symbols are identified by name only.");

  return lines.join("\n");
}

/**
 * Build a map from symbol name → list of symbols that import it.
 */
function buildImportGraph(map: CodeMap): Map<string, string[]> {
  const importedBy = new Map<string, string[]>();
  const allSymbols = Object.values(map.symbols).flat();

  for (const sym of allSymbols) {
    try {
      const source = fs.readFileSync(sym.absolutePath, "utf-8");
      // Quick regex to find barrel imports from "../index" or direct imports
      const importMatch = source.match(/import\s*\{([^}]*)\}\s*from\s*["']([^"']+)["']/g);
      if (!importMatch) continue;

      for (const imp of importMatch) {
        const namesMatch = imp.match(/\{([^}]*)\}/);
        if (!namesMatch) continue;
        const names = namesMatch[1].split(",").map((n) => n.trim()).filter(Boolean);
        for (const name of names) {
          if (!importedBy.has(name)) importedBy.set(name, []);
          const list = importedBy.get(name)!;
          if (!list.includes(sym.name)) list.push(sym.name);
        }
      }
    } catch {
      // File unreadable — skip
    }
  }

  return importedBy;
}

/** Build a compact data model summary from interface/enum/store files */
function buildDataModel(map: CodeMap): string | null {
  const lines: string[] = [];

  // Interface shapes
  const interfaces = [...map.symbols.interface, ...map.symbols.type];
  if (interfaces.length > 0) {
    lines.push("");
    lines.push("Interfaces & Types:");
    for (const sym of interfaces) {
      try {
        const source = fs.readFileSync(sym.absolutePath, "utf-8");
        const fields = extractFields(source);
        if (fields.length > 0) {
          lines.push(`  ${sym.name}: ${fields.join(", ")}`);
        } else {
          lines.push(`  ${sym.name}: (type alias)`);
        }
      } catch {
        // unreadable
      }
    }
  }

  // Enums
  if (map.symbols.enum.length > 0) {
    lines.push("");
    lines.push("Enums:");
    for (const sym of map.symbols.enum) {
      try {
        const source = fs.readFileSync(sym.absolutePath, "utf-8");
        const values = extractEnumValues(source);
        if (values.length > 0) {
          lines.push(`  ${sym.name}: ${values.join(" | ")}`);
        }
      } catch {
        // unreadable
      }
    }
  }

  // Stores (const Map declarations)
  const stores = map.symbols.const.filter((s) => s.name.endsWith("Store"));
  if (stores.length > 0) {
    lines.push("");
    lines.push("Stores (in-memory Maps):");
    for (const sym of stores) {
      try {
        const source = fs.readFileSync(sym.absolutePath, "utf-8");
        const mapType = extractMapType(source);
        if (mapType) {
          lines.push(`  ${sym.name}: ${mapType}`);
        } else {
          lines.push(`  ${sym.name}`);
        }
      } catch {
        // unreadable
      }
    }
  }

  // Conventions
  lines.push("");
  lines.push("Conventions:");
  lines.push("  Imports: from \"../index\" (barrel re-exports all symbols)");
  lines.push("  IDs: crypto.randomUUID()");
  lines.push("  Timestamps: new Date().toISOString()");
  lines.push("  Errors: throw new Error(\"message\")");
  lines.push("  Store iteration: Array.from(storeName.values())");
  lines.push("  Routes: app.get/post/put/delete(path, handler) in main()");

  return lines.join("\n");
}

/** Extract field names from an interface/type definition */
function extractFields(source: string): string[] {
  // Match: fieldName: Type; or fieldName?: Type;
  const fieldRegex = /^\s*(\w+)(\?)?\s*:\s*([^;]+);/gm;
  const fields: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = fieldRegex.exec(source)) !== null) {
    const name = match[1];
    const optional = match[2] ? "?" : "";
    const type = match[3].trim().split("\n")[0]; // first line of type only
    const shortType = type.length > 20 ? type.slice(0, 20) + "..." : type;
    fields.push(`${name}${optional}: ${shortType}`);
  }
  return fields;
}

/** Extract enum member values */
function extractEnumValues(source: string): string[] {
  const memberRegex = /^\s*(\w+)\s*=\s*"([^"]+)"/gm;
  const values: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = memberRegex.exec(source)) !== null) {
    values.push(`"${match[2]}"`);
  }
  return values;
}

/** Extract the Map type from a const declaration like Map<string, Book> */
function extractMapType(source: string): string | null {
  const match = source.match(/Map<([^>]+)>/);
  return match ? `Map<${match[1]}>` : null;
}
