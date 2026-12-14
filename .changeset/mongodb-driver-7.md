---
"apostrophe": patch
"@apostrophecms/emulate-mongo-3-driver": patch
"@apostrophecms/mongodb-snapshot": patch
"@apostrophecms/import-export": patch
---

Moves to version 7 of the MongoDB Node.js driver, which fixes a critical vulnerability with `mongodb+srv://` connection strings ([CVE-2026-126837](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c)). Project code that passes values from its own 6.x `mongodb` or `bson` installation to the database, such as an `ObjectId`, must move to the 7.x versions of those packages.
