---
"apostrophe": patch
---

Switching a page from Edit to Preview now releases its lock right away, so another tab, another editor or an AI tool connected through the MCP server can change the page without waiting. Previously the browser kept the page locked for as long as it stayed open. Switching to Published mode or to another locale also releases the lock on the document you leave. Anything still being typed or saved is saved first, while the page is still locked. When you return to Edit and someone else has saved the page in the meantime, the undo history starts over, so undoing can't overwrite their changes. A component that releases its advisory lock with `unlock()` no longer keeps refreshing the lock afterwards.
