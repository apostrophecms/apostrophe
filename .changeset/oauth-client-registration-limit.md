---
"apostrophe": minor
---

Limits OAuth client registration with `@apostrophecms/oauth`. One address may register 20 clients an hour by default (the `registrationThrottle` option), with an IPv6 address counted by its /64. Registration stops while 10,000 clients wait for approval (the `maxUnapprovedClients` option), and a client no user approves is removed after an hour (the `unapprovedClientLifetime` option). An approved client is kept as long as its longest connection.
