---
"apostrophe": patch
---

ChatGPT can now connect to the MCP server. Its client metadata document prefers `private_key_jwt` but also lists `none` in `token_endpoint_auth_methods_supported`, and such a client is now accepted as a public client.
