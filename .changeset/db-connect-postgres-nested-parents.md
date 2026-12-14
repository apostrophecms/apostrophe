---
"@apostrophecms/db-connect": patch
---

Fixes updates of nested fields on PostgreSQL when a parent object does not exist yet. For example, `$set: { 'a.b': 1 }` on a document without `a` reported success but changed nothing, where MongoDB creates `a`. This also affected `$inc`, `$currentDate`, `$push` and `$addToSet` on nested fields. Among other things, it kept `@apostrophecms/passport-bridge` connection requests from working on PostgreSQL. Missing parent objects are now created, as with MongoDB. PostgreSQL 15 or later is now required, the oldest release still supported by the PostgreSQL project.
