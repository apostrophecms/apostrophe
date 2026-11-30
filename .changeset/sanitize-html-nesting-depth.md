---
"sanitize-html": patch
---

Security: markup nested hundreds of thousands of elements deep took time quadratic in its length to sanitize, so a request of a few megabytes could occupy the process for minutes. The cost came from the HTML parser's handling of open elements, not from the text inside them. sanitize-html now stops parsing when more than 1000 elements are open at once, discards the rest of the input and closes the open elements, which keeps the time proportional to the input's length. No real document nests this deeply (CWE-400, CWE-407, GHSA-c66r-83j7-mw2j).

Thanks to [glenaster](https://github.com/glenaster) for reporting the vulnerability.
