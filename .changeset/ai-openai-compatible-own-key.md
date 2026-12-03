---
"apostrophe": patch
---

**BREAKING CHANGE:** the `openai-compatible` AI adapter no longer reads `APOS_OPENAI_KEY`. An `openai-compatible` provider entry that relied on it now fails at startup until it sets its own `apiKey` or `envKey`; `envKey: 'APOS_OPENAI_KEY'` restores the old behavior. This fixes an aliased entry, such as one for Groq, sending the OpenAI key to its own service and listing OpenAI's models as its own: an aliased entry now gets only the dialect from the adapter.
