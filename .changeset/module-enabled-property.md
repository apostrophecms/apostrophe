---
"apostrophe": minor
---

Modules can now be turned off with a top level `enabled: false` property, next to `options`. A module that is turned off is never instantiated, so its routes, tasks, event handlers, browser code and translations are all left out, but other modules can still extend it. A module that ships with `enabled: false` can be turned on with `enabled: true` in `app.js` or in the project level `modules/module-name/index.js`, and the most derived setting wins, so a subclass of a module that is turned off is also off unless it says otherwise. Putting `enabled` in `options` by mistake, for a module that has no such option, triggers a developer warning.
