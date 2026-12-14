---
"apostrophe": patch
---

The tools of an AI localization pass now read the source and target documents as the editor who started the localization may view them, the same way REST API responses do. Previously they read fields hidden from that editor by `viewPermission`, sent them to the AI provider, and could carry them into content the editor can see, for instance by copying a widget of a hidden area into a visible one. Saves still keep the stored values of hidden fields. This never affected a released version.

Thanks to [Rex Liu](https://github.com/rexpository) for reporting the issue.
