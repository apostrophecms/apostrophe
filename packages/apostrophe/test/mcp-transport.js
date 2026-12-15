const assert = require('assert').strict;
const t = require('../test-lib/test.js');
const {
  PATH, createMcpApos, getToken, getUrl, initializeMessage, withClient, post,
  readJsonOrSse
} = require('./utils/mcp.js');
const { MODEL_TEXTS } = require('../modules/@apostrophecms/mcp/lib/http.js');

// The MCP server is off by default and adds no route. Enabled, it serves
// the current spec and 2025-era clients from one route, through
// Apostrophe's own middleware: the JSON body parser, the CSRF check (MCP
// clients send no cookies) and the CORS headers on /api/v1.

describe('MCP: module and transport', function () {
  this.timeout(t.timeout);

  describe('disabled', function () {
    let apos;

    before(async function () {
      apos = await t.create({ root: module });
    });

    after(async function () {
      await t.destroy(apos);
    });

    // A 404 shows there is no route: on an enabled site the same GET
    // reaches the SDK, which answers 405 (see "hands a GET to the SDK").
    // A GET, not a POST: with the module disabled, a cookie-less POST meets
    // the CSRF check first and gets 403 whether or not the route exists
    it('has no route', async function () {
      const response = await fetch(getUrl(apos));
      assert.equal(response.status, 404);
      assert.equal(apos.modules['@apostrophecms/mcp'], undefined);
      // Nor does it turn the OAuth server on
      assert.equal(apos.modules['@apostrophecms/oauth'].isEnabled(), false);
    });
  });

  describe('enabled', function () {
    let apos;

    before(async function () {
      apos = await createMcpApos(module, {
        modules: {
          // Guidance for MCP alone, and for the assistant alone
          'mcp-recipe': {
            extend: '@apostrophecms/piece-type',
            options: {
              aiWhen: 'A recipe.',
              aiHowMcp: 'Read the dishes before the prices.'
            }
          },
          'assistant-recipe': {
            extend: '@apostrophecms/piece-type',
            options: {
              aiWhen: 'A recipe for the assistant.',
              aiHowAssistant: 'Open the editor first.'
            }
          }
        }
      });
    });

    after(async function () {
      await t.destroy(apos);
    });

    it('connects a 2026-07-28 client and sends the site guidance', async function () {
      await withClient(apos, 'auto', (client) => {
        assert.equal(client.getNegotiatedProtocolVersion(), '2026-07-28');
        assert.equal(client.getServerVersion().name, 'ApostropheCMS (localhost:3000)');
        assert.equal(client.getServerVersion().title, 'ApostropheCMS (localhost:3000)');
        assert.equal(client.getInstructions(), expectedInstructions(apos));
      });
    });

    it('names itself for the host the request was sent to when there is no baseUrl', function () {
      const mcp = apos.modules['@apostrophecms/mcp'];
      const baseUrl = apos.baseUrl;
      try {
        apos.baseUrl = undefined;
        assert.equal(mcp.getServerName({ get: () => 'localhost:3001' }), 'ApostropheCMS (localhost:3001)');
        assert.equal(mcp.getServerName(), 'ApostropheCMS');
        assert.equal(mcp.getSiteSection(), undefined);
      } finally {
        apos.baseUrl = baseUrl;
      }
    });

    it('connects a 2025-era client and sends the site guidance', async function () {
      await withClient(apos, 'legacy', (client) => {
        assert.match(client.getNegotiatedProtocolVersion(), /^2025-/);
        assert.equal(client.getInstructions(), expectedInstructions(apos));
      });
    });

    it('ends the instructions with its own section, for a tool that can also browse the site', async function () {
      await withClient(apos, 'auto', (client) => {
        const section = client.getInstructions().split('\n\n').at(-1);
        assert.match(section, /^In a browser on this site, only look and preview\./);
        assert.match(section, /never through the browser, the site's API or its AI assistant/);
        assert.match(section, /close editors you opened without saving and exit edit mode/);
        assert.match(section, /ask the user; never take control\.$/);
      });
    });

    it('marks the types with guidance for the mcp door', async function () {
      await withClient(apos, 'auto', (client) => {
        const instructions = client.getInstructions();
        assert.match(instructions, /^mcp-recipe: A recipe\. \(aiHow\)$/m);
        assert.match(instructions, /^assistant-recipe: A recipe for the assistant\.$/m);
      });
    });

    it('answers a POST with no CSRF cookie', async function () {
      const response = await post(apos);
      assert.equal(response.status, 200);
      const body = await readJsonOrSse(response);
      assert.equal(body.id, 1);
      assert(body.result.protocolVersion);
    });

    it('answers a POST with a query string or a trailing slash', async function () {
      for (const path of [ `${PATH}?client=test`, `${PATH}/`, `${PATH}/?client=test` ]) {
        const response = await post(apos, {}, initializeMessage(), path);
        assert.equal(response.status, 200, path);
      }
    });

    // With no token: the express module's login-token check would refuse
    // the route's token first, with a 401
    it('keeps the CSRF check below the route\'s path', async function () {
      const response = await post(apos, { authorization: null }, initializeMessage(), `${PATH}/other`);
      assert.equal(response.status, 403);
      assert.equal((await response.json()).message, 'CSRF exception');
    });

    it('hands a GET to the SDK', async function () {
      const response = await fetch(getUrl(apos), {
        headers: { authorization: `Bearer ${getToken(apos)}` }
      });
      assert.equal(response.status, 405);
    });

    it('refuses a browser Origin it does not allow, and logs why', async function () {
      const warnings = await captureWarnings(async () => {
        const response = await post(apos, { origin: 'https://evil.example' });
        assert.equal(response.status, 403);
      });
      assert.equal(warnings.length, 1);
      assert.equal(warnings[0].type, 'mcp-origin-refused');
      assert.equal(warnings[0].data.origin, 'https://evil.example');
    });

    it('logs a refused token, but not a request with none', async function () {
      const warnings = await captureWarnings(async () => {
        assert.equal((await post(apos, { authorization: 'Bearer not-a-real-token' })).status, 401);
        assert.equal((await post(apos, { authorization: null })).status, 401);
      });
      assert.equal(warnings.length, 1);
      assert.equal(warnings[0].type, 'mcp-token-refused');
    });

    // The MCP module's warnings while `fn` runs
    async function captureWarnings(fn) {
      const mcp = apos.modules['@apostrophecms/mcp'];
      const logWarn = mcp.logWarn;
      const warnings = [];
      mcp.logWarn = (req, type, message, data) => warnings.push({
        type,
        message,
        data
      });
      try {
        await fn();
      } finally {
        mcp.logWarn = logWarn;
      }
      return warnings;
    }

    it('accepts an allowed browser Origin', async function () {
      const response = await post(apos, { origin: 'http://localhost:3000' });
      assert.equal(response.status, 200);
    });
  });

  describe('options', function () {
    it('refuses options of the wrong shape at startup', async function () {
      const cases = [
        [ {}, { publishMcp: 'yes' }, /harness" module's publishMcp option must be a boolean/ ],
        [ { allowedOrigins: 'example.com' }, {}, /allowedOrigins option must be an array/ ],
        [ { allowedOrigins: [ '' ] }, {}, /allowedOrigins option must be an array/ ]
      ];
      for (const [ options, harnessOptions, pattern ] of cases) {
        // Captured by a module that inits before the harness and this one,
        // either of which throws in its own init
        let apos;
        await assert.rejects(async () => {
          apos = await t.create({
            root: module,
            exit: 'throw',
            modules: {
              '@apostrophecms/i18n': {
                init(self) {
                  apos = self.apos;
                }
              },
              '@apostrophecms/harness': {
                options: harnessOptions
              },
              '@apostrophecms/mcp': {
                enabled: true,
                options
              }
            }
          });
        }, pattern);
        await t.destroy(apos);
      }
    });
  });
});

// As the connected user's request builds them, through the mcp door, with
// the server's own section
function expectedInstructions(apos) {
  return apos.aposHarness.getInstructions(apos.aposHarness.withDoor(apos.task.getReq(), {
    door: 'mcp',
    lockId: 'instructions',
    requestId: 'instructions'
  }), [
    'These tools work on the ApostropheCMS site at localhost:3000. When the user has ' +
      'several ApostropheCMS sites connected, use them only for this one.',
    ...MODEL_TEXTS
  ]);
}
