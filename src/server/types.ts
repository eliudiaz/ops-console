export const CLOUDS = ["azure", "gcp", "aws"] as const;
export type Cloud = (typeof CLOUDS)[number];

export const RUN_STATUSES = [
  "queued",
  "running",
  "awaiting_approval",
  "applying",
  "verifying",
  "succeeded",
  "failed",
  "rejected",
] as const;
export type RunStatus = (typeof RUN_STATUSES)[number];

export const STEP_IDS = [
  "plan",
  "policy_review",
  "human_approval",
  "apply",
  "verify",
] as const;
export type StepId = (typeof STEP_IDS)[number];

export const STEP_STATUSES = [
  "pending",
  "running",
  "waiting",
  "succeeded",
  "failed",
  "skipped",
] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

export type PolicySeverity = "critical" | "high" | "medium" | "low" | "info";

export type PolicyFinding = {
  id: string;
  scanner: "Checkov" | "OPA";
  severity: PolicySeverity;
  title: string;
  resource: string;
  status: "pass" | "fail" | "waived";
};

export type PolicySummary = {
  passed: number;
  failed: number;
  waived: number;
  blockers: number;
};

export type LogLine = {
  ts: string;
  step: StepId;
  level: "debug" | "info" | "warn" | "error";
  message: string;
};

export type RunStep = {
  id: StepId;
  label: string;
  status: StepStatus;
  startedAt: string | null;
  finishedAt: string | null;
  summary: string;
};

export type ApprovalRecord = {
  decision: "approved" | "rejected";
  actor: string;
  reason: string | null;
  at: string;
};

export type IacRun = {
  id: string;
  title: string;
  agent: "iac-deepagent";
  cloud: Cloud;
  environment: string;
  stacks: string[];
  status: RunStatus;
  trigger: string;
  requestedBy: string;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number;
  currentStep: StepId;
  steps: RunStep[];
  policy: PolicySummary;
  findings: PolicyFinding[];
  logs: LogLine[];
  approval: ApprovalRecord | null;
  approvedAt: string | null;
  changeTicket: string;
  summary: string;
};

export type RunListItem = Omit<IacRun, "logs" | "findings" | "steps"> & {
  stepStatuses: Record<StepId, StepStatus>;
};

export type McpTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type McpToolResult = {
  tool: string;
  arguments: Record<string, unknown>;
  ok: boolean;
  content: unknown;
  provider: "mock" | "gateway";
};

export type ChatStreamEvent =
  | { type: "status"; message: string }
  | { type: "tool_start"; tool: string; arguments: Record<string, unknown> }
  | { type: "tool_result"; result: McpToolResult }
  | { type: "token"; text: string }
  | { type: "done"; provider: "mock" | "gateway" }
  | { type: "error"; message: string };
