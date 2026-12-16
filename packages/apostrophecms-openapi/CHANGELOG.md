# Changelog

## 1.1.1 (2026-12-16)

### Changes

- Marks `followingIgnore` as deprecated on every field type that has it. Conditions never need `following`: they read sibling fields directly, and parent fields with `<` paths. The string field example no longer follows a field only to use it in `if`, and the slug `source` description no longer mentions `followingIgnore`.

### Fixes

- Documents the format of the `clipboard` field sent to `POST /@apostrophecms/i18n/locale`: a JSON string `{ id, widget, widgets }`, where `widgets` holds every copied widget now that several widgets can be copied at once, and `widget` is the first of them, kept for older readers. The examples show a realistic two-widget clipboard.

  Removes the `contextDocId`, `locale` and `clipboard` query parameters from that endpoint. The server reads them only from the request body, where they were already documented.

## 1.1.0 (2026-01-26)

### Adds

- Adds `@apostrophecms/styles` endpoints
- Adds `_copyingId` request body property

### Changes

- Removes examples from endpoints

## 1.0.0 (2025-11-25)

### Adds

- initial release
