---
"@apostrophecms/db-connect": patch
---

Documented how query operators treat array fields. On PostgreSQL and SQLite, explicit `$eq` and `$ne` do not look inside arrays, and `$all` only matches array fields. `$in`, `$nin` and plain values (`{ tags: 'news' }`) work with both single values and arrays.
