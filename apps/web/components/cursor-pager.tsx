import Link from "next/link";

export function CursorPager({
  basePath,
  searchParams,
  nextCursor,
}: {
  basePath: string;
  searchParams: Record<string, string | undefined>;
  nextCursor: string | null | undefined;
}) {
  if (!nextCursor) return null;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(searchParams)) {
    if (v && k !== "cursor") params.set(k, v);
  }
  params.set("cursor", nextCursor);
  const href = `${basePath}?${params.toString()}`;
  return (
    <p style={{ marginTop: "var(--space-6)" }}>
      <Link href={href} className="btn btn-secondary">
        Next page →
      </Link>
    </p>
  );
}