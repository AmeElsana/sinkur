import { formatDateTime, formatEventType } from "@/lib/display";

export function TimelineList({
  items,
  empty = "No events yet.",
}: {
  items: { type: string; at: string; payload?: Record<string, unknown> }[];
  empty?: string;
}) {
  if (items.length === 0) {
    return <p className="alert alert--muted">{empty}</p>;
  }
  return (
    <ul className="timeline">
      {items.map((e, i) => (
        <li key={`${e.type}-${e.at}-${i}`}>
          <span className="timeline-event">{e.type === "historical_job_imported" && e.payload?.status === "unscheduled" ? "Job created from imported work order" : formatEventType(e.type)}</span>
          {e.type === "customer_note" && e.payload?.text ? (
            <span className="timeline-note">{String(e.payload.text)}</span>
          ) : null}
          <time className="timeline-time" dateTime={e.at}>
            {formatDateTime(e.at)}
          </time>
        </li>
      ))}
    </ul>
  );
}