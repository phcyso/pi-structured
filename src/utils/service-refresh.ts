/**
 * Tells TypeScript LanguageService a file was added, changed, or removed.
 * Since our LanguageService host reads from disk, we only need to
 * re-initialize when files are added/removed.
 */
import * as path from "node:path";
import * as ts from "typescript";
import * as fs from "node:fs";
import { initialize } from "../services/ts-service.js";

let _lastFileList: string[] = [];

export function getProjectFiles(projectDir: string): string[] {
  const configPath = ts.findConfigFile(projectDir, ts.sys.fileExists, "tsconfig.json");
  if (!configPath) return [];
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error) return [];
  const parsedConfig = ts.parseJsonConfigFileContent(
    configFile.config,
    ts.sys,
    path.dirname(configPath),
  );
  return parsedConfig.fileNames;
}

/**
 * Call after creating or deleting a symbol file.
 * Re-initializes the TS LanguageService so it picks up the new file list.
 */
export function refreshService(projectDir: string): void {
  const currentFiles = getProjectFiles(projectDir);
  // Simple check: if file count changed or any file is new/removed, reinit
  const needsReinit =
    currentFiles.length !== _lastFileList.length ||
    !currentFiles.every((f) => _lastFileList.includes(f));

  if (needsReinit) {
    try {
      initialize(projectDir);
      _lastFileList = currentFiles;
    } catch {
      // If reinit fails, the project may be in an invalid state — the typecheck tool will report it
    }
  }
}
