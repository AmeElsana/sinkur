import Link from "next/link";

export default function HomePage() {
  return (
    <main style={{ padding: "2rem", maxWidth: 480 }}>
      <h1 style={{ fontSize: "1.25rem", fontWeight: 600 }}>Sinkur</h1>
      <p style={{ marginTop: "0.5rem", color: "var(--text-secondary)" }}>
        Phase 0 scaffold. Office queue and field routes ship in Phase 1.
      </p>
      <nav style={{ marginTop: "1.5rem", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
        <Link href="/queue">Queue (stub)</Link>
        <Link href="/my-jobs">My jobs (stub)</Link>
      </nav>
    </main>
  );
}