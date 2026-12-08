---
"apostrophe": patch
---

The editor no longer applies `if` and `requiredIf` conditions in a widget that read fields outside the widget with a `<` path, such as `if: { '<title': 'Home' }`. The server never did, because widgets are independent of the document that contains them so that they can be copied and pasted into any document that allows their type. The editor showed or required such fields when the area field listed the outside field in `following`, while the server treated them as hidden or optional. Both now treat those keys as having no value, and Apostrophe warns about them at startup in development.
