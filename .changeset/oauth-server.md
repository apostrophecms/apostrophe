---
"apostrophe": minor
---

Adds `@apostrophecms/oauth`, an OAuth 2.1 authorization server that lets outside tools, such as AI clients, act on a site as a user with that user's approval. Users approve each tool on the site and can see and disconnect their tools under "Connected Tools", which also shows the URL to paste into a tool to connect it, with a Copy button. A new password, whether set by the user or by an admin, disconnects all of that user's tools. Other modules can accept its tokens on their own routes; the new MCP server is the first to do so.
