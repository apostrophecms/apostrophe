const t = require('../test-lib/test.js');
const assert = require('assert/strict');
const cheerio = require('cheerio');

describe('Oembed: YouTube playlists', function() {
  this.timeout(t.timeout);

  let apos;
  let originalGet;
  let originalHead;

  const playlistPage = `
    <html>
      <head><title>A Playlist</title></head>
      <body>
        <div id="pl-video-list">
          <div data-video-id="us00G8oILCM"></div>
        </div>
      </body>
    </html>
  `;

  before(async function() {
    apos = await t.create({
      root: module
    });
    // No network access in tests: serve a local playlist page
    originalGet = apos.http.get;
    originalHead = apos.http.head;
    apos.http.get = async (url, ...args) => {
      if (url.startsWith('https://www.youtube.com/')) {
        return playlistPage;
      }
      return originalGet(url, ...args);
    };
    apos.http.head = async (url, ...args) => {
      if (url.startsWith('https://i.ytimg.com/')) {
        return {};
      }
      return originalHead(url, ...args);
    };
  });

  after(async function() {
    if (apos) {
      apos.http.get = originalGet;
      apos.http.head = originalHead;
    }
    return t.destroy(apos);
  });

  async function query(url) {
    const req = apos.task.getAnonReq();
    return apos.oembed.query(req, url);
  }

  function getIframe(html) {
    const $ = cheerio.load(html);
    const $iframes = $('iframe');
    assert.equal($iframes.length, 1);
    return $iframes.eq(0);
  }

  function assertSafeIframe(html, list) {
    const $iframe = getIframe(html);
    assert.deepEqual(
      Object.keys($iframe.attr()).sort(),
      [ 'allowfullscreen', 'frameborder', 'height', 'src', 'width' ]
    );
    assert.equal(
      $iframe.attr('src'),
      `//www.youtube.com/embed/videoseries?list=${list}`
    );
  }

  it('should embed a normal playlist', async function() {
    const result = await query('https://www.youtube.com/playlist?list=PL8E30EA58E2FDB48B');
    assert.equal(result.type, 'video');
    assert.equal(result.title, 'A Playlist');
    assertSafeIframe(result.html, 'PL8E30EA58E2FDB48B');
  });

  it('should not copy a quote-bearing fragment into the iframe markup', async function() {
    const result = await query('https://www.youtube.com/playlist?list=PL8E30EA58E2FDB48#"onload="window.__aposXss=1');
    assert(!result.html.includes('onload'), result.html);
    assertSafeIframe(result.html, 'PL8E30EA58E2FDB48');
  });

  it('should not copy a quote-bearing fragment into the iframe markup (second variant)', async function() {
    const result = await query('https://www.youtube.com/playlist?list=PL8E30EA58E2FDB48#"onload="alert(1)');
    assert(!result.html.includes('onload'), result.html);
    assertSafeIframe(result.html, 'PL8E30EA58E2FDB48');
  });

  it('should not build a playlist embed from an invalid playlist id', async function() {
    // Run only the "before" filters, so that no request is made to the
    // real YouTube oembed endpoint when the playlist filter declines
    const url = 'https://www.youtube.com/playlist?list=PL8E30EA58E2FDB48%22onload%3D%22alert(1)';
    for (const filter of apos.oembed.oembetter.before) {
      const response = await new Promise((resolve, reject) => {
        filter(url, {}, undefined, (err, _url, _options, response) => {
          return err ? reject(err) : resolve(response);
        });
      });
      assert.equal(response, undefined, response && response.html);
    }
  });
});
