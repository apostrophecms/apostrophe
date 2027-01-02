---
"apostrophe": patch
---

Over the MCP server, and in any patch with `_lossless: true`, a value that a field would have to change is now refused with a reason, as it already was for `select` and `range`. This covers `integer` and `float` values outside `min` and `max` or not fully numeric, `string` values longer than `max`, unknown `checkboxes` choices, `boolean` values that are neither true nor false, unsafe `url` values, and `date` values outside `min` and `max`. Previously `create_piece` and `update_document` reported success while saving a different value. Other saves are as lenient as before.
