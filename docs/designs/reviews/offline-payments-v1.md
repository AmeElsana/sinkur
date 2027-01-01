# Offline receipts design review

- Comprehension identified a conflict between excess payments and full allocation. The whole imported receipt stays pending until assigned exactly. A partial payment may reduce an invoice balance.
- The permissions review required a settlement authority and evidence boundary. The fictional pilot permits office users with billing permission to confirm cleared funds. Mail evidence requires records review access. Admins control instructions and reversals.
- Readiness review requested tenant-scoped duplicate detection across import, manual posting and the existing cash route. Each reference is normalized, locked and checked before posting. A reversed reference remains reserved. A repeat post returns a conflict. The integration test exercises legacy cash and office entry concurrently.
- Remaining deployment gates include independent bank evidence after a restore, external identity recovery and authorization for real data. Hosted debit collection is deferred.
