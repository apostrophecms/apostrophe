---
"apostrophe": patch
---

`followingIgnore` is deprecated and unnecessary, and Apostrophe now warns at startup in development when a field sets it. It existed so that a field could list another field in `following` only to use it in an `if` or `requiredIf` condition, without copying its value. Conditions never need `following`: they read sibling fields directly, and parent fields with `<` paths. Developers should remove `followingIgnore`, and remove `following` where it was used only to support `if` or `requiredIf`.
