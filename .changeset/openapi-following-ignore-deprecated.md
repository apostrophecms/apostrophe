---
"apostrophecms-openapi": patch
---

Marks `followingIgnore` as deprecated on every field type that has it. Conditions never need `following`: they read sibling fields directly, and parent fields with `<` paths. The string field example no longer follows a field only to use it in `if`, and the slug `source` description no longer mentions `followingIgnore`.
