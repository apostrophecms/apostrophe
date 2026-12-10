const assert = require('assert').strict;
const t = require('../test-lib/test.js');
const {
  PATH, BASE_URL, createMcpApos, post, withClient
} = require('./utils/mcp.js');

// The `apiKeys` option: keys a script or other server-to-server tool sends
// instead of an OAuth token. A key loads no user: it acts as a user of its
// own, with the key's username and role.

const ADMIN_KEY = 'admin-key-'.padEnd(40, 'a');
const EDITOR_KEY = 'editor-key-'.padEnd(40, 'e');
const CONTRIBUTOR_KEY = 'contributor-key-'.padEnd(40, 'c');

describe('MCP: API keys', function () {
  this.timeout(t.timeout);

  let apos;
  // The `req.user` of each request that reached the SDK's server factory
  let users;

  before(async function () {
    apos = await createMcpApos(module, {
      options: {
        apiKeys: {
          [ADMIN_KEY]: { username: 'importer' },
          [EDITOR_KEY]: {
            username: 'copy-desk',
            role: 'editor'
          },
          [CONTRIBUTOR_KEY]: {
            username: 'drafts-bot',
            role: 'contributor'
          }
        }
      },
      modules: {
        'mcp-article': {
          extend: '@apostrophecms/piece-type',
          fields: {
            add: {
              body: { type: 'string' }
            }
          }
        }
      }
    });
    await t.createUser(apos, 'editor', {
      username: 'bob',
      title: 'Bob'
    });
    const createServer = apos.modules['@apostrophecms/mcp'].createServer;
    apos.modules['@apostrophecms/mcp'].createServer = (req) => {
      users.push(req.user);
      return createServer(req);
    };
  });

  beforeEach(function () {
    users = [];
  });

  after(async function () {
    await t.destroy(apos);
  });

  it('acts as a user of its own, admin by default, and loads no user', async function () {
    const response = await post(apos, { authorization: `Bearer ${ADMIN_KEY}` });
    assert.equal(response.status, 200);
    assert.deepEqual(users, [ {
      _id: 'apos-mcp-api-key:importer',
      username: 'importer',
      title: 'importer',
      role: 'admin'
    } ]);
    assert(!await apos.user.find(apos.task.getReq(), { username: 'importer' }).toObject());
  });

  it('acts with the key\'s role', async function () {
    for (const [ key, role ] of [
      [ EDITOR_KEY, 'editor' ],
      [ CONTRIBUTOR_KEY, 'contributor' ]
    ]) {
      users = [];
      const response = await post(apos, { authorization: `Bearer ${key}` });
      assert.equal(response.status, 200);
      assert.equal(users[0].role, role);
    }
  });

  it('refuses a key it does not know with the OAuth server\'s 401', async function () {
    const response = await post(apos, { authorization: `Bearer ${'unknown-key-'.padEnd(40, 'u')}` });
    assert.equal(response.status, 401);
    const header = response.headers.get('www-authenticate');
    assert.match(header, /error="invalid_token"/);
    assert.match(header, new RegExp(`resource_metadata="${BASE_URL}/\\.well-known/oauth-protected-resource${PATH}"`));
    assert.deepEqual(users, []);
  });

  it('writes as the key, under its own name', async function () {
    const article = await insertArticle();
    await read(EDITOR_KEY, article._id);
    const { requestId, written } = await update(EDITOR_KEY, article._id, 'By key');
    assert.equal(written.length, 1);

    const draft = await findDraft(article._id);
    assert.equal(draft.body, 'By key');
    assert.equal(draft.updatedBy._id, 'apos-mcp-api-key:copy-desk');
    assert.equal(draft.updatedBy.username, 'copy-desk');

    const [ entry ] = await apos.aposHarness.changes.find({ requestId }).toArray();
    assert.equal(entry.door, 'mcp');
    assert.equal(entry.userId, 'apos-mcp-api-key:copy-desk');
    assert.equal(entry.userTitle, 'copy-desk');
    assert.deepEqual(entry.client, {
      id: 'api-key:copy-desk',
      name: 'copy-desk',
      clientHost: null,
      redirectTo: null
    });
  });

  it('keeps what each key has seen apart, for the stale-write guard', async function () {
    const article = await insertArticle();
    await read(EDITOR_KEY, article._id);
    const rows = await apos.modules['@apostrophecms/mcp'].seen
      .find({ docId: article._id })
      .toArray();
    assert.deepEqual(rows.map(row => row.connection), [ 'api-key:copy-desk' ]);
    await editAsBob(article._id);

    const refused = await update(EDITOR_KEY, article._id, 'Over MCP');
    assert.equal(refused.refused[0].reason, 'changed');
    assert.equal((await findDraft(article._id)).body, 'Bob\'s');

    // The other key never read it, so there is nothing to check against
    const written = await update(ADMIN_KEY, article._id, 'Over MCP');
    assert.equal(written.written.length, 1);
  });

  it('accepts no apiKeys option', function () {
    withApiKeys(undefined, () => {
      assert.equal(apos.modules['@apostrophecms/mcp'].getApiKeys().size, 0);
    });
  });

  it('refuses invalid keys at startup, never naming the key', function () {
    const key = 'valid-key-'.padEnd(40, 'v');
    const short = 'short-key';
    const cases = [
      [ [], /must be an object/ ],
      [ { [short]: { username: 'importer' } }, /shorter than 32 characters, for "importer"/ ],
      // An unset environment variable, as a property name
      [ { [process.env.APOS_MCP_UNSET_KEY]: { username: 'importer' } }, /check that it is set/ ],
      [ { [key]: {} }, /needs a username/ ],
      [ { [key]: { username: '' } }, /needs a username/ ],
      [ { [key]: null }, /needs a username/ ],
      [ {
        [key]: {
          username: 'importer',
          role: 'guest'
        }
      }, /role "guest"/ ],
      [ {
        [key]: { username: 'importer' },
        [ADMIN_KEY]: { username: 'importer' }
      }, /two keys for "importer"/ ]
    ];
    for (const [ apiKeys, pattern ] of cases) {
      withApiKeys(apiKeys, () => {
        assert.throws(() => apos.modules['@apostrophecms/mcp'].getApiKeys(), (error) => {
          assert.match(error.message, pattern);
          assert(!error.message.includes(key));
          assert(!error.message.includes(short));
          return true;
        });
      });
    }
  });

  function withApiKeys(apiKeys, fn) {
    const { options } = apos.modules['@apostrophecms/mcp'];
    const saved = options.apiKeys;
    options.apiKeys = apiKeys;
    try {
      return fn();
    } finally {
      options.apiKeys = saved;
    }
  }

  async function insertArticle() {
    return apos.modules['mcp-article'].insert(apos.task.getReq({ mode: 'draft' }), {
      title: 'An article',
      body: 'Original'
    });
  }

  async function editAsBob(_id) {
    const bob = await apos.user.find(apos.task.getReq(), { username: 'bob' }).toObject();
    const req = apos.task.getReq({
      user: bob,
      mode: 'draft'
    });
    const draft = await apos.modules['mcp-article'].findOneForEditing(req, { _id });
    draft.body = 'Bob\'s';
    await apos.modules['mcp-article'].update(req, draft);
  }

  function findDraft(_id) {
    return apos.doc.db.findOne({ _id });
  }

  async function call(token, name, args) {
    const result = await withClient(apos, 'auto', mcp => mcp.callTool({
      name,
      arguments: args
    }), { token });
    assert.equal(result.isError, undefined, result.content?.[0]?.text);
    return result.structuredContent;
  }

  function read(token, _id) {
    return call(token, 'get_document', { _id });
  }

  function update(token, _id, body) {
    return call(token, 'update_document', {
      targets: [ {
        _id,
        values: { body }
      } ]
    });
  }
});
