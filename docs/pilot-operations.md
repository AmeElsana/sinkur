# Pilot operations · synthetic data

Use one installation per business. Before inviting a pilot, record the business ID, release owner, staffed support address, escalation contact, installed version and approved recovery location. The release owner confirms that the support address works and that the business has authorized the pilot. Keep the demo on fictional data while provider and recovery checks are open.

Configure `SINKUR_SUPPORT_EMAIL` with the staffed address in the launcher environment or publisher settings. Restart Sinkur and verify **Contact support** in the sidebar opens the intended address. A missing address hides the link.

## Onboarding and daily checks

1. Start the installed launcher, create the owner account and verify the business name, time zone and staff roles. Sign in separately as a technician and check that office actions are unavailable.
2. Walk a fictional request through booking, revision and acceptance. Verify one unscheduled job, the approved scope and the invoice balance. Keep processor collection disabled during the demonstration.
3. Run `sinkur backup`, then `sinkur pilot-check`. The latter returns a failing exit code for an offline application, failed login probe, unavailable API or database, missing backup, checksum failure, business mismatch or backup outside the last 24 hours. Use the installed launcher in place of `sinkur` throughout. Record the result at opening and after updates.
4. Send the support contact the affected business ID, version, failure time and error code. Exclude mailbox contents, credentials, PINs, private links and backups. Escalate a duplicate payment, unexplained balance or disclosure to the release owner immediately. Pause the affected workflow until the owner reconciles it.
5. For an owner-requested export, run `sinkur export records.json` in an access-controlled folder using a new filename. Verify the business ID. This JSON snapshot contains customers, properties, jobs, scope, estimates, digital terms, invoices, lines, bank receipts, payments and payment attempts. Use a full backup for recovery.

## Recovery drill and rollback

1. Identify the affected installation by business ID. Pause changes and take a fresh backup. Preserve that file separately. Record pending payments and current staff access before any rewind.
2. For a failed software update, run `sinkur rollback` on the affected installed copy. Verify the version with `sinkur status`, then run `sinkur pilot-check`. Check office and technician access before resuming.
3. For a data recovery drill, first restore a copy on an isolated installation with no external delivery or collection. Use `sinkur restore <file> --yes --import-business` only for an intentional migration to that separate installation. For same-business recovery use `sinkur restore <file> --yes`. Protected digital history blocks an in-place rewind. A restore that would remove or alter existing bank receipts, cash entries or their allocations is refused. Reconcile against bank statements in a separate installation. Preserve both copies and reconcile evidence before any cutover.
4. Check business ID, customer counts, accepted scope, jobs, invoice balances, revocations and processor receipts against independent records. Reconnect mail and reissue preview access only after review. A clean-machine restore needs independent identity and settlement evidence before live use.
5. Record the backup time, recovery duration, discrepancies, operator and release-owner decision. If checks fail, keep collection paused and retain the original installation and pre-restore safety backup.
