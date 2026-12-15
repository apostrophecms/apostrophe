// Who an MCP request acts as. The bearer token is the only identity the
// route takes: the session cookie and API keys Apostrophe's own middleware
// may have read are dropped, so the CSRF exemption lends a cross-site request
// nothing.
//
// The route's tokens are not Apostrophe login tokens, so the express
// module's bearer token check skips this route (`req.aposMcpBearerToken`)
// and the route checks the token here.
//
// The token is read from the `Authorization` header only, never from
// `req.token`: express-bearer-token also takes it from the query string and
// the body, and from a cookie when a site configures one. The MCP spec
// forbids tokens in the query string, and a cookie is a credential the
// browser sends by itself, which the CSRF exemption must not lend anything
// to.
//
// The token is an access token of `@apostrophecms/oauth`, issued for this
// route, or one of the keys of the `apiKeys` option. A request with no
// token, or any other token, gets the OAuth server's 401, which points the
// tool at the route's metadata and from there at the server.
//
// An API key loads no user: it acts as a user of its own, with the key's
// `username` and `role` (see `getApiKeyUser`), as a command line task acts as
// "System Task".
//
// A valid token is not enough: its user must be able to view drafts (see
// `canConnect`), or the request is refused with a 403.

const crypto = require('node:crypto');

const API_KEY_MIN_LENGTH = 32;
// The roles that may view drafts (see `canConnect`): a guest's key would be
// refused on every request
const API_KEY_ROLES = [ 'admin', 'editor', 'contributor' ];

module.exports = (self) => {
  return {
    // Validates the `apiKeys` option once at startup. Returns a Map of
    // `{ username, role }` by the key's hash (see `hashApiKey`). Errors name
    // a key by its username, never by the key itself
    getApiKeys() {
      const { apiKeys } = self.options;
      const keys = new Map();
      if (apiKeys == null) {
        return keys;
      }
      const prefix = 'The "@apostrophecms/mcp" module\'s apiKeys option';
      if ((typeof apiKeys !== 'object') || Array.isArray(apiKeys)) {
        throw new Error(`${prefix} must be an object whose properties are the keys.`);
      }
      const usernames = new Set();
      for (const [ key, settings ] of Object.entries(apiKeys)) {
        const username = settings?.username;
        const role = settings?.role ?? 'admin';
        if (!((typeof username === 'string') && username.length)) {
          throw new Error(`${prefix} needs a username for every key.`);
        }
        if (key.length < API_KEY_MIN_LENGTH) {
          throw new Error(`${prefix} has a key shorter than ${API_KEY_MIN_LENGTH} characters, for "${username}". If the key comes from an environment variable, check that it is set.`);
        }
        if (!API_KEY_ROLES.includes(role)) {
          throw new Error(`${prefix} gives "${username}" the role "${role}": it must be one of ${API_KEY_ROLES.join(', ')}.`);
        }
        if (usernames.has(username)) {
          throw new Error(`${prefix} has two keys for "${username}": each key needs a username of its own.`);
        }
        usernames.add(username);
        keys.set(self.hashApiKey(key), {
          username,
          role
        });
      }
      return keys;
    },

    // Keys are found by their SHA-256 hash, as the OAuth server finds its
    // tokens: no comparison is made with the key itself
    hashApiKey(key) {
      return crypto.createHash('sha256').update(key).digest('hex');
    },

    // The user an API key acts as. Not a user of the site: no user is
    // loaded, and the key's role alone decides what it may do. A task
    // user of that role, as the express module's `apiKeys` act as, so that
    // a module that changes how permissions work changes them for keys
    // too: Advanced Permission gives a task user a group with the role's
    // permissions, since it ignores `role`. Its `_id` is the key's own, so
    // that Document Versions, the change log and the harness's stale-write
    // guard tell its saves apart from everyone else's, other keys'
    // included. A new object for every request
    getApiKeyUser({ username, role }) {
      return {
        ...self.apos.task.getReq({ role }).user,
        _id: `apos-mcp-api-key:${username}`,
        username,
        title: username
      };
    },

    // Sets `req.user` from the bearer token alone,
    // `req.aposMcpConnection`, the connection whose `seen` the request's
    // tool calls use (see lib/seen.js), and `req.aposMcpClient`, the tool
    // the change log records (see `client` in the harness's withDoor).
    // Returns false when it has answered the request with a 401
    async authenticate(req, res) {
      req.user = null;
      req.aposMcpConnection = null;
      req.aposMcpClient = null;
      const token = self.getHeaderToken(req);
      if (!token) {
        // No error code when no credentials were sent (RFC 6750)
        self.getOauth().challenge(res, self.action);
        return false;
      }
      const identity = await self.verifyToken(token);
      if (!identity) {
        // Not the first request without a token, which is how every tool
        // starts. A refused token is one that is unknown, expired, revoked
        // or for another resource
        self.logWarn(req, 'mcp-token-refused', 'An MCP request was refused: its token is unknown, expired, revoked or for another resource.');
        self.getOauth().challenge(res, self.action, { error: 'invalid_token' });
        return false;
      }
      req.user = identity.user;
      // Only for those who work on content: a guest's token is refused, as
      // the approval page refuses to connect a guest (see `canConnect`)
      if (!self.canConnect(req)) {
        req.user = null;
        res.status(403).send({
          name: 'forbidden',
          message: 'this user may not work on content'
        });
        return false;
      }
      req.aposMcpConnection = identity.connection;
      req.aposMcpClient = {
        id: identity.clientId,
        name: identity.clientName,
        clientHost: identity.clientHost,
        redirectTo: identity.redirectTo
      };
      // Read by the SDK's adapter, which hands it to the server factory as
      // `authInfo` (see lib/http.js)
      req.auth = {
        token,
        clientId: identity.clientId,
        scopes: identity.scopes,
        extra: { req }
      };
      return true;
    },

    // Whether `req.user` may use the server at all: with at least the right
    // to view drafts (a contributor, an editor or an admin), as for the
    // assistant. A guest, who only reads what is published, may not
    canConnect(req) {
      return self.apos.permission.can(req, 'view-draft');
    },

    // `{ user, connection, clientId, clientName, clientHost, redirectTo,
    // scopes }` for a token this route accepts, or null
    async verifyToken(token) {
      const apiKey = self.apiKeys.get(self.hashApiKey(token));
      if (apiKey) {
        // Each key is a connection of its own, for the stale-write guard
        // (see lib/seen.js), and a tool of its own in the change log
        return {
          user: self.getApiKeyUser(apiKey),
          connection: `api-key:${apiKey.username}`,
          clientId: `api-key:${apiKey.username}`,
          clientName: apiKey.username,
          clientHost: null,
          redirectTo: null,
          scopes: []
        };
      }
      const verified = await self.getOauth().verifyAccessToken(token, {
        resource: self.getOauth().getResourceUrl(self.action)
      });
      return verified && {
        user: verified.user,
        connection: verified.connectionId,
        clientId: verified.clientId,
        clientName: verified.clientName,
        clientHost: verified.clientHost,
        redirectTo: verified.redirectTo,
        // A space-separated list in OAuth (RFC 6749), an array for the SDK
        scopes: (verified.scope || '').split(' ').filter(Boolean)
      };
    },

    // The token of an `Authorization: Bearer <token>` header, or null. The
    // scheme is case-insensitive (RFC 7235)
    getHeaderToken(req) {
      const header = req.headers.authorization;
      const matches = (typeof header === 'string') && header.match(/^Bearer +(\S+)$/i);
      return matches ? matches[1] : null;
    }
  };
};
