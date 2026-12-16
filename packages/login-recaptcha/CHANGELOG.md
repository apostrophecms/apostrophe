# Changelog

## 1.2.2 (2026-12-16)

### Security

- ReCAPTCHA v3 verification only checked that Google accepted the token, which it does for any valid token, including those it scores as very likely a bot, so reCAPTCHA-protected forms and logins didn't block automated submissions from bots running the page in a browser. Submissions and login attempts are now rejected unless the token was issued for the `submit` action and scores at least the configured minimum: the new `recaptchaMinScore` option of `@apostrophecms/form`, or the new `recaptcha.minScore` option of `@apostrophecms/login` when using `@apostrophecms/login-recaptcha`. Both default to `0.5`, Google's recommended starting point. When the form module's reCAPTCHA keys are entered in global settings rather than in code, a matching "Minimum reCAPTCHA score" field appears there too. Legitimate visitors with an unusually low score may now be rejected; lower the minimum if that happens (CWE-345, CWE-804, GHSA-c4rw-44p2-p5h5).

  Thanks to [Paul Reynolds](https://github.com/totallyspun) for reporting the vulnerability.

## 1.2.1 (2026-09-30)

### Security

- The CAPTCHA token submitted by the browser was inserted without encoding into the server-side verification request sent to reCAPTCHA (forms and login) or hCaptcha (login), so a crafted token could add or override parameters of that request. The verification parameters are now encoded with `URLSearchParams` and sent as a form-encoded POST body, and tokens that are not strings are rejected without being verified (CWE-88, GHSA-44qr-rrjg-2cqq).

  Thanks to [Anisetti Chaitanya Eshwar Prasad](https://github.com/chaitanyaeshwarprasad) for reporting the vulnerability.

## 1.2.0 (2024-02-21)

### Changes

- Switch from `beforeSubmit` phase to the new `uponSubmit` phase.

## 1.1.0 - 2023-08-16

### Adds

- Add `recaptcha-complete` and `recaptcha-invalid-token` structured logging events.

## 1.0.1 - 2023-02-17

Remove `apostrophe` as a peer dependency.

## 1.0.0 - 2023-01-16

Declared stable. No code changes.

## 1.0.0-beta - 2022-02-04

Beta release of a reCAPTCHA login requirement module.
