const assert = require('node:assert/strict');

const getLib = async () => import(
  '../modules/@apostrophecms/ui/ui/apos/lib/escape-html.js'
);

describe('Version author tooltips', function () {
  // Tooltips are inserted as HTML, so user display names shown in them
  // must be escaped first
  it('escapes markup in a display name', async function () {
    const { escapeHtml } = await getLib();
    const name = '<img src=x onerror="alert(\'1\')">&';

    assert.equal(
      escapeHtml(name),
      '&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;'
    );
  });

  it('leaves an ordinary display name unchanged', async function () {
    const { escapeHtml } = await getLib();

    assert.equal(escapeHtml('Jane Doe'), 'Jane Doe');
  });

  it('treats a missing display name as empty', async function () {
    const { escapeHtml } = await getLib();

    assert.equal(escapeHtml(undefined), '');
    assert.equal(escapeHtml(null), '');
  });
});
