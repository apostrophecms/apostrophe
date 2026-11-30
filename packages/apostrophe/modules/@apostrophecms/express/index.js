// This module initializes the Express framework, which Apostrophe
// uses and extends to implement both API routes and page-serving routes.
// The Express `app` object is made available as `apos.app`, and
// the `express` object itself as `apos.express`. You can add
// Express routes directly in your modules via `apos.app.get`,
// `apos.app.post`, etc., however be sure to also check
// out the [route method](../@apostrophecms/module/index.html#route) available
// in all modules for a cleaner way to implement API routes. Adding
// routes directly to the Express app object is still sometimes useful when
// the URLs will be public.
//
// This module also adds a number of standard middleware functions
// and implements the server side of CSRF protection for Apostrophe.
//
// ## Options
//
// ### `baseUrl` (GLOBAL OPTION, NOT SET FOR THIS SPECIFIC MODULE)
//
// As a convenience, `req.absoluteUrl` is set to the absolute URL of
// the current request. If the `baseUrl` option **at the top level,
// not for this specific module** is set to a string
// such as `http://mysite.com`, any site-wide prefix and `req.url` are
// appended to that. Otherwise the absolute URL is constructed based
// on the browser's request. Setting the `baseUrl` global option is
// necessary for reasonable URLs when generating markup from a
// command line task.
//
// ### `address`
//
// Apostrophe listens for connections on all interfaces (`0.0.0.0`)
// unless this option is set to another address.
//
// In any case, if the `ADDRESS` environment variable is set, it is
// used instead.
//
// ### `port`
//
// Apostrophe listens for connections on port `3000` unless this
// option is set to another port.
//
// In any case, if the `PORT` environment variable is set, it is used
// instead.
//
// ### `bodyParser`
//
// The `json` and `urlencoded` properties of this object are merged
// with Apostrophe's default options to be passed to the `body-parser`
// npm module's `json` and `urlencoded` flavors of middleware.
//
// ### `prefix` *(a global option, not a module option)*
//
// This module implements parts of the sitewide `prefix` option, which is a
// global option to Apostrophe not specific to this module. If a `prefix` such
// as `/blog` is present, the site responds with its home page at `/blog` rather
// than `/`. All calls to `res.redirect` are adjusted accordingly, and
// supporting code in other modules adjusts AJAX calls made by jQuery as well,
// so that your code does not have to be "prefix-aware" in order to work.
//
// ### `session`
//
// Properties of the `session` option are passed to the
// [express-session](https://npmjs.org/package/express-session) module.
// If each is not otherwise specified, Apostrophe enables these defaults:
//
// ```javascript
// {
//   // Do not save sessions until something is stored in them.
//   // Greatly reduces aposSessions collection size
//   saveUninitialized: false,
//   // We are using the 3.x mongo store which is compatible
//   // with resave: false, preventing the vast majority of
//   // session-related race conditions
//   resave: false,
//   // Always update the cookie, so that each successive
//   // access revives your login session timeout
//   rolling: true,
//   secret: 'you should have a secret',
//   name: self.apos.shortName + '.sid',
//   cookie: {
//     path: '/',
//     httpOnly: true,
//     secure: false,
//     // using 'strict' will confuse users if you link to your site
//     // with the expectation that the user is still logged in on arrival.
//     // 'lax' still protects against CSRF attacks
//     sameSite: 'lax'
//   }
// }
// ```
//
// If you want to use another session store, you can pass an instance,
// but it's easier to let Apostrophe do the work of setting it up:
//
// session: {
//   store: {
//     name: 'connect-redis',
//     options: {
//       // redis-specific options here
//     }
//   }
// }
//
// Just be sure to install `connect-redis`, or the store of your choice,
// as an npm dependency of your project.
//
// ### `csrf`
//
// By default, Apostrophe implements [CSRF protection](https://en.wikipedia.org/wiki/Cross-site_request_forgery)
// by setting a cookie with the value `csrf`,
// which all legitimate requests originating fromt he page will send
// back (see the [same-origin policy](https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy)).
// All modern browsers will refuse to allow a CSRF attacker,
// such as a malicious `POST`-method `form` tag on a third
// party site pointing to an Apostrophe site, to send cookies to the Apostrophe
// site.
//
// All non-safe HTTP requests (not `GET`, `HEAD`, `OPTIONS` or `TRACE`)
// automatically receive this protection via the csrf middleware, which
// rejects requests in which the cookie is not present.
//
// Same-site but cross-origin requests, such as those from a sibling
// subdomain, are also rejected when the browser identifies them
// via the `Sec-Fetch-Site` header, or, where browsers do not send it
// (plain HTTP), via an `Origin` header whose hostname matches neither the
// request nor `baseUrl`. If a separate frontend on another
// origin of the same site legitimately makes unsafe requests with the
// user's cookies, list its origin in the `allowedOrigins` subproperty:
//
// ```javascript
// csrf: {
//   allowedOrigins: [ 'https://www.example.com' ]
// }
// ```
//
// If the request was made with a valid api key or bearer token it
// bypasses this check.
//
// If the `csrf` option is set to `false`, CSRF protection is
// disabled (NOT RECOMMENDED).
//
// You can configure exceptions to CSRF protection
// by setting the `csrfExceptions` option of ANY MODULE
// to an array of route names specific to that module, or URLs
// (starting with `/`). Exceptions may use minimatch wildcards
// (`*` and `**`).
//
// You may need to use this feature when implementing POST form
// submissions that do not use AJAX and thus don't send the header.
//
// ### Adding your own middleware
//
// Use the `middleware` section in your module. That function should
// return an object containing named middleware functions. These are
// activated for all requests.
//
// ### trustProxy
//
// Enables the ["trust proxy" option for Express](https://expressjs.com/en/api.html#trust.proxy.options.table).
// Set to `true` to tell the Express app to  respect `X-Forwarded-* ` headers.
// This is helpful when Apostrophe is generating `http:` URLs even though a
// proxy like nginx is being used to serve it over `https:`.

const fs = require('fs');
const http = require('http');
const _ = require('lodash');
const minimatch = require('minimatch');
const enableDestroy = require('server-destroy');
const express = require('express');
const bodyParser = require('body-parser');
const expressSession = require('express-session');
const cookieParser = require('cookie-parser');
const qs = require('qs');
const expressBearerToken = require('express-bearer-token');
const cors = require('cors');
const Promise = require('bluebird');
const expressCacheOnDemand = require('express-cache-on-demand');
const encodeUrl = require('encodeurl');

module.exports = {
  async init(self) {
    self.createApp();
    self.prefix();
    self.trustProxy();
    self.options.externalFrontKey = process.env.APOS_EXTERNAL_FRONT_KEY ||
      self.options.externalFrontKey;
    self.apos.externalFrontKey = self.options.externalFrontKey;

    await self.getSessionOptions();
    if (self.options.baseUrl && !self.apos.baseUrl) {
      self.apos.util.error('WARNING: you have baseUrl set as an option to the `@apostrophecms/express` module.');
      self.apos.util.error('Set it as a global option (a property of the main object passed to apostrophe).');
      self.apos.util.error('When you do so other modules will also pick up on it and make URLs absolute.');
    }
    self.createCacheOnDemand();
  },
  tasks(self) {
    return {
      'list-routes': {
        usage: 'Usage: node app @apostrophecms/express:list-routes \n\n List all Express routes registered via routes(), apiRoutes(), etc. (not directly via apos.app)',
        async task(argv) {
          for (const info of self.finalModuleMiddlewareAndRoutes) {
            if (info.route) {
              // eslint-disable-next-line no-console
              console.log(`${info.method.toUpperCase()} ${info.url}`);
            }
          }
        }
      }
    };
  },
  handlers(self) {
    return {
      'apostrophe:run': {
        async listenIfNotTask(isTask) {
          if (isTask) {
            return;
          }
          self.addRequestErrorHandler();
          await self.listen();
          // Emit the @apostrophecms/express:afterListen event
          await self.emit('afterListen');
        }
      },
      'apostrophe:destroy': {
        async destroyServer() {
          if (!(self.server && self.server.destroy)) {
            return;
          }
          return require('util').promisify(self.server.destroy)();
        }
      },
      'apostrophe:modulesRegistered': {
        addCsrf() {
          self.enableCsrf();
        },
        async addModuleMiddlewareAndRoutes() {
          // This has to happen on modulesReady, so that it happens before
          // the adding of routes by other, later modules on modulesReady,
          // and before the adding of the catch-all route for pages
          // on afterInit
          await self.findModuleMiddlewareAndRoutes();
          for (const item of self.finalModuleMiddlewareAndRoutes) {
            if (item.method) {
              if (process.env.APOS_LOG_ALL_ROUTES) {
                item.route._aposItem = item;
              }
              self.apos.app[item.method](item.url, item.route);
            } else if (item.middleware) {
              if (process.env.APOS_LOG_ALL_ROUTES) {
                item.middleware._aposItem = item;
              }
              if (item.url) {
                self.apos.app.use(item.url, item.middleware);
              } else {
                self.apos.app.use(item.middleware);
              }
            } else if ((typeof item) === 'function') {
              if (process.env.APOS_LOG_ALL_ROUTES) {
                item._aposItem = item;
              }
              // Simple middleware
              self.apos.app.use(item);
            } else {
              throw self.apos.error('error', 'Unrecognized entry on finalModuleMiddlewareAndRoutes chain', item);
            }
          }
        }
      }
    };
  },

  middleware(self) {
    return {
      // Enable CORS headers for all APIs
      enableCors: {
        url: '/api/v1',
        middleware: cors()
      },
      externalFront(req, res, next) {
        if (req.headers['x-requested-with'] !== 'AposExternalFront') {
          return next();
        }
        if ((!self.options.externalFrontKey) || (req.headers['apos-external-front-key'] !== self.options.externalFrontKey)) {
          if (!self.options.externalFrontKey) {
            self.logError('externalFrontNotEnabled', 'An attempt was made to integrate an external front but the externalFrontKey option has not been set on the @apostrophecms/express module');
          } else {
            self.logError('externalFrontKeyInvalid', 'An attempt was made to integrate an external front but the apos-external-front-key header was missing or did not match the externalFrontKey option set on the @apostrophecms/express module');
          }
          return res.status(403).send('forbidden');
        }
        req.aposExternalFront = true;
        if (req.headers['x-apos-static-base-url'] === '1') {
          // Downstream code (page.getBaseUrl) checks this to decide
          // which base URL to use for this request.
          self.applyStaticBuildHeaders(req);
        }
        res.redirect = function(...args) {
          // The external front end needs to issue the actual redirect,
          // not us
          // Per Express handling of 1 arg versus 2
          const status = args.length > 1 ? args[0] : 302;
          let url = args[args.length - 1];
          // The URL needs to be encoded exactly as Express would do it,
          // so that frontends like Astro (which don't do it for us) don't bomb
          // attempting to issue the redirect
          url = encodeUrl(url);
          // This response *describes* a redirect, it is not itself one, and
          // it carries no `Location` header because the external front is not
          // the party being redirected. Emit it as a 200 so the front end
          // receives the body and can issue the real redirect to the browser.
          // Otherwise a 3xx status set earlier in the request (as
          // @apostrophecms/soft-redirect does) would leak onto this response,
          // and a front end that reasonably treats 3xx as bodiless would
          // discard the payload it needs.
          return res.status(200).send({
            redirect: true,
            url,
            status
          });
        };
        return next();
      },
      // Allow direct API calls (without externalFrontKey) to opt into
      // static-build URL behavior by sending x-apos-static-base-url: 1.
      // This is harmless — it only changes how URLs are built in the
      // response, granting no elevated permissions.
      staticBuildHeader: {
        url: '/api/v1',
        middleware(req, res, next) {
          // Only act if not already set by externalFront middleware
          if (!req.aposStaticBuild && req.headers['x-apos-static-base-url'] === '1') {
            self.applyStaticBuildHeaders(req);
          }
          return next();
        }
      },
      attachUtilityMethods(req, res, next) {
        // We apply the super pattern variously to res.redirect,
        // make sure the original version is always available
        res.rawRedirect = res.redirect;
        // Convenient way to make a new req object with
        // some tweaked properties
        req.clone = (properties = {}) => {
          return self.apos.util.cloneReq(req, properties);
        };
        return next();
      },
      createDataAndGuards(req, res, next) {
        if (!req.data) {
          req.data = {};
        }
        req.aposNeverLoad = {};
        req.aposStack = [];
        return next();
      },
      sessions: expressSession(self.sessionOptions),
      cookieParser: cookieParser(),
      apiKeys(req, res, next) {
        const key = req.query.apikey || req.query.apiKey || getAuthorizationApiKey();
        let taskReq;
        if (!key) {
          return next();
        }
        if (self.options.apiKeys && Object.hasOwn(self.options.apiKeys, key)) {
          const info = self.options.apiKeys[key];
          if (info.role === 'admin') {
            taskReq = self.apos.task.getReq();
          } else if (info.role === 'editor') {
            taskReq = self.apos.task.getEditorReq();
          } else if (info.role === 'contributor') {
            taskReq = self.apos.task.getContributorReq();
          } else if (info.role === 'guest') {
            taskReq = self.apos.task.getGuestReq();
          } else {
            taskReq = self.apos.task.getAnonReq();
          }
          req.user = taskReq.user;
          req.csrfExempt = true;
          return next();
        }
        return res.status(403).send({ error: 'invalid api key' });

        function getAuthorizationApiKey() {
          const header = req.headers.authorization;
          if (!header) {
            return null;
          }
          const matches = header.match(/^ApiKey\s+(\S.*)$/i);
          if (!matches) {
            return null;
          }
          return matches[1];
        }
      },
      expressBearerTokenMiddleware: expressBearerToken(
        self.options.expressBearerToken || {}
      ),
      async bearerTokens(req, res, next) {
        if (!req.token) {
          return next();
        }
        // The token can come from the query string, where qs
        // syntax can turn it into an object or array
        if (typeof req.token !== 'string') {
          return res.status(401).send({
            name: 'invalid',
            message: 'bearer token invalid'
          });
        }
        try {
          const userId = await getBearer();
          if (userId) {
            req.user = await deserializeUser(userId);
          }
          if (!req.user) {
            return res.status(401).send({
              name: 'invalid',
              message: 'bearer token invalid'
            });
          }
          req.csrfExempt = true;
          return next();
        } catch (e) {
          self.apos.utils.error(e);
          return res.status(500).send({
            name: 'error'
          });
        }
        async function getBearer() {
          // The expireAfterSeconds feature of mongodb
          // is not instantaneous so we should check
          // "expires" ourselves too
          const bearer = await self.apos.login.bearerTokens.findOne({
            _id: req.token,
            expires: { $gte: new Date() },
            // requirementsToVerify array should be empty or inexistant
            // for the token to be usable to log in.
            $or: [
              { requirementsToVerify: { $exists: false } },
              { requirementsToVerify: { $size: 0 } }
            ]
          });
          return bearer && bearer.userId;
        }
        async function deserializeUser(userId) {
          return self.apos.login.deserializeUser(userId);
        }
      },
      ...((self.options.csrf === false)
        ? {}
        : {
          // Angular-compatible CSRF protection middleware.
          // On safe requests (GET, HEAD, OPTIONS, TRACE),
          // set the csrf cookie if missing.
          //
          // This works because requests not meeting the expectations
          // of the same-origin policy won't be able to send cookies to
          // the origin at all, even though the value is well-known.
          csrf(req, res, next) {
            if (req.csrfExempt) {
              return next();
            }
            if (_.find(self.csrfExceptions || [], function (e) {
              return req.url.match(e);
            })) {
              return next();
            }
            return self.csrfWithoutExceptions(req, res, next);
          }
        }),
      bodyParserUrlencoded: bodyParser.urlencoded({
        extended: true,
        ...(self.options.bodyParser && self.options.bodyParser.urlencoded)
      }),
      bodyParserJson: bodyParser.json({
        limit: '16mb',
        ...(self.options.bodyParser && self.options.bodyParser.json)
      }),
      // Supports POST that are supposed to be GET requests
      // when the query string is too big, we convert it back to GET here.
      convertPostToGetWithQuery(req, res, next) {
        if (req.method === 'POST' && req.body?.__aposGetWithQuery) {
          req.method = 'GET';
          req.query = {
            ...req.query,
            ...req.body.__aposGetWithQuery
          };
          delete req.body;
          const [ url ] = req.url.split('?');
          req.url = `${url}?${qs.stringify(req.query)}`;
        }

        return next();
      }
    };
  },

  methods(self) {
    return {

      // Create Apostrophe's `apos.app` and `apos.express` objects
      createApp() {
        self.apos.app = self.apos.baseApp = express();
        self.apos.express = express;
        self.apos.app.set('query parser', function (str) {
          return qs.parse(str, {
            strictNullHandling: true
          });
        });
        if (process.env.APOS_LOG_ALL_ROUTES) {
          self.logAllRoutes();
        }
      },

      applyStaticBuildHeaders(req) {
        if (req.aposStaticBuild) {
          return;
        }
        req.aposStaticBuild = true;
        if (self.apos.staticBaseUrl) {
          req.staticBaseUrl = self.apos.staticBaseUrl;
        }
      },

      logAllRoutes() {
        const superUse = self.apos.app.use.bind(self.apos.app);
        const methods = [ 'get', 'post', 'put', 'delete', 'patch', 'options', 'head', 'all' ];
        self.apos.app.use = function (path, middleware) {
          if (typeof path === 'function') {
            middleware = path;
            path = '';
          }
          superUse(path, (req, ...args) => {
            const moduleName = middleware._aposItem && middleware._aposItem.moduleName;
            const name = moduleName && middleware._aposItem.name;
            self.apos.util.log(`${req.url} invokes middleware ${path ? `for path ${path} ` : ''}${moduleName && `found at ${moduleName}:${name}`}`);
            return middleware(req, ...args);
          });
        };
        for (const method of methods) {
          const superMethod = self.apos.app[method].bind(self.apos.app);
          self.apos.app[method] = (path, ...args) => {
            if ((method === 'get') && (!args.length)) {
              // Handle app.get in its configuration getter form
              return superMethod(path);
            }
            const middleware = args.slice(0, args.length - 1);
            const fn = args[args.length - 1];
            superMethod(path, ...middleware, (req, ...args) => {
              const moduleName = (fn === self.apos.page.serve) ? '@apostrophecms/page' : (fn._aposItem && fn._aposItem.moduleName);
              self.apos.util.log(`${req.url} invokes ${method.toUpperCase()} route for path ${path} ${moduleName ? `in the module ${moduleName}` : ''}`);
              return fn(req, ...args);
            });
          };
        }
      },

      // Patch Express so that all calls to `res.redirect` honor
      // the global `prefix` option and locale prefix without the need to
      // make each call "prefix-aware"
      prefix() {
        if (self.apos.prefix) {
          // Use middleware to patch the redirect method to accommodate
          // the prefix. This is cleaner than patching the prototype, which
          // breaks if you have multiple instances of Apostrophe, such as
          // in our unit tests. -Tom
          self.apos.app.use(function (req, res, next) {
            const superRedirect = res.redirect;
            res.redirect = function (status, url) {
              if (arguments.length === 1) {
                url = status;
                status = 302;
              }
              if (!url.match(/^[a-zA-Z]+:/)) {
                url = self.apos.prefix + url;
              }
              return superRedirect.call(this, status, url);
            };
            return next();
          });
          self.apos.baseApp = express();
          self.apos.baseApp.use(self.apos.prefix, self.apos.app);
        }
      },

      // Implement the trustProxy option
      trustProxy() {
        if (self.options.trustProxy) {
          self.apos.app.set('trust proxy', true);
        }
      },

      // Options to be passed to the express session options middleware
      async getSessionOptions() {
        if (self.sessionOptions) {
          return self.sessionOptions;
        }
        let Store;
        const sessionOptions = self.options.session || {};
        _.defaults(sessionOptions, {
          // Do not save sessions until something is stored in them.
          // Greatly reduces aposSessions collection size
          saveUninitialized: false,
          // We are using the 3.x mongo store which is compatible
          // with resave: false, preventing the vast majority of
          // session-related race conditions
          resave: false,
          // Always update the cookie, so that each successive
          // access revives your login session timeout
          rolling: true,
          secret: 'you should have a secret',
          name: self.apos.shortName + '.sid',
          cookie: {}
        });
        // Env overrides config, per Apostrophe convention.
        sessionOptions.secret = process.env.APOS_SESSION_SECRET || sessionOptions.secret;
        _.defaults(sessionOptions.cookie, {
          path: '/',
          httpOnly: true,
          secure: false,
          // Ensure that Safari follows the same policy as other modern browsers
          // to prevent CSRF attacks. "lax" just means that navigation links
          // leading to the site will receive the cookie, it is not insecure
          sameSite: 'lax'
          // maxAge is set for us by connect-mongo,
          // and defaults to 2 weeks
        });
        if (sessionOptions.secret === 'you should have a secret') {
          self.apos.util.error('WARNING: No session secret provided, please set the `secret` property of the `session` property of the @apostrophecms/express module in app.js');
        }
        if (!sessionOptions.store) {
          sessionOptions.store = {
            options: {
              // Performance enhancement: we need to touch the session
              // on at least some accesses to prevent expiration, but
              // once an hour is sufficient
              touchAfter: 3600
              // ttl (time to live) can be set in seconds here,
              // defaults to 2 weeks in mongo
            }
          };
        }
        if (sessionOptions.store.createSession) {
          // Already an instantiated store object.
          // Duck typing: don't be picky about who constructed who
        } else {
          if (!sessionOptions.store.options) {
            sessionOptions.store.options = {};
          }
          // Some stores will flip out if you pass them a mongo db as an option,
          // but try to help all flavors of connect-mongo
          const name = sessionOptions.store.name;
          if (!name || name.match(/^connect-mongo/)) {
            if (!sessionOptions.store.options.client) {
              sessionOptions.store.options.client = self.apos.dbClient;
              sessionOptions.store.options.dbName = sessionOptions.store.options.dbName ||
                self.apos.db.databaseName;
            }
          }
          if (!sessionOptions.store.name) {
            // require from this module's dependencies
            const MongoStore = require('connect-mongo');
            sessionOptions.store = MongoStore.create(sessionOptions.store.options);
          } else {
            // require from project's dependencies
            Store = await self.apos.root.import(
              sessionOptions.store.name
            )(expressSession);
            sessionOptions.store = new Store(sessionOptions.store.options);
          }
        }
        // Exported for the benefit of code that needs to
        // interoperate in a compatible way with express-sessions
        self.sessionOptions = sessionOptions;
        return self.sessionOptions;
      },

      enableCsrf() {
        // The kernel of apostrophe in browserland needs this info, so
        // make it conveniently available to the assets module when it
        // picks a few properties from apos to boot that up
        self.apos.csrfCookieName = (self.options.csrf && self.options.csrf.name) || self.apos.shortName + '.csrf';
        self.csrfAllowedOrigins = (self.options.csrf?.allowedOrigins || [])
          .map(origin => new URL(origin).origin);
        self.compileCsrfExceptions();
      },

      // Compile CSRF exceptions configured via the
      // `addCsrfExceptions` option of each module that has one.

      compileCsrfExceptions() {
        let list = [];
        for (const module of Object.values(self.apos.modules)) {
          if (module.options.csrfExceptions) {
            list = list.concat(
              module.options.csrfExceptions.map(path => module.getRouteUrl(path))
            );
          }
        }
        self.csrfExceptions = list.map(function (e) {
          return minimatch.makeRe(e);
        });
      },

      // See the `csrf` middleware which checks for exceptions first. This
      // method performs the actual CSRF check, without checking for exceptions
      // first. It does check for and allow safe methods. This method is useful
      // when you have made your own determination that this URL should be
      // subject to CSRF.

      csrfWithoutExceptions(req, res, next) {
        // OPTIONS request cannot set a cookie, so manipulating the session here
        // is not helpful. Do not attempt to set XSRF-TOKEN for OPTIONS
        if (req.method === 'OPTIONS') {
          return next();
        }
        // Safe request establishes CSRF cookie, whose purpose is only to check
        // that the same-origin policy is followed, not to be unique and secure
        // in itself
        if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'TRACE') {
          // Use the same standard for the session and CSRF cookies
          res.cookie(self.apos.csrfCookieName, 'csrf', {
            // Will inherit sameSite: 'lax', which is important for
            // CSRF protection in Safari
            ...self.sessionOptions.cookie,
            // 1 year (the limit). The value is known, we are relying
            // on SameSite (modern browsers)
            maxAge: 365 * 24 * 60 * 60 * 1000
          });
        } else {
          // Check that the request arrived with the CSRF cookie.
          // This isn't meant to be a unique code that no one could guess,
          // but rather a check that the request from the same origin,
          // as cross-origin requests cannot set cookies on our origin at all.
          //
          // That does not hold for a cross-origin page on the same site, such
          // as a sibling subdomain, so also reject requests the browser
          // reports as coming from another origin. Non-browser clients
          // send neither Sec-Fetch-Site nor Origin.
          if (
            (req.cookies[self.apos.csrfCookieName] !== 'csrf') ||
            self.isCrossOriginRequest(req)
          ) {
            res.statusCode = 403;
            return res.send({
              name: 'forbidden',
              message: 'CSRF exception'
            });
          }
        }
        return next();
      },

      // True if `req` was made by a page on another origin, other than an
      // origin listed in the `allowedOrigins` subproperty of the `csrf`
      // option. Browsers only send `Sec-Fetch-Site` to secure origins, so
      // without it, the `Origin` header is compared to our own. Non-browser
      // clients send neither.

      isCrossOriginRequest(req) {
        const site = req.headers['sec-fetch-site'];
        const origin = req.headers.origin;
        const crossOrigin = site
          ? ((site === 'same-site') || (site === 'cross-site'))
          : ((origin !== undefined) && !self.isOwnOrigin(req, origin));
        return crossOrigin && !self.csrfAllowedOrigins.includes(origin);
      },

      // True if the `origin` header value names the host of this request
      // (as seen through `trustProxy`, if enabled) or of `baseUrl`. Ports and
      // protocols are not compared, as proxies may change them.
      isOwnOrigin(req, origin) {
        let hostname;
        try {
          ({ hostname } = new URL(origin));
        } catch (e) {
          // Such as "null", sent for opaque origins
          return false;
        }
        const baseUrl = self.apos.baseUrl && new URL(self.apos.baseUrl);
        return (hostname === req.hostname) ||
          Boolean(baseUrl && (hostname === baseUrl.hostname));
      },

      // The last middleware: Express hands it whatever a middleware or route
      // passed to `next(err)`, which its own fallback would otherwise print
      // as a raw stack. Registered right before `listen()`, because error
      // middleware only sees errors from what was registered before it, and
      // the page catch-all route is added on `apostrophe:ready`.
      addRequestErrorHandler() {
        self.apos.app.use((err, req, res, next) => {
          return self.requestErrorHandler(err, req, res, next);
        });
      },

      // True when an error response to `req` should be JSON: for every
      // client but a browser navigating. That is the API, the external front
      // (which forwards the browser's own Accept header), and any request
      // whose Accept header does not put HTML first.
      wantsJson(req) {
        return req.path.startsWith('/api/v1/') ||
          Boolean(req.aposExternalFront) ||
          (req.accepts([ 'json', 'html' ]) !== 'html');
      },

      // Log the error as a `request-error` event and answer the request.
      // A client that went away while its body was being read is `debug`,
      // any other client error `warn`, everything else `error` with the
      // stack. `req` is not handed to the logger: the body parsers run before
      // the i18n middleware sets `req.t`, so the request fields travel in
      // the data instead.
      requestErrorHandler(err, req, res, next) {
        const status = [ err.status, err.statusCode ].find((code) => {
          return Number.isInteger(code) && code >= 400 && code < 600;
        }) || 500;
        const data = {
          ...(err.type && { type: err.type }),
          status,
          url: req.originalUrl,
          method: req.method,
          ip: self.apos.structuredLog.getIp(req)
        };
        if ([ 'stream.not.readable', 'request.aborted' ].includes(err.type)) {
          self.logDebug('request-error', err.message, data);
        } else if (status < 500) {
          self.logWarn('request-error', err.message, data);
        } else {
          self.logError('request-error', err.message, {
            ...data,
            stack: err.stack
          });
        }
        if (res.headersSent) {
          req.socket?.destroy();
          return;
        }
        res.status(status);
        // A message the error marks as safe for the client, as body-parser
        // does for its own.
        const message = err.expose ? err.message : undefined;
        if (self.wantsJson(req)) {
          return res.send({
            name: 'error',
            ...(message && { message })
          });
        }
        return res.type('text/plain').send(message || http.STATUS_CODES[status]);
      },

      async listen() {

        let port;
        let address;

        if (process.env.PORT) {
          port = process.env.PORT;
        } else if (fs.existsSync(self.apos.rootDir + '/data/port')) {
          // Stagecoach option
          port = fs.readFileSync(self.apos.rootDir + '/data/port', 'UTF-8').replace(/\s+$/, '');
        } else {
          port = self.options.port;
        }

        if (port === undefined) {
          port = 3000;
        }

        if (typeof port === 'string') {
          port = Number.isNaN(parseInt(port)) ? port : parseInt(port);
        }

        if (process.env.ADDRESS) {
          address = process.env.ADDRESS;
        } else if (fs.existsSync(self.apos.rootDir + '/data/address')) {
          // Stagecoach option
          address = fs.readFileSync(self.apos.rootDir + '/data/address', 'UTF-8').replace(/\s+$/, '');
        } else {
          address = self.options.address;
        }

        if (address === undefined) {
          address = false;
        }

        const attempts = (process.env.NODE_ENV === 'production') ? 1 : 5;
        let attempt = 0;
        while (true) {
          try {
            await listen();
            break;
          } catch (e) {
            attempt++;
            if (attempt === attempts) {
              throw e;
            } else {
              // Work around frequent issue with nodemon due to long polling
              await Promise.delay(500);
            }
          }
        }
        self.logListening();

        // awaitable listen function
        function listen() {
          if (address !== false) {
            self.server = self.apos.baseApp.listen(port, address);
          } else if (port) {
            self.server = self.apos.baseApp.listen(port);
          } else {
            self.server = self.apos.baseApp.listen();
          }
          return new Promise(function (resolve, reject) {
            self.server.on('error', function(e) {
              return reject(e);
            });
            self.server.on('listening', function () {
              self.address = self.server.address().address;
              if ((self.address === '::') || (self.address === '::1')) {
                // Synonyms that are harder to build a URL with
                self.address = 'localhost';
              }
              self.port = self.server.address().port;
              enableDestroy(self.server);
              return resolve();
            });
          });
        }
      },

      // The moment the site is reachable. In development the pretty renderer
      // turns this event into the startup banner; every other format prints it
      // like any other event.
      logListening() {
        const url = `http://${self.address}:${self.port}${self.apos.prefix}`;
        const loginUrl = self.apos.login?.getLoginUrl?.();
        self.logInfo('apos-listening', {
          url,
          ...loginUrl
            ? { adminUrl: `${url}${loginUrl}` }
            : {}
        });
      },

      // Locate modules with middleware and routes and add them to the list. By
      // default the order is: middleware of this module, then middleware of all
      // other modules in module registration order, then routes of all modules
      // in module registration order.
      //
      // The "before" keyword can be used to change this
      async findModuleMiddlewareAndRoutes() {
        await self.emit('compileRoutes');
        const labeledList = [];
        const moduleNames = Array.from(
          new Set([ self.__meta.name, ...Object.keys(self.apos.modules) ])
        );
        for (const name of moduleNames) {
          const middleware = self.apos.modules[name].middleware || {};
          if (process.env.APOS_LOG_ALL_ROUTES) {
            for (const [ name, item ] of Object.entries(middleware)) {
              item.name = name;
            }
          }
          labeledList.push({
            name: `middleware:${name}`,
            middleware: Object.values(middleware).filter(middleware => !middleware.before)
          });
        }
        for (const name of Object.keys(self.apos.modules)) {
          const _routes = self.apos.modules[name]._routes;
          if (process.env.APOS_LOG_ALL_ROUTES) {
            for (const [ name, item ] of Object.entries(_routes)) {
              item.name = name;
            }
          }
          labeledList.push({
            name: `routes:${name}`,
            routes: _routes.filter(route => !route.before)
          });
        }
        // The labeled list entry each item belongs to, so that items placed
        // "before" a module can follow that module's items wherever they
        // were moved
        const owners = new Map();
        for (const name of Object.keys(self.apos.modules)) {
          const middleware = self.apos.modules[name].middleware || {};
          const _routes = self.apos.modules[name]._routes;
          for (const item of Object.values(middleware)) {
            owners.set(item, `middleware:${name}`);
          }
          for (const item of _routes) {
            owners.set(item, `routes:${name}`);
          }
          for (const item of [ ...Object.values(middleware), ..._routes ]) {
            if (item.before) {
              let fullBeforeName = item.before;
              if ((!item.before.startsWith('routes:')) && (!item.before.startsWith('middleware:'))) {
                if (item.routes) {
                  fullBeforeName = `routes:${item.before}`;
                } else {
                  fullBeforeName = `middleware:${item.before}`;
                }
              }
              const before = labeledList.find(entry => entry.name === fullBeforeName);
              if (!before) {
                throw new Error(`The module ${name} attempted to add middleware or routes "before" the module ${fullBeforeName.split(':')[1]}, which does not exist`);
              }
              before.prepending = before.prepending || [];
              before.prepending.push(item);
            }
            if (process.env.APOS_LOG_ALL_ROUTES) {
              item.moduleName = name;
            }
          }
        }

        // Emit each entry's own items in order, preceded by the items that
        // asked to come "before" it. When such an item itself belongs to a
        // module that others asked to precede, those items come first, so
        // chains of "before" resolve transitively (#4060)
        const byName = new Map(labeledList.map(entry => [ entry.name, entry ]));
        const prepended = new Set();
        const final = [];
        const emitPrepending = (entry) => {
          if (!entry || prepended.has(entry)) {
            return;
          }
          prepended.add(entry);
          for (const item of entry.prepending || []) {
            emitPrepending(byName.get(owners.get(item)));
            final.push(item);
          }
        };
        for (const entry of labeledList) {
          emitPrepending(entry);
          final.push(...(entry.middleware || entry.routes));
        }
        self.finalModuleMiddlewareAndRoutes = final;
      },
      createCacheOnDemand() {
        const { enableCacheOnDemand = true } = self.options;
        if (enableCacheOnDemand) {
          // Instantiate independently for this instance of ApostropheCMS
          self.apos.expressCacheOnDemand = expressCacheOnDemand(
            self.cacheOnDemandHasher,
            { logger: self.getConsoleLogger('cache-on-demand') }
          );
        }
      },
      // Returns the key under which simultaneous requests share a single
      // response via cache-on-demand, or `false` if the request must get its
      // own response. Requests from an external front end get a JSON
      // response, so they never share one with ordinary requests for the
      // same URL. The key cannot collide with a key from the default hasher,
      // which never contains spaces
      cacheOnDemandHasher(req) {
        const key = expressCacheOnDemand.expressHasher(req);
        if (!key || !req.aposExternalFront) {
          return key;
        }
        const variant = req.aposStaticBuild ? 'external-front static-build' : 'external-front';
        return `[${variant}] ${key}`;
      }
    };
  }
};
