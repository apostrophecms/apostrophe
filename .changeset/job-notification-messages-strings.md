---
"apostrophe": patch
---

Security: batch and long-running job routes accepted non-string values in the `messages` object of the request body and passed them on as notification options, so an authenticated user who can start a batch operation could deliver a notification carrying a browser event to another user, causing that user's admin UI to perform an action with their own permissions. Only string values are now accepted for the job notification messages, `icon` and `resultsEventName`; the notification recipient is always the user who started the job (CWE-862, CWE-915, GHSA-c338-pvqm-qf83).

Thanks to [glenaster](https://github.com/glenaster) for reporting the vulnerability.
