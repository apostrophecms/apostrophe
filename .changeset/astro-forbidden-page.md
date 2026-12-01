---
"@apostrophecms/apostrophe-astro": patch
---

A request Apostrophe refuses, such as a logged-out visitor opening a page with `?aposMode=draft`, now renders a 403 page (the new `apos-forbidden` template, falling back to the not found template) instead of failing with a 500, any other error answer from Apostrophe now renders as a fetch error instead of an empty page, a project's `apos-fetch-error` template is now rendered as documented instead of being ignored, and an unreachable Apostrophe server is reported as such again instead of as a JSON parsing error.
