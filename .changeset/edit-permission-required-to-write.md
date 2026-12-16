---
"apostrophe": patch
---

Security: a schema field with both an `editPermission` and a `viewPermission` could be written by a user who had only the `viewPermission`, so a permission meant only for reading the field also allowed changing it. On a localized `autopublish` type this let an editor without publish rights, for instance, make a login-required piece public. A field's `editPermission` is now always required to write it. A field the user may view but not edit is still shown in the editor, read-only. Fields with only a `viewPermission` are unchanged: users who may view them may still edit them (CWE-863, GHSA-v72h-jjxw-p6qh).

Thanks to [glacieraxiom](https://github.com/glacieraxiom) for reporting the vulnerability.
