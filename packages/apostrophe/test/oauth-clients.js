const assert = require('assert').strict;
const http = require('node:http');
const t = require('../test-lib/test.js');
const {
  ACTION, connect, createOauthApos, getUrl
} = require('./utils/oauth.js');

// The OAuth server's S2: clients register with DCR (RFC 7591) or are known
// by a Client ID Metadata Document (CIMD), and either way a bad redirect URI
// is refused.

const REGISTER = `${ACTION}/register`;
const DOCUMENT_URL = 'https://client.example.com/oauth/client.json';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

function register(apos, body, headers = {}) {
  return fetch(getUrl(apos, REGISTER), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...headers
    },
    body: (typeof body === 'string') ? body : JSON.stringify(body)
  });
}

async function assertOauthError(response, status, error) {
  assert.equal(response.status, status);
  const body = await response.json();
  assert.equal(body.error, error, JSON.stringify(body));
  assert.equal(typeof body.error_description, 'string');
  return body;
}

describe('OAuth: clients', function () {
  this.timeout(t.timeout);

  let apos;

  before(async function () {
    apos = await createOauthApos(module);
  });

  after(async function () {
    await t.destroy(apos);
  });

  // Every test here registers from the same address
  beforeEach(async function () {
    await apos.cache.clear('@apostrophecms/oauth:registrations');
    await apos.cache.clear('@apostrophecms/oauth:documentFetches');
  });

  describe('dynamic client registration', function () {
    it('registers a public client, filling in the defaults', async function () {
      const response = await register(apos, {
        client_name: 'Test tool',
        redirect_uris: [ 'https://tool.example.com/callback' ],
        unknown_field: 'dropped'
      }, { origin: 'http://localhost:6274' });
      assert.equal(response.status, 201);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal(response.headers.get('access-control-allow-origin'), '*');
      const body = await response.json();
      const {
        client_id: clientId, client_id_issued_at: issuedAt, ...metadata
      } = body;
      assert.match(clientId, /^[\w-]{32}$/);
      assert.ok(Math.abs(issuedAt - (Date.now() / 1000)) < 60);
      assert.deepEqual(metadata, {
        client_name: 'Test tool',
        redirect_uris: [ 'https://tool.example.com/callback' ],
        token_endpoint_auth_method: 'none',
        grant_types: [ 'authorization_code' ],
        response_types: [ 'code' ],
        scope: 'content'
      });
      assert.equal(body.client_secret, undefined);

      const client = await apos.modules['@apostrophecms/oauth'].getClient(clientId);
      assert.equal(client.source, 'dcr');
      assert.deepEqual(client.metadata, metadata);
    });

    it('records a registration', async function () {
      const logInfo = apos.modules['@apostrophecms/oauth'].logInfo;
      const entries = [];
      apos.modules['@apostrophecms/oauth'].logInfo = (...args) => entries.push(args);
      let body;
      try {
        body = await (await register(apos, {
          client_name: 'Logged tool',
          redirect_uris: [ 'https://tool.example.com/callback' ]
        })).json();
      } finally {
        apos.modules['@apostrophecms/oauth'].logInfo = logInfo;
      }
      const entry = entries.find(args => args[1] === 'client-registered');
      assert.ok(entry, JSON.stringify(entries.map(args => args.slice(1))));
      assert.equal(typeof entry[0].t, 'function');
      assert.deepEqual(entry[2], {
        clientId: body.client_id,
        clientName: 'Logged tool',
        redirectUris: [ 'https://tool.example.com/callback' ]
      });
    });

    it('takes loopback and private-use scheme redirect URIs', async function () {
      const redirectUris = [
        'http://127.0.0.1/callback',
        'http://[::1]:8080/callback',
        'http://localhost:33418/',
        'cursor://anysphere.cursor-mcp/oauth/callback'
      ];
      const response = await register(apos, {
        redirect_uris: redirectUris,
        grant_types: [ 'authorization_code', 'refresh_token' ]
      });
      assert.equal(response.status, 201);
      const body = await response.json();
      assert.deepEqual(body.redirect_uris, redirectUris);
      assert.deepEqual(body.grant_types, [ 'authorization_code', 'refresh_token' ]);
    });

    it('drops grant types it does not offer', async function () {
      const response = await register(apos, {
        redirect_uris: [ 'https://tool.example.com/callback' ],
        grant_types: [
          'authorization_code',
          'client_credentials',
          'refresh_token',
          'urn:ietf:params:oauth:grant-type:jwt-bearer'
        ]
      });
      assert.equal(response.status, 201);
      const body = await response.json();
      assert.deepEqual(body.grant_types, [ 'authorization_code', 'refresh_token' ]);
    });

    it('refuses a bad redirect URI', async function () {
      for (const uri of [
        'http://tool.example.com/callback',
        'https://tool.example.com/callback#fragment',
        'https://user:pass@tool.example.com/callback',
        'javascript:alert(1)',
        'data:text/html,hi',
        'file:///etc/passwd',
        'mailto:someone@example.com',
        'tel:+15555550100',
        'intent://tool.example.com/#Intent;end',
        'view-source:https://tool.example.com/',
        '/relative/callback',
        'not a url'
      ]) {
        const response = await register(apos, { redirect_uris: [ uri ] });
        await assertOauthError(response, 400, 'invalid_redirect_uri');
      }
    });

    it('refuses missing or too many redirect URIs', async function () {
      for (const redirectUris of [
        undefined,
        [],
        'https://tool.example.com/callback',
        Array.from({ length: 11 }, (_, i) => `https://tool.example.com/${i}`)
      ]) {
        const response = await register(apos, { redirect_uris: redirectUris });
        await assertOauthError(response, 400, 'invalid_redirect_uri');
      }
    });

    it('refuses metadata it does not support', async function () {
      const redirectUris = [ 'https://tool.example.com/callback' ];
      for (const extra of [
        { token_endpoint_auth_method: 'client_secret_basic' },
        { client_secret: 'secret' },
        { grant_types: [ 'implicit' ] },
        { grant_types: [ 'refresh_token' ] },
        { grant_types: 'authorization_code' },
        { response_types: [ 'token' ] },
        { scope: 'content admin' },
        { client_name: 'x'.repeat(201) },
        { client_uri: 'http://tool.example.com' },
        { logo_uri: 'javascript:alert(1)' }
      ]) {
        const response = await register(apos, {
          redirect_uris: redirectUris,
          ...extra
        });
        await assertOauthError(response, 400, 'invalid_client_metadata');
      }
    });

    it('refuses a body that is not a JSON object', async function () {
      for (const body of [ '[]', '"text"', '{ not json' ]) {
        const response = await register(apos, body);
        await assertOauthError(response, 400, 'invalid_client_metadata');
      }
    });

    it('refuses a large body before the site\'s own parser reads it', async function () {
      const response = await register(apos, {
        redirect_uris: [ 'https://tool.example.com/callback' ],
        padding: 'x'.repeat(20 * 1024)
      });
      await assertOauthError(response, 413, 'invalid_client_metadata');
    });

    it('answers the CORS preflight (the express module does, for /api/v1)', async function () {
      const response = await fetch(getUrl(apos, REGISTER), {
        method: 'OPTIONS',
        headers: {
          origin: 'http://localhost:6274',
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type'
        }
      });
      assert.equal(response.status, 204);
      assert.equal(response.headers.get('access-control-allow-origin'), '*');
      assert.match(response.headers.get('access-control-allow-methods'), /POST/);
      assert.match(response.headers.get('access-control-allow-headers'), /content-type/i);
    });
  });

  describe('limiting registrations', function () {
    it('refuses an address that registers too often, failed attempts included', async function () {
      const { allowedRegistrations } = apos.modules['@apostrophecms/oauth'].options.registrationThrottle;
      assert.equal(allowedRegistrations, 20);
      assert.equal((await register(apos, '[]')).status, 400);
      for (let i = 1; i < allowedRegistrations; i++) {
        const response = await register(apos, {
          redirect_uris: [ 'https://tool.example.com/callback' ]
        });
        assert.equal(response.status, 201);
      }
      const response = await register(apos, {
        redirect_uris: [ 'https://tool.example.com/callback' ]
      });
      const body = await assertOauthError(response, 429, 'too_many_requests');
      assert.match(body.error_description, /Try again in \d+ minutes?\./);
    });

    it('counts registrations that arrive at once', async function () {
      const oauth = apos.modules['@apostrophecms/oauth'];
      const results = await Promise.allSettled(
        Array.from({ length: 25 }, () => oauth.checkRegistrationRate('203.0.113.7'))
      );
      assert.equal(results.filter(result => result.status === 'fulfilled').length, 20);
      // Another address has its own allowance
      await oauth.checkRegistrationRate('203.0.113.8');
    });

    it('counts an IPv6 address by its /64, and an IPv4 one written as IPv6 as IPv4', function () {
      const oauth = apos.modules['@apostrophecms/oauth'];
      assert.equal(oauth.getRegistrationAddress('203.0.113.7'), '203.0.113.7');
      assert.equal(oauth.getRegistrationAddress('::ffff:203.0.113.7'), '203.0.113.7');
      assert.equal(oauth.getRegistrationAddress('2001:db8:1:2:3:4:5:6'), '2001:db8:1:2::/64');
      assert.equal(oauth.getRegistrationAddress('2001:db8:1:2::ffff'), '2001:db8:1:2::/64');
      assert.equal(oauth.getRegistrationAddress('2001:db8:1:3::1'), '2001:db8:1:3::/64');
      assert.equal(oauth.getRegistrationAddress('::1'), '0:0:0:0::/64');
      for (const ip of [ undefined, '', 'not an address' ]) {
        assert.equal(oauth.getRegistrationAddress(ip), 'unknown');
      }
    });

    it('gives the addresses of one IPv6 /64 one allowance', async function () {
      const oauth = apos.modules['@apostrophecms/oauth'];
      for (let i = 1; i <= 20; i++) {
        await oauth.checkRegistrationRate(`2001:db8:5:6::${i.toString(16)}`);
      }
      await assert.rejects(
        oauth.checkRegistrationRate('2001:db8:5:6:ffff::1'),
        e => e.status === 429
      );
      await oauth.checkRegistrationRate('2001:db8:5:7::1');
    });

    it('takes false to turn the limit off, and refuses a bad option', async function () {
      const oauth = apos.modules['@apostrophecms/oauth'];
      const { registrationThrottle } = oauth.options;
      try {
        oauth.options.registrationThrottle = false;
        for (let i = 0; i < 25; i++) {
          await oauth.checkRegistrationRate('203.0.113.9');
        }
        const bads = [
          true,
          {},
          {
            allowedRegistrations: 0,
            perMinutes: 60
          },
          {
            allowedRegistrations: 5,
            perMinutes: 1.5
          }
        ];
        for (const bad of bads) {
          oauth.options.registrationThrottle = bad;
          assert.throws(() => oauth.validateOptions(), /registrationThrottle option/);
        }
      } finally {
        oauth.options.registrationThrottle = registrationThrottle;
        oauth.validateOptions();
      }
    });
  });

  describe('capping unapproved clients', function () {
    let cookie;

    before(async function () {
      await t.createUser(apos, 'editor', { username: 'capper' });
      const jar = await t.loginAs(apos, 'capper');
      cookie = jar.getCookieStringSync(apos.http.getBase());
    });

    function countUnapproved() {
      return apos.modules['@apostrophecms/oauth'].clients.countDocuments({
        source: 'dcr',
        approvedAt: null,
        expiresAt: { $gt: new Date() }
      });
    }

    function registerTool() {
      return register(apos, {
        redirect_uris: [ 'https://tool.example.com/callback' ]
      });
    }

    it('refuses new clients while too many wait, until one is approved', async function () {
      const oauth = apos.modules['@apostrophecms/oauth'];
      assert.equal(oauth.options.maxUnapprovedClients, 10000);
      const { maxUnapprovedClients } = oauth.options;
      const logWarn = oauth.logWarn;
      const warnings = [];
      oauth.logWarn = (...args) => warnings.push(args);
      oauth.capWarnedAt = null;
      try {
        oauth.options.maxUnapprovedClients = (await countUnapproved()) + 1;
        const waiting = await registerTool();
        assert.equal(waiting.status, 201);
        for (let i = 0; i < 2; i++) {
          await assertOauthError(await registerTool(), 503, 'temporarily_unavailable');
        }
        // Once a minute at most, while it stays reached
        const capWarnings = warnings.filter(args => args[1] === 'unapproved-clients-cap-reached');
        assert.equal(capWarnings.length, 1);
        const { maxUnapprovedClients: logged } = capWarnings[0][2];
        assert.equal(logged, oauth.options.maxUnapprovedClients);

        // An approved client no longer waits
        const client = await waiting.json();
        await connect(apos, {
          client,
          cookie
        });
        const record = await oauth.clients.findOne({ _id: client.client_id });
        assert.ok(record.approvedAt instanceof Date);
        assert.equal((await registerTool()).status, 201);

        // Nor does an expired one
        await assertOauthError(await registerTool(), 503, 'temporarily_unavailable');
        await oauth.clients.updateMany(
          {
            source: 'dcr',
            approvedAt: null
          },
          { $set: { expiresAt: new Date(Date.now() - 1000) } }
        );
        assert.equal((await registerTool()).status, 201);
      } finally {
        oauth.options.maxUnapprovedClients = maxUnapprovedClients;
        oauth.logWarn = logWarn;
      }
    });

    it('takes false to turn the cap off, and refuses a bad option', async function () {
      const oauth = apos.modules['@apostrophecms/oauth'];
      const { maxUnapprovedClients } = oauth.options;
      try {
        oauth.options.maxUnapprovedClients = false;
        oauth.validateOptions();
        assert.equal((await registerTool()).status, 201);
        for (const bad of [ true, 0, -1, 1.5, '100' ]) {
          oauth.options.maxUnapprovedClients = bad;
          assert.throws(() => oauth.validateOptions(), /maxUnapprovedClients option/);
        }
      } finally {
        oauth.options.maxUnapprovedClients = maxUnapprovedClients;
        oauth.validateOptions();
      }
    });
  });

  describe('keeping and removing clients', function () {
    let cookie;

    before(async function () {
      await t.createUser(apos, 'editor', { username: 'approver' });
      const jar = await t.loginAs(apos, 'approver');
      cookie = jar.getCookieStringSync(apos.http.getBase());
    });

    function getRecord(clientId) {
      return apos.modules['@apostrophecms/oauth'].clients.findOne({ _id: clientId });
    }

    async function registerTool() {
      return (await register(apos, {
        redirect_uris: [ 'https://tool.example.com/callback' ],
        grant_types: [ 'authorization_code', 'refresh_token' ]
      })).json();
    }

    it('keeps a client nobody approves for an hour', async function () {
      const client = await registerTool();
      const record = await getRecord(client.client_id);
      assert.equal(record.expiresAt - record.createdAt, HOUR);
    });

    it('keeps a client nobody approves for unapprovedClientLifetime', async function () {
      const oauth = apos.modules['@apostrophecms/oauth'];
      const { unapprovedClientLifetime } = oauth.options;
      try {
        oauth.options.unapprovedClientLifetime = 15 * 60;
        const client = await registerTool();
        const record = await getRecord(client.client_id);
        assert.equal(record.expiresAt - record.createdAt, 15 * 60 * 1000);
      } finally {
        oauth.options.unapprovedClientLifetime = unapprovedClientLifetime;
      }
    });

    it('keeps an approved client as long as its connection', async function () {
      const client = await registerTool();
      await connect(apos, {
        client,
        cookie
      });
      const record = await getRecord(client.client_id);
      const connection = await apos.modules['@apostrophecms/oauth'].connections.findOne({
        clientId: client.client_id
      });
      assert.equal(record.expiresAt.getTime(), connection.expiresAt.getTime());
      assert.ok(await apos.modules['@apostrophecms/oauth'].getClient(client.client_id));
    });

    it('never shortens a client\'s time for a later approval', async function () {
      const oauth = apos.modules['@apostrophecms/oauth'];
      const client = await registerTool();
      const later = new Date(Date.now() + (60 * DAY));
      await oauth.keepClient(client.client_id, later);
      await connect(apos, {
        client,
        cookie
      });
      const record = await getRecord(client.client_id);
      assert.equal(record.expiresAt.getTime(), later.getTime());
    });

    it('leaves a cached metadata document\'s expiry alone', async function () {
      const oauth = apos.modules['@apostrophecms/oauth'];
      const expiresAt = new Date(Date.now() + 60000);
      await oauth.clients.insertOne({
        _id: 'https://kept.example.com/client.json',
        source: 'cimd',
        metadata: {},
        expiresAt
      });
      await oauth.keepClient('https://kept.example.com/client.json', new Date(Date.now() + DAY));
      assert.equal(
        (await getRecord('https://kept.example.com/client.json')).expiresAt.getTime(),
        expiresAt.getTime()
      );
    });

    it('stops finding an expired client, and removes it', async function () {
      const oauth = apos.modules['@apostrophecms/oauth'];
      const client = await registerTool();
      await oauth.clients.updateOne(
        { _id: client.client_id },
        { $set: { expiresAt: new Date(Date.now() - 1000) } }
      );
      assert.equal(await oauth.getClient(client.client_id), null);
      // MongoDB's TTL monitor runs once a minute, out of reach here. The
      // Postgres and SQLite adapters emulate it, and can be asked to run now
      const reaper = apos.dbClient._ttlReaper;
      if (reaper) {
        await reaper.run();
        assert.equal(await getRecord(client.client_id), null);
      }
    });

    it('still finds a client registered before clients expired', async function () {
      const oauth = apos.modules['@apostrophecms/oauth'];
      await oauth.clients.insertOne({
        _id: 'legacy-client',
        source: 'dcr',
        metadata: { redirect_uris: [ 'https://tool.example.com/callback' ] },
        createdAt: new Date()
      });
      assert.equal((await oauth.getClient('legacy-client')).clientId, 'legacy-client');
    });
  });

  describe('matching redirect URIs', function () {
    const client = {
      metadata: {
        redirect_uris: [
          'https://tool.example.com/callback',
          'http://127.0.0.1/callback',
          'http://localhost:9999/cb?x=1'
        ]
      }
    };

    it('matches exactly', function () {
      assert.equal(apos.modules['@apostrophecms/oauth'].matchesRedirectUri(client, 'https://tool.example.com/callback'), true);
      for (const uri of [
        'https://tool.example.com/callback/',
        'https://tool.example.com/callback/more',
        'https://tool.example.com/callback?x=1',
        'https://tool.example.com:8443/callback',
        'https://TOOL.example.com/callback',
        'http://tool.example.com/callback',
        null
      ]) {
        assert.equal(apos.modules['@apostrophecms/oauth'].matchesRedirectUri(client, uri), false, uri);
      }
    });

    it('takes any port on a loopback URI, and nothing else', function () {
      assert.equal(apos.modules['@apostrophecms/oauth'].matchesRedirectUri(client, 'http://127.0.0.1:51234/callback'), true);
      assert.equal(apos.modules['@apostrophecms/oauth'].matchesRedirectUri(client, 'http://localhost:1234/cb?x=1'), true);
      for (const uri of [
        'http://127.0.0.1:51234/other',
        'http://localhost:51234/callback',
        'http://[::1]:51234/callback',
        'http://localhost:1234/cb?x=2'
      ]) {
        assert.equal(apos.modules['@apostrophecms/oauth'].matchesRedirectUri(client, uri), false, uri);
      }
    });
  });

  describe('looking up a client', function () {
    it('finds no client for an unknown or malformed id', async function () {
      for (const clientId of [ 'unknown', '', null, 42, { $ne: null }, 'x'.repeat(2001) ]) {
        assert.equal(await apos.modules['@apostrophecms/oauth'].getClient(clientId), null);
      }
    });
  });

  describe('client metadata documents', function () {
    let fetched;
    let answer;
    let fetchClientMetadataDocument;

    before(function () {
      fetchClientMetadataDocument = apos.modules['@apostrophecms/oauth'].fetchClientMetadataDocument;
      apos.modules['@apostrophecms/oauth'].fetchClientMetadataDocument = async (url) => {
        fetched.push(url);
        return answer(url);
      };
    });

    after(function () {
      apos.modules['@apostrophecms/oauth'].fetchClientMetadataDocument = fetchClientMetadataDocument;
    });

    beforeEach(async function () {
      fetched = [];
      await apos.modules['@apostrophecms/oauth'].clients.deleteMany({ source: 'cimd' });
    });

    function document(extra = {}) {
      return {
        client_id: DOCUMENT_URL,
        client_name: 'Document tool',
        redirect_uris: [ 'https://client.example.com/callback' ],
        ...extra
      };
    }

    it('fetches the document and caches it', async function () {
      answer = () => ({
        document: document(),
        maxAge: 600
      });
      const client = await apos.modules['@apostrophecms/oauth'].getClient(DOCUMENT_URL);
      assert.equal(client.source, 'cimd');
      assert.equal(client.clientId, DOCUMENT_URL);
      assert.equal(client.metadata.client_name, 'Document tool');
      assert.deepEqual(client.metadata.redirect_uris, [ 'https://client.example.com/callback' ]);
      await apos.modules['@apostrophecms/oauth'].getClient(DOCUMENT_URL);
      assert.deepEqual(fetched, [ DOCUMENT_URL ]);

      const cached = await apos.modules['@apostrophecms/oauth'].clients.findOne({ _id: DOCUMENT_URL });
      const seconds = (cached.expiresAt - cached.fetchedAt) / 1000;
      assert.ok(Math.abs(seconds - 600) < 5, String(seconds));
    });

    describe('limiting fetches', function () {
      const oauth = () => apos.modules['@apostrophecms/oauth'];

      beforeEach(async function () {
        await apos.cache.clear('@apostrophecms/oauth:documentFetches');
        answer = url => ({
          document: document({ client_id: url }),
          maxAge: 600
        });
      });

      it('refuses an address that makes the server fetch too many documents', async function () {
        const { allowedFetches } = oauth().options.documentFetchThrottle;
        assert.equal(allowedFetches, 20);
        const url = i => `https://client.example.com/oauth/${i}.json`;
        for (let i = 0; i < allowedFetches; i++) {
          await oauth().getClient(url(i), { ip: '203.0.113.20' });
        }
        await assert.rejects(
          oauth().getClient(url('one-more'), { ip: '203.0.113.20' }),
          e => (e.status === 429) && (e.oauth.error === 'too_many_requests') &&
            /Try again in \d+ minutes?\./.test(e.oauth.error_description)
        );
        // Nothing was fetched for the refused request
        assert.equal(fetched.length, allowedFetches);
        // A cached document costs nothing, so a tool already known still works
        assert.ok(await oauth().getClient(url(0), { ip: '203.0.113.20' }));
        // Another address has its own allowance, and so do registrations
        assert.ok(await oauth().getClient(url('other'), { ip: '203.0.113.21' }));
        await oauth().checkRegistrationRate('203.0.113.20');
      });

      it('counts a fetch that fails, and none for a URL it would never fetch', async function () {
        answer = () => {
          throw new Error('unreachable');
        };
        const { allowedFetches } = oauth().options.documentFetchThrottle;
        for (let i = 0; i < allowedFetches; i++) {
          await assert.rejects(
            oauth().getClient(DOCUMENT_URL, { ip: '203.0.113.22' }),
            e => e.status === 400
          );
          // Not a valid document URL: refused before any fetch
          await assert.rejects(
            oauth().getClient('https://client.example.com/', { ip: '203.0.113.22' }),
            e => e.status === 400
          );
        }
        await assert.rejects(
          oauth().getClient(DOCUMENT_URL, { ip: '203.0.113.22' }),
          e => e.status === 429
        );
      });

      it('limits no call without an address, takes false to turn the limit off, and refuses a bad option', async function () {
        const { documentFetchThrottle } = oauth().options;
        for (let i = 0; i < 25; i++) {
          await oauth().getClient(`https://client.example.com/internal/${i}.json`);
        }
        try {
          oauth().options.documentFetchThrottle = false;
          for (let i = 0; i < 25; i++) {
            await oauth().getClient(`https://client.example.com/off/${i}.json`, { ip: '203.0.113.23' });
          }
          for (const bad of [ true, {}, {
            allowedFetches: 0,
            perMinutes: 60
          }, {
            allowedFetches: 5,
            perMinutes: 1.5
          } ]) {
            oauth().options.documentFetchThrottle = bad;
            assert.throws(() => oauth().validateOptions(), /documentFetchThrottle option/);
          }
        } finally {
          oauth().options.documentFetchThrottle = documentFetchThrottle;
          oauth().validateOptions();
        }
      });
    });

    it('keeps the cache time within bounds', async function () {
      for (const [ maxAge, expected ] of [
        [ 0, 5 * 60 ],
        [ null, 60 * 60 ],
        [ 365 * 24 * 60 * 60, 24 * 60 * 60 ]
      ]) {
        await apos.modules['@apostrophecms/oauth'].clients.deleteMany({ source: 'cimd' });
        answer = () => ({
          document: document(),
          maxAge
        });
        await apos.modules['@apostrophecms/oauth'].getClient(DOCUMENT_URL);
        const cached = await apos.modules['@apostrophecms/oauth'].clients.findOne({ _id: DOCUMENT_URL });
        const seconds = (cached.expiresAt - cached.fetchedAt) / 1000;
        assert.ok(Math.abs(seconds - expected) < 5, `${maxAge}: ${seconds}`);
      }
    });

    it('takes the document claude.ai publishes', async function () {
      // As fetched from https://claude.ai/oauth/mcp-oauth-client-metadata,
      // with its own URL as client_id. It lists a grant type this server
      // doesn't offer, which is dropped
      answer = () => ({
        document: document({
          client_name: 'Claude',
          client_uri: 'https://claude.ai',
          redirect_uris: [ 'https://claude.ai/api/mcp/auth_callback' ],
          grant_types: [
            'authorization_code',
            'refresh_token',
            'urn:ietf:params:oauth:grant-type:jwt-bearer'
          ],
          response_types: [ 'code' ],
          token_endpoint_auth_method: 'none'
        })
      });
      const client = await apos.modules['@apostrophecms/oauth'].getClient(DOCUMENT_URL);
      assert.equal(client.metadata.client_name, 'Claude');
      assert.deepEqual(client.metadata.grant_types, [ 'authorization_code', 'refresh_token' ]);
    });

    it('takes the document ChatGPT publishes', async function () {
      // As fetched from https://chatgpt.com/oauth/client.json, with its own
      // URL as client_id. It prefers private_key_jwt but also supports
      // `none`, the only method this server advertises
      answer = () => ({
        document: document({
          client_uri: 'https://chatgpt.com/',
          redirect_uris: [ 'https://chatgpt.com/connector_platform_oauth_redirect' ],
          token_endpoint_auth_method: 'private_key_jwt',
          token_endpoint_auth_methods_supported: [ 'none', 'private_key_jwt' ],
          grant_types: [
            'authorization_code',
            'refresh_token',
            'urn:ietf:params:oauth:grant-type:jwt-bearer'
          ],
          response_types: [ 'code' ],
          client_name: 'ChatGPT',
          logo_uri: 'https://persistent.oaistatic.com/sonic/misc/openai-logo.png',
          token_endpoint_auth_signing_alg: 'RS256',
          jwks_uri: 'https://chatgpt.com/oauth/jwks.json'
        })
      });
      const client = await apos.modules['@apostrophecms/oauth'].getClient(DOCUMENT_URL);
      assert.equal(client.metadata.client_name, 'ChatGPT');
      assert.equal(client.metadata.token_endpoint_auth_method, 'none');
    });

    it('fetches the document again once the cache expires', async function () {
      answer = () => ({ document: document() });
      await apos.modules['@apostrophecms/oauth'].getClient(DOCUMENT_URL);
      await apos.modules['@apostrophecms/oauth'].clients.updateOne(
        { _id: DOCUMENT_URL },
        { $set: { expiresAt: new Date(Date.now() - 1000) } }
      );
      await apos.modules['@apostrophecms/oauth'].getClient(DOCUMENT_URL);
      assert.equal(fetched.length, 2);
    });

    it('refuses a document that names another client_id', async function () {
      answer = () => ({ document: document({ client_id: 'https://other.example.com/client.json' }) });
      await assert.rejects(apos.modules['@apostrophecms/oauth'].getClient(DOCUMENT_URL), (e) => {
        assert.equal(e.oauth.error, 'invalid_client');
        assert.match(e.message, /different client_id/);
        return true;
      });
      assert.equal(await apos.modules['@apostrophecms/oauth'].clients.countDocuments({ _id: DOCUMENT_URL }), 0);
    });

    it('refuses a document with a secret or a bad redirect URI', async function () {
      for (const extra of [
        { token_endpoint_auth_method: 'client_secret_post' },
        {
          token_endpoint_auth_method: 'private_key_jwt',
          token_endpoint_auth_methods_supported: [ 'private_key_jwt' ]
        },
        { client_secret: 'secret' },
        { redirect_uris: [ 'http://client.example.com/callback' ] }
      ]) {
        answer = () => ({ document: document(extra) });
        await assert.rejects(apos.modules['@apostrophecms/oauth'].getClient(DOCUMENT_URL), (e) => {
          assert.equal(e.oauth.error, 'invalid_client');
          assert.match(e.message, /is not valid/);
          return true;
        }, JSON.stringify(extra));
      }
    });

    it('refuses a document it could not fetch', async function () {
      answer = () => {
        throw Object.assign(new Error('the response status was 404'), { aboutDocument: true });
      };
      await assert.rejects(apos.modules['@apostrophecms/oauth'].getClient(DOCUMENT_URL), (e) => {
        assert.equal(e.oauth.error, 'invalid_client');
        assert.match(e.message, /could not be fetched .* status was 404/);
        return true;
      });
    });

    it('says nothing about the address when it could not fetch, but keeps the cause', async function () {
      answer = () => {
        throw new Error('intranet.example resolves to 10.1.2.3, which is not a public address');
      };
      await assert.rejects(apos.modules['@apostrophecms/oauth'].getClient(DOCUMENT_URL), (e) => {
        assert.equal(e.oauth.error, 'invalid_client');
        assert.match(e.oauth.error_description, /could not be fetched .*: its address could not be reached$/);
        assert.doesNotMatch(e.oauth.error_description, /10\.1\.2\.3|resolves/);
        assert.match(e.cause.message, /resolves to 10\.1\.2\.3/);
        return true;
      });
    });

    it('refuses a client id URL that breaks the rules, without fetching', async function () {
      answer = () => ({ document: document() });
      for (const clientId of [
        'https://client.example.com',
        'https://client.example.com/',
        'https://client.example.com/a/../client.json',
        'https://client.example.com/./client.json',
        'https://Client.example.com/client.json',
        'https://client.example.com:443/client.json',
        'https://user:pass@client.example.com/client.json',
        'https://client.example.com/client.json#x'
      ]) {
        await assert.rejects(apos.modules['@apostrophecms/oauth'].getClient(clientId), (e) => {
          assert.equal(e.oauth.error, 'invalid_client');
          return true;
        }, clientId);
      }
      assert.deepEqual(fetched, []);
    });

    it('treats a client id URL as unknown when documents are turned off', async function () {
      answer = () => ({ document: document() });
      apos.modules['@apostrophecms/oauth'].options.clientMetadataDocuments = false;
      try {
        assert.equal(await apos.modules['@apostrophecms/oauth'].getClient(DOCUMENT_URL), null);
        const metadata = apos.modules['@apostrophecms/oauth'].getAuthorizationServerMetadata();
        assert.equal(metadata.client_id_metadata_document_supported, false);
      } finally {
        apos.modules['@apostrophecms/oauth'].options.clientMetadataDocuments = true;
      }
      assert.deepEqual(fetched, []);
    });
  });

  describe('fetching a client metadata document', function () {
    it('knows which addresses are public', function () {
      for (const address of [ '8.8.8.8', '1.1.1.1', '2606:4700:4700::1111' ]) {
        assert.equal(apos.modules['@apostrophecms/oauth'].isPublicAddress(address), true, address);
      }
      for (const address of [
        '127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254',
        '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255',
        '::', '::1', 'fc00::1', 'fd12:3456::1', 'fe80::1', 'ff02::1',
        '::ffff:127.0.0.1', '::ffff:10.0.0.1', '64:ff9b::a00:1', 'not an address'
      ]) {
        assert.equal(apos.modules['@apostrophecms/oauth'].isPublicAddress(address), false, address);
      }
    });

    it('refuses a private address in the URL', async function () {
      for (const url of [
        'https://127.0.0.1/client.json',
        'https://[::1]/client.json',
        'https://169.254.169.254/client.json',
        'https://[::ffff:127.0.0.1]/client.json'
      ]) {
        await assert.rejects(apos.modules['@apostrophecms/oauth'].fetchClientMetadataDocument(url), /not a public address/, url);
      }
    });

    it('refuses a name that resolves to a private address', async function () {
      await assert.rejects(
        apos.modules['@apostrophecms/oauth'].fetchClientMetadataDocument('https://localhost/client.json'),
        (e) => {
          assert.match(e.message, /localhost resolves to .*, which is not a public address/);
          // About this server's network, so not for the page
          assert.notEqual(e.aboutDocument, true);
          return true;
        }
      );
    });

    describe('against a local server', function () {
      let server;
      let base;
      let handler;
      let isPublicAddress;

      // The local server is on a loopback address, which the fetch refuses,
      // so loopback counts as public here. It serves http: the fetch itself
      // doesn't check the scheme, validateClientMetadataDocumentUrl does
      before(async function () {
        isPublicAddress = apos.modules['@apostrophecms/oauth'].isPublicAddress;
        apos.modules['@apostrophecms/oauth'].isPublicAddress = (address) => [ '127.0.0.1', '::1' ].includes(address) ||
          isPublicAddress(address);
        server = http.createServer((req, res) => handler(req, res));
        await new Promise(resolve => server.listen(0, resolve));
        base = `http://localhost:${server.address().port}`;
      });

      after(async function () {
        apos.modules['@apostrophecms/oauth'].isPublicAddress = isPublicAddress;
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
      });

      function fetchLocal(path, options = {}) {
        return apos.modules['@apostrophecms/oauth'].fetchClientMetadataDocument(`${base}${path}`, options);
      }

      function json(res, value, headers = {}) {
        res.writeHead(200, {
          'content-type': 'application/json',
          ...headers
        });
        res.end(JSON.stringify(value));
      }

      it('reads the document and its max-age', async function () {
        handler = (req, res) => json(res, { client_id: 'x' }, { 'cache-control': 'public, max-age=120' });
        assert.deepEqual(await fetchLocal('/client.json'), {
          document: { client_id: 'x' },
          maxAge: 120
        });
      });

      it('follows no redirect', async function () {
        handler = (req, res) => {
          res.writeHead(302, { location: 'http://169.254.169.254/' });
          res.end();
        };
        await assert.rejects(fetchLocal('/client.json'), (e) => {
          assert.match(e.message, /status was 302/);
          // About the document, so the page may show it
          assert.equal(e.aboutDocument, true);
          return true;
        });
      });

      it('refuses a response that is not JSON', async function () {
        handler = (req, res) => {
          res.writeHead(200, { 'content-type': 'text/html' });
          res.end('<html></html>');
        };
        await assert.rejects(fetchLocal('/client.json'), /not JSON/);
        handler = (req, res) => {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end('[ 1, 2 ]');
        };
        await assert.rejects(fetchLocal('/client.json'), /not a JSON object/);
      });

      it('refuses a document over the size cap, declared or not', async function () {
        const big = { padding: 'x'.repeat(6 * 1024) };
        handler = (req, res) => json(res, big);
        await assert.rejects(fetchLocal('/client.json'), /larger than 5120 bytes/);
        handler = (req, res) => {
          // Chunked, with no content-length
          res.writeHead(200, { 'content-type': 'application/json' });
          res.write('{"padding":"');
          res.write('x'.repeat(6 * 1024));
          res.end('"}');
        };
        await assert.rejects(fetchLocal('/client.json'), /larger than 5120 bytes/);
      });

      it('gives up on a slow server', async function () {
        handler = () => {};
        await assert.rejects(fetchLocal('/client.json', { timeout: 200 }), /no response within 0.2 seconds/);
      });
    });
  });
});
