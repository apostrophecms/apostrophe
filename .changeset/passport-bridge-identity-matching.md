---
"@apostrophecms/passport-bridge": patch
---

Security: with `match: 'email'` (or `'emails'`), email addresses that the identity provider explicitly marked as unverified could log someone into the existing Apostrophe account with that address, including an admin account. Unverified addresses are now ignored, both email objects with `verified: false` and the address of an OIDC `email_verified: false` claim found in `profile._json` or the profile itself. Addresses without any verification information are still accepted, because many strategies supply plain strings. Strategies that leave `match` at its default, `username`, keep working but now log a startup warning. With a public identity provider such as GitHub or GitLab, anyone who claims a matching username there can log in as the Apostrophe user with that username. The README now recommends `match: 'id'` with the `create` option or connection requests for public providers. It also explains the risks of username and email matching, and the OIDC example now passes the claims along as `_json` and uses the stable `sub` claim as the id (CWE-287, GHSA-2rrh-7423-7wgc).

Thanks to [goku](https://github.com/Ka7arotto), [Rex Liu](https://github.com/rexpository), and [Santh](https://github.com/santhreal) for reporting the vulnerability.
