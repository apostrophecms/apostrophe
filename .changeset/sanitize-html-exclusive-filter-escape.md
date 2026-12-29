---
"sanitize-html": patch
---

Preserve preceding output when `exclusiveFilter` returns a truthy value for an escaped element in `escape` or `recursiveEscape` mode instead of discarding all prior sanitized content.
