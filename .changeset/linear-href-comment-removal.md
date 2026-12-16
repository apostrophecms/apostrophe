---
"launder": patch
"sanitize-html": patch
---

Security: `launder.url()` and `launder.naughtyHref()` removed HTML comments embedded in URLs with a loop that copied the rest of the string once per comment, so a long URL containing many comments took quadratic time and could block the Node.js event loop. Apostrophe passes untrusted URLs through this code, including on the anonymous oEmbed query route, so a single request could stall the whole process. sanitize-html checks URL attributes such as `href` and `src` with the same code, even with its default options, so sanitizing untrusted HTML was affected too; this release of sanitize-html requires the fixed launder. Comment removal is now a single linear pass with exactly the same results, including comments that only form once inner comments are removed (CWE-407, GHSA-w6cg-jj4j-v96r).

Thanks to [Rex Liu](https://github.com/rexpository), [thientc](https://github.com/thientc), and [Rafael Furtado Victor dos Santos](https://github.com/Rafaelfurtadovs) for reporting the vulnerability.
