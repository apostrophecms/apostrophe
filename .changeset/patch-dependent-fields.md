---
"apostrophe": patch
---

A PATCH request can no longer save a document that a save of the whole document would refuse because of conditional fields. Fields the patch does not name are now validated too whenever their `if`, `requiredIf` or dynamic `choices` depend on a field the patch changes, including array and object subfields that depend on it via `<`. For instance, a patch that sets a boolean to `true` is refused if another field is `requiredIf` that boolean and is empty. Fields that depend on nothing the patch changes are not revisited, so patches stay fast and a document that was already invalid in unrelated ways can still be patched. A page PATCH that changes the page's type validates every field of the new type. Code that applies patches in memory to check or simulate them should call the new `applyPatches(req, doc, patches)` method of the page or piece type module, which throws exactly what the PATCH route would, rather than `applyPatch`.
