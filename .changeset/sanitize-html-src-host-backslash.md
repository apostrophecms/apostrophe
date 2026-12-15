---
"sanitize-html": patch
---

Security: `allowedIframeHostnames`, `allowedIframeDomains`, `allowedScriptHostnames` and `allowedScriptDomains` could be bypassed by a protocol-relative `src` with a backslash in the host part, because sanitize-html checked the host using different URL rules than browsers do; with `allowIframeRelativeUrls: true`, a leading control character could also make such a `src` count as relative. Host and relative-URL checks now follow browser rules for `http` and `https` pages. As a side effect, protocol-relative `src` values whose allowed host is written in uppercase or full-width characters are now kept, since browsers load the allowed host for them. Only applications that allow `iframe` or `script` tags with these options and leave `allowProtocolRelative` at its default (`true`) are affected; the default options allow neither tag (CWE-436, CWE-79, GHSA-2pw5-vc84-pwrf).

Thanks to [kian0417](https://github.com/kian0417), [thientc](https://github.com/thientc), and [F1Security Team HLML](https://github.com/HLMLSAMDO) for reporting the vulnerability.
