---
"apostrophe": patch
---

The Anthropic AI adapter now sends an effort level, not a thinking-token budget, when a project routes to Claude Fable 5.2 (`claude-fable-5-2`) with a `reasoning` level. Fable 5.2 rejects a token budget, so these requests previously failed unless the project added the model to the adapter's `adaptiveModels` option itself.
