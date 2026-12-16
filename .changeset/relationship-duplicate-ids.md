---
"apostrophe": patch
---

Security: relationship fields accepted the same related document many times, and every repeat was loaded and returned in full wherever the relationship was output, including anonymous REST API responses and page renders. A user with permission to edit a document could store thousands of repeats so that each public request for it produced a very large response, consuming server memory and CPU. Relationship fields now keep each related document only once, at its first position. Exploitation required an authenticated user with edit permission; documents saved with repeated relationship entries before this release keep them until they are saved again (CWE-400, CWE-770, GHSA-p5wf-q4pj-fvv4).

Thanks to [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.
