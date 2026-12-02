---
"apostrophe": patch
---

The `fetchRelationships: false` option of a piece type's `convertPatchAndRefresh` method is now honored, as it already was for pages. Previously it was ignored, so relationships to documents that did not exist yet were silently dropped from the patch.
