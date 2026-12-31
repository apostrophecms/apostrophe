---
"@apostrophecms/db-connect": patch
---

On SQLite, comparing a field with a date, an array or an object, and `$all`, no longer fail with "malformed JSON" when a document holds a plain string in that field. A boolean now also matches inside an array (`{ flags: true }`), and `$all` accepts booleans. On PostgreSQL, `$all` now matches dates. On both, `$all` with an empty array matches nothing, as in MongoDB. Thanks to [Muhammad Ayaz](https://github.com/AyazAI) for the fix.
