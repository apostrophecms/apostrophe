// Shared by the test/mcp-*.js files: a site with the MCP server on, and a
// user "editor" who connected a tool through OAuth, as a person would.

const t = require('../../test-lib/test.js');
const { connect } = require('./oauth.js');
const {
  Client, StreamableHTTPClientTransport
} = require('@modelcontextprotocol/client');

const PATH = '/api/v1/@apostrophecms/mcp';
const USERNAME = 'editor';
// localhost, so that a browser Origin on localhost is allowed by default
const BASE_URL = 'http://localhost:3000';
const REDIRECT_URI = 'https://tool.example.com/callback';

// The access token of each site's connected tool
const tokens = new WeakMap();

// Both protocol versions a client may speak: the SDK client negotiates
// 2026-07-28 with `auto`, and stays on the 2025 handshake with `legacy`
const MODES = [ 'auto', 'legacy' ];

// `root` is the test file's `module`. `modules` are merged in beside the
// enabled MCP module. `role` is the connected user's
async function createMcpApos(root, {
  options = {}, modules = {}, role = 'admin'
} = {}) {
  const apos = await t.create({
    root,
    // Required while the OAuth server is on, which the MCP route turns on
    baseUrl: BASE_URL,
    modules: {
      ...modules,
      '@apostrophecms/mcp': {
        ...modules['@apostrophecms/mcp'],
        enabled: true,
        options
      }
    }
  });
  // A guest may not approve a tool: approved as a contributor, then made a
  // guest, whose token the route refuses
  await t.createUser(apos, (role === 'guest') ? 'contributor' : role, {
    username: USERNAME,
    title: 'Ed Itor'
  });
  tokens.set(apos, (await connectTool(apos)).access_token);
  if (role === 'guest') {
    const req = apos.task.getReq();
    const user = await apos.user.find(req, { username: USERNAME }).toObject();
    user.role = 'guest';
    await apos.user.update(req, user);
  }
  return apos;
}

// Connects a new tool as `username` through OAuth: registration, the
// approval page and the code exchange. Returns the token response
async function connectTool(apos, username = USERNAME) {
  const client = await apos.modules['@apostrophecms/oauth'].registerClient({
    client_name: 'Test tool',
    redirect_uris: [ REDIRECT_URI ]
  });
  const jar = await t.loginAs(apos, username);
  return connect(apos, {
    client,
    cookie: jar.getCookieStringSync(apos.http.getBase()),
    resource: `${BASE_URL}${PATH}`
  });
}

// The access token of the tool `createMcpApos` connected as "editor"
function getToken(apos) {
  return tokens.get(apos);
}

function getUrl(apos, path = PATH) {
  const { port } = apos.modules['@apostrophecms/express'].server.address();
  return `http://localhost:${port}${path}`;
}

// Runs `fn(client)` with an SDK client connected as "editor", or with
// `token`
async function withClient(apos, mode, fn, { token = getToken(apos) } = {}) {
  const client = new Client(
    {
      name: 'apos-test',
      version: '1.0.0'
    },
    { versionNegotiation: { mode } }
  );
  await client.connect(new StreamableHTTPClientTransport(new URL(getUrl(apos)), {
    requestInit: {
      headers: { authorization: `Bearer ${token}` }
    }
  }));
  try {
    return await fn(client);
  } finally {
    await client.close();
  }
}

function initializeMessage() {
  return {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: {
        name: 'apos-test',
        version: '1.0.0'
      }
    }
  };
}

// A raw POST of an initialize request, with "editor"'s token unless
// `headers` says otherwise (`authorization: null` sends none), to the route
// unless `path` says otherwise
function post(apos, headers = {}, body = initializeMessage(), path = PATH) {
  const all = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
    authorization: `Bearer ${getToken(apos)}`,
    ...headers
  };
  return fetch(getUrl(apos, path), {
    method: 'POST',
    headers: Object.fromEntries(
      Object.entries(all).filter(([ , value ]) => value !== null)
    ),
    body: JSON.stringify(body)
  });
}

// A 2025-era answer may come as a one-event SSE stream
async function readJsonOrSse(response) {
  const text = await response.text();
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    return JSON.parse(text);
  }
  const data = text.split('\n').find(line => line.startsWith('data:'));
  return JSON.parse(data.slice('data:'.length));
}

// The tool names the list-tools task prints for `door`, in its order
async function listToolsTask(apos, door = 'mcp') {
  /* eslint-disable no-console */
  const lines = [];
  const log = console.log;
  console.log = (...args) => lines.push(args.join(' '));
  try {
    await apos.task.invoke('@apostrophecms/harness:list-tools', { door });
  } finally {
    console.log = log;
  }
  /* eslint-enable no-console */
  return lines.join('\n').split('\n')
    .filter(line => line.startsWith('## '))
    .map(line => line.slice(3).split(' ')[0]);
}

module.exports = {
  BASE_URL,
  PATH,
  USERNAME,
  MODES,
  connectTool,
  createMcpApos,
  getToken,
  getUrl,
  withClient,
  initializeMessage,
  listToolsTask,
  post,
  readJsonOrSse
};
