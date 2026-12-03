---
"apostrophe": minor
---

Limits how many client metadata documents one address can make `@apostrophecms/oauth` fetch. The authorize endpoint fetches the document of whatever client a request names, before anyone logs in, so a script could use a site to send requests to other sites. One address may now cause 20 fetches an hour by default (the `documentFetchThrottle` option, counted per address as registrations are). Documents already cached don't count, so tools in use are not held back.
