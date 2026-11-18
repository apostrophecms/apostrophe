---
"apostrophe": patch
---

Security: the attachment crop route only required permission to upload attachments, so a user with that permission who knew an attachment's id could create new crops of an archived attachment, which were not made inaccessible like the rest of the archived attachment on storage backends such as S3, or of an attachment held in a field hidden from them by `viewPermission`, and receive its URLs. The crop route now refuses archived attachments and requires that the attachment be either not yet used by any document or present in a live document the user can view, in a field they may view. Attachment ids are random and not guessable, which limited exposure (CWE-862, CWE-284, GHSA-hj66-cwv7-m9g2).

Thanks to [Rex Liu](https://github.com/rexpository) and [glyphanchor](https://github.com/glyphanchor) for reporting the vulnerability.
