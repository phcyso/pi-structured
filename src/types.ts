/** Kind of exported TypeScript symbol */
export type SymbolKind = "function" | "class" | "interface" | "type" | "enum" | "const";

/** Directory name for each symbol kind (plural) */
export const KIND_DIR: Record<SymbolKind, string> = {
  function: "functions",
  class: "classes",
  interface: "interfaces",
  type: "types",
  enum: "enums",
  const: "consts",
};

/** All symbol directories relative to project src/ */
export const ALL_SYMBOL_DIRS = Object.values(KIND_DIR);

/** Lightweight symbol reference for code map / search results */
export interface SymbolInfo {
  name: string;
  kind: SymbolKind;
  filePath: string; // relative to project root
  absolutePath: string;
  docComment?: string;
}

/** Full symbol body returned by get_symbol */
export interface SymbolBody {
  name: string;
  kind: SymbolKind;
  filePath: string;
  body: string; // full source text of the symbol
  imports: ImportDecl[];
}

/** A single import declaration */
export interface ImportDecl {
  names: string[]; // named imports, e.g. ["User"]; or ["default"] for default import
  modulePath: string; // relative path, e.g. "../types/User"
  isDefault: boolean;
  isTypeOnly: boolean;
}

/** A reference to a symbol from get_references */
export interface Reference {
  filePath: string;
  line: number;
  column: number;
  context: string; // surrounding line of source
}

/** Full code map structure */
export interface CodeMap {
  projectName: string;
  dependencies: Record<string, string>; // package -> version
  entrypoints: SymbolInfo[];
  symbols: Record<SymbolKind, SymbolInfo[]>;
}
