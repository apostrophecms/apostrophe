---
"apostrophecms-openapi": patch
---

Documents the format of the `clipboard` field sent to `POST /@apostrophecms/i18n/locale`: a JSON string `{ id, widget, widgets }`, where `widgets` holds every copied widget now that several widgets can be copied at once, and `widget` is the first of them, kept for older readers. The examples show a realistic two-widget clipboard.

Removes the `contextDocId`, `locale` and `clipboard` query parameters from that endpoint. The server reads them only from the request body, where they were already documented.
