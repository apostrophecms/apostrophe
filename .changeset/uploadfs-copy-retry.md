---
"uploadfs": patch
---

Fixed a crash ("Callback was already called") and a file descriptor leak when the local backend copies a file into a folder that does not exist yet.
