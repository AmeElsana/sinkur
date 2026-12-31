type Content = { title: string; intro: string; terms: string; footer: string; accent?: string };
export type PrintableProps = {
  business: { name: string; phone?: string | null; email?: string | null };
  content: Content;
  numberLabel: string;
  date: string | null;
  dueDate?: string | null;
  customer: { name: string; email?: string | null };
  lines: { description: string; amountCents: number }[];
  draft: boolean;
};
const money = (c: number) => (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });

/** One printable layout shared by invoice and proposal templates. Printing or saving as PDF never assigns a number. */
export function PrintableDocument(p: PrintableProps) {
  const total = p.lines.reduce((s, l) => s + l.amountCents, 0);
  return (
    <article className="printable" style={p.content.accent ? ({ "--doc-accent": p.content.accent } as React.CSSProperties) : undefined}>
      {p.draft && <p className="printable-draft" aria-label="Draft">DRAFT — not finalized</p>}
      <header className="printable-head">
        <div><h1>{p.business.name}</h1><p>{[p.business.phone, p.business.email].filter(Boolean).join(" · ")}</p></div>
        <div className="printable-meta"><h2>{p.content.title}</h2><p>No. {p.numberLabel}</p>{p.date && <p>Date {p.date}</p>}{p.dueDate && <p>Due {p.dueDate}</p>}</div>
      </header>
      <section className="printable-to"><h3>Bill to</h3><p>{p.customer.name}</p>{p.customer.email && <p>{p.customer.email}</p>}</section>
      {p.content.intro && <p className="printable-intro">{p.content.intro}</p>}
      <table className="printable-lines"><thead><tr><th>Description</th><th>Amount</th></tr></thead>
        <tbody>{p.lines.map((l, i) => <tr key={i}><td>{l.description}</td><td>{money(l.amountCents)}</td></tr>)}</tbody>
        <tfoot><tr><td>Total</td><td>{money(total)}</td></tr></tfoot></table>
      {p.content.terms && <section className="printable-terms"><h3>Terms</h3><p>{p.content.terms}</p></section>}
      {p.content.footer && <footer className="printable-foot">{p.content.footer}</footer>}
    </article>
  );
}
