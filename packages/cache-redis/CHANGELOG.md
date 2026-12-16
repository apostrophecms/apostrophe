# Changelog

## 1.2.0 (2026-12-16)

### Adds

- Adds `apos.cache.incr(namespace, key, lifetime)`, which atomically adds 1 to a number in the cache and returns the result, starting over at 1 when there is no number or it has expired. Simultaneous calls are each counted, which makes it suitable for counting attempts against a limit. `@apostrophecms/cache-redis` implements it as well. Other alternative cache implementations should implement it too; until they do, Apostrophe falls back to their `get` and `set` methods under an Apostrophe lock.

## 1.1.1 (2026-09-30)

### Changes

- Corrected README code examples that would not run as written: a `const` declaration using `:` instead of `=`, two missing commas between object properties, a stray line above an unrelated example, and a pagination example referencing an undestructured variable and comparing a page object to a page number. Also fixed a misplaced backtick in the import-export format documentation.

## 1.1.0 (2024-01-25)

### Fixes

* Adds a deletion method to override core and allow deletion of login attempt cache

## 1.0.0 - 2023-01-16

* Declared stable. No code changes.

## 1.0.0-beta - 2021-12-14

* The initial beta release, including Redis client support for the standard Apostrophe cache API.
