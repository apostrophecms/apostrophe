---
"apostrophe": patch
---

The MCP server's `get_page_tree` tool no longer drops the rest of the tree after the first page at the depth limit that has children of its own. With `depth: 1`, for example, it listed the home page's children only up to the first one with children of its own. When the tree does not fit in one result, the tool now reduces the depth one level at a time until every child of the start page fits, and says so with `reducedDepth`, the depth it used. Only when even depth 1 does not fit is the result `truncated`: it then lists the start page and as many of its children as fit, with `next` to pass back as the new `offset` input for the rest. Reaching the depth limit is no longer reported as `truncated`, since each page's `children` count already says what lies below it.
