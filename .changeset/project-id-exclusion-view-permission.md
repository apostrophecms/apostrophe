---
"apostrophe": patch
---

Security: a `project` query parameter that includes some fields and also excludes `_id`, such as `{ _id: 0, secret: 1 }`, was mistaken for an exclusion projection. As a result `type` and `metaType` were not fetched, and fields the user may not view according to their `viewPermission` were not removed from REST API responses. Such projections are now correctly treated as inclusion projections. Exploiting this required a logged-in user able to access the REST APIs, such as a contributor (CWE-862, GHSA-xv69-2mq2-qrx2).

Thanks to [glacieraxiom](https://github.com/glacieraxiom) for reporting the vulnerability.
