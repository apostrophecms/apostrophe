---
"sanitize-html": patch
---

When a `transformTags` function returns `text` for a tag that is then discarded, such as an `img` replaced by its `alt` text, or removed by `exclusiveFilter`, the text that follows the tag is no longer lost. The new text is also no longer output more than once when the original tag contains child tags, or is a `textarea`, `xmp`, `script` or `style`. All the original text inside the tag is replaced, including the text of its child tags. Previously only the text of the first child tag was.
