---
"@apostrophecms/form": patch
---

Security: a form submission could store each uploaded file many times over. Any submitted value of `files-pending` was treated as a file field, and uploaded files were matched to fields by prefix, so extra keys such as `P` or `Ph` stored the files of the `Photo` field again as unreferenced attachments. Only forms with a file field were affected. Uploaded files are now stored only for the file fields of the form, and only when their name matches the field exactly (CWE-400, CWE-770, GHSA-p2x7-cj9h-3gc7).

Thanks to [Shu Takahashi](https://github.com/kq5y) for reporting the vulnerability.
