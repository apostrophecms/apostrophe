---
"@apostrophecms/form": patch
---

Security: a form file field accepted any existing attachment ID in the submission and turned it into that attachment's URL, which then appeared in the saved submission and in submission and confirmation emails, including a confirmation email sent to an address the submitter chooses. File fields now only accept files uploaded with the same submission. Exploiting this required already knowing the ID of the attachment, and attachment IDs are random and not guessable (CWE-200, CWE-639, GHSA-8x55-8674-v467).

Thanks to [glenaster](https://github.com/glenaster) for reporting the vulnerability.
