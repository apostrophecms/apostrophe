// Returns the position of the caret in `slug`, the corrected version of the
// `raw` text in which the user has the caret at position `caret`.
export function getSlugCaret({
  raw, caret, slug, slugify
}) {
  let before = slugify(raw.slice(0, caret));
  // `slugify` keeps a trailing dash, which the full slug may not have there
  if (!slug.startsWith(before)) {
    before = before.replace(/-$/, '');
  }
  return Math.min(before.length, slug.length);
}
