---
"apostrophe": patch
---

Security: the built-in YouTube playlist support in `@apostrophecms/oembed` took the playlist id from the URL with a pattern that also captured the URL fragment, and copied it unescaped into the `src` attribute of the iframe it generated. A user able to edit a video widget could therefore add event handler attributes to the iframe, which the video widget inserts into the published page, resulting in stored cross-site scripting for visitors once the content is published. The playlist id is now read from the URL's query string, must consist only of the characters YouTube uses for playlist ids, and is encoded when building the iframe (CWE-79, GHSA-5h3p-33hw-4g26).

Thanks to [Rex Liu](https://github.com/rexpository) for reporting the vulnerability.
