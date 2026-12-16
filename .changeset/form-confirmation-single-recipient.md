---
"@apostrophecms/form": patch
---

Security: the confirmation email address entered by a form submitter could be accepted as a single address while the mailer read it as a list, so one submission could send the confirmation email to several arbitrary recipients. The confirmation address must now resolve to exactly one recipient; addresses that don't are rejected as before. The message body is the site's fixed confirmation template, and only forms with confirmation emails enabled were affected (CWE-88, CWE-93, GHSA-gm6p-g9rx-9v5j).

Thanks to [iski01](https://github.com/iski01) for reporting the vulnerability.
