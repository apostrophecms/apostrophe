# Changelog

## 1.2.0 (2026-12-16)

### Adds

- Documents the Document Versions endpoints under the new Document Versions tag: `GET /@apostrophecms/document-versions` lists a document's versions, `GET /@apostrophecms/document-versions/{_id}` returns one with its content, `GET /@apostrophecms/document-versions/{_id}/changes` returns its change list, and `GET /@apostrophecms/document-versions/draft-changes` lists the changes of a draft since its last publication, as See Changes shows them. Page and piece write bodies document the `_restoreVersion`, `_explicitSave` and `_ai` save flags.

### Changes

- Marks `followingIgnore` as deprecated on every field type that has it. Conditions never need `following`: they read sibling fields directly, and parent fields with `<` paths. The string field example no longer follows a field only to use it in `if`, and the slug `source` description no longer mentions `followingIgnore`.

### Fixes

- Documents the format of the `clipboard` field sent to `POST /@apostrophecms/i18n/locale`: a JSON string `{ id, widget, widgets }`, where `widgets` holds every copied widget now that several widgets can be copied at once, and `widget` is the first of them, kept for older readers. The examples show a realistic two-widget clipboard.

  Removes the `contextDocId`, `locale` and `clipboard` query parameters from that endpoint. The server reads them only from the request body, where they were already documented.

## 1.1.1 (2026-09-30)

### Changes

- Updated README links that pointed at the standalone repositories of modules since migrated into this monorepo. They now point at the corresponding extension page on apostrophecms.com.

## 1.1.0 (2026-01-26)

### Adds

- Adds `@apostrophecms/styles` endpoints
- Adds `_copyingId` request body property

### Changes

- Removes examples from endpoints

## 1.0.0 (2025-11-25)

### Adds

- initial release
