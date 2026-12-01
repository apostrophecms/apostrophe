---
"@apostrophecms/form": patch
"@apostrophecms/login-recaptcha": patch
---

Security: reCAPTCHA v3 verification only checked that Google accepted the token, which it does for any valid token, including those it scores as very likely a bot, so reCAPTCHA-protected forms and logins didn't block automated submissions from bots running the page in a browser. Submissions and login attempts are now rejected unless the token was issued for the `submit` action and scores at least the configured minimum: the new `recaptchaMinScore` option of `@apostrophecms/form`, or the new `recaptcha.minScore` option of `@apostrophecms/login` when using `@apostrophecms/login-recaptcha`. Both default to `0.5`, Google's recommended starting point. When the form module's reCAPTCHA keys are entered in global settings rather than in code, a matching "Minimum reCAPTCHA score" field appears there too. Legitimate visitors with an unusually low score may now be rejected; lower the minimum if that happens (CWE-345, CWE-804, GHSA-c4rw-44p2-p5h5).

Thanks to [Paul Reynolds](https://github.com/totallyspun) for reporting the vulnerability.
