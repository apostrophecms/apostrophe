# Changelog

## 1.0.3 (2026-12-16)

### Fixes

- Repeating events keep their series link when published. `eventGroupId` and `isClone` are now hidden, read-only schema fields, so they are copied to the published document and can't be changed or cleared through the API. A migration copies both from each draft to its published event, so events published earlier are repaired on upgrade. Thanks to [Gary Bailey](https://github.com/bulldoguk).

## 1.0.2 (2024-09-05)

### Adds

* Add AI and community-reviewed translation strings

## 1.0.1 - 2022-06-22

### Fixes

* Change upcoming filter in manager modal from select to radio
* Fix typo in enable the page type documentation referencing piece module

## 1.0.0 - 2021-12-08

* Initial release with support for event pieces and event piece pages. Many thanks to [bulldoguk](https://github.com/bulldoguk) for primary module development and [egonzalezg9](https://github.com/egonzalezg9) for additional contributions.
