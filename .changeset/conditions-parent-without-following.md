---
"apostrophe": patch
---

`if` and `requiredIf` conditions in array and object subfields that read a containing field with a `<` path, such as `if: { '<projectType': 'client' }`, no longer need that field in the subfield's `following` setting. Before, without `following`, the editor ignored these conditions and the server did not enforce a required subfield shown by `if`. Adding `following` to work around this made string-based subfields, such as string, integer and float, copy the followed value into themselves. Now a subfield copies a value only when it lists that field in `following` itself.
