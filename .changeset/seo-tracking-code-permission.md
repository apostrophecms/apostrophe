---
"@apostrophecms/seo": patch
---

Security: the Google Tag Manager container ID and Google Analytics tracking ID fields of the global document (`seoGoogleTagManager` and `seoGoogleTrackingId`, present only when enabled with the `seoGoogleTagManager` or `seoGoogleAnalytics` options) can now only be changed by users who can publish the global document (editors and admins by default). These IDs choose which remote script runs on the site, so a contributor could previously set them on the global draft and have that script run in the browser of an editor previewing the draft. Contributors can still edit the other SEO fields (CWE-863, GHSA-5rvg-vmhc-3w9w).

Thanks to [swinshu1](https://github.com/swinshu1) for reporting the vulnerability.
