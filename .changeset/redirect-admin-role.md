---
"@apostrophecms/redirect": patch
---

Security: editors could create a redirect for the login page that forwarded password reset links, including their reset token, to an external site when "Forward query string" was enabled. This only mattered when `passwordReset` was enabled. Since a redirect can send any URL on the site elsewhere, creating and publishing redirects now requires the `admin` role by default. Sites that want editors to manage redirects can set the `editRole` and `publishRole` options of `@apostrophecms/redirect` back to `editor` (CWE-269, GHSA-75jm-f628-p542).

Thanks to [Grape Albacore](https://github.com/grapealbacore) for reporting the vulnerability.
