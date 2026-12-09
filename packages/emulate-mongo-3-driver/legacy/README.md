# Legacy callback wrappers

This folder is the source of [`mongodb-legacy`](https://github.com/mongodb-js/nodejs-mongodb-legacy) 6.1.3 by MongoDB, Inc., licensed under the Apache License 2.0 (see `LICENSE`). It adds optional callback support to the `mongodb` driver.

MongoDB deprecated `mongodb-legacy` and will not release a version for the 7.x driver, so this package carries the wrappers itself and runs them on the 7.x driver.

Changes from upstream, each marked in the code with "Changed from upstream":

- `utils.js`: `toLegacy` is a local symbol instead of a global `Symbol.for()` key.
- `legacy_wrappers/mongo_client.js`: the driver metadata reports this package's name instead of `mongodb-legacy`.
