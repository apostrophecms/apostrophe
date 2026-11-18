---
"apostrophe": patch
---

Security: the schema routes used by the admin UI to fetch a field's dynamic choices (`/api/v1/@apostrophecms/schema/choices`) and to evaluate a field's external conditions (`/api/v1/@apostrophecms/schema/evaluate-external-condition`) did not check permissions. A visitor who was not logged in could invoke a field's dynamic `choices` method or its external condition methods, including for fields protected by `viewPermission`, and could have the `following` values sent to the choices route converted, which can be expensive for large arrays. Both routes now require a logged in user, and refuse fields whose `viewPermission` the user does not satisfy. Only projects with fields using dynamic `choices` methods or external conditions were affected (CWE-862, CWE-400, GHSA-73vv-w4cv-5frq).

Thanks to [EZO Labs Security](https://github.com/superbot-helper) and [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.
