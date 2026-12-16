---
"apostrophe": patch
---

Security: when users changed their own password, for instance through the password subform of `@apostrophecms/settings`, their other login sessions and bearer tokens stayed valid, so anyone already holding one of them kept access to the account. Previously, other logins were only invalidated when someone else changed the password, or when it was reset by email. Now every password change logs out the account's other sessions and invalidates its other bearer tokens, while the session or bearer token used to make the change stays logged in. An attacker needed a session or bearer token for the account already (CWE-613, GHSA-fcf5-q8hx-h5mv).

Thanks to [Santh](https://github.com/santhreal) and [glyphanchor](https://github.com/glyphanchor) for reporting the vulnerability.
