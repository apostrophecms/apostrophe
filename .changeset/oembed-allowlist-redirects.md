---
"oembetter": patch
"apostrophe": patch
---

Security: oEmbed discovery only checked the initial URL against the allowlist. Redirects, oEmbed discovery links and canonical links could lead to a domain that is not on the allowlist, whose embed HTML was then displayed in the editing interface and on the page. oembetter now checks every URL it fetches during discovery, including each redirect, against the allowlist. Exploiting this required the ability to edit content and an allowlisted provider that redirects or links to an address of the attacker's choosing. Endpoints configured by the developer are still trusted (CWE-79, CWE-601, GHSA-389g-m9j9-4v56).

Thanks to [maxtli](https://github.com/maxtli) for reporting the vulnerability.
