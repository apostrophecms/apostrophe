const assert = require('node:assert/strict');
const sluggo = require('sluggo');

const getLib = async () => import(
  '../modules/@apostrophecms/schema/ui/apos/lib/slugCaret.js'
);

// Like the slug field while it has the focus: a trailing dash is kept
function slugify(s, { page = false, prefix = '' } = {}) {
  const options = {
    def: '',
    ...(page && { allow: '/' })
  };
  let slug = sluggo(s, options);
  if (s.length && sluggo(s.charAt(s.length - 1), options) === '') {
    slug += '-';
  }
  if (page) {
    slug = `/${slug}`.replace(/\/+/g, '/');
  }
  return slug.startsWith(prefix) ? slug : prefix + slug;
}

// `|` marks the caret, before and after the slug is corrected
async function correct(typed, options) {
  const { getSlugCaret } = await getLib();
  const caret = typed.indexOf('|');
  const raw = typed.replace('|', '');
  const slug = slugify(raw, options);
  const result = getSlugCaret({
    raw,
    caret,
    slug,
    slugify: s => slugify(s, options)
  });
  return `${slug.slice(0, result)}|${slug.slice(result)}`;
}

describe('Slug field caret', function () {
  it('stays in place when a word is removed', async function () {
    assert.equal(await correct('my-|-field'), 'my-|field');
  });

  it('stays after a character that is corrected', async function () {
    assert.equal(await correct('my-A|field'), 'my-a|field');
    assert.equal(await correct('my |field'), 'my-|field');
    assert.equal(await correct('my- |field'), 'my-|field');
  });

  it('stays at the start when a leading dash is dropped', async function () {
    assert.equal(await correct('-|foo'), '|foo');
  });

  it('stays at the end when typing at the end', async function () {
    assert.equal(await correct('my-field |'), 'my-field-|');
    assert.equal(await correct('my-fielD|'), 'my-field|');
  });

  it('accounts for slashes in page slugs', async function () {
    const options = { page: true };
    assert.equal(await correct('/a/my-|-field', options), '/a/my-|field');
    assert.equal(await correct('/a//|b', options), '/a/|b');
    assert.equal(await correct('|foo', options), '/|foo');
  });

  it('accounts for a prefix', async function () {
    const options = { prefix: 'article-' };
    assert.equal(await correct('article-my-|-field', options), 'article-my-|field');
    assert.equal(await correct('|foo', options), 'article-|foo');
  });
});
