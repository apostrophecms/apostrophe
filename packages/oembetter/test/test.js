
const assert = require('assert');
const oembetter = require('../index.js')();

// For testing custom before filters
oembetter.addBefore(function(url, options, response, callback) {
  const parsed = new URL(url);
  if (!oembetter.inDomain('hootenanny.com', parsed.hostname)) {
    return setImmediate(callback);
  }
  const matches = parsed.pathname.match(/pages\/(\d+).html/);
  if (!matches) {
    return setImmediate(callback);
  }
  const id = matches[1];
  const newResponse = {
    thumbnail_url: 'http://hootenanny.com/thumbnails/' + id + '.jpg',
    html: '<iframe src="http://hootenanny.com/videos/' + id + '"></iframe>'
  };
  return callback(null, url, options, newResponse);
});

// For testing a before filter that just adjusts the URL
oembetter.addBefore(function(url, options, response, callback) {
  const parsed = new URL(url);
  if (!oembetter.inDomain('wiggypants.com', parsed.hostname)) {
    return setImmediate(callback);
  }
  url = url.replace(/wiggypants\.com/g, 'jiggypants.com');
  return callback(null, url);
});

// just verifying that wiggypants became jiggypants
oembetter.addBefore(function(url, options, response, callback) {
  const parsed = new URL(url);
  if (!oembetter.inDomain('jiggypants.com', parsed.hostname)) {
    return setImmediate(callback);
  }
  return callback(null, url, options, { html: 'so jiggy' });
});

// "after" filter can change a response
oembetter.addAfter(function(url, options, response, callback) {
  const parsed = new URL(url);
  if (!oembetter.inDomain('jiggypants.com', parsed.hostname)) {
    return setImmediate(callback);
  }
  response.extra = 'extra';
  return callback(null);
});

// "fallback" filter can create a response when oembed fails
oembetter.addFallback(function(url, options, callback) {
  const parsed = new URL(url);
  if (!oembetter.inDomain('wonkypants83742938.com', parsed.hostname)) {
    return setImmediate(callback);
  }
  return callback(null, { html: 'so wonky' });
});

// fallback filter for a working domain has no effect
oembetter.addFallback(function(url, options, callback) {
  const parsed = new URL(url);
  if (!oembetter.inDomain('youtube.com', parsed.hostname)) {
    return setImmediate(callback);
  }
  return callback(null, { html: 'oopsie' });
});

describe('oembetter', function() {
  // youtube oembed can be sluggish
  this.timeout(10000);
  it('should be an object', function() {
    assert(oembetter);
  });
  it('should return no response gracefully for apostrophecms.com', function(done) {
    oembetter.fetch('http://apostrophecms.com/', function(err, response) {
      assert(err);
      return done();
    });
  });
  it('should return an oembed response for youtube full links', function(done) {
    const oembetter = require('../index.js')();
    // Use the suggested endpoints, youtube sometimes has discovery issues
    // so we always do this in production
    oembetter.endpoints(oembetter.suggestedEndpoints);
    oembetter.fetch('https://www.youtube.com/watch?v=zsl_auoGuy4', function(err, response) {
      assert(!err);
      assert(response);
      assert(response.html);
      done();
    });
  });
  it('should return an oembed response for youtube sharing links', function(done) {
    const oembetter = require('../index.js')();
    // Use the suggested endpoints, youtube sometimes has discovery issues
    // so we always do this in production
    oembetter.endpoints(oembetter.suggestedEndpoints);
    oembetter.fetch('https://youtu.be/eEe7KrgNBcQ?si=3UAre3eeCqMFJ2xX', function(err, response) {
      assert(!err);
      assert(response);
      assert(response.html);
      done();
    });
  });
  // NOTE: test is passing locally but failing in the pipeline
  it.skip('should return an oembed response for youtube with forced use of XML', function(done) {
    require('../oembed.js').setForceXml(true);
    oembetter.fetch('https://www.youtube.com/watch?v=q6WhjQ5rsl8', function(err, response) {
      require('../oembed.js').setForceXml(false);
      assert(!err);
      assert(response);
      assert(response.html);
      assert(response._xml);
      done();
    });
  });
  it('should respect a custom before filter', function(done) {
    oembetter.fetch('http://hootenanny.com/pages/50.html', function(err, response) {
      assert(!err);
      assert(response);
      assert(response.html);
      assert(response.html === '<iframe src="http://hootenanny.com/videos/50"></iframe>');
      return done();
    });
  });
  it('inDomain method should handle a subdomain properly', function(done) {
    oembetter.fetch('http://www.hootenanny.com/pages/50.html', function(err, response) {
      assert(!err);
      assert(response);
      assert(response.html);
      assert(response.html === '<iframe src="http://hootenanny.com/videos/50"></iframe>');
      return done();
    });
  });
  it('inDomain method should flunk a bad domain', function(done) {
    oembetter.fetch('http://flhootenanny.com/pages/50.html', function(err, response) {
      assert(err);
      return done();
    });
  });
  it('before filter can adjust URL', function(done) {
    oembetter.fetch('http://wiggypants.com/whatever', function(err, response) {
      assert(!err);
      assert(response);
      assert(response.html === 'so jiggy');
      return done();
    });
  });
  it('after filter can change response', function(done) {
    oembetter.fetch('http://jiggypants.com/whatever', function(err, response) {
      assert(!err);
      assert(response);
      assert(response.extra === 'extra');
      assert(response.html === 'so jiggy');
      return done();
    });
  });
  it('fallback filter can provide last ditch response', function(done) {
    oembetter.fetch('http://wonkypants83742938.com/purple', function(err, response) {
      assert(!err);
      assert(response);
      assert(response.html === 'so wonky');
      return done();
    });
  });
  // NOTE: test is passing locally but failing in the pipeline
  it.skip('fallback filter for a working oembed service has no effect', function(done) {
    oembetter.fetch('https://www.youtube.com/watch?v=q6WhjQ5rsl8', function(err, response) {
      assert(!err);
      assert(response);
      assert(response.html !== 'oopsie');
      return done();
    });
  });
  it('setting allowlist does not crash', function() {
    oembetter.allowlist([ 'jiggypants.com' ]);
  });
  it('allowlisted domains work', function(done) {
    oembetter.fetch('http://jiggypants.com/whatever', function(err, response) {
      assert(!err);
      assert(response);
      assert(response.html === 'so jiggy');
      return done();
    });
  });
  it('does not allow domains not on the allowlist', function(done) {
    oembetter.fetch('http://wiggypants.com/whatever', function(err, response) {
      assert(err);
      return done();
    });
  });
  it('suggested allowlist is available', function() {
    assert(Array.isArray(oembetter.suggestedAllowlist));
  });
  it('non-http URLs fail up front with the appropriate error', function(done) {
    oembetter.fetch('test://jiggypants.com/whatever', function(err, response) {
      assert(err);
      assert(err.message === 'oembetter: URL is neither http nor https: test://jiggypants.com/whatever');
      return done();
    });
  });
  it('We can set the suggested endpoints and allowlist', function() {
    oembetter.allowlist(oembetter.suggestedAllowlist);
    oembetter.endpoints(oembetter.suggestedEndpoints);
  });
  if (process.env.VIMEO_PRIVATE_URL) {
    it('Can embed vimeo private video with full metadata', function(done) {
      oembetter.fetch(process.env.VIMEO_PRIVATE_URL, {
        headers: {
          Referer: process.env.VIMEO_PRIVATE_REFERER
        }
      }, function(err, response) {
        assert(!err);
        assert(response);
        assert(response.html);
        assert(response.thumbnail_url);
        done();
      });
    });
  }
});

describe('oembetter allowlist after redirects and discovery', function() {
  const http = require('http');
  let server;
  let allowed;
  let forbidden;
  const evil = JSON.stringify({
    type: 'rich',
    html: '<img src="x" onerror="alert(1)">'
  });
  const good = JSON.stringify({
    type: 'rich',
    html: '<iframe src="https://localhost/embed"></iframe>'
  });

  before(function(done) {
    server = http.createServer(function(req, res) {
      const page = function(head) {
        res.writeHead(200, { 'content-type': 'text/html' });
        return res.end(`<html><head>${head}</head></html>`);
      };
      const json = function(body) {
        res.writeHead(200, { 'content-type': 'application/json' });
        return res.end(body);
      };
      const redirect = function(location) {
        res.writeHead(302, { location });
        return res.end();
      };
      const discovery = function(href) {
        return page(`<link rel="alternate" type="application/json+oembed" href="${href}">`);
      };
      switch (req.url) {
        case '/redirect-away':
          return redirect(`${forbidden}/discovery-local`);
        case '/redirect-within':
          return redirect(`${allowed}/discovery-good`);
        case '/discovery-local':
          return discovery('/oembed-evil');
        case '/discovery-away':
          return discovery(`${forbidden}/oembed-evil`);
        case '/discovery-redirect-away':
          return discovery(`${allowed}/oembed-redirect-away`);
        case '/oembed-redirect-away':
          return redirect(`${forbidden}/oembed-evil`);
        case '/canonical-away':
          return page(`<link rel="canonical" href="${forbidden}/discovery-local">`);
        case '/discovery-good':
          return discovery(`${allowed}/oembed-good`);
        case '/oembed-good':
          return json(good);
        case '/oembed-evil':
          return json(evil);
        default:
          res.writeHead(404);
          return res.end();
      }
    });
    server.listen(0, '127.0.0.1', function() {
      const port = server.address().port;
      // Same server, but only the "localhost" hostname is allowlisted
      allowed = `http://localhost:${port}`;
      forbidden = `http://127.0.0.1:${port}`;
      return done();
    });
  });

  after(function(done) {
    server.close(done);
  });

  function fetch(path) {
    const oembetter = require('../index.js')();
    oembetter.allowlist([ 'localhost' ]);
    return new Promise(function(resolve) {
      oembetter.fetch(`${allowed}${path}`, function(err, response) {
        return resolve({
          err,
          response
        });
      });
    });
  }

  it('embeds an allowlisted provider, including redirects within the allowlist', async function() {
    const result = await fetch('/redirect-within');
    assert(!result.err);
    assert.strictEqual(result.response.html, JSON.parse(good).html);
  });

  it('rejects a redirect to a domain not on the allowlist', async function() {
    const result = await fetch('/redirect-away');
    assert(result.err);
    assert.match(result.err.message, /not in an allowed domain/);
  });

  it('rejects a discovery link to a domain not on the allowlist', async function() {
    const result = await fetch('/discovery-away');
    assert(result.err);
    assert.match(result.err.message, /not in an allowed domain/);
  });

  it('rejects an oembed endpoint redirect to a domain not on the allowlist', async function() {
    const result = await fetch('/discovery-redirect-away');
    assert(result.err);
    assert.match(result.err.message, /not in an allowed domain/);
  });

  it('rejects a canonical URL on a domain not on the allowlist', async function() {
    const result = await fetch('/canonical-away');
    assert(result.err);
    assert.match(result.err.message, /not in an allowed domain/);
  });
});
