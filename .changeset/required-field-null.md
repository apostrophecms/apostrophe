---
"apostrophe": patch
---

A required `string`, `float` or `range` field sent to the server as `null` now gets a "required" error, as an `integer` field already did. Before, saving failed with a TypeError.
