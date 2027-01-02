---
"@apostrophecms/db-connect": patch
---

On PostgreSQL, `updateMany`, `findOneAndUpdate`, and `updateOne` with `$rename` or with objects in `$push`, `$pull` or `$addToSet`, no longer lose changes that are made to the same document at the same time.
