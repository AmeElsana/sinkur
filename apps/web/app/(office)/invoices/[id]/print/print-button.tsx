"use client";
import Link from "next/link";
export function PrintButton({ backHref }: { backHref: string }) {
  return <div className="print-toolbar"><Link className="btn btn-secondary" href={backHref}>← Back</Link><button className="btn btn-primary" onClick={() => window.print()}>Print or save as PDF</button></div>;
}
