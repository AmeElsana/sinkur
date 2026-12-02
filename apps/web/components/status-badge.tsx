import { formatStatus, statusBadgeClass } from "@/lib/display";

export function StatusBadge({ status }: { status: string }) {
  return <span className={statusBadgeClass(status)}>{formatStatus(status)}</span>;
}