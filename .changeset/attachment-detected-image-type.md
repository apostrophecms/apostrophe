---
"apostrophe": patch
---

Security: an image upload is stored with the type detected from its content, which can differ from its file extension, while SVG sanitization was chosen from the extension alone. With the non-default uploadfs option `orientOriginals: false`, a user with permission to upload attachments could upload unsanitized SVG content under a `.jpg`, `.png`, `.gif` or `.webp` name and have it stored and served as SVG. With the default settings such an upload failed with an error instead. Uploads with an image extension whose content is not a GIF, JPEG, PNG or WebP image are now rejected; JPEG, PNG, GIF and WebP files with the wrong one of those extensions are still corrected automatically, and SVG files must be uploaded with the `.svg` extension, which sanitizes them (CWE-79, CWE-434, GHSA-5247-wwgr-9x98).

Thanks to [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.
