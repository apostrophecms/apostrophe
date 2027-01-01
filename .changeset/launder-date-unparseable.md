---
"launder": patch
---

`launder.date` no longer returns a malformed string such as `0not-0a-date` when the input contains `-` or `/` but is not made of numbers. Such input now gets the default, as documented. A full ISO 8601 date and time such as `2015-02-19T10:30:00.000Z` is still returned unchanged, as `dateAndTime` schema fields rely on, but only if it is a real date: `2022-13-45T99:99:00Z` and `2022-05-09Tgarbage` get the default. When the optional `now` argument is passed, the date being sanitized is no longer replaced by `now`: a `Date` object keeps its own date, and unparseable input returns the default. Thanks to [Muhammad Shehryar](https://github.com/Shahryartariq) for this fix.
