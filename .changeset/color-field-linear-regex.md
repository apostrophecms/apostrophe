---
"apostrophe": patch
---

Security: the color field's shape check used a regular expression with quadratic backtracking on long runs of whitespace, so a user with permission to edit a document or widget containing a color field could submit a padded color value that blocked the Node.js event loop for minutes. The expression now runs in linear time and accepts exactly the same values as before. Exploitation required an authenticated user with edit access to a color field (CWE-1333, CWE-400, GHSA-gjf4-m5h9-f26j).

Thanks to [Ofri Peretz](https://github.com/ofri-peretz) for reporting the vulnerability.
