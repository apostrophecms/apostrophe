// The protocol layer: the MCP SDK's handler mounted on the module's route.
//
// The SDK does the protocol: the envelope, version negotiation,
// `server/discover`, the headers, and serving 2025-era clients statelessly
// from the same endpoint. This file fits it into Apostrophe's request
// pipeline:
//
// - Body: Apostrophe's JSON body parser has already read the stream by the
//   time the route runs, so the parsed body is handed to the SDK.
// - CSRF: the route is exempt (see the `ownRoute` middleware in index.js).
// - Origin: the SDK's handler does not check it; the route does, before the
//   SDK sees the request.
// - Identity: the bearer token alone, checked by the route (lib/auth.js).
// - The Apostrophe `req`: the SDK builds a server per request from a factory
//   that only sees a web-standard `Request` and the request's `authInfo`.
//   The adapter passes `req.auth` through as `authInfo`, so the route sets it
//   once the token checks out, with the `req` in its `extra` field.

const { createMcpHandler, McpServer } = require('@modelcontextprotocol/server');
const { toNodeHandler, originValidation } = require('@modelcontextprotocol/node');
const { version } = require('../../../../package.json');

const LOCALHOST = [ 'localhost', '127.0.0.1', '[::1]' ];

// The door's own section: for a tool that can also browse the site. About
// Apostrophe's admin UI, so the same on every site. Every MCP session gets
// it, so it stays under 100 tokens; a draft write's notice says where to
// preview the change
const BROWSER = 'In a browser on this site, only look and preview. Change content only ' +
  'with the content tools: never through the browser, the site\'s API or its AI ' +
  'assistant. Before you write, close editors you opened without saving and exit edit ' +
  'mode. If the site says a document is being edited elsewhere, ask the user; never ' +
  'take control.';

module.exports = (self) => {
  return {
    enableHttp() {
      self.validateOrigin = originValidation(self.getAllowedOrigins());
      const onerror = (error) => self.logError('mcp-error', error.message, {
        stack: error.stack
      });
      self.httpHandler = toNodeHandler(
        createMcpHandler(({ authInfo }) => self.createServer(authInfo.extra.req), {
          onerror
        }),
        { onerror }
      );
    },

    async handleHttp(req, res) {
      // The route is declared before the tool registry activates
      if (!self.apos.ai.toolsActive) {
        return res.status(404).send({ name: 'notfound' });
      }
      // Each answers the request itself on a refusal (403, 401). Logged, as
      // the tool tells the user only that the site refused it
      if (!self.validateOrigin(req, res)) {
        self.logWarn(req, 'mcp-origin-refused', 'An MCP request was refused: its Origin header names a host not in the allowedOrigins option.', {
          origin: self.apos.launder.string(req.headers.origin).slice(0, 2000),
          allowedOrigins: self.getAllowedOrigins()
        });
        return;
      }
      if (!await self.authenticate(req, res)) {
        return;
      }
      // `_body` is body-parser's flag that it read and parsed the stream. With
      // no JSON content type it didn't, and the SDK reads the stream itself
      const parsedBody = req._body ? req.body : undefined;
      return self.httpHandler(req, res, parsedBody);
    },

    // Whether `req` is for the route. Express matches it with or without a
    // trailing slash
    isRoute(req) {
      return req.path.replace(/\/$/, '') === self.action;
    },

    // One server per request, as the SDK's handler asks. Named for the site's
    // host, so that a user, and the AI, can tell several sites apart. The
    // instructions are read through the `mcp` door, so a type's guidance
    // for MCP alone (`aiHowMcp`) counts, and end with the site's name and
    // the door's own section; nothing is written on that request, so one id
    // serves as its lock and request ids
    createServer(req) {
      const id = self.apos.util.generateId();
      const doorReq = self.apos.aposHarness.withDoor(req, {
        door: 'mcp',
        lockId: id,
        requestId: id
      });
      const server = new McpServer({
        name: self.getServerName(req),
        title: self.options.title || self.getServerName(req),
        version
      }, {
        instructions: self.apos.aposHarness.getInstructions(doorReq, [
          self.getSiteSection(req),
          BROWSER
        ]),
        // The list depends on the user's locale (titles), so no shared
        // caches
        cacheHints: { 'tools/list': { cacheScope: 'private' } }
      });
      self.registerTools(server, req);
      return server;
    },

    // The site's host: that of `baseUrl`, with its port when that isn't the
    // default, so that two local sites differ too. With no `baseUrl`, the
    // host `req` was sent to, if there is a `req`
    getHost(req) {
      return self.apos.baseUrl
        ? new URL(self.apos.baseUrl).host
        : req?.get('host');
    },

    // `ApostropheCMS (example.com)`, for the user and the AI to tell several
    // sites apart
    getServerName(req) {
      const host = self.getHost(req);
      return host ? `ApostropheCMS (${host})` : 'ApostropheCMS';
    },

    // The section naming the site, for the AI: clients may not show the
    // server's name to it, and a user connected to several sites names
    // them by host
    getSiteSection(req) {
      const host = self.getHost(req);
      return host && `These tools work on the ApostropheCMS site at ${host}. When the ` +
        'user has several ApostropheCMS sites connected, use them only for this one.';
    },

    // Hostnames, port-agnostic, as the SDK's origin guard takes them
    getAllowedOrigins() {
      if (self.options.allowedOrigins) {
        return self.options.allowedOrigins;
      }
      if (self.apos.baseUrl) {
        return [ new URL(self.apos.baseUrl).hostname ];
      }
      return LOCALHOST;
    }
  };
};

module.exports.MODEL_TEXTS = [ BROWSER ];
