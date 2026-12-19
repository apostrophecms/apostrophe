---
"apostrophe": patch
---

A `date`, `time` or `dateAndTime` field value that can't be read, or that names a day that doesn't exist such as 2027-02-31, is now refused with an `invalid` error naming the field, instead of being saved as today's date or the current time. A `required` `date` or `time` that is left out is refused as `required`. An optional one that is left out takes the field's default if it has one and was never set, and otherwise stays empty. This is most visible over the MCP server, where `create_piece` and `update_document` reported success while saving the wrong value.
