/**
 * add_dependency tool — installs an npm package and returns the installed version.
 */

import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { isStructuredProject } from "../services/project-detector.js";

export function registerAddDependencyTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "add_dependency",
    label: "Add Dependency",
    description:
      "Install an npm package into the project. Runs npm install and returns the installed version. After installing, use manage_imports() to add imports to symbol files that need the package.",
    parameters: Type.Object({
      packageName: Type.String({ description: "Name of the npm package to install, e.g. \"express\" or \"@prisma/client\"" }),
      dev: Type.Optional(Type.Boolean({ description: "Install as devDependency instead of dependency", default: false })),
    }),

    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      if (!isStructuredProject(ctx.cwd)) {
        return {
          content: [{ type: "text", text: "Not a pi-structured project." }],
          details: {},
        };
      }

      const packageName = params.packageName as string;
      const isDev = (params.dev as boolean) ?? false;

      const args = ["install", isDev ? "--save-dev" : "--save", packageName];

      try {
        const result = spawnSync("npm", args, {
          cwd: ctx.cwd,
          stdio: "pipe",
          timeout: 120_000,
          encoding: "utf-8",
        });

        if (result.status !== 0) {
          const errMsg = result.stderr?.split("\n").slice(-5).join("\n") || "Unknown error";
          return {
            content: [{ type: "text", text: `Failed to install ${packageName}:\n${errMsg}` }],
            details: { error: true, exitCode: result.status },
            isError: true,
          };
        }

        // Try to find installed version from package.json
        let version = "unknown";
        try {
          const pkg = JSON.parse(fs.readFileSync(path.join(ctx.cwd, "package.json"), "utf-8"));
          if (isDev) {
            version = pkg.devDependencies?.[packageName] ?? pkg.dependencies?.[packageName] ?? "unknown";
          } else {
            version = pkg.dependencies?.[packageName] ?? pkg.devDependencies?.[packageName] ?? "unknown";
          }
        } catch {
          // Version lookup failed
        }

        return {
          content: [
            {
              type: "text",
              text: [
                `✓ Installed ${packageName}@${version}`,
                isDev ? "  (saved as devDependency)" : "",
                "",
                `Use manage_imports("symbolName", [...]) to add imports for ${packageName}.`,
              ].filter(Boolean).join("\n"),
            },
          ],
          details: { packageName, version, dev: isDev },
        };
      } catch (err: any) {
        return {
          content: [{ type: "text", text: `npm install failed: ${err.message}` }],
          details: { error: true },
          isError: true,
        };
      }
    },
  });
}
