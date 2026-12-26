import type {
  Cloud,
  IacRun,
  LogLine,
  PolicyFinding,
  RunStatus,
  RunStep,
  StepId,
  StepStatus,
} from "./types";
import { STEP_IDS } from "./types";

const STEP_LABELS: Record<StepId, string> = {
  plan: "Plan",
  policy_review: "Policy review",
  human_approval: "Human approval",
  apply: "Apply",
  verify: "Verify",
};

function iso(offsetMs: number, now: number): string {
  return new Date(now + offsetMs).toISOString();
}

function stepsFor(
  statuses: StepStatus[],
  summaries: string[],
  startedAt: number,
  now: number,
): RunStep[] {
  return STEP_IDS.map((id, index) => {
    const status = statuses[index] ?? "pending";
    const started =
      status === "pending" ? null : iso(-(now - startedAt) + index * 45_000, now);
    const finished =
      status === "succeeded" || status === "failed" || status === "skipped"
        ? iso(-(now - startedAt) + index * 45_000 + 30_000, now)
        : null;
    return {
      id,
      label: STEP_LABELS[id],
      status,
      startedAt: started,
      finishedAt: finished,
      summary: summaries[index] ?? "",
    };
  });
}

function logs(lines: Array<[StepId, LogLine["level"], string]>, start: number): LogLine[] {
  return lines.map(([step, level, message], index) => ({
    ts: new Date(start + index * 4_000).toISOString(),
    step,
    level,
    message,
  }));
}

function policy(findings: PolicyFinding[]) {
  return {
    passed: findings.filter((f) => f.status === "pass").length,
    failed: findings.filter((f) => f.status === "fail").length,
    waived: findings.filter((f) => f.status === "waived").length,
    blockers: findings.filter((f) => f.status === "fail" && (f.severity === "critical" || f.severity === "high")).length,
  };
}

type SeedSpec = {
  id: string;
  title: string;
  cloud: Cloud;
  environment: string;
  stacks: string[];
  status: RunStatus;
  trigger: string;
  requestedBy: string;
  ageMs: number;
  durationMs: number;
  currentStep: StepId;
  stepStatuses: StepStatus[];
  stepSummaries: string[];
  findings: PolicyFinding[];
  logLines: Array<[StepId, LogLine["level"], string]>;
  changeTicket: string;
  summary: string;
  approval?: IacRun["approval"];
};

export function buildSeedRuns(now = Date.now()): IacRun[] {
  const specs: SeedSpec[] = [
    {
      id: "run-aks-checkout-prod",
      title: "Roll checkout API onto AKS prod",
      cloud: "azure",
      environment: "prod-eastus",
      stacks: ["azure/prod/network", "azure/prod/aks", "azure/prod/checkout-api"],
      status: "awaiting_approval",
      trigger: "iac-deepagent · natural language goal",
      requestedBy: "platform-bot",
      ageMs: 18 * 60_000,
      durationMs: 11 * 60_000,
      currentStep: "human_approval",
      stepStatuses: ["succeeded", "succeeded", "waiting", "pending", "pending"],
      stepSummaries: [
        "Plan: 14 to add, 3 to change, 0 to destroy.",
        "Policy: 41 passed, 1 waived, 0 blockers.",
        "Waiting for an operator to approve apply.",
        "Apply has not started.",
        "Verification has not started.",
      ],
      findings: [
        {
          id: "CKV_AZURE_110",
          scanner: "Checkov",
          severity: "medium",
          title: "AKS cluster should use Azure AD RBAC",
          resource: "azurerm_kubernetes_cluster.prod",
          status: "pass",
        },
        {
          id: "CKV_AZURE_117",
          scanner: "Checkov",
          severity: "high",
          title: "Disk encryption set required",
          resource: "azurerm_kubernetes_cluster.prod",
          status: "pass",
        },
        {
          id: "OPA_PUBLIC_IP",
          scanner: "OPA",
          severity: "high",
          title: "No public load balancer without approved exception",
          resource: "azurerm_lb.checkout",
          status: "waived",
        },
      ],
      logLines: [
        ["plan", "info", "Goal accepted: deploy checkout-api v2.14.0 to AKS prod-eastus"],
        ["plan", "info", "Refreshing state for azure/prod/network..."],
        ["plan", "info", "Refreshing state for azure/prod/aks..."],
        ["plan", "info", "Plan: 14 to add, 3 to change, 0 to destroy."],
        ["policy_review", "info", "Checkov scanned 86 resources across 3 stacks."],
        ["policy_review", "warn", "OPA waiver WVR-1842 applied to azurerm_lb.checkout (expires 2027-01-15)."],
        ["policy_review", "info", "Policy review complete: 0 blockers."],
        ["human_approval", "info", "Interrupt: human approval required before apply."],
      ],
      changeTicket: "CHG-4418",
      summary:
        "Deepagent planned a three-stack Azure rollout and paused at the approval gate. Policy is clean aside from a documented load-balancer waiver.",
    },
    {
      id: "run-gke-payments-prod",
      title: "Promote payments workers to GKE",
      cloud: "gcp",
      environment: "prod-us-central1",
      stacks: ["gcp/prod/network", "gcp/prod/gke", "gcp/prod/payments"],
      status: "awaiting_approval",
      trigger: "change calendar · CHG-4421",
      requestedBy: "sre-oncall",
      ageMs: 42 * 60_000,
      durationMs: 16 * 60_000,
      currentStep: "human_approval",
      stepStatuses: ["succeeded", "succeeded", "waiting", "pending", "pending"],
      stepSummaries: [
        "Plan: 9 to add, 6 to change, 1 to destroy.",
        "Policy: 37 passed, 0 failed.",
        "Waiting for approval. Destroy is limited to a canary node pool.",
        "Apply has not started.",
        "Verification has not started.",
      ],
      findings: [
        {
          id: "CKV_GCP_12",
          scanner: "Checkov",
          severity: "high",
          title: "GKE should enable shielded nodes",
          resource: "google_container_cluster.prod",
          status: "pass",
        },
        {
          id: "OPA_DESTROY_GUARD",
          scanner: "OPA",
          severity: "medium",
          title: "Destroy actions require named approval",
          resource: "google_container_node_pool.canary",
          status: "pass",
        },
      ],
      logLines: [
        ["plan", "info", "Loaded checkpoint from previous interrupted run."],
        ["plan", "info", "Plan includes replacement of canary node pool np-canary-b."],
        ["policy_review", "info", "OPA destroy guard satisfied: ticket CHG-4421 attached."],
        ["human_approval", "info", "Interrupt: human approval required before apply."],
      ],
      changeTicket: "CHG-4421",
      summary:
        "Second approval gate in the queue. The plan replaces a canary node pool after a successful dry-run on staging.",
    },
    {
      id: "run-eks-observability",
      title: "Expand EKS observability collectors",
      cloud: "aws",
      environment: "prod-us-east-1",
      stacks: ["aws/prod/network", "aws/prod/eks", "aws/prod/otel"],
      status: "running",
      trigger: "iac-deepagent · resume after checkpoint",
      requestedBy: "platform-bot",
      ageMs: 7 * 60_000,
      durationMs: 7 * 60_000,
      currentStep: "plan",
      stepStatuses: ["running", "pending", "pending", "pending", "pending"],
      stepSummaries: [
        "Planning collector DaemonSets and IRSA roles.",
        "Policy review queued.",
        "Approval queued.",
        "Apply queued.",
        "Verify queued.",
      ],
      findings: [],
      logLines: [
        ["plan", "info", "Resumed from checkpoint ckpt-eks-otel-19."],
        ["plan", "info", "Refreshing aws/prod/eks remote state..."],
        ["plan", "debug", "Reading data.aws_iam_policy_document.otel_collector"],
      ],
      changeTicket: "CHG-4412",
      summary: "A resumed run is still planning collector capacity on EKS.",
    },
    {
      id: "run-azure-network-hub",
      title: "Harden hub VNet private endpoints",
      cloud: "azure",
      environment: "shared-eastus",
      stacks: ["azure/shared/hub-network"],
      status: "failed",
      trigger: "policy drift detector",
      requestedBy: "policy-bot",
      ageMs: 3 * 60 * 60_000,
      durationMs: 9 * 60_000,
      currentStep: "policy_review",
      stepStatuses: ["succeeded", "failed", "skipped", "skipped", "skipped"],
      stepSummaries: [
        "Plan: 2 to add, 4 to change, 0 to destroy.",
        "Blocked: public network access still enabled on Key Vault.",
        "Skipped after policy failure.",
        "Skipped after policy failure.",
        "Skipped after policy failure.",
      ],
      findings: [
        {
          id: "CKV_AZURE_109",
          scanner: "Checkov",
          severity: "critical",
          title: "Key Vault should disable public network access",
          resource: "azurerm_key_vault.hub",
          status: "fail",
        },
        {
          id: "OPA_PRIVATE_ENDPOINT",
          scanner: "OPA",
          severity: "high",
          title: "PaaS services must use private endpoints in hub",
          resource: "azurerm_key_vault.hub",
          status: "fail",
        },
      ],
      logLines: [
        ["plan", "info", "Plan complete for azure/shared/hub-network."],
        ["policy_review", "error", "Checkov CKV_AZURE_109 failed on azurerm_key_vault.hub."],
        ["policy_review", "error", "OPA deny: public network access is not allowed in shared hub."],
      ],
      changeTicket: "CHG-4399",
      summary: "Policy review stopped the run before approval. Key Vault still allows public access.",
    },
    {
      id: "run-gcp-iam-bindings",
      title: "Tighten GKE workload identity bindings",
      cloud: "gcp",
      environment: "prod-us-central1",
      stacks: ["gcp/prod/iam", "gcp/prod/gke"],
      status: "rejected",
      trigger: "iac-deepagent · natural language goal",
      requestedBy: "platform-bot",
      ageMs: 26 * 60 * 60_000,
      durationMs: 21 * 60_000,
      currentStep: "human_approval",
      stepStatuses: ["succeeded", "succeeded", "failed", "skipped", "skipped"],
      stepSummaries: [
        "Plan: 0 to add, 11 to change, 0 to destroy.",
        "Policy passed with one medium finding.",
        "Rejected: change window closed before payments freeze.",
        "Skipped after rejection.",
        "Skipped after rejection.",
      ],
      findings: [
        {
          id: "CKV_GCP_49",
          scanner: "Checkov",
          severity: "medium",
          title: "Service account keys should not be user-managed",
          resource: "google_service_account.payments",
          status: "pass",
        },
      ],
      logLines: [
        ["plan", "info", "IAM plan ready for 11 workload identity bindings."],
        ["policy_review", "info", "Policy review passed."],
        ["human_approval", "warn", "Rejected by sre-oncall: freeze window starts in 40 minutes."],
      ],
      changeTicket: "CHG-4388",
      summary: "An operator rejected the IAM change because the payments freeze window was about to start.",
      approval: {
        decision: "rejected",
        actor: "sre-oncall",
        reason: "Freeze window starts in 40 minutes; resubmit after Monday 09:00 CT.",
        at: iso(-26 * 60 * 60_000 + 18 * 60_000, now),
      },
    },
    {
      id: "run-aws-rds-replica",
      title: "Add RDS read replica for reporting",
      cloud: "aws",
      environment: "prod-us-east-1",
      stacks: ["aws/prod/data", "aws/prod/network"],
      status: "succeeded",
      trigger: "change calendar · CHG-4370",
      requestedBy: "data-platform",
      ageMs: 30 * 60 * 60_000,
      durationMs: 34 * 60_000,
      currentStep: "verify",
      stepStatuses: ["succeeded", "succeeded", "succeeded", "succeeded", "succeeded"],
      stepSummaries: [
        "Plan: 4 to add, 1 to change, 0 to destroy.",
        "Policy: 22 passed.",
        "Approved by sre-oncall.",
        "Apply completed in 18m.",
        "Replica lag 120ms, alarms green.",
      ],
      findings: [
        {
          id: "CKV_AWS_16",
          scanner: "Checkov",
          severity: "high",
          title: "RDS instance should encrypt storage",
          resource: "aws_db_instance.reporting",
          status: "pass",
        },
      ],
      logLines: [
        ["apply", "info", "aws_db_instance.reporting: Creation complete after 16m12s."],
        ["verify", "info", "Replica lag 120ms. Error rate unchanged."],
        ["verify", "info", "Run marked succeeded."],
      ],
      changeTicket: "CHG-4370",
      summary: "Completed reporting replica with healthy lag and no policy exceptions.",
      approval: {
        decision: "approved",
        actor: "sre-oncall",
        reason: "Replica is isolated to the reporting subnet.",
        at: iso(-30 * 60 * 60_000 + 12 * 60_000, now),
      },
    },
    {
      id: "run-aks-staging-hotfix",
      title: "Hotfix ingress on AKS staging",
      cloud: "azure",
      environment: "staging-eastus",
      stacks: ["azure/staging/aks", "azure/staging/ingress"],
      status: "verifying",
      trigger: "incident follow-up · INC-2204",
      requestedBy: "sre-oncall",
      ageMs: 12 * 60_000,
      durationMs: 12 * 60_000,
      currentStep: "verify",
      stepStatuses: ["succeeded", "succeeded", "succeeded", "succeeded", "running"],
      stepSummaries: [
        "Plan: 1 to add, 2 to change, 0 to destroy.",
        "Policy passed.",
        "Approved under incident INC-2204.",
        "Apply finished; ingress pods rolled.",
        "Checking 5xx rate and certificate handshake.",
      ],
      findings: [],
      logLines: [
        ["apply", "info", "helm_release.ingress: Upgrade complete."],
        ["verify", "info", "Probing https://staging.examplecorp.dev/healthz"],
      ],
      changeTicket: "CHG-4419",
      summary: "Staging ingress hotfix is in verification after an approved apply.",
      approval: {
        decision: "approved",
        actor: "sre-oncall",
        reason: "Incident INC-2204: restore staging ingress.",
        at: iso(-8 * 60_000, now),
      },
    },
    {
      id: "run-gke-ml-batch",
      title: "Provision GKE batch pool for eval jobs",
      cloud: "gcp",
      environment: "ml-us-central1",
      stacks: ["gcp/ml/gke", "gcp/ml/batch-pool"],
      status: "queued",
      trigger: "iac-deepagent · queued behind payments run",
      requestedBy: "ml-platform",
      ageMs: 4 * 60_000,
      durationMs: 0,
      currentStep: "plan",
      stepStatuses: ["pending", "pending", "pending", "pending", "pending"],
      stepSummaries: [
        "Queued.",
        "Queued.",
        "Queued.",
        "Queued.",
        "Queued.",
      ],
      findings: [],
      logLines: [["plan", "info", "Run accepted and queued behind CHG-4421."]],
      changeTicket: "CHG-4424",
      summary: "Queued until the payments GKE change leaves the approval gate.",
    },
  ];

  return specs.map((spec) => {
    const startedAtMs = now - spec.ageMs;
    const findings = spec.findings;
    return {
      id: spec.id,
      title: spec.title,
      agent: "iac-deepagent" as const,
      cloud: spec.cloud,
      environment: spec.environment,
      stacks: spec.stacks,
      status: spec.status,
      trigger: spec.trigger,
      requestedBy: spec.requestedBy,
      startedAt: new Date(startedAtMs).toISOString(),
      finishedAt:
        spec.status === "succeeded" || spec.status === "failed" || spec.status === "rejected"
          ? new Date(startedAtMs + spec.durationMs).toISOString()
          : null,
      durationMs: spec.durationMs,
      currentStep: spec.currentStep,
      steps: stepsFor(spec.stepStatuses, spec.stepSummaries, startedAtMs, now),
      policy: policy(findings),
      findings,
      logs: logs(spec.logLines, startedAtMs),
      approval: spec.approval ?? null,
      approvedAt: spec.approval?.decision === "approved" ? spec.approval.at : null,
      changeTicket: spec.changeTicket,
      summary: spec.summary,
    };
  });
}
