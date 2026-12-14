---
"apostrophe": minor
"@apostrophecms/seo": minor
---

Adds the Content Management Assistant, `@apostrophecms/assistant`: an AI chat panel in the admin UI where editors ask and the model reads and edits the site's content for them, every change saved as a draft, marked as made by AI and revertable. Off until enabled by adding `enabled: true` to the module's configuration, outside of `options`, as in `'@apostrophecms/assistant': { enabled: true }`; until then it is not loaded and adds nothing to the admin UI build.
