// Protected resources: the routes that accept this server's tokens. Each
// has a metadata document (RFC 9728) that names this server, and answers a
// request without a valid token with a 401 pointing at it.
//
// A resource is identified by its site-relative path, without the prefix,
// as the module's own routes are: `/api/v1/@apostrophecms/mcp`. Its
// resource identifier, which a token's audience must match (RFC 8707), is
// the absolute URL.

const WELL_KNOWN = '/.well-known/oauth-protected-resource';

module.exports = (self) => {
  return {
    // Registers the route at `path` as a protected resource, which turns
    // the server on. Call it from the resource module's `init`.
    //
    // `name` is the metadata's `resource_name`.
    //
    // `description` says what a tool connected to this resource can and
    // can't do, on the approval page, under the general line that it acts
    // as the user within their permissions. Only the resource knows its own
    // limits, so it supplies this, next to the code that enforces them. A
    // string, or a function of `req` returning one, for translation
    // (`req => req.t('...')`)
    //
    // `label` names the resource beside its URL in the user's Connected
    // tools, where they copy the URL to paste into a tool to connect it.
    // A string, translated in the browser, so usually an i18n key. Defaults
    // to `name`
    //
    // `canConnect` is an optional function of `req` saying whether its user
    // may connect a tool to this resource at all. When it returns false the
    // approval page is replaced by an error and nothing is issued. The
    // resource must still refuse such a user's requests itself: a user's
    // rights can change after they approve
    addResource(path, {
      name, description, label, canConnect
    } = {}) {
      if (!((typeof path === 'string') && path.startsWith('/') && !path.endsWith('/'))) {
        throw new Error(`An OAuth resource's path must start with / and not end with /: "${path}".`);
      }
      if ((description != null) && ![ 'string', 'function' ].includes(typeof description)) {
        throw new Error(`An OAuth resource's description must be a string or a function of req: "${path}".`);
      }
      if ((label != null) && (typeof label !== 'string')) {
        throw new Error(`An OAuth resource's label must be a string: "${path}".`);
      }
      if ((canConnect != null) && (typeof canConnect !== 'function')) {
        throw new Error(`An OAuth resource's canConnect must be a function of req: "${path}".`);
      }
      self.resources.set(path, {
        name,
        description,
        label,
        canConnect
      });
    },

    // Whether the user of `req` may connect a tool to the resource whose
    // identifier is `url`: true unless the resource's `canConnect` says no
    canConnectResource(req, url) {
      for (const [ path, { canConnect } ] of self.resources) {
        if (self.getResourceUrl(path) === url) {
          return !canConnect || Boolean(canConnect(req));
        }
      }
      return true;
    },

    // For the user's Connected Tools: `{ label, url }` for each resource,
    // the URL being what the user pastes into a tool to connect it
    getConnectableResources() {
      return [ ...self.resources ].map(([ path, { name, label } ]) => ({
        label: label || name || path,
        url: self.getResourceUrl(path)
      }));
    },

    // The approval page's description of the resource whose identifier is
    // `url`, or null
    getResourceDescription(req, url) {
      for (const [ path, { description } ] of self.resources) {
        if (self.getResourceUrl(path) === url) {
          const text = (typeof description === 'function') ? description(req) : description;
          return text || null;
        }
      }
      return null;
    },

    // The resource identifier for `path`
    getResourceUrl(path) {
      return `${self.getIssuer()}${path}`;
    },

    // Where the metadata for `path` is served
    getResourceMetadataUrl(path) {
      return `${self.getIssuer()}${WELL_KNOWN}${path}`;
    },

    // The metadata for the resource at `path`, or null if none is registered
    getResourceMetadata(path) {
      const resource = self.resources.get(path);
      if (!resource) {
        return null;
      }
      return {
        resource: self.getResourceUrl(path),
        authorization_servers: [ self.getIssuer() ],
        scopes_supported: self.getScopes(),
        bearer_methods_supported: [ 'header' ],
        ...(resource.name && { resource_name: resource.name })
      };
    },

    // Answers a request to the resource at `path` that has no valid token:
    // a 401 whose `WWW-Authenticate` names the resource's metadata (RFC
    // 9728) and the scope. `error` is omitted when no token was sent (RFC
    // 6750), and is `invalid_token` for one that's unknown, expired, revoked
    // or for another audience.
    //
    // Works while the server is off too, without the metadata, so a resource
    // answers the same way either way.
    challenge(res, path, { error, message } = {}) {
      const params = [];
      if (self.isEnabled() && self.resources.has(path)) {
        params.push(`resource_metadata="${self.getResourceMetadataUrl(path)}"`);
        params.push(`scope="${self.getScopes().join(' ')}"`);
      }
      if (error) {
        params.push(`error="${error}"`);
      }
      res.set('WWW-Authenticate', params.length ? `Bearer ${params.join(', ')}` : 'Bearer');
      // A browser-based client must be able to read the header to find the
      // metadata
      res.set('Access-Control-Expose-Headers', 'WWW-Authenticate');
      return res.status(401).send({
        name: 'invalid',
        message: message || (error ? 'bearer token invalid' : 'bearer token required')
      });
    }
  };
};
