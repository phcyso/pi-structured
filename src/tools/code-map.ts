/**
 * code_map tool — returns a structural overview of the entire project.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { generateCodeMap, formatCodeMap } from "../services/code-map.js";
import { isStructuredProject } from "../services/project-detector.js";

export function registerCodeMapTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "code_map",
    label: "Code Map",
    description:
      "Return a structural overview of the project: all exported symbols organized by kind (function/class/interface/type/enum/const), project dependencies, and entrypoints. Use this to orient yourself before making changes.",
    parameters: Type.Object({
      refresh: Type.Optional(
        Type.Boolean({
          description: "Force refresh from disk (default: false, uses cache). Set true after making changes.",
          default: false,
        }),
      ),
    }),

    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      if (!isStructuredProject(ctx.cwd)) {
        return {
          content: [
            {
              type: "text",
              text: "This is not a pi-structured project. Use /scaffold to create one, or use standard read/edit tools.",
            },
          ],
          details: {},
        };
      }

      const map = generateCodeMap(ctx.cwd);
      const text = formatCodeMap(map, ctx.cwd);

      return {
        content: [{ type: "text", text }],
        details: map,
      };
    },
  });
}
