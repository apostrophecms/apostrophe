---
"apostrophe": patch
---

Security: jobs started through `job.run` and `job.runBatch`, including core batch operations (publish, archive, unpublish, localize, image tagging) and `@apostrophecms/import-export` batch exports, did not record the user who started them, so any logged-in user with `view-draft` permission who knew a job's id could read its status and results, including the download URL of another user's export archive. These jobs are now owned by the user who made the request unless the caller passes its own `userId`, so only that user can read or cancel them. Jobs started without a logged-in user (command line tasks, API keys) keep the previous behavior. Job ids are random and not guessable, which limited exposure (CWE-639, CWE-862, GHSA-xh4g-qppx-w4x9).

Thanks to [Santh](https://github.com/santhreal) and [garnetarc](https://github.com/garnetarc) for reporting the vulnerability.
