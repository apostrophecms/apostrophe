---
"@apostrophecms/seo": patch
---

Security: the Google Tag Manager container ID and Google Analytics tracking ID fields of the global document (`seoGoogleTagManager` and `seoGoogleTrackingId`, present only when enabled with the `seoGoogleTagManager` or `seoGoogleAnalytics` options) can now only be seen and changed by admins. These IDs choose which remote script runs on every page of the site, including the login page, which is admin-level power. A contributor could previously set them on the global draft and have that script run in the browser of an editor previewing the draft, and an editor could point them at an analytics property of their own, which then received the full address of the login page, including password reset links when `passwordReset` is enabled. Users who are not admins can still edit the other SEO fields, and the tracking code still runs for every visitor (CWE-863, CWE-598, GHSA-5rvg-vmhc-3w9w, GHSA-w5g4-jf94-76rw).

Thanks to [swinshu1](https://github.com/swinshu1) and [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.
