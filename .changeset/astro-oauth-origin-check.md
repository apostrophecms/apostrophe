---
"@apostrophecms/apostrophe-astro": patch
---

AI tools such as ChatGPT and Cursor can now connect to Apostrophe's MCP server through an Astro front end. Astro's cross-site form check (`security.checkOrigin`) refused their OAuth token requests with "Cross-site POST form submissions are forbidden". In SSR mode, the integration now turns Astro's check off and runs the same check itself for every on-demand route, Astro Actions included, except Apostrophe's OAuth `token`, `revoke` and `register` endpoints. It follows Astro 7's rules on every Astro version, so on Astro 5 and 6 a form post with neither an `Origin` nor a `Sec-Fetch-Site` header, which no browser sends, now passes. A project that sets `checkOrigin: false` keeps it off.
