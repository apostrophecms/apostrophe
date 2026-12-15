---
"apostrophe": patch
---

When startup fails with something other than an `Error`, the log now says what went wrong. Schema validation throws an array of field errors, and some older code throws strings, so a migration refused by validation used to log a `startup-error` line with no message and no stack. The line now lists each failing field by path, carries them as `errors`, and includes the stack of the first one, which shows what was converting the document. The same applies to errors during `beforeExit`.
