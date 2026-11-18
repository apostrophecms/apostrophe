---
"apostrophe": patch
---

Security: the `render-widget` API route, which renders a widget preview and is reachable without logging in, rendered the widget with its related documents before removing the fields the user may not view according to their `viewPermission`. A widget template that displays such a field of a related document could therefore show it to any visitor. The related documents are now cleaned up before rendering, as is already done when rendering areas for the REST APIs. Only sites whose widget templates display `viewPermission`-protected fields of related documents were affected (CWE-200, CWE-863, GHSA-3h26-j5j5-wgww).

Thanks to [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.
