# Start Sinkur on your computer

## Start with one button

1. Download the Sinkur repository ZIP from GitHub and extract it to a folder you can keep.
2. **Windows (64-bit):** double-click **Start-Sinkur.cmd**. **macOS:** double-click **Start-Sinkur.command** (if macOS requires permission, use Open from Finder or run `./start-sinkur.sh` from Terminal). **Linux:** run **start-sinkur.sh**.
3. First launch prepares a private Node runtime, dependencies, PostgreSQL and the dashboard automatically. It needs internet access for these downloads. No Docker, separate database, AI key or developer tooling is required for the portable launcher. It may take several minutes. Keep the launch window open until you're done.
4. When ready, your browser opens the **Setup wizard**. On future starts, Sinkur opens the existing dashboard.

The portable launcher uses a checksum-verified Node runtime and installs locked application dependencies. It supports 64-bit Windows, macOS (Intel/Apple Silicon) and Linux (x64/ARM64 with standard glibc). Operating-system policies, network access or missing system libraries may require assistance; it does not change your system security settings or require an admin installation. Docker is an optional alternative for an existing Docker-based installation.

## Import your business

1. Choose **Import email files** or **Connect email via IMAP**. Exported .eml messages, text-based PDF work orders/invoices/receipts and text files are supported. Choose 50, 100 or 250 recent messages, or use a date cutoff for older email batches. The mailbox option is read-only and does not store the supplied password.
2. Verify and select actual clients, then import them into Customers. Repeated exact contact/name matches link to the same customer. Uncertain matches stay for review.
3. Review historical jobs and invoices. Publish jobs first, then invoices; verify original reference, customer, known dates, job status, total and outstanding balance. Historical jobs appear in **Jobs** and invoices appear in **Invoices**. An invoice with no real field job remains an opening invoice; no fake job or payment is created. Currently only USD invoices can be published. Vendor receipts and other staged documents remain in **Project inbox**.
4. Select **Open Sinkur dashboard**. The main workspace remains unchanged. Reopen setup from Project inbox to review additional historical email later.

Use sample files in `examples/email-workspace/` before real data. Some email providers require OAuth and cannot connect using an app password; export .eml messages instead. Image-only receipts or scanned PDFs need manual transcription. Suggestions are not guaranteed accurate; confirm every published amount and status.

## Local storage and restart

The portable launcher stores your database under your own user data directory: Windows `%LOCALAPPDATA%\Sinkur`, macOS `~/Library/Application Support/Sinkur`, Linux `~/.local/share/sinkur` (or your XDG data directory). Keep that folder and back it up before updates. Close the launch window with Ctrl+C when finished, then double-click the launcher again to reopen the same database.

If you previously ran the Docker variant, continue using `docker compose -f docker-compose.local.yml up --build` to retain its separate Docker volume. Portable and Docker installations do not automatically share databases. Never delete a volume or local data directory unless you intend to delete all records.

This is a trusted single-computer deployment, not an internet-facing or multi-user production service.

## Analyze the entire company email history (recommended first)

In the wizard choose **Analyze entire company mailbox**, or open **Mailbox intelligence** from Office navigation. Enter the company email address. Choose the read-only IMAP scan (all selectable folders including Sent and archives; excludes spam, trash and drafts), or select your exported .mbox archive / .eml files. The scanner processes all supported messages, not only a recent window, and reports duplicates, unsupported/oversized messages and partial scans. Gmail/Outlook accounts that prohibit password-based IMAP should use a permitted archive export.

Try `examples/mailbox-analysis/company.mbox` with company address `dispatch@sampletrade.invalid`: Sinkur should discover a completed water-heater conversation and an open faucet request, without any preexisting work-order numbers.

The generated work list shows inferred requested, scheduled, in-progress, blocked, completed, canceled and needs-review statuses with source email excerpts. Review evidence and confirm client/job details before publishing. No assignment, invoice, payment or outgoing email is created automatically. Rules analyze local text and thread relationships; ambiguous cases, oversized messages, unsupported attachment-only content and incomplete exports require review. Rescans deduplicate messages and preserve published native job links.

Use the additional Office workspaces to find unbilled work, review unpaid and overdue balances, recommend dispatch, and track documented job costs. Field copilot prepares service notes, photos and draft billing inputs, subject to review. All operate locally and require explicit confirmation for actions.
