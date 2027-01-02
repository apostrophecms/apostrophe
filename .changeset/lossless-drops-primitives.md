---
"apostrophe": patch
---

Lossless patches now refuse invalid `checkboxes` choices, `integer` and `float` values that would be clamped to their `min`/`max`, non-integer values for `integer` fields, and `string` values that would be truncated to their `max` length, instead of silently altering them. Patches without `_lossless` keep the previous lenient behavior.
