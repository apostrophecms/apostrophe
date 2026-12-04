---
"apostrophe": patch
---

The Google AI adapter now offers Gemini Nano Banana 2.1 (`gemini-nano-banana-2.1`) in place of Gemini 3.1 Flash Image (`gemini-3.1-flash-image`), which Google has deprecated. Nano Banana 2.1 supports the same aspect ratios and costs about half as much per image. A site whose `image` setting still names `gemini-3.1-flash-image` keeps working until Google shuts that model down, but requested aspect ratios are no longer matched to the nearest ratio the model supports. Change the `model` to `gemini-nano-banana-2.1`.
