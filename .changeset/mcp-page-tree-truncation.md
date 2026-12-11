---
"apostrophe": patch
---

The MCP server's `get_page_tree` tool no longer drops the rest of the tree after the first page at the depth limit that has children of its own. With `depth: 1`, for example, it listed the home page's children only up to the first one with children of its own. Reaching the depth limit is no longer reported as `truncated`: each page's `children` count already says what lies below it. `truncated` now only means the result ran out of room, and then comes with `next`, to pass back as the new `offset` input to read on, and `incomplete`, the ids of the pages whose children continue in that next read.
