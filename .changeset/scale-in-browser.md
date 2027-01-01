---
"apostrophe": minor
---

Adds the `scaleInBrowser` option to the `@apostrophecms/attachment` module. When it is `true`, the admin UI scales images down in the browser to fit within the largest configured image size before uploading them, so the server never has to receive or process very large originals. It applies to the `images` file group, except for GIF files, which may be animated, animated WebP files and SVG files. Images that already fit are uploaded untouched.
