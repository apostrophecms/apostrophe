---
"sanitize-html": patch
---

Security: an allowed `srcset` or `imagesrcset` value with a long run of commas could make sanitizing take quadratic time, blocking the Node.js process for seconds on a request of under 100 KB. The cause was a regular expression in the unmaintained `parse-srcset` dependency. sanitize-html now includes its own copy of that parser, with the trailing-comma removal done in linear time; parsing results are unchanged. Only applications that allow `img` tags (whose `srcset` attribute is allowed by default) or allow `imagesrcset` are affected; `img` is not in the default `allowedTags` (CWE-1333, CWE-407, GHSA-cf69-6xgm-vvhf).

Thanks to [thientc](https://github.com/thientc) for reporting the vulnerability.
