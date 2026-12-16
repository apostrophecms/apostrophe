---
"apostrophe": patch
---

Security: sanitizing an uploaded SVG file could take gigabytes of memory or minutes of processing, even for a file of a few kilobytes, and could crash the process. Anyone allowed to upload SVG files could trigger this, including anonymous visitors when a public form has a file field that accepts SVG. SVG sanitization now runs in a worker thread, and the upload is rejected as invalid if it needs more than 512 MB of memory or 30 seconds. These limits can be changed with the `svgSanitizationLimits: { memory, time }` option of `@apostrophecms/attachment`, in megabytes and milliseconds (CWE-400, CWE-770, GHSA-gf24-m75m-823q).

Thanks to [Shu Takahashi](https://github.com/kq5y) for reporting the vulnerability.
