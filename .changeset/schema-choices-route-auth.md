---
"apostrophe": patch
---

Security: the schema choices route used by the admin UI (`/api/v1/@apostrophecms/schema/choices`) did not check permissions, so a visitor who was not logged in could invoke a field's dynamic `choices` method, including for fields protected by `viewPermission`, and could have the `following` values sent with the request converted, which can be expensive for large arrays. The route now requires a logged in user, and also refuses fields whose `viewPermission` the user does not satisfy. Only projects with fields using dynamic `choices` methods were affected (CWE-862, CWE-400, GHSA-73vv-w4cv-5frq).

Thanks to [EZO Labs Security](https://github.com/superbot-helper) and [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.
