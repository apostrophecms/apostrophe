---
"apostrophe": patch
"@apostrophecms/cache-redis": patch
---

Security: the login attempt throttle (`throttle.allowedAttempts`) did not reliably limit password guesses per account. Attempts were counted under the name typed in, so the username and the email address of an account each had their own budget; attempts were counted only after the password was checked, so simultaneous requests could all slip under the limit; and with `@apostrophecms/cache-redis` the count stopped at 1 because the throttle wrote directly to the MongoDB cache collection. The same race affected late login requirements such as `@apostrophecms/login-totp`. Each attempt is now counted atomically before it is verified, under the account's username when the name typed in matches an account (otherwise under the name itself, as before), and a successful login still clears the count. A correct password or requirement value was still required in every case. The cache API gains an atomic `incr(namespace, key, lifetime)` method, implemented by both the core cache and `@apostrophecms/cache-redis`; other alternative cache implementations should implement it as well, and until they do Apostrophe falls back to their `get` and `set` methods under an Apostrophe lock (CWE-307, CWE-362, GHSA-qfxf-mvx7-pp4c).

Thanks to [Santh](https://github.com/santhreal), [iski01](https://github.com/iski01), [glenaster](https://github.com/glenaster), [Rex Liu](https://github.com/rexpository), and [F1Security Team HLML](https://github.com/HLMLSAMDO) for reporting the vulnerability.
