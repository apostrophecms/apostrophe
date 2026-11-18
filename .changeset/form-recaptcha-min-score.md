---
"@apostrophecms/form": patch
---

Security: reCAPTCHA v3 verification only checked that Google accepted the token, which it does for any valid token, including those it scores as very likely a bot, so reCAPTCHA-protected forms didn't block automated submissions from bots running the page in a browser. Submissions are now rejected unless the token was issued for the form's `submit` action and scores at least the new `recaptchaMinScore` option (default `0.5`, Google's recommended starting point). Legitimate visitors with an unusually low score may now be rejected; lower `recaptchaMinScore` if that happens (CWE-345, CWE-804, GHSA-c4rw-44p2-p5h5).

Thanks to [Paul Reynolds](https://github.com/totallyspun) for reporting the vulnerability.
