---
"sanitize-html": patch
---

In the browser, style attributes are now parsed without the parts of `postcss` that depend on Node.js modules. This removes the "Module … has been externalized for browser compatibility" warnings in Vite 5 to 7, makes bundles smaller, and fixes webpack setups that treat `.cjs` files as assets, as Create React App 5 does, where valid styles were always removed. Nothing changes in Node.js. Thanks to [Avinash Peteti](https://github.com/peteti-avinash) for the fix.
