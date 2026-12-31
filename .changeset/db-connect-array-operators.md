---
"@apostrophecms/db-connect": patch
---

On PostgreSQL and SQLite, `$eq`, `$ne` and `$all` now treat array fields as MongoDB does. `$eq` also matches when an element of the array equals the value, `$ne` excludes such documents, and `$all` also matches a field that holds a single value. Queries that use these operators on array fields may return different results than before. On SQLite, `$eq` no longer uses an index on the field, like a plain value (`{ field: 'value' }`). Also on SQLite, `true` and `1`, and `false` and `0`, are no longer confused inside arrays.
