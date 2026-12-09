// Clients: the tools that ask users for access. A client is known one of two
// ways:
//
// - Dynamic Client Registration (DCR, RFC 7591): the client posts its
//   metadata to the register endpoint and gets a random `client_id`.
// - Client ID Metadata Documents (CIMD): the `client_id` is an https URL,
//   and the client's metadata is the JSON document served there. It's
//   fetched when first needed, then cached (see lib/cimd.js).
//
// Either way the metadata is checked the same way. Only public clients
// (`token_endpoint_auth_method: none`) are taken so far: an AI tool can't
// keep a secret, and PKCE proves it's the same client at the token endpoint.
// Clients with a secret, registered by an admin, are later work (see the
// design note).
//
// Both are kept in one collection, `_id` being the `client_id`. Each has an
// `expiresAt`, and the TTL index removes it then:
//
// - A CIMD document when its cache expires.
// - A DCR client `unapprovedClientLifetime` (an hour by default) after it
//   registers, unless a user approves it. Anyone may register, so a client
//   nobody approves mustn't stay. Each approval moves its `expiresAt` to
//   the end of the connection it starts, never earlier, so the client lasts
//   as long as its longest connection.
//
// The register endpoint is also limited per address (see
// `checkRegistrationRate`), and refuses new clients while too many wait for
// an approval (see `checkUnapprovedClients`). Fetching a CIMD document is
// limited per address too (see `checkDocumentFetchRate` in lib/cimd.js).

const crypto = require('node:crypto');
const ipaddr = require('ipaddr.js');

const MAX_REDIRECT_URIS = 10;
const MAX_URL_LENGTH = 2000;
const MAX_TEXT_LENGTH = 200;
// How often each process logs that the cap on unapproved clients was
// reached, while it stays reached
const CAP_WARNING_INTERVAL_MS = 60 * 1000;
const GRANT_TYPES = [ 'authorization_code', 'refresh_token' ];
// Never valid as a redirect: a URL of these runs or shows content, or
// starts a call or a message, instead of reaching the client. What a browser
// does with them is fixed, so they can be listed; any other scheme is a
// desktop app's own
const REFUSED_SCHEMES = [
  'javascript:', 'data:', 'vbscript:', 'file:', 'blob:', 'about:', 'ws:', 'wss:', 'ftp:',
  'mailto:', 'tel:', 'sms:', 'intent:', 'view-source:'
];
// RFC 8252 section 7.3. `localhost` isn't recommended there, but CLI
// clients use it
const LOOPBACK_HOSTS = [ '127.0.0.1', '[::1]', 'localhost' ];

module.exports = (self) => {
  return {
    async ensureClientsCollection() {
      self.clients = self.apos.db.collection('aposOauthClients');
      // Sparse: DCR clients registered before they expired have no
      // `expiresAt`, and are kept
      await self.clients.createIndex({ expiresAt: 1 }, {
        expireAfterSeconds: 0,
        sparse: true
      });
      // For checkUnapprovedClients
      await self.clients.createIndex({
        source: 1,
        approvedAt: 1
      });
      // Registrations counted per address (see checkRegistrationRate)
      self.registrations = self.apos.db.collection('aposOauthRegistrations');
      await self.registrations.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    },

    // What registrations are counted by, for `checkRegistrationRate`: an
    // IPv4 address, or an IPv6 address's /64 prefix, since one network
    // (often one home or one server) usually has a whole /64 to pick
    // addresses from. An IPv4 address written as IPv6 (`::ffff:1.2.3.4`)
    // counts as the IPv4 address
    getRegistrationAddress(ip) {
      if ((typeof ip !== 'string') || !ipaddr.isValid(ip)) {
        // `req.ip` is unset only when the socket is already gone
        return 'unknown';
      }
      const address = ipaddr.process(ip);
      if (address.kind() === 'ipv4') {
        return address.toString();
      }
      const prefix = address.parts.slice(0, 4)
        .map(part => part.toString(16))
        .join(':');
      return `${prefix}::/64`;
    },

    // Throws a `503` OAuth error while `maxUnapprovedClients` DCR clients
    // wait for a user's approval. Normal use never gets near the cap: it's
    // there so that registering from many addresses, past
    // `checkRegistrationRate`, still can't fill the clients collection.
    // While it's reached, tools already approved keep working; only new
    // registrations wait, at most `unapprovedClientLifetime`, for unapproved
    // clients to expire.
    // Requests registering at the same moment may each pass the check, so
    // the cap can be passed by a few
    async checkUnapprovedClients(req) {
      const max = self.options.maxUnapprovedClients;
      if (!max) {
        return;
      }
      const count = await self.clients.countDocuments({
        source: 'dcr',
        approvedAt: null,
        expiresAt: { $gt: new Date() }
      });
      if (count < max) {
        return;
      }
      const now = Date.now();
      if (!self.capWarnedAt || (now - self.capWarnedAt >= CAP_WARNING_INTERVAL_MS)) {
        self.capWarnedAt = now;
        self.logWarn(req, 'unapproved-clients-cap-reached', {
          count,
          maxUnapprovedClients: max
        });
      }
      throw self.oauthError(
        'temporarily_unavailable',
        'Too many clients are waiting for approval. Try again later.',
        503
      );
    },

    // Throws a `429` OAuth error once the address `ip` has registered
    // `registrationThrottle.allowedRegistrations` clients in the current
    // window of `registrationThrottle.perMinutes`. Counts this registration
    // otherwise
    async checkRegistrationRate(ip) {
      const throttle = self.options.registrationThrottle;
      if (!throttle) {
        return;
      }
      const minutes = await self.countForAddress('', ip, {
        allowed: throttle.allowedRegistrations,
        perMinutes: throttle.perMinutes
      });
      if (minutes) {
        throw self.oauthError(
          'too_many_requests',
          `Too many clients registered from this address. Try again in ${minutes} minute${(minutes === 1) ? '' : 's'}.`,
          429
        );
      }
    },

    // Counts one more of something an address may do `allowed` times per
    // window of `perMinutes`. Returns 0 when it was counted, or the minutes
    // until the window ends when the address has used its allowance.
    // `prefix` keeps what is counted apart: '' for registrations, as they
    // were first stored, 'fetch|' for fetched client metadata documents
    // (see lib/cimd.js). The address is counted as `getRegistrationAddress`
    // gives it. The window is fixed, not sliding: it's cheap, and an
    // address gets at most twice the allowance across a window's edge
    async countForAddress(prefix, ip, { allowed, perMinutes }) {
      const windowMs = perMinutes * 60 * 1000;
      const windowStart = Math.floor(Date.now() / windowMs) * windowMs;
      const _id = `${prefix}${self.getRegistrationAddress(ip)}|${windowStart}`;
      // A conditional increment is one statement on every database, so two
      // requests can't both take the last place. Not an upsert, which the
      // Postgres and SQLite adapters do as a read, then a write
      const counted = async () => {
        const { matchedCount } = await self.registrations.updateOne({
          _id,
          count: { $lt: allowed }
        }, {
          $inc: { count: 1 }
        });
        return matchedCount === 1;
      };
      if (await counted()) {
        return 0;
      }
      try {
        // The window's first
        await self.registrations.insertOne({
          _id,
          count: 1,
          expiresAt: new Date(windowStart + windowMs)
        });
        return 0;
      } catch (e) {
        if (e.code !== 11000) {
          throw e;
        }
      }
      // Another request started the window first
      if (await counted()) {
        return 0;
      }
      return Math.max(1, Math.ceil((windowStart + windowMs - Date.now()) / 60000));
    },

    // Registers a client from DCR metadata. Returns the registration
    // response, or throws an OAuth error (see `oauthError`)
    async registerClient(input) {
      const metadata = self.validateClientMetadata(input);
      const clientId = crypto.randomBytes(24).toString('base64url');
      const createdAt = new Date();
      const lifetimeMs = self.options.unapprovedClientLifetime * 1000;
      await self.clients.insertOne({
        _id: clientId,
        source: 'dcr',
        metadata,
        createdAt,
        expiresAt: new Date(createdAt.getTime() + lifetimeMs)
      });
      return {
        client_id: clientId,
        client_id_issued_at: Math.floor(createdAt.getTime() / 1000),
        ...metadata
      };
    },

    // The client with this `client_id`: `{ clientId, source, metadata }`, or
    // null when there is none. For a CIMD client id, fetches the document if
    // it isn't cached, and throws an `invalid_client` OAuth error when it
    // can't be fetched or isn't valid
    //
    // `ip` is the address of the request that named the client, when it
    // may be anyone's: fetching a document is then limited per address (see
    // `checkDocumentFetchRate`), and a `429` OAuth error is thrown past the
    // limit
    async getClient(clientId, { ip } = {}) {
      if ((typeof clientId !== 'string') || !clientId.length || (clientId.length > MAX_URL_LENGTH)) {
        return null;
      }
      if (self.isClientMetadataDocumentId(clientId)) {
        if (!self.options.clientMetadataDocuments) {
          return null;
        }
        return self.getClientFromDocument(clientId, { ip });
      }
      // The TTL index removes an expired client within a minute or so
      const client = await self.clients.findOne({
        _id: clientId,
        source: 'dcr',
        $or: [
          { expiresAt: { $gt: new Date() } },
          { expiresAt: null }
        ]
      });
      return client && {
        clientId,
        source: 'dcr',
        metadata: client.metadata
      };
    },

    // Keeps a DCR client at least until `until`, for an approval: the end
    // of the connection it starts. A CIMD document's cache is left alone
    async keepClient(clientId, until) {
      await self.clients.updateOne({
        _id: clientId,
        source: 'dcr',
        approvedAt: null
      }, {
        $set: { approvedAt: new Date() }
      });
      await self.clients.updateOne({
        _id: clientId,
        source: 'dcr',
        expiresAt: { $lt: until }
      }, {
        $set: { expiresAt: until }
      });
    },

    // Checks client metadata from DCR or a CIMD document. Returns the
    // metadata this server keeps, with defaults filled in. Unknown fields
    // are dropped (RFC 7591 section 2)
    validateClientMetadata(input) {
      if (!input || (typeof input !== 'object') || Array.isArray(input)) {
        throw self.oauthError('invalid_client_metadata', 'The client metadata must be a JSON object.');
      }
      const {
        redirect_uris: redirectUris,
        token_endpoint_auth_method: authMethod = 'none',
        grant_types: grantTypes = [ 'authorization_code' ],
        response_types: responseTypes = [ 'code' ],
        scope = self.getScopes().join(' ')
      } = input;

      if (!Array.isArray(redirectUris) || !redirectUris.length) {
        throw self.oauthError('invalid_redirect_uri', 'redirect_uris must be a non-empty array.');
      }
      if (redirectUris.length > MAX_REDIRECT_URIS) {
        throw self.oauthError('invalid_redirect_uri', `At most ${MAX_REDIRECT_URIS} redirect_uris are allowed.`);
      }
      for (const uri of redirectUris) {
        self.validateRedirectUri(uri);
      }
      // A client may prefer another method but also list `none` among the
      // ones it supports (ChatGPT prefers private_key_jwt). This server
      // advertises only `none`, so such a client authenticates as public
      const supportedMethods = input.token_endpoint_auth_methods_supported;
      const canBePublic = (authMethod === 'none') ||
        (Array.isArray(supportedMethods) && supportedMethods.includes('none'));
      if (!canBePublic) {
        throw self.oauthError('invalid_client_metadata', 'Only public clients are supported: token_endpoint_auth_method must be "none".');
      }
      if (input.client_secret != null) {
        throw self.oauthError('invalid_client_metadata', 'Only public clients are supported: a client_secret is not allowed.');
      }
      // Grant types this server doesn't offer are dropped, not refused: a
      // client may list more than one server supports (claude.ai lists
      // jwt-bearer), and only uses what the server metadata advertises
      if (!isStringArray(grantTypes) || !grantTypes.includes('authorization_code')) {
        throw self.oauthError('invalid_client_metadata', 'grant_types must include "authorization_code".');
      }
      if (!isStringArray(responseTypes) || (responseTypes.join() !== 'code')) {
        throw self.oauthError('invalid_client_metadata', 'response_types must be [ "code" ].');
      }
      if ((typeof scope !== 'string') || scope.split(' ').some(name => !self.getScopes().includes(name))) {
        throw self.oauthError('invalid_client_metadata', `scope may name only: ${self.getScopes().join(', ')}.`);
      }

      return {
        redirect_uris: [ ...new Set(redirectUris) ],
        token_endpoint_auth_method: 'none',
        grant_types: GRANT_TYPES.filter(type => grantTypes.includes(type)),
        response_types: [ 'code' ],
        scope,
        ...optionalText('client_name'),
        ...optionalText('software_id'),
        ...optionalText('software_version'),
        ...optionalHttpsUrl('client_uri'),
        ...optionalHttpsUrl('logo_uri')
      };

      function optionalText(name) {
        const value = input[name];
        if (value == null) {
          return {};
        }
        if ((typeof value !== 'string') || (value.length > MAX_TEXT_LENGTH)) {
          throw self.oauthError('invalid_client_metadata', `${name} must be a string of at most ${MAX_TEXT_LENGTH} characters.`);
        }
        return { [name]: value };
      }

      function optionalHttpsUrl(name) {
        const value = input[name];
        if (value == null) {
          return {};
        }
        const url = (typeof value === 'string') && (value.length <= MAX_URL_LENGTH) && URL.parse(value);
        if (!url || (url.protocol !== 'https:')) {
          throw self.oauthError('invalid_client_metadata', `${name} must be an https URL.`);
        }
        return { [name]: value };
      }
    },

    // A redirect URI may be:
    //
    // - https
    // - http on a loopback host, for CLI clients (RFC 8252 section 7.3)
    // - a private-use scheme, for desktop apps (`cursor://...`, RFC 8252
    //   section 7.1), except schemes that run or show content. Another app
    //   on the user's computer may claim a scheme, but the code it would
    //   get is useless without the client's PKCE verifier
    //
    // and never has a fragment or credentials (RFC 6749 section 3.1.2)
    validateRedirectUri(uri) {
      const url = (typeof uri === 'string') && (uri.length <= MAX_URL_LENGTH) && URL.parse(uri);
      if (!url) {
        throw self.oauthError('invalid_redirect_uri', `Not a valid redirect URI: ${JSON.stringify(uri)}.`);
      }
      if (url.hash || uri.includes('#')) {
        throw self.oauthError('invalid_redirect_uri', `A redirect URI may not have a fragment: ${uri}.`);
      }
      if (url.username || url.password) {
        throw self.oauthError('invalid_redirect_uri', `A redirect URI may not have credentials: ${uri}.`);
      }
      if (url.protocol === 'https:') {
        return;
      }
      if (url.protocol === 'http:') {
        if (!LOOPBACK_HOSTS.includes(url.hostname)) {
          throw self.oauthError('invalid_redirect_uri', `An http redirect URI must be on a loopback host (127.0.0.1, [::1] or localhost): ${uri}.`);
        }
        return;
      }
      if (REFUSED_SCHEMES.includes(url.protocol)) {
        throw self.oauthError('invalid_redirect_uri', `The ${url.protocol} scheme is not allowed in a redirect URI: ${uri}.`);
      }
    },

    // Whether `uri` is one of the client's registered redirect URIs. The
    // match is exact, except that a loopback http URI may use any port (RFC
    // 8252 section 7.3), since a CLI client listens on whichever port is
    // free
    matchesRedirectUri(client, uri) {
      if (typeof uri !== 'string') {
        return false;
      }
      const registered = client.metadata.redirect_uris;
      if (registered.includes(uri)) {
        return true;
      }
      const requested = getLoopbackUrl(uri);
      if (!requested) {
        return false;
      }
      return registered.some(candidate => {
        const url = getLoopbackUrl(candidate);
        return url && (withoutPort(url) === withoutPort(requested));
      });

      function getLoopbackUrl(value) {
        const url = URL.parse(value);
        return (url && (url.protocol === 'http:') && LOOPBACK_HOSTS.includes(url.hostname))
          ? url
          : null;
      }

      function withoutPort(url) {
        const copy = new URL(url.href);
        copy.port = '';
        return copy.href;
      }
    }
  };
};

function isStringArray(value) {
  return Array.isArray(value) && value.length && value.every(item => typeof item === 'string');
}
