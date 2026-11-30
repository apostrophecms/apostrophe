const assert = require('node:assert/strict');

const getLib = async () => import(
  '../modules/@apostrophecms/admin-bar/ui/apos/lib/refresh.js'
);

describe('Context bar refresh', function () {
  const origin = 'https://example.com';

  // The refreshed page markup is inserted as HTML, so only a page
  // response from the site itself may be used, never what a redirect
  // led to, such as an uploaded text file or another site
  it('accepts an HTML page from the same origin', async function () {
    const { isPageResponse } = await getLib();

    assert.equal(isPageResponse({
      url: 'https://example.com/page?aposRefresh=1',
      headers: { 'content-type': 'text/html; charset=utf-8' }
    }, origin), true);
  });

  it('rejects a text attachment reached through a redirect', async function () {
    const { isPageResponse } = await getLib();

    assert.equal(isPageResponse({
      url: 'https://example.com/uploads/attachments/payload.txt',
      headers: { 'content-type': 'text/plain; charset=utf-8' }
    }, origin), false);
  });

  it('rejects JSON', async function () {
    const { isPageResponse } = await getLib();

    assert.equal(isPageResponse({
      url: 'https://example.com/api/v1/@apostrophecms/page',
      headers: { 'content-type': 'application/json' }
    }, origin), false);
  });

  it('rejects a response without a content type', async function () {
    const { isPageResponse } = await getLib();

    assert.equal(isPageResponse({
      url: 'https://example.com/page',
      headers: {}
    }, origin), false);
  });

  it('rejects HTML from another origin reached through a redirect', async function () {
    const { isPageResponse } = await getLib();

    assert.equal(isPageResponse({
      url: 'https://attacker.example/page',
      headers: { 'content-type': 'text/html' }
    }, origin), false);
  });
});
