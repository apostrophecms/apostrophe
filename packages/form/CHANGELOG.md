# Changelog

## 1.5.8 (2026-12-16)

### Fixes

- Fixed an error response for visitors who are not logged in when a form sends confirmation emails and the address they entered is not a valid email address. Their submission was saved, but the request failed while trying to show a notification meant for editors. The problem is now logged as a warning instead, and the submission completes normally. Logged-in users still see the notification.

### Security

- The confirmation email address entered by a form submitter could be accepted as a single address while the mailer read it as a list, so one submission could send the confirmation email to several arbitrary recipients. The confirmation address must now resolve to exactly one recipient; addresses that don't are rejected as before. The message body is the site's fixed confirmation template, and only forms with confirmation emails enabled were affected (CWE-88, CWE-93, GHSA-gm6p-g9rx-9v5j).

  Thanks to [iski01](https://github.com/iski01) for reporting the vulnerability.

- A form submission could store each uploaded file many times over. Any submitted value of `files-pending` was treated as a file field, and uploaded files were matched to fields by prefix, so extra keys such as `P` or `Ph` stored the files of the `Photo` field again as unreferenced attachments. Only forms with a file field were affected. Uploaded files are now stored only for the file fields of the form, and only when their name matches the field exactly (CWE-400, CWE-770, GHSA-p2x7-cj9h-3gc7).

  Thanks to [Shu Takahashi](https://github.com/kq5y) for reporting the vulnerability.

- A form file field accepted any existing attachment ID in the submission and turned it into that attachment's URL, which then appeared in the saved submission and in submission and confirmation emails, including a confirmation email sent to an address the submitter chooses. File fields now only accept files uploaded with the same submission. Exploiting this required already knowing the ID of the attachment, and attachment IDs are random and not guessable (CWE-200, CWE-639, GHSA-8x55-8674-v467).

  Thanks to [glenaster](https://github.com/glenaster) for reporting the vulnerability.

- ReCAPTCHA v3 verification only checked that Google accepted the token, which it does for any valid token, including those it scores as very likely a bot, so reCAPTCHA-protected forms and logins didn't block automated submissions from bots running the page in a browser. Submissions and login attempts are now rejected unless the token was issued for the `submit` action and scores at least the configured minimum: the new `recaptchaMinScore` option of `@apostrophecms/form`, or the new `recaptcha.minScore` option of `@apostrophecms/login` when using `@apostrophecms/login-recaptcha`. Both default to `0.5`, Google's recommended starting point. When the form module's reCAPTCHA keys are entered in global settings rather than in code, a matching "Minimum reCAPTCHA score" field appears there too. Legitimate visitors with an unusually low score may now be rejected; lower the minimum if that happens (CWE-345, CWE-804, GHSA-c4rw-44p2-p5h5).

  Thanks to [Paul Reynolds](https://github.com/totallyspun) for reporting the vulnerability.

## 1.5.7 (2026-11-11)

### Fixes

- Conditional fields now behave on the server as they do in the browser. A conditional triggered by a checkboxes field is kept when any checked value matches, where before it was always skipped because the answer is an array. Fields nested in a group inside a hidden conditional are skipped too, so their required checks no longer block the submission. Thanks to [Vlad Bisceanu](https://github.com/vladbisceanu) for the contribution.

### Security

- When processing a form submission, condition names and values from the form's conditional widgets were used as keys of plain objects, so a conditional widget naming `__proto__` could modify or remove properties of `Object.prototype` for the whole server process each time the form was submitted. These keys are now stored in objects with no prototype. Uploaded file field names are counted the same way, which also fixes uploads for file fields whose names match built-in object properties such as `constructor`. Planting the conditional required a user with permission to edit forms; the submission itself could be anonymous (CWE-1321, GHSA-3fg6-2672-62jf).

  Thanks to [Jace](https://github.com/manus-use) for reporting the vulnerability.

## 1.5.6 (2026-10-14)

### Fixes

- Corrects mistranslated, truncated and partly English admin UI strings in de, es, fr, it, pt-BR and sk. Slovak plurals now use the numbered forms i18next expects for Slovak (`key_1` for 2–4, `key_2` for 0 and 5+), so counts no longer always show the singular. Fixes the German date format rendering "Uhr" as an hour.

## 1.5.5 (2026-09-30)

### Changes

- Removed the README references to the deprecated `@apostrophecms-pro/palette` extension, pointing at the built-in global styles feature instead where an equivalent exists.
- Broken links in the README and `package.json` of these packages, as surfaced by their pages on the ApostropheCMS extensions site, are corrected. The license badges pointed at the retired standalone repositories, and in the case of `@apostrophecms/redirect` and `@apostrophecms/form-submission-google` at the Blog module's license rather than their own; "Give us a star on GitHub!" pointed at the archived `apostrophecms/form` and `apostrophecms/anchors` repositories; and `@apostrophecms/import-export` linked `@apostrophecms/import-export-xlsx` to its archived repository. All now resolve within the monorepo. The `@apostrophecms/form` README also linked `@apostrophecms-pro/advanced-permission` to a private repository, which 404s for anyone without access; it now links to the public extension page.

  In `package.json`, `@apostrophecms/favicon` had its `repository.directory` misspelled as `packages/favison` and `@apostrophecms/import-export` had `packages/` missing from its `homepage`. `@apostrophecms/favicon`, `@apostrophecms/anchors` and `@apostrophecms/form-submission-google` were each missing a `bugs` field, so tools that need one derived it from `homepage` and produced an unusable URL. No code changes.

### Security

- The CAPTCHA token submitted by the browser was inserted without encoding into the server-side verification request sent to reCAPTCHA (forms and login) or hCaptcha (login), so a crafted token could add or override parameters of that request. The verification parameters are now encoded with `URLSearchParams` and sent as a form-encoded POST body, and tokens that are not strings are rejected without being verified (CWE-88, GHSA-44qr-rrjg-2cqq).

  Thanks to [Anisetti Chaitanya Eshwar Prasad](https://github.com/chaitanyaeshwarprasad) for reporting the vulnerability.

- The public form submission route wrote every uploaded file to the system temporary directory with no size or count limits, before checking which form it was for or whether that form accepts files at all. Anonymous visitors could use this to fill the disk. Uploaded files are now only accepted after the form has been identified, and only for that form's file fields; anything else is rejected before it reaches the disk. Multipart submissions are also limited in file size, file count and field count, configurable with the new `uploadLimits` option. The file size limit defaults to the attachment module's `maxSize` option if set, otherwise 20MB. Upload errors and aborted requests now stop the submission instead of processing it with incomplete data. The form widget's browser code now sends the form data before the files, which the server requires (CWE-400, CWE-770, GHSA-89mh-mm8c-mv7f).

  Thanks to [Anisetti Chaitanya Eshwar Prasad](https://github.com/chaitanyaeshwarprasad) for reporting the vulnerability.

## 1.5.4 (2026-07-10)

### Security

- File attachments are no longer stored before a form submission passes validation (GHSA-rgg4-476q-xgcg). Previously, when a submission was rejected — for example due to a failed reCAPTCHA challenge or a missing required field — any uploaded files had already been written as publicly accessible attachments, and those orphaned records were never reclaimed by garbage collection. Submissions are now rejected before any files are stored, and any attachments created while processing a submission that is ultimately rejected are removed. Thanks to [H3xV0rT3x](https://github.com/H3xV0rT3x) for reporting this issue.

## 1.5.3 (2026-02-18)

### Adds

- Adds an `accept` attribute to the form-file-field-widget to limit user file choices based on the `@apostrophecms/attachment` module fileGroups

### Fixes

- Corrects attachment code example

## 1.5.2 (2025-10-30)

### Changes

- Updates README

### Security

- Clear an npm audit warning by replacing `connect-multiparty` with `multer`.
- To be clear, this was never an actual security vulnerability. The CVE in question is disputed, and for good reasons. However, since `connect-multiparty` is no longer maintained, it makes sense to move to `multer`.

## 1.5.1 (2025-07-09)

### Fixes

- Updates conditional logic for conditional addition of fields to emails to correctly handle boolean values.

## 1.5.0 (2025-05-27)

### Adds

- Adds visual asterisk for required fields
- Adds `disableOptionalLabel` flag to options for disabling the display of the "(Optional)" label for optional fields
- Move the current widget.html code from form-widget to widgetBase.html and extend it in widget.html. Add blocks in so you can overwrite them from widget.html. Thanks to [hennan929](https://github.com/hennan929) for this contribution.

## 1.4.2 (2024-10-31)

- Adds AI-generated and community-reviewed missing translations

## 1.4.1 (2024-08-08)

### Fixes

- Fixes file upload without `limitSize`. Previously it was returning `Unknown form field error`.

## 1.4.0 (2024-06-12)

### Changes

- Set keyboard shortcut to `G` then `O`.

## 1.3.1 (2024-04-18)

### Changes

- Updates the documentation.

### Fixes

- Changes the value collection for the `form-boolean-field-widget` to the `checked` status instead of the `value` directly.

## 1.3.0 (2023-11-03)

### Adds

- Add group widget which is a fieldset container for other form widgets.
- Add multiple and size fields to select widget.

### Fixes

- Fix missing select widget icon.

## 1.2.0 (2023-10-12)

### Adds

- File upload can now be limited in size (frontend only) by setting the max file size per file upload field.
  On the server, there are many factors that can influence this rule (for example proxies and servers used
  between Apostrophe and the end-user). That is why this rule is not enforced on the server side.
  We use the default express connect-multiparty size limits. The rule is checked before submit.
- Allow to configure file field `multiple` attribute. By default, file field allow the user to select multiple files.
  This can now be disabled.
- Add divider widget (`<hr>` tag) to form widgets.

### Fixes

- To avoid confusion, we can now select only one form when editing the form widget relationship to form field ('Form to display'). Note that selecting more than one form never had any useful effect.

## 1.1.1 (2023-02-17)

### Fixes

- Remove `apostrophe` as a peer dependency.

## 1.1.0 (2023-01-18)

### Adds

- Emit new event `beforeSaveSubmission`. The event receives `req, { form, data, submission }` allowing an opportunity to modify `submission` just before it is saved to the MongoDB collection. For most purposes the `submission` event is more useful.

### Fixes

- Fixes missing root widget class when `classPrefix` option is set.

## 1.0.1 (2022-08-03)

### Fixes

- Fixes typos in the `emailsConditionsField`, 'emailsConditionsFieldHelp', `emailsConsitionsValue`, and `emailsConditionsValueHtmlHelp` l10n keys.
- Changes the `htmlHelp` key value for the `value` object to maintain consistency in l10n key format.

## 1.0.0 (2022-02-04)

### Fixes

- Sets the dev dependency of Apostrophe to a published version.
- Fixes a typo in the recaptchaValidationError l10n key.
- Fixes an incorrect error localization key usage.

### Adds

- Adds full support for file field widgets, including a new dedicated upload route.

## 1.0.0-beta.1 (2021-11-15)

### Changes

- Changes to reCAPTCHA v3 for form user verification. The browser events are removed since the reCAPTCHA retrieves its token automatically.
- Removes the dropdown style for checkbox fields.

## 1.0.0-beta (2021-10-14)

- Initial release for Apostrophe 3.
