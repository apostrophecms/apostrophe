# Changelog

## 1.2.0 (2026-12-16)

### Fixes

- A page request from an external front end, such as Astro, and an ordinary browser request for the same URL that arrive at the same time no longer share a single response through cache-on-demand. Previously the browser could receive the JSON meant for the external front end, or the external front end could receive HTML. `express-cache-on-demand` now exports its default hasher as `expressHasher`, so that a custom hasher can build on its rules.

## 1.1.0 (2026-09-30)

### Adds

- The middleware accepts a console-shaped `logger` option; Apostrophe passes one so the unsupported-response error joins the log pipeline.

## 1.0.4 (2025-12-01)

* Default hash function now distinguishes requests by hostname, and respects `req.originalUrl` in preference to `req.url` if available (ApostropheCMS).
* Passing the empty string to `res.send()` no longer causes a failure.
* If `express-cache-on-demand` does fail due to an unsupported way of ending a response, just issue a 500 error and log a useful message. Don't terminate the process.

## 1.0.3 (2022-02-18)

* eslint fixes

## 1.0.2 (2017-11-17)

* Supports getHeader

## 1.0.1 (2016-10-07)

* Modern dependencies

## 1.0.0 (2016-10-17)

* First stable release. Status code support in `res.redirect`, thanks to Alexey Astafiev
