---
"apostrophe": patch
---

Security: any logged-in user who can view drafts could see the status of, and cancel, a background job that has no owning user, such as one started by a command line task. Such jobs are now visible to and cancelable by admins only. Jobs with an owner remain limited to that user (CWE-862, GHSA-8546-fp82-4hxv).

Thanks to [Gelato Armada](https://github.com/gelatoarmada) for reporting the vulnerability.
