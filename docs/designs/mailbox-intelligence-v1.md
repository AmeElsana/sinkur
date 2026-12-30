# Mailbox intelligence — whole-history reconstruction
Status: user-approved product direction December 29, 2026; independent Goldfish review pending.

The previous email workflow assumes recognizable work-order or invoice documents. This extension discovers jobs from ordinary inbound and outbound email history, even without a traditional work-order number.

## Inputs, coverage, privacy
- Read-only IMAP scan selected company account: enumerate all selectable folders except junk, trash and drafts; include inbox, sent and archive. Snapshot UID lists per folder and fetch all dated messages in bounded batches, not just the latest 50. Exact Message-ID/content dedup across Gmail-like labels and rescan. Scan runs record folders, counts, skipped oversized/failed messages and errors. Cancel/resume via rescan; never send or mark read. Credentials in memory for the active scan only. OAuth-only accounts use exports until native provider OAuth is implemented.
- Import exported MBOX archive or .eml messages locally, streaming/batching in browser with per-message limit. No external AI API, automatic replies or outbound billing. Store bounded plain-text evidence and headers in tenant-scoped database, not raw attachment binary. This is a rule-based local inference baseline, not a guarantee of semantic completeness. Attachments with explicit receipts/invoices can still be imported through the existing document workflow.
- Analyze all staged messages from selected account by threading: Message-ID, References and In-Reply-To, explicit order number with compatible customer, and non-generic normalized subject + contact within a bounded time window. Do not merge unrelated generic subjects or incompatible references. Repeated quoted history is stripped from status inference.

## Generated work list
Detect trade service intent, requested work, scheduled visits, field progress, blockers, completion/cancellation, and reopenings from chronological, dated evidence. Explicitly mark uncertain/contradictory cases Needs review; silence or an invoice alone is not proof of completion. Show title, inferred customer, stated work-order reference (if any), status, first/last dates, latest supporting excerpts, source messages, confidence/review warning; filter completed/open/blocked/review. Status remains inferred, not native CRM truth. Work requests without a formal ID receive a clearly labeled, deterministic local mailbox reference on publish.

Admin can confirm a candidate and link it to an existing customer or confirm a new contact (name + email). Completed/canceled can be published as history-only native jobs and active work as unscheduled native jobs; no fabricated technician assignment, payment or invoice. Candidate links are stored on source messages. Re-scans preserve existing links, and conflicts remain reviewable rather than overwriting live jobs. Do not automatically advance a linked native job.

## Acceptance tests
Natural-language thread without reference; sent completion and reopening, negative completion, unrelated mail, generic subjects with distinct contacts, duplicate UID/Message-ID across folders, full mailbox scan status/coverage, no fabricated jobs, admin review, simulated full archive import and native job publication. Existing customer, receipts and invoice migration remain available.
