/**
 * plan tool — structured plan declaration with progress tracking.
 *
 * The agent declares its plan upfront:
 *   plan({
 *     goal: "Add reviews and stats dashboard",
 *     steps: [
 *       { action: "create", symbol: "Review", kind: "interface" },
 *       { action: "update", symbol: "Book", reason: "add rating fields" },
 *       { action: "create", symbol: "addReview", kind: "function" },
 *     ]
 *   })
 *
 * The extension tracks progress, shows a widget, detects loops,
 * and summarizes on completion.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { StringEnum } from "@earendil-works/pi-ai";

const StepAction = StringEnum(["create", "update", "delete"] as const, {
  description: "Action to perform",
});

const PlanStep = Type.Object({
  action: StepAction,
  symbol: Type.String({ description: "Name of the symbol to act on" }),
  kind: Type.Optional(StringEnum(["function", "class", "interface", "type", "enum", "const"] as const, {
    description: "Kind of symbol (required for 'create' action)",
  })),
  reason: Type.Optional(Type.String({ description: "Brief reason for this change (for update/delete)" })),
});

const PlanParams = Type.Object({
  goal: Type.Optional(Type.String({ description: "What this plan achieves. Omit to check current plan progress." })),
  steps: Type.Optional(Type.Array(PlanStep, { description: "Ordered steps. Omit to check current plan progress." })),
});

interface PlanState {
  goal: string;
  steps: Array<{
    action: string;
    symbol: string;
    kind?: string;
    reason?: string;
    completed: boolean;
    attempts: number;
  }>;
  active: boolean;
}

let currentPlan: PlanState | null = null;

export function getCurrentPlan(): PlanState | null {
  return currentPlan;
}

export function markStepCompleted(symbol: string): void {
  if (!currentPlan) return;
  for (const step of currentPlan.steps) {
    if (step.symbol === symbol && !step.completed) {
      step.completed = true;
      // Refresh the widget
      if (_planCtx?.hasUI) updatePlanWidget(_planCtx);
      return;
    }
  }
}

// Store a reference to the UI context for widget updates
let _planCtx: any = null;
export function setPlanContext(ctx: any): void { _planCtx = ctx; }

export function recordAttempt(symbol: string): void {
  if (!currentPlan) return;
  for (const step of currentPlan.steps) {
    if (step.symbol === symbol && !step.completed) {
      step.attempts++;
      return;
    }
  }
}

export function isPlanComplete(): boolean {
  if (!currentPlan) return true;
  return currentPlan.steps.every((s) => s.completed);
}

export function getStuckSteps(): Array<{ symbol: string; attempts: number }> {
  if (!currentPlan) return [];
  return currentPlan.steps
    .filter((s) => !s.completed && s.attempts >= 4)
    .map((s) => ({ symbol: s.symbol, attempts: s.attempts }));
}

export function registerPlanTool(pi: ExtensionAPI): void {
  pi.registerTool({
    name: "plan",
    label: "Plan",
    description: [
      "Declare a structured plan before making changes, or check current progress.",
      "Call with goal + steps to create/replace a plan. Call without arguments to check progress.",
      "Progress is tracked automatically when you use create/update/delete_symbol.",
    ].join(" "),
    parameters: PlanParams,

    async execute(_toolCallId, params, _signal, _onUpdate, ctx) {
      // If called without goal/steps, return current plan progress
      if (!params.goal || !params.steps) {
        if (!currentPlan) {
          return {
            content: [{ type: "text", text: "No active plan. Use plan({ goal: \"...\", steps: [...] }) to declare one." }],
            details: {},
          };
        }

        const completed = currentPlan.steps.filter((s) => s.completed).length;
        const lines: string[] = [];
        lines.push(`## Plan: ${currentPlan.goal} (${completed}/${currentPlan.steps.length})`);
        lines.push("");
        for (let i = 0; i < currentPlan.steps.length; i++) {
          const s = currentPlan.steps[i];
          const icon = s.completed ? "✓" : s.attempts >= 4 ? "↻ (stuck?)" : "○";
          const kindStr = s.kind ? ` (${s.kind})` : "";
          const reasonStr = s.reason ? ` — ${s.reason}` : "";
          const attemptStr = s.attempts > 0 && !s.completed ? ` [${s.attempts}x]` : "";
          lines.push(`  ${i + 1}. ${icon} ${s.action} ${s.symbol}${kindStr}${reasonStr}${attemptStr}`);
        }

        const stuck = getStuckSteps();
        if (stuck.length > 0) {
          lines.push("");
          lines.push("⚠️  Stuck steps — try delete_symbol + create_symbol as a clean restart:");
          for (const s of stuck) {
            lines.push(`  ${s.symbol} (attempted ${s.attempts}x)`);
          }
        }

        return {
          content: [{ type: "text", text: lines.join("\n") }],
          details: currentPlan,
        };
      }

      // New plan — replace current
      const goal = params.goal as string;
      const steps = (params.steps as Array<{
        action: string;
        symbol: string;
        kind?: string;
        reason?: string;
      }>).map((s) => ({
        ...s,
        completed: false,
        attempts: 0,
      }));

      currentPlan = { goal, steps, active: true };

      // Store ctx for widget updates from markStepCompleted
      setPlanContext(ctx);

      // Show plan as widget
      if (ctx.hasUI) {
        updatePlanWidget(ctx);
      }

      const lines: string[] = [];
      lines.push(`## Plan: ${goal}`);
      lines.push("");
      lines.push(`${steps.length} step(s):`);
      lines.push("");

      for (let i = 0; i < steps.length; i++) {
        const s = steps[i];
        const icon = s.completed ? "✓" : "○";
        const kindStr = s.kind ? ` (${s.kind})` : "";
        const reasonStr = s.reason ? ` — ${s.reason}` : "";
        lines.push(`  ${i + 1}. ${icon} ${s.action} ${s.symbol}${kindStr}${reasonStr}`);
      }

      lines.push("");
      lines.push("Execute each step using the appropriate tool:");
      lines.push("  create_symbol(name, kind, body)");
      lines.push("  update_symbol(name, newBody)");
      lines.push("  delete_symbol(name)");
      lines.push("");
      lines.push("Call plan() again at any time to check progress.");

      return {
        content: [{ type: "text", text: lines.join("\n") }],
        details: { goal, steps: currentPlan.steps },
      };
    },
  });
}

function updatePlanWidget(ctx: any): void {
  if (!currentPlan || !ctx.hasUI) return;

  const completed = currentPlan.steps.filter((s) => s.completed).length;
  const total = currentPlan.steps.length;
  const remaining = currentPlan.steps.filter((s) => !s.completed);

  const lines: string[] = [];
  lines.push(`📋 ${currentPlan.goal} (${completed}/${total})`);

  for (const step of remaining.slice(0, 5)) {
    const warn = step.attempts >= 4 ? " ⚠️" : "";
    lines.push(`  ○ ${step.action} ${step.symbol}${warn}`);
  }

  if (remaining.length > 5) {
    lines.push(`  ... +${remaining.length - 5} more`);
  }

  ctx.ui.setWidget("plan", lines);
}

export function clearPlan(ctx?: any): void {
  currentPlan = null;
  if (ctx?.hasUI) {
    ctx.ui.setWidget("plan", undefined);
  }
}
