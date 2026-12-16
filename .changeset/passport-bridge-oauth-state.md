---
"@apostrophecms/passport-bridge": patch
---

Security: OAuth 2.0 strategies did not verify the `state` parameter unless the developer enabled it, so the callback was not bound to the browser that started the login. While a user was connecting their account through a connection request link, a third party could send that user's browser to the callback with an authorization code for the third party's own identity, connecting it to the user's account. With `match: 'id'` the third party could then log in as that user. Exploitation requires a project that uses connection requests and a victim who opens the crafted link while their connection is pending. The `state` option now defaults to `true` for every strategy, so OAuth 2.0 strategies keep the state in the session and reject callbacks that do not match it. This also prevents login cross-site request forgery. Developers who explicitly set `state: false` keep the previous behavior (CWE-352, GHSA-4qx4-hq6r-9j58).

Thanks to [Greenwich Arbitrage](https://github.com/greenwicharbitrage) for reporting the vulnerability.
