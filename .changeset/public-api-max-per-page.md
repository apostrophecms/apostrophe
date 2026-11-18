---
"apostrophe": patch
---

Security: the piece type REST API accepted any `perPage` value, so on a piece type with a `publicApiProjection` an anonymous caller could ask for very large pages and make the server load and send huge result sets. Requests limited to the `publicApiProjection` now have `perPage` reduced to the new `publicApiMaxPerPage` option of piece types, which defaults to `100`. Requests with full REST API access (users who can edit, or guests when `guestApiAccess` is enabled, including via API keys and bearer tokens) are not limited. Only piece types with a `publicApiProjection` were affected (CWE-770, GHSA-6c53-5v48-jp45).

Thanks to [garnetarc](https://github.com/garnetarc) for reporting the vulnerability.
