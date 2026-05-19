/**
 * Project detection — determines if cwd is a pi-structured project.
 */

import * as fs from "node:fs";
import * as path from "node:path";
import { ALL_SYMBOL_DIRS } from "../types.js";

/** Check if the given directory is a pi-structured project */
export function isStructuredProject(cwd: string): boolean {
  // 1. Marker file
  if (fs.existsSync(path.join(cwd, ".pi-structured"))) return true;

  // 2. Has tsconfig.json
  if (!fs.existsSync(path.join(cwd, "tsconfig.json"))) return false;

  // 3. Has src/ with at least one symbol directory
  const srcDir = path.join(cwd, "src");
  if (!fs.existsSync(srcDir) || !fs.statSync(srcDir).isDirectory()) return false;

  // Check for at least one symbol directory
  for (const dir of ALL_SYMBOL_DIRS) {
    const fullDir = path.join(srcDir, dir);
    if (fs.existsSync(fullDir) && fs.statSync(fullDir).isDirectory()) {
      return true;
    }
  }

  return false;
}

/** Find the pi-structured project root given a working directory */
export function findProjectRoot(cwd: string): string | null {
  let current = cwd;
  while (true) {
    if (isStructuredProject(current)) return current;
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}
