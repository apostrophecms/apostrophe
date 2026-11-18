---
"launder": patch
---

Security: `launder.url()` and `launder.naughtyHref()` removed HTML comments embedded in URLs with a loop that copied the rest of the string once per comment, so a long URL containing many comments took quadratic time and could block the Node.js event loop. Apostrophe passes untrusted URLs through this code, including on the anonymous oEmbed query route, so a single request could stall the whole process. Comment removal is now a single linear pass with exactly the same results, including comments that only form once inner comments are removed (CWE-407, CWE-1333, GHSA-w6cg-jj4j-v96r).

Thanks to [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.
