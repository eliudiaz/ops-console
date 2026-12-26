import type { Cloud, RunStatus, StepStatus } from "@/server/types";

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return `${minutes}m ${seconds.toString().padStart(2, "0")}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${(minutes % 60).toString().padStart(2, "0")}m`;
}

export function formatRelative(iso: string, now = Date.now()): string {
  const delta = Math.max(0, now - new Date(iso).getTime());
  const minutes = Math.floor(delta / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export function cloudLabel(cloud: Cloud): string {
  if (cloud === "azure") return "Azure";
  if (cloud === "gcp") return "GCP";
  return "AWS";
}

export function statusLabel(status: RunStatus): string {
  return status.replaceAll("_", " ");
}

export function stepLabel(status: StepStatus): string {
  return status.replaceAll("_", " ");
}
