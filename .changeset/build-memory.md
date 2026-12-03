---
"@apostrophecms/vite": minor
"apostrophe": patch
"@apostrophecms/form-submission-google": patch
"@apostrophecms/import-export-xlsx": patch
---

The asset build needs much less memory, so it fits within Node's default heap limit on small servers (Node allows half of the memory, so about 975MB on a 2GB server). The admin UI is now built in a child process with a heap of its own, rather than in the process that has loaded every module of the project; set the new `adminBuildInChildProcess` option of `@apostrophecms/vite` to `false` to build it in the same process as before. The admin UI build was never customizable, so it is built exactly as before, and its output is identical. In addition, several large libraries are now loaded when first used rather than when their module loads: `googleapis` in `@apostrophecms/form-submission-google` (about 64MB of heap), `jsdom` in the attachment module (16MB), the xlsx library in `@apostrophecms/import-export-xlsx` (12MB) and the database drivers in the db module (9MB). Tasks that never use them, such as the asset build, no longer pay for them. In our testbed, which builds production source maps, the heap the build needs went from about 950MB to about 810MB.
