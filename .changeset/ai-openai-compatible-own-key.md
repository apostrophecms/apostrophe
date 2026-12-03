---
"apostrophe": patch
---

**Security:** an aliased `openai-compatible` provider entry, such as one for Groq, no longer sends the OpenAI key (`APOS_OPENAI_KEY`) to its own service or lists OpenAI's models as its own. **BREAKING CHANGE**, shipped in a patch release because it is a security fix: the `openai-compatible` adapter no longer reads `APOS_OPENAI_KEY`, so an entry that relied on it now fails at startup until it sets its own `apiKey` or `envKey`. `envKey: 'APOS_OPENAI_KEY'` restores the old behavior.
