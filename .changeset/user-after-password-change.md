---
"apostrophe": minor
---

Adds an `afterPasswordChange` event to `@apostrophecms/user`, emitted as `(req, user)` once an existing user's new password is saved, whether it was set by the user, by an admin, by a password reset or by the `change-password` task. Handle it to end access that a password should guard, beyond the sessions and bearer tokens Apostrophe already invalidates.
