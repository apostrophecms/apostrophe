---
"@apostrophecms/form-submission-google": patch
---

Security: form answers were appended to Google Sheets as if typed by a user, so an anonymous submitter could enter a spreadsheet formula (for example one that sends other responses in the sheet to an outside server, or plants a link) and it would be evaluated in the site owner's sheet. Answers that Google Sheets would read as a formula are now stored as literal text. Numbers and dates are still entered as before. Only sites that send form submissions to Google Sheets were affected (CWE-1236, GHSA-x9vf-rv5q-q6hm).

Thanks to [swinshu1](https://github.com/swinshu1) and [iski01](https://github.com/iski01) for reporting the vulnerability.
