---
"apostrophe": patch
---

Security: when users changed their own password, for instance through the password subform of `@apostrophecms/settings`, their other login sessions and bearer tokens stayed valid, so anyone already holding one of them kept access to the account. Only password changes made by another user, such as an administrator, ended prior logins. Now every password change ends all other sessions and bearer tokens for the account, while the session or bearer token that made a self-service change stays logged in. An attacker needed a session or bearer token for the account already (CWE-613, GHSA-fcf5-q8hx-h5mv).

Thanks to [Santh](https://github.com/santhreal) and [glyphanchor](https://github.com/glyphanchor) for reporting the vulnerability.
