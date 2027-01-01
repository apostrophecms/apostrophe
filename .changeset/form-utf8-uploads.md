---
"@apostrophecms/form": patch
---

Files uploaded through a form keep names that are not plain English, such as `Резюме.pdf`, instead of being stored under a garbled name. A file field whose name contains such characters, for example because its label is "Résumé", no longer refuses every upload.
