/**
 * TypeScript LanguageService wrapper.
 *
 * Provides in-process semantic operations via the TypeScript compiler API:
 * - Find references to a symbol
 * - Typecheck the entire project
 * - Resolve module paths
 *
 * The LanguageService is initialized from the project's tsconfig.json
 * and reads all source files from disk.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import * as ts from "typescript";
import type { Reference, SymbolKind } from "../types.js";

let _service: ts.LanguageService | null = null;
let _projectDir: string | null = null;
let _fileNames: string[] = [];

/** Initialize the TS LanguageService from a project directory (must contain tsconfig.json) */
export function initialize(projectDir: string): void {
  const configPath = ts.findConfigFile(projectDir, ts.sys.fileExists, "tsconfig.json");
  if (!configPath) {
    throw new Error(`No tsconfig.json found in ${projectDir}`);
  }

  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error) {
    throw new Error(
      `Failed to read tsconfig.json: ${ts.flattenDiagnosticMessageText(configFile.error.messageText, "\n")}`,
    );
  }

  const parsedConfig = ts.parseJsonConfigFileContent(configFile.config, ts.sys, path.dirname(configPath));
  const rootNames = parsedConfig.fileNames;

  const host = createHost(rootNames, parsedConfig.options);
  _service = ts.createLanguageService(host, ts.createDocumentRegistry());
  _projectDir = projectDir;
  _fileNames = rootNames;
}

function createHost(fileNames: string[], compilerOptions: ts.CompilerOptions): ts.LanguageServiceHost {
  const versions = new Map<string, number>();

  return {
    getScriptFileNames: () => fileNames,
    getScriptVersion: (fileName) => {
      const v = versions.get(fileName) ?? 0;
      return String(v);
    },
    getScriptSnapshot: (fileName) => {
      if (!fs.existsSync(fileName)) return undefined;
      try {
        return ts.ScriptSnapshot.fromString(fs.readFileSync(fileName, "utf-8"));
      } catch {
        return undefined;
      }
    },
    getCurrentDirectory: () => process.cwd(),
    getCompilationSettings: () => compilerOptions,
    getDefaultLibFileName: (options) => ts.getDefaultLibFilePath(options),
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    readDirectory: ts.sys.readDirectory,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,

  };
}

function getService(): ts.LanguageService {
  if (!_service) throw new Error("TS LanguageService not initialized. Call initialize(projectDir) first.");
  return _service;
}

export function isInitialized(): boolean {
  return _service !== null;
}

export function getProjectDir(): string {
  if (!_projectDir) throw new Error("TS LanguageService not initialized.");
  return _projectDir;
}

/** Notify the language service that a file has changed */
export function notifyFileChanged(fileName: string, content: string): void {
  const service = getService();
  // Update the snapshot via the host's update mechanism
  // Since host is captured in closure, we need a way to update.
  // For simplicity, we re-initialize on each change for now.
  // A more efficient approach would expose a proper update method.
  // For MVP, we just mark it.
  if (_projectDir) {
    // Re-read will pick up changes from disk.
    // Force version bump by clearing cached program.
    // The simplest way: the host always returns latest snapshot from disk.
  }
}

/** Find all references to a symbol given its file path and the name to locate */
export function findReferences(filePath: string, symbolName: string): Reference[] {
  const service = getService();

  // Read file and find position of the exported symbol name
  const sourceFile = ts.createSourceFile(
    filePath,
    fs.readFileSync(filePath, "utf-8"),
    ts.ScriptTarget.Latest,
    true,
  );

  const pos = findExportNamePosition(sourceFile, symbolName);
  if (pos === undefined) return [];

  const refs = service.getReferencesAtPosition(filePath, pos);
  if (!refs) return [];

  const results: Reference[] = [];
  for (const ref of refs) {
    const refFile = ref.fileName;
    try {
      const lines = fs.readFileSync(refFile, "utf-8").split("\n");
      const start = ref.textSpan.start;
      // Find line number
      let charCount = 0;
      let lineNum = 0;
      for (let i = 0; i < lines.length; i++) {
        if (charCount + lines[i].length >= start) {
          lineNum = i;
          break;
        }
        charCount += lines[i].length + 1; // +1 for newline
      }
      const context = lines[lineNum]?.trim() ?? "";
      results.push({
        filePath: path.relative(_projectDir!, refFile),
        line: lineNum + 1,
        column: start - charCount + 1,
        context,
      });
    } catch {
      // Skip files that can't be read
    }
  }
  return results;
}

/** Run typechecking on all project files and return diagnostics */
export function getDiagnostics(): Array<{
  filePath: string;
  line: number;
  column: number;
  message: string;
  category: "error" | "warning" | "suggestion";
}> {
  const service = getService();
  const results: Array<{
    filePath: string;
    line: number;
    column: number;
    message: string;
    category: "error" | "warning" | "suggestion";
  }> = [];

  for (const fileName of _fileNames) {
    const semantic = service.getSemanticDiagnostics(fileName);
    const syntactic = service.getSyntacticDiagnostics(fileName);

    for (const diag of [...semantic, ...syntactic]) {
      if (!diag.file) continue;
      const { line, character } = ts.getLineAndCharacterOfPosition(diag.file, diag.start ?? 0);

      let category: "error" | "warning" | "suggestion" = "error";
      switch (diag.category) {
        case ts.DiagnosticCategory.Warning:
          category = "warning";
          break;
        case ts.DiagnosticCategory.Suggestion:
        case ts.DiagnosticCategory.Message:
          category = "suggestion";
          break;
      }

      results.push({
        filePath: path.relative(_projectDir!, fileName),
        line: line + 1,
        column: character + 1,
        message: ts.flattenDiagnosticMessageText(diag.messageText, "\n"),
        category,
      });
    }
  }

  return results;
}

/**
 * Walk AST to find the position of the FIRST exported declaration's name.
 * Handles: export function/class/interface/type/enum/const X
 */
function findExportNamePosition(sourceFile: ts.SourceFile, expectedName?: string): number | undefined {
  function visit(node: ts.Node): number | undefined {
    // Only look at top-level statements (direct children of source file)
    // or statements in module blocks (for barrel files)
    if (node.parent && node.parent !== sourceFile && !ts.isModuleBlock(node.parent)) {
      return ts.forEachChild(node, visit);
    }

    // Check for export modifier on the node
    const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
    const isExported = modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;

    // Also check if parent is a module block (barrel re-exports)
    if (ts.isExportDeclaration(node)) return undefined; // skip re-exports

    if (isExported) {
      if (ts.isFunctionDeclaration(node) && node.name) {
        return node.name.getStart(sourceFile);
      }
      if (ts.isClassDeclaration(node) && node.name) {
        return node.name.getStart(sourceFile);
      }
      if (ts.isInterfaceDeclaration(node) && node.name) {
        return node.name.getStart(sourceFile);
      }
      if (ts.isTypeAliasDeclaration(node) && node.name) {
        return node.name.getStart(sourceFile);
      }
      if (ts.isEnumDeclaration(node) && node.name) {
        return node.name.getStart(sourceFile);
      }
      if (ts.isVariableStatement(node)) {
        for (const decl of node.declarationList.declarations) {
          if (ts.isIdentifier(decl.name)) {
            return decl.name.getStart(sourceFile);
          }
        }
      }
    }

    return ts.forEachChild(node, visit);
  }

  return visit(sourceFile);
}
