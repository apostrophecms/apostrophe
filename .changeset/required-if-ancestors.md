---
"apostrophe": patch
---

`requiredIf` conditions in array and object subfields can now read the fields that contain them via `<` paths, such as `requiredIf: { '<published': true }`, as `if` conditions already could. Previously the value a `<` path pointed to was always read as missing.
