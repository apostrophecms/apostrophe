---
"@apostrophecms/import-export": patch
---

Security: an imported archive could give a new attachment an id containing a hyphen. Because attachment files are stored under the id followed by a hyphen and the file name, such an id could point the new attachment's files at those of an existing attachment, letting a user with permission to import and upload files (contributor and above) replace the contents of any attachment whose name contains a hyphen, including media on pages they cannot edit. Import archives whose attachment ids are not in Apostrophe's id format (letters, digits and underscores) are now rejected. Archives exported by Apostrophe are not affected (CWE-639, GHSA-hw2h-qpvc-p38q).

Thanks to [Бат-Орших](https://github.com/orshih6) for reporting the vulnerability.
