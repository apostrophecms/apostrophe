---
"@apostrophecms/db-connect": patch
---

On SQLite, `$in` and `$nin` with about 1,000 values or more no longer fail with "Expression tree is too large" on fields other than `_id`, and are much faster with long lists.
