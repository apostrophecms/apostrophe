---
"@apostrophecms/db-connect": patch
---

Fix negated queries on SQLite and PostgreSQL so they return the same documents as MongoDB. `$not` now matches documents where the field is missing or `null` whenever the inner condition does not match them, and accepts a regular expression (`{ name: { $not: /^x/ } }`) instead of throwing a SQL syntax error. On SQLite, `$nin` now excludes documents whose array field contains one of the values, which also makes the "take a notice action only once" guard in the assistant work. On PostgreSQL, `$nin` with `null` now also excludes documents where the field is stored as `null`. Thanks to [Shubham Arora](https://github.com/Shubham0523) for the fix.
