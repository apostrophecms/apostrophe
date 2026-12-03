---
"apostrophe": patch
---

Fixed an aliased `openai-compatible` AI provider entry, such as one for Groq, sending the `APOS_OPENAI_KEY` key to its own service and listing OpenAI's models as its own. An aliased entry now gets only the dialect from the adapter, and the adapter no longer reads `APOS_OPENAI_KEY`: every `openai-compatible` entry names its key with `apiKey` or `envKey`.
