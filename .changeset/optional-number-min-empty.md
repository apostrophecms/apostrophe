---
"apostrophe": patch
---

An optional `integer`, `float` or `string` field with a `min` can be left empty again. Before, an empty field showed a "min" error and blocked saving, as if it were required, on a new document or on one saved with the field empty.
