---
"apostrophe": patch
---

Security: query builders and sort keys supplied in request parameters (for instance to the REST APIs and to piece index and search pages) now ignore schema fields the current user may not view according to the field's `viewPermission`. Previously only fields excluded by `publicApiProjection` were ignored, so a logged-in user without permission to view such a field could still filter, count and sort by it and work out its values without ever receiving them. The `choices` and `counts` builders already enforced this rule (CWE-200, CWE-863, GHSA-8wp5-gpc5-r7f4).

Thanks to [Vinod Kumar Bontha](https://github.com/Zero2Root-VK) for reporting the vulnerability.
