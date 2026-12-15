---
"apostrophe": minor
"@apostrophecms/cache-redis": minor
---

Adds `apos.cache.incr(namespace, key, lifetime)`, which atomically adds 1 to a number in the cache and returns the result, starting over at 1 when there is no number or it has expired. Simultaneous calls are each counted, which makes it suitable for counting attempts against a limit. `@apostrophecms/cache-redis` implements it as well. Other alternative cache implementations should implement it too; until they do, Apostrophe falls back to their `get` and `set` methods under an Apostrophe lock.
