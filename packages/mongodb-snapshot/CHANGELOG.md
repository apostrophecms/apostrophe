# Changelog

## 1.1.1 (2026-12-16)

### Security

- Moves to version 7 of the MongoDB Node.js driver, which fixes a critical vulnerability with `mongodb+srv://` connection strings ([CVE-2026-126837](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c)). Project code that passes values from its own 6.x `mongodb` or `bson` installation to the database, such as an `ObjectId`, must move to the 7.x versions of those packages.

## 1.1.0 (2025-01-22)

* Added `--exclude=name1,name2...` option for excluding entire collections in either command, with a similar feature in the API.
* Added `--filter-name1='{ mongodb criteria here }'` option for filtering the documents in a specific collection in the `mongodb-snapshot-write` command, with a similar feature in the API. Note that the collection name is given after `--filter-` as part of the parameter name.

## 1.0.0 (2025-01-22)

* Initial release.
