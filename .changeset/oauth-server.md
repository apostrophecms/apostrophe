---
"apostrophe": minor
---

Adds `@apostrophecms/oauth`, an OAuth 2.1 authorization server that lets outside tools, such as AI clients, act on a site as a user with that user's approval. Users approve each tool on the site and can see and disconnect their tools under "Connected tools". A new password, whether set by the user or by an admin, disconnects all of that user's tools. Other modules can accept its tokens on their own routes; the new MCP server is the first to do so. A tool is sent back to an `https` address, or to `http` on the user's own computer; the `redirectSchemes` option allows the private-use schemes of desktop apps, such as `cursor`.
