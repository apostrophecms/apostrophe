---
"apostrophe": patch
---

Disabling or archiving a user now ends their login sessions and bearer tokens for good, as a new password does, so none of them works again if the user is later enabled or rescued from the archive. Tools the user connected through `@apostrophecms/oauth` are disconnected too. The user module emits a new `afterLoginBarred` event when such a user is saved.
