---
"apostrophe": patch
---

The OpenAI and OpenAI-compatible AI adapters now offer GPT Image 2.6 Sunburst (`gpt-image-2.6-sunburst`), for detailed images and editing, and GPT Image 2.6 Flare (`gpt-image-2.6-flare`), for fast iteration. They replace GPT Image 2 (`gpt-image-2`), which OpenAI has deprecated and will shut down on February 10, 2027, and GPT Image 1 (`gpt-image-1`), which OpenAI shut down on October 23, 2026. Both new models support the same aspect ratios as GPT Image 2 and cost the same per token.

A site whose `image` setting names `gpt-image-2` keeps working until OpenAI shuts that model down, but requested aspect ratios are no longer matched to the nearest ratio the model supports. Change the `model` to `gpt-image-2.6-sunburst` before February 10, 2027. A site that names `gpt-image-1` already gets errors from OpenAI and should make the same change.
