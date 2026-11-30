---
"@apostrophecms/import-export": patch
---

Security: the CSV export wrote document text exactly as stored, so a contributor could save text starting with a spreadsheet formula character (for example a title such as `=HYPERLINK(...)`) and that formula would be evaluated when someone opened the export in a spreadsheet application, where it could send other exported values to an outside server. Exported CSV cells that a spreadsheet would read as a formula now start with an apostrophe and are displayed as literal text, and importing the CSV file removes that apostrophe again, so exporting and re-importing does not change the content. The XLSX export was not affected (CWE-1236, GHSA-rgw6-c9fj-xhm8).

Thanks to [tikisan_](https://github.com/tikipiya) and [glacieraxiom](https://github.com/glacieraxiom) for reporting the vulnerability.
