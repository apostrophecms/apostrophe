---
'sanitize-html': patch
---

Comments, at-rules and nested rules in a `style` attribute are now dropped instead of being written out as `undefined:undefined`.
