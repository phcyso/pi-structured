# pi-structured — Design & Architecture

> Companion to [README.md](./README.md). Documents the architecture, design decisions,
> implementation history, and known limitations.

## What Problem This Solves

AI coding agents waste context window and time by:
1. Running `rg` (text grep) to find functions/classes across thousands of files
2. Reading large files when they only care about one symbol
3. Having no structural understanding of the codebase — rediscovering layout each turn
4. Managing imports manually, which is error-prone

## Core Idea

Replace pi's built-in `read`/`edit`/`write`/`grep` tools with **semantic, LSP-backed tools** that operate at the symbol level, not the text level. The agent navigates a "code map" of exported symbols and edits individual symbols, with imports auto-managed by the TypeScript compiler API.

File-per-symbol layout is enforced: each exported function, class, interface, type, enum, or const gets its own file. This makes edits surgically targeted (touching ~30-line files instead of 2000-line monoliths) and makes the code-map trivially derivable from the filesystem.

## Scope

- **TypeScript only** — uses the `typescript` npm package (LanguageService API) in-process, no external LSP server
- **Greenfield only** — projects scaffolded by this extension; no brownfield/migration support
- **File-per-symbol** — one exported symbol per file, named after the symbol

## Usage

```bash
pi -e ~/dev/pi-structured/src/index.ts
```

The extension auto-detects pi-structured projects (via `.pi-structured` marker file or directory layout). In non-structured projects, tools are registered but session-level features (code map injection, guardrails) don't activate.

## Implementation Status

### ✅ Phase 1: Core Services (COMPLETE)
- ✅ `ts-service.ts`: TypeScript LanguageService wrapper (init, findReferences, getDiagnostics)
- ✅ `project-detector.ts`: Detect if cwd is a pi-structured project (marker file or layout)
- ✅ `code-map.ts`: Scan project and generate formatted code map text
- ✅ `barrel.ts`: Regenerate, add-to, remove-from barrel (src/index.ts)
- ✅ `imports.ts`: Parse imports, findSymbolFile, computeImportPath
- ✅ `service-refresh.ts`: Refresh TS LanguageService after file changes

### ✅ Phase 2: Read-Only Tools (COMPLETE)
- ✅ `code_map` tool — returns structural project overview
- ✅ `find_symbol` tool — prefix/substring search across symbols
- ✅ `get_symbol` tool — returns full body + parsed imports
- ✅ `get_references` tool — TS LanguageService findReferences
- ✅ `typecheck` tool — runs diagnostics, returns formatted results
- ✅ `read` override — blocks symbol dirs, redirects to get_symbol; works for non-symbol files

### ✅ Phase 3: Write Tools (COMPLETE)
- ✅ `create_symbol` tool — writes file, updates barrel, manages imports
- ✅ `update_symbol` tool — replaces body, preserves existing imports
- ✅ `delete_symbol` tool — removes file, updates barrel, reports remaining refs
- ✅ `manage_imports` tool — declaratively sets imports for a symbol file
- ✅ `write` override — blocks symbol dirs, works for non-symbol files
- ✅ `edit` guard (tool_call) — blocks edit attempts on symbol dirs; built-in edit handles non-symbol
- ✅ `grep` guard (tool_call) — redirects grep on symbol dirs to find_symbol/get_references

### ✅ Phase 4: Scaffolding (COMPLETE)
- ✅ `add_dependency` tool — runs npm install, returns version
- ✅ `/scaffold:express-api` — Express + TypeScript REST API
- ✅ `/scaffold:web-app` — React + Vite + TypeScript frontend
- ✅ `/scaffold:cli` — CLI tool
- ✅ `/scaffold:library` — npm package/library
- ✅ `/scaffold:vitest` — Add Vitest testing setup
- ✅ `/scaffold` — list available scaffolds
- ✅ `git init` + auto-commit on scaffold

### Phase 5: Polish (PARTIAL)
- ✅ Clear error messages guiding the LLM to use semantic tools
- ✅ Test directory scaffolding (src/__tests__/ mirrors src/)
- ✅ `session_start` code map injection via hidden message
- ⬜ Performance: cache code map until invalidated (currently regenerates each call)
- ⬜ Watch mode: auto-refresh code map on file changes

## Verified Behaviors

Tested end-to-end with pi:
- ✅ Project detection: correctly identifies structured vs non-structured projects
- ✅ Code map generation: properly extracts symbols, doc comments, entrypoints
- ✅ Barrel regeneration: correct re-exports with proper directory comments
- ✅ TypeScript LanguageService: findReferences finds declarations, imports, usages, barrel refs
- ✅ create_symbol: creates file, manages imports, updates barrel
- ✅ update_symbol: replaces body, preserves existing imports
- ✅ LLM correctly uses semantic tools without being told — the code map prompt guides it

## Architecture Overview

```
Agent sends prompt
  │
  ▼
pi sends to LLM with injected code-map context (at session_start only)
  │
  ▼
LLM calls semantic tools:
  ├── code_map()           — refresh structural overview of project
  ├── find_symbol(name)    — search for a symbol
  ├── get_symbol(name)     — read full body of a symbol
  ├── create_symbol(...)   — create new symbol file + auto-imports + barrel update
  ├── update_symbol(...)   — replace symbol body
  ├── delete_symbol(...)   — remove symbol + cleanup references + barrel update
  ├── get_references(name) — find all references to a symbol
  ├── typecheck()          — run tsc and return diagnostics
  ├── manage_imports(...)  — set imports for a symbol
  └── add_dependency(pkg)  — npm install + import management
  │
  ▼
Extension intercepts tool_call events:
  - Blocks raw read/edit/write/grep to symbol files
  - Redirects agent to use semantic tools instead
  - Allows passthrough for config files, test files, docs, assets
```

## File Layout (Enforced)

```
project/
├── .pi-structured          # Marker file
├── tsconfig.json
├── package.json
├── src/
│   ├── index.ts            # barrel: re-exports all symbols
│   ├── functions/          # export function ... (one per file)
│   ├── classes/            # export class ... (one per file)
│   ├── types/              # export type ... (one per file)
│   ├── interfaces/         # export interface ... (one per file)
│   ├── enums/              # export enum ... (one per file)
│   ├── consts/             # export const ... (one per file)
│   ├── components/         # React components (one per file)
│   └── __tests__/          # mirrors src/ structure
```

## Code Map Format (Injected at session_start)

```
[PROJECT CODE MAP — pi-structured]
Project: my-app
Dependencies: express@4.x, zod@3.x

Entrypoints:
  main()  — src/functions/main.ts

Functions (3):
  authenticate  — src/functions/authenticate.ts  "Authenticates a user with JWT"
  hashPassword  — src/functions/hashPassword.ts
  main          — src/functions/main.ts

Classes (1):
  UserService   — src/classes/UserService.ts

Types (1):
  User          — src/types/User.ts

───
Available tools:
  code_map()              — Refresh this overview
  find_symbol("query")    — Search for a symbol by name
  get_symbol("name")      — Read a symbol's full source body and imports
  ...
```

## Tool Reference

| Tool | Purpose |
|------|---------|
| `code_map()` | Structural overview of all exported symbols |
| `find_symbol(query, kind?)` | Search symbols by name |
| `get_symbol(name)` | Read full body + imports of a symbol |
| `create_symbol(name, kind, body, imports?)` | Create new symbol file |
| `update_symbol(name, newBody)` | Replace symbol body (preserves imports) |
| `delete_symbol(name)` | Remove symbol, report remaining refs |
| `manage_imports(symbolName, imports[])` | Set imports for a symbol file |
| `get_references(name)` | Find all references using TS LanguageService |
| `typecheck()` | Run TypeScript diagnostics |
| `add_dependency(pkg, dev?)` | npm install |

## File Structure of the Extension

```
~/dev/pi-structured/
├── src/
│   ├── index.ts                  # Extension entry point
│   ├── types.ts                  # Shared types (SymbolKind, etc.)
│   ├── services/
│   │   ├── ts-service.ts         # TypeScript LanguageService wrapper
│   │   ├── project-detector.ts   # Detect pi-structured projects
│   │   └── code-map.ts           # Generate code map from filesystem
│   ├── tools/
│   │   ├── code-map.ts
│   │   ├── find-symbol.ts
│   │   ├── get-symbol.ts
│   │   ├── get-references.ts
│   │   ├── typecheck.ts
│   │   ├── create-symbol.ts
│   │   ├── update-symbol.ts
│   │   ├── delete-symbol.ts
│   │   ├── manage-imports.ts
│   │   └── add-dependency.ts
│   ├── overrides/
│   │   ├── read.ts               # Read tool replacement
│   │   └── edit-write.ts         # Write override (edit blocked via guard)
│   ├── scaffold/
│   │   └── index.ts              # All scaffold commands
│   └── utils/
│       ├── barrel.ts             # Barrel file management
│       ├── imports.ts            # Import parsing & path computation
│       └── service-refresh.ts    # TS service lifecycle
├── DESIGN.md                     # This file
├── package.json
└── node_modules/
```

## Key Design Decisions

1. **Session start, not per-turn.** The code map injects once at `session_start` as a hidden custom message. The agent can call `code_map()` anytime to refresh it.

2. **TypeScript Compiler API in-process.** `ts.createLanguageService()` gives us symbol navigation, references, and diagnostics all in the same Node process.

3. **One EXPORT per file.** Private helpers are allowed in the same file. The rule is: one exported symbol per file.

4. **Agent explicitly declares imports.** `create_symbol` requires the agent to pass an `imports` array — no auto-detection from body text.

5. **Whole-body replacement for updates.** `update_symbol` replaces the entire symbol body. Since single-symbol files are tiny, diff-based editing is unnecessary overhead.

6. **Edit tool NOT overridden.** The built-in `edit` is blocked via `tool_call` guard for symbol directories, but allowed for non-symbol files. Only `write` and `read` are fully overridden.

## Self-Review / Known Issues

### Strengths
1. Radically reduces context waste — agent reads/writes exactly what it needs
2. TypeScript Compiler API is in-process — no JSON-RPC overhead
3. File-per-symbol makes code-map trivially derivable
4. Pi's extension model supports this natively (tool overrides, event interception)

### Known Limitations
1. **Circular imports** more likely with file-per-symbol layout (no cycle detection yet)
2. **Barrel file doesn't scale** for 100+ symbols (needs sub-barrels per directory)
3. **Code map regenerates on every call** — should be cached and invalidated on symbol CRUD
4. **Agent may still try `read`/`edit` first** — error messages must guide clearly
5. **Multi-project workspaces** not supported (needs multiple tsconfig handling)
6. **Non-exported helpers** — one-export-per-file means some patterns (like React hooks + component in same file) must be split
