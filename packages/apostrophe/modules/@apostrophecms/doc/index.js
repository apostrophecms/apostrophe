const _ = require('lodash');
const { createId } = require('@paralleldrive/cuid2');
const { SemanticAttributes } = require('@opentelemetry/semantic-conventions');
const { klona } = require('klona');
const legacyMigrations = require('./lib/legacy-migrations.js');
const migrations = require('./lib/migrations.js');

// This module is responsible for managing all of the documents (apostrophe
// "docs") in the `aposDocs` mongodb collection.
//
// The `getManager` method should be used to obtain a reference to the module
// that manages a particular doc type, so that you can benefit from behavior
// specific to that module. One method of this module that you may sometimes
// use directly is `apos.doc.find()`, which returns a
// query[query](server-@apostrophecms/query.html) for fetching documents of all
// types. This is useful when implementing something like the
// [@apostrophecms/search](../@apostrophecms/search/index.html) module.
//
// ## Options
//
// ** `advisoryLockTimeout`: Apostrophe locks documents while they are
// being edited so that another user, or another tab for the same user,
// does not inadvertently interfere. These locks are refreshed frequently
// by the browser while they are held. By default, if the browser
// is not heard from for 15 seconds, the lock expires. Note that
// the browser refreshes the lock every 5 seconds. This timeout should
// be quite short as there is no longer any reliable way to force a browser
// to unlock the document when leaving the page.

module.exports = {
  options: {
    alias: 'doc',
    advisoryLockTimeout: 15
  },
  async init(self) {
    self.managers = {};
    self.contextOperations = [];
    self.enableBrowserData();
    await self.enableCollection();
    self.apos.isNew = await self.detectNew();
    await self.createIndexes();
    self.addLegacyMigrations();
    self.addMigrations();
  },
  restApiRoutes(self) {
    return {
      // GET /api/v1/@apostrophecms/doc/_id supports only the universal query
      // features, but works for any document type. Simplifies browser-side
      // logic for redirects to foreign documents. The frontend only has to
      // know the doc _id.
      //
      // Since this API is solely for editing purposes you will receive
      // a 404 if you request a document you cannot edit.
      async getOne(req, _id) {
        _id = self.apos.i18n.inferIdLocaleAndMode(req, _id);
        const aposDocId = _id.split(':')[0];
        const doc = await self.find(req, { $or: [ { _id }, { _id: aposDocId } ] }).permission('edit').toObject();
        if (!doc) {
          throw self.apos.error('notfound');
        }
        return doc;
      }
    };
  },
  apiRoutes(self) {
    return {
      post: {
        async slugTaken(req) {
          if (!req.user) {
            throw self.apos.error('notfound');
          }
          // Slugs are unique across all docs, so anyone choosing a slug must
          // learn that it is taken, even by a doc they cannot view. Users who
          // cannot edit anything have no need to know
          if (!self.apos.permission.can(req, 'view-draft')) {
            throw self.apos.error('forbidden');
          }
          const slug = self.apos.launder.string(req.body.slug);
          const _id = self.apos.launder.id(req.body._id);
          const criteria = { slug };
          if (_id) {
            criteria._id = { $ne: _id };
          }
          const doc = await self
            .find(req, criteria)
            .permission(false)
            .archived(null)
            .project({ slug: 1 })
            .toObject();
          if (doc) {
            throw self.apos.error('conflict');
          } else {
            return {
              available: true
            };
          }
        },
        // Fast bulk query for doc `ids` that the user is permitted to edit.
        //
        // IDs should be sent as an array in the `ids` property of the POST
        // request.
        //
        // The response object contains an `editable` array made up of
        // the ids of those documents in the original set that the user
        // is actually permitted to edit. Those the user cannot edit
        // are not included. The original order is preserved.
        //
        // This route is a POST route because large numbers of ids
        // might not be accepted as a query string.
        async editable(req) {
          if (!req.user) {
            throw self.apos.error('notfound');
          }
          const ids = self.apos.launder.ids(req.body.ids);
          if (!ids.length) {
            return {
              editable: []
            };
          }
          const found = await self.apos.doc.find(req, {
            _id: {
              $in: ids
            }
          }).project({ _id: 1 }).permission('edit').toArray();
          return {
            editable: self.apos.util.orderById(ids, found).map(doc => doc._id)
          };
        }
      }
    };
  },
  handlers(self) {
    return {
      '@apostrophecms/doc-type:beforeInsert': {
        setLocaleAndMode(req, doc, options) {
          const manager = self.getManager(doc.type);
          if (!manager.isLocalized()) {
            return;
          }

          if (doc._id) {
            const [ _id, locale, mode ] = doc._id.split(':');
            doc.aposLocale = `${locale}:${mode}`;
            doc.aposMode = mode;
            return;
          }

          const [ locale, mode ] = doc.aposLocale
            ? doc.aposLocale.split(':')
            : [ req.locale, req.mode ];

          doc.aposLocale = `${locale}:${mode}`;
          doc.aposMode = mode;
        },
        testPermissionsAndAddIdAndCreatedAt(req, doc, options) {
          self.testInsertPermissions(req, doc, options);
          const manager = self.getManager(doc.type);
          if (doc._id && manager.isLocalized()) {
            if (!doc.aposDocId) {
              const components = doc._id.split(':');
              if (components.length < 3) {
                throw new Error('If you supply your own _id it must end with :locale:mode, like :en:published');
              }
              doc.aposDocId = components[0];
              doc.aposLocale = `${components[1]}:${components[2]}`;
            }
          }
          if (!doc.aposDocId) {
            doc.aposDocId = self.apos.util.generateId();
          }
          if (!doc._id) {
            if (!doc.aposLocale) {
              if (manager.isLocalized()) {
                doc.aposLocale = `${req.locale}:${req.mode}`;
              }
            }
            if (doc.aposLocale) {
              doc._id = `${doc.aposDocId}:${doc.aposLocale}`;
            } else {
              doc._id = doc.aposDocId;
            }
          }
          doc.metaType = 'doc';
          doc.createdAt = new Date();
          if (doc.archived == null) {
            // Not always in the schema, so ensure it's true or false
            // to simplify queries and indexing
            doc.archived = false;
          }
        },
        // Once the document has its `aposDocId`, before other handlers can
        // save anything else (see `getAiFields`)
        claimAiFields(req, doc) {
          claimAiFields(req, doc);
        },
        // Makes using our model APIs directly less tedious
        ensureAreaAndWidgetIds(req, doc, options) {
          self.apos.area.walk(doc, area => {
            if (!area._id) {
              area._id = self.apos.util.generateId();
            }
            for (const item of (area.items || [])) {
              if (!item._id) {
                item._id = self.apos.util.generateId();
              }
            }
          });
        }
      },
      '@apostrophecms/doc-type:beforeDelete': {
        testPermissions(req, doc, options) {
          if (!(options.permissions === false)) {
            if (!self.apos.permission.can(req, 'delete', doc)) {
              throw self.apos.error('forbidden');
            }
          }
        }
      },
      '@apostrophecms/doc-type:beforePublish': {
        testPermissions(req, info) {
          if (info.options.permissions !== false) {
            if (!self.apos.permission.can(
              req,
              info.options.autopublishing ? 'edit' : 'publish',
              info.draft
            )) {
              throw self.apos.error('forbidden');
            }
          }
        }
      },
      '@apostrophecms/doc-type:beforeSave': {
        ensureSlugSortifyAndUpdatedAt(req, doc, options) {
          const manager = self.getManager(doc.type);
          manager.ensureSlug(doc);
          _.each(manager.schema, function (field) {
            if (field.sortify) {
              doc[field.name + 'Sortified'] = self.apos.util.sortify(
                doc[field.name]
                  ? doc[field.name]
                  : ''
              );
            }
          });
          if (options.setUpdatedAtAndBy !== false) {
            const date = new Date();
            doc.updatedAt = date;
            doc.cacheInvalidatedAt = date;
            doc.updatedBy = req.user
              ? {
                _id: req.user._id,
                title: req.user.title || null,
                username: req.user.username
              }
              : {
                username: 'ApostropheCMS'
              };
          }
        },
        deduplicateWidgetIds(req, doc, options) {
          this.deduplicateWidgetIds(doc);
        }
      },
      '@apostrophecms/doc-type:afterInsert': {
        async ensureDraftExists(req, doc, options) {
          const manager = self.getManager(doc.type);
          if (!manager.isLocalized()) {
            return;
          }
          if (self.isDraft(doc)) {
            return;
          }
          const draftLocale = doc.aposLocale.replace(':published', ':draft');
          const draftId = `${doc.aposDocId}:${draftLocale}`;
          if (await self.db.findOne({
            _id: draftId
          }, {
            projection: {
              _id: 1
            }
          })) {
            return;
          }
          const lastPublishedAt = doc.createdAt || new Date();
          const draft = {
            ...doc,
            _id: draftId,
            aposLocale: draftLocale,
            lastPublishedAt
          };
          // The draft copy, and its republication when the type publishes
          // automatically, are side effects of this insert, which records
          // its own version
          const draftReq = req.clone({ aposSkipVersion: true });
          await manager.insertDraftOf(draftReq, doc, draft, options);
          // Published doc must know it is published, otherwise various bugs
          // ensue
          return self.apos.doc.db.updateOne({
            _id: doc._id
          }, {
            $set: {
              lastPublishedAt
            }
          });
        }
      },
      fixUniqueError: {
        async fixUniqueSlug(req, doc) {
          doc.slug += Math.floor(Math.random() * 10).toString();
        }
      },
      '@apostrophecms/doc-type:beforeUpdate': {
        claimAiFields(req, doc) {
          claimAiFields(req, doc);
        },
        async checkPermissionsBeforeUpdate(req, doc, options) {
          if (options.permissions !== false) {
            if (!self.apos.permission.can(req, 'edit', doc)) {
              throw new Error('forbidden');
            }
          }
        }
      },
      '@apostrophecms/version:unversionedFields': {
        baseUnversionedFields(req, doc, fields) {
          fields.push('visibility');
        }
      },
      '@apostrophecms/doc-type:afterDelete': {
        // Deleting a draft implies deleting the document completely, since
        // a draft must always exist, so the published copy goes with it.
        async deleteOtherModes(req, doc, options) {
          if (doc.aposLocale && doc.aposLocale.endsWith(':draft')) {
            await cleanup('published');
            await self.emit('afterAllModesDeleted', req, doc, options);
          }
          async function cleanup(mode) {
            const peer = await self.apos.doc.db.findOne({
              _id: doc._id.replace(/:[\w]+$/, `:${mode}`)
            });
            if (peer) {
              const manager = peer.slug.startsWith('/') ? self.apos.page : self.getManager(peer.type);
              await manager.delete(req, peer, options);
            }
          }
        }
      }
    };
  },
  methods(self) {
    // On a request marked with `req.aposSaveMarker`, an object of the
    // caller's own, emits `afterSaveSettled` via the doc type manager once an
    // insert or update is done, every `after*` handler included. Handlers
    // receive `(req, doc, settled)`:
    //
    // - `marker`: `req.aposSaveMarker`
    // - `before`: the stored document when this save started, `null` for an
    //   insert
    // - `after`: the stored document now
    // - `toolCall`: the AI tool call that saved, `{ id, name }`, if any
    // - `drops`: what the save flag healed in this document (see
    //   `checkLosslessPatch` in the schema module), else `[]`
    // - `options`: the save's options
    //
    // Several saves of one document in one request chain: each `before` is
    // the previous `after`. A save of the document from the handlers of a
    // save of it (an archive deduplicating the slug) is part of that save:
    // it reads and emits nothing of its own. Unmarked requests emit nothing
    // and read nothing
    async function emitSaveSettled(req, doc, options, before) {
      const marker = req.aposSaveMarker;
      if (!marker) {
        return;
      }
      await self.getManager(doc.type).emit('afterSaveSettled', req, doc, {
        marker,
        before,
        after: await self.db.findOne({ _id: doc._id }),
        toolCall: req.aposAiToolCall,
        drops: req.aposHealedDrops?.[doc._id] || [],
        options
      });
    }

    // Whether a save of the document `_id` on `req` is one that settles:
    // the request is marked and no save of the document is under way on it.
    // Such a save is under way until `endSettling`
    function startSettling(req, _id) {
      if (!req.aposSaveMarker) {
        return false;
      }
      // Shared with the clones its handlers make
      req.aposSettling ||= new Set();
      if (req.aposSettling.has(_id)) {
        return false;
      }
      req.aposSettling.add(_id);
      return true;
    }

    function endSettling(req, _id) {
      req.aposSettling.delete(_id);
    }

    return {
      // `pairs` is an array of arrays, each containing an old _id
      // and a new _id that should replace it.
      //
      // `aposDocId` is implicitly updated, `path` is updated if a page,
      // and all references found in relationships are updated via reverse
      // relationship id lookups, after which attachment references are updated.
      // This is a slow operation, which is why this method should be called
      // only by migrations and tasks that remedy an unexpected situation. _id
      // is meant to be an immutable property, this method is a workaround for
      // situations like a renamed locale or a replication bug fix.
      //
      // If `keep` is set to `'old'` the old document's content wins
      // in the event of a conflict. If `keep` is set to `'new'` the
      // new document's content wins in the event of a conflict.
      // If `keep` is not set, a `conflict` error is thrown in the
      // event of a conflict.
      //
      // If `skipReplace` is set to `true`, the method will not attempt to
      // remove the old document, but will still update the new document. The
      // new _id for each pair will be used for retrieving the "existing"
      // document in this case.
      //
      // Emits `afterChangeDocIds` with `pairs` and `{ keep, skipReplace }`
      // once every document is rewritten.

      async changeDocIds(pairs, { keep, skipReplace = false } = {}) {
        let renamed = 0;
        let kept = 0;
        // Get page paths up front so we can avoid multiple queries when working
        // on path changes
        const pages = await self.apos.doc.db.find({
          path: { $exists: 1 },
          slug: /^\//
        }).project({
          path: 1
        }).toArray();
        for (const pair of pairs) {
          const [ from, to ] = pair;
          const oldAposDocId = from.split(':')[0];
          const existing = await self.apos.doc.db
            .findOne({ _id: skipReplace ? to : from });
          if (!existing) {
            throw self.apos.error('notfound');
          }
          const replacement = klona(existing);
          if (!skipReplace) {
            await self.apos.doc.db.removeOne({ _id: from });
          }
          replacement._id = to;
          const parts = to.split(':');
          replacement.aposDocId = parts[0];
          // Watch out for nonlocalized types, don't set aposLocale for them
          if (parts.length > 1) {
            replacement.aposLocale = parts.slice(1).join(':');
          }
          const isPage = self.apos.page.isPage(existing);
          if (isPage) {
            const moved = { path: existing.path };
            self.replaceDocIdReferences(moved, {
              oldId: oldAposDocId,
              newId: replacement.aposDocId
            });
            replacement.path = moved.path;
          }
          try {
            if (!skipReplace) {
              await self.apos.doc.db.insertOne(replacement);
              renamed++;
            }
          } catch (e) {
            // First reinsert old doc to prevent content loss on new doc insert
            // failure
            await self.apos.doc.db.insertOne(existing);
            if (!self.apos.doc.isUniqueError(e)) {
              // We cannot fix this error
              throw e;
            }
            const existingReplacement = await self.apos.doc.db
              .findOne({ _id: replacement._id });
            if (!existingReplacement) {
              // We don't know the cause of this error
              throw e;
            }
            if (keep === 'new') {
              // New content already exists in new locale, delete old locale
              // and keep new
              await self.apos.doc.db.removeOne({ _id: existing._id });
              kept++;
            } else if (keep === 'old') {
              // We want to keep the old content, but with the new
              // identifiers. Once again we need to remove the old doc first
              // to cut down on conflicts
              try {
                await self.apos.doc.db.deleteOne({ _id: existing._id });
                await self.apos.doc.db.deleteOne({ _id: replacement._id });
                await self.apos.doc.db.insertOne(replacement);
                renamed++;
              } catch (e) {
                // Reinsert old doc to prevent content loss on new doc insert
                // failure
                await self.apos.doc.db.insertOne(existing);
                throw e;
              }
              kept++;
            } else {
              throw self.apos.error('conflict');
            }
          }
          if (isPage && !skipReplace) {
            for (const page of pages) {
              // Updates the snapshot too, so a later pair reads the new path
              const moved = self.replaceDocIdReferences(page, {
                oldId: oldAposDocId,
                newId: replacement.aposDocId
              });
              if (moved) {
                await self.apos.doc.db.updateOne({
                  _id: page._id
                }, {
                  $set: {
                    path: page.path
                  }
                });
              }
            }
          }
          if (existing.relatedReverseIds?.length) {
            const relatedDocs = await self.apos.doc.db.find({
              aposDocId: { $in: existing.relatedReverseIds }
            }).toArray();
            for (const doc of relatedDocs) {
              self.replaceDocIdReferences(doc, {
                oldId: oldAposDocId,
                newId: replacement.aposDocId
              });
              await self.apos.doc.db.replaceOne({
                _id: doc._id
              }, doc);
            }
          }
        }
        await self.emit('afterChangeDocIds', pairs, {
          keep,
          skipReplace
        });
        await self.apos.attachment.recomputeAllDocReferences();
        return {
          renamed,
          kept
        };
      },
      // Replace the document id `oldId` (an `aposDocId`) with `newId` wherever
      // `doc` refers to it: as a segment of its page `path`, as a value at any
      // depth, and as an object key at any depth, such as the `fields` storage
      // of a relationship. A key already named `newId` is overwritten. Mutates
      // `doc` and returns whether anything changed.
      replaceDocIdReferences(doc, { oldId, newId }) {
        // A locale rename keeps the id
        if (oldId === newId) {
          return false;
        }
        let changed = false;
        if (typeof doc.path === 'string') {
          const path = doc.path
            .split('/')
            .map(segment => (segment === oldId) ? newId : segment)
            .join('/');
          if (path !== doc.path) {
            doc.path = path;
            changed = true;
          }
        }
        replace(doc);
        return changed;

        function replace(value) {
          if (!value || (typeof value !== 'object')) {
            return;
          }
          for (let key of Object.keys(value)) {
            if (key === oldId) {
              value[newId] = value[oldId];
              delete value[oldId];
              key = newId;
              changed = true;
            }
            if (value[key] === oldId) {
              value[key] = newId;
              changed = true;
            } else {
              replace(value[key]);
            }
          }
        }
      },
      async enableCollection() {
        self.db = await self.apos.db.collection('aposDocs');
      },
      // Detect whether the database is brand new (zero documents).
      // This can't be done later because after this point init()
      // functions are permitted to insert documents
      async detectNew() {
        const existing = await self.db.countDocuments();
        return !existing;
      },
      async createSlugIndex() {
        const params = self.getSlugIndexParams();
        return self.db.createIndex(params, { unique: true });
      },
      getSlugIndexParams() {
        return {
          slug: 1,
          aposLocale: 1
        };
      },
      getPathLevelIndexParams() {
        return {
          path: 1,
          level: 1,
          aposLocale: 1
        };
      },
      async createIndexes() {
        await self.db.createIndex({
          type: 1,
          aposLocale: 1
        }, {});
        await self.createSlugIndex();
        await self.db.createIndex({
          titleSortified: 1,
          aposLocale: 1
        }, {});
        await self.db.createIndex({
          updatedAt: -1,
          aposLocale: 1
        }, {});
        await self.db.createIndex({
          relatedReverseIds: 1,
          aposLocale: 1
        }, {});
        await self.db.createIndex({ 'advisoryLock._id': 1 }, {});
        await self.createTextIndex();
        await self.db.createIndex({ parkedId: 1 }, {});
        await self.db.createIndex({
          submitted: 1,
          aposLocale: 1
        });
        await self.db.createIndex({
          type: 1,
          aposDocId: 1,
          aposLocale: 1
        });
        await self.db.createIndex({
          aposDocId: 1,
          aposLocale: 1
        });
        await self.createPathLevelIndex();
      },
      async createTextIndex() {
        try {
          return await attempt();
        } catch (e) {
          // We are experiencing what may be a mongodb bug in which these
          // indexes have different weights than expected and the createIndex
          // call fails. If this happens drop and recreate the text index
          if (e.toString().match(/different options/)) {
            self.apos.util.warn('Text index has unexpected weights or other misconfiguration, reindexing');
            await self.db.dropIndex('highSearchText_text_lowSearchText_text_title_text_searchBoost_text');
            return await attempt();
          } else {
            throw e;
          }
        }
        function attempt() {
          return self.db.createIndex({
            highSearchText: 'text',
            lowSearchText: 'text',
            title: 'text',
            searchBoost: 'text'
          }, {
            default_language: self.options.searchLanguage || 'none',
            weights: {
              title: 100,
              searchBoost: 150,
              highSearchText: 10,
              lowSearchText: 2
            }
          });
        }
      },
      async createPathLevelIndex() {
        const params = self.getPathLevelIndexParams();
        return self.db.createIndex(params, {});
      },

      // Returns a query based on the permissions
      // associated with the given request. You can then
      // invoke chainable query builders like `.project()`,
      // `limit()`, etc. to alter the query before ending
      // the chain with an awaitable method like `toArray()`
      // to obtain documents.
      //
      // `req` determines what documents the user is allowed
      // to see. `criteria` is a MongoDB criteria object,
      // see the MongoDB documentation for basics on this.
      // If an `options` object is present, query builder
      // methods with the same name as each property are
      // invoked, with the value of that property. This is
      // an alternative to chaining methods.
      //
      // This method returns a query, not docs! You
      // need to chain it with toArray() or other
      // query methods and await the result:
      //
      // await apos.doc.find(req, { type: 'foobar' }).toArray()

      find(req, criteria = {}, options = {}) {
        return self.apos.modules['@apostrophecms/any-doc-type']
          .find(req, criteria, options);
      },

      // **Most often you will insert or update docs via the
      // insert and update methods of the appropriate doc manager.**
      // This method is for implementation use in those objects,
      // and for times when you wish to explicitly bypass type-specific
      // lifecycle events.
      //
      // Insert the given document. If the slug is not
      // unique it is made unique. `beforeInsert`, `beforeSave`, `afterInsert`
      // and `afterSave` events are emitted via the appropriate doc type
      // manager, then awaited. They receive `(req, doc, options)`.
      // On a marked request `afterSaveSettled` follows once they are all
      // done (see `emitSaveSettled` above `methods`).
      //
      // Returns the inserted document.
      //
      // If the slug property is not set, the title
      // property is converted to a slug. If neither
      // property is set, an error is thrown.
      //
      // The `edit-type-name` permission is checked based on
      // doc.type.
      //
      // If a unique key error occurs, the `@apostrophecms/doc:fixUniqueError`
      // event is emitted and the doc is passed to all handlers.
      // Modify the document to fix any properties that may need to be
      // more unique due to a unique index you have added. It is
      // not possible to know which property was responsible. This method
      // takes care of the slug property directly.
      //
      // The `options` object may be omitted completely.
      //
      // If `options.permissions` is set explicitly to
      // `false`, permissions checks are bypassed.
      async insert(req, doc, options) {
        const telemetry = self.apos.telemetry;
        return telemetry.startActiveSpan(`model:${doc.type}:insert`, async (span) => {
          span.setAttribute(SemanticAttributes.CODE_FUNCTION, 'insert');
          span.setAttribute(SemanticAttributes.CODE_NAMESPACE, self.__meta.name);
          span.setAttribute(telemetry.Attributes.TARGET_NAMESPACE, doc.type);
          span.setAttribute(telemetry.Attributes.TARGET_FUNCTION, 'insert');

          let settles = false;
          try {
            options = options || {};
            const m = self.getManager(doc.type);
            await m.emit('beforeInsert', req, doc, options);
            await m.emit('beforeSave', req, doc, options);

            await telemetry.startActiveSpan(`db:${doc.type}:insert`, async (spanInsert) => {
              spanInsert.setAttribute(SemanticAttributes.CODE_FUNCTION, 'insertBody');
              spanInsert.setAttribute(
                SemanticAttributes.CODE_NAMESPACE, self.__meta.name
              );
              spanInsert.setAttribute(telemetry.Attributes.TARGET_NAMESPACE, doc.type);
              spanInsert.setAttribute(telemetry.Attributes.TARGET_FUNCTION, 'insert');
              try {
                const result = await self.insertBody(req, doc, options);
                spanInsert.setStatus({ code: telemetry.api.SpanStatusCode.OK });
                return result;
              } catch (e) {
                telemetry.handleError(spanInsert, e);
                throw e;
              } finally {
                spanInsert.end();
              }
            }, span, {});

            settles = startSettling(req, doc._id);
            await m.emit('afterInsert', req, doc, options);
            await m.emit('afterSave', req, doc, options);
            // TODO: Remove `afterLoad` in next major version. Deprecated.
            await m.emit('afterLoad', req, [ doc ]);
            if (settles) {
              endSettling(req, doc._id);
              settles = false;
              await emitSaveSettled(req, doc, options, null);
            }
            span.setStatus({ code: telemetry.api.SpanStatusCode.OK });
            return doc;
          } catch (err) {
            telemetry.handleError(span, err);
            throw err;
          } finally {
            if (settles) {
              endSettling(req, doc._id);
            }
            span.end();
          }
        });
      },
      // Updates the given document. If the slug is not
      // unique it is made unique. `beforeUpdate`, `beforeSave`,
      // `afterUpdate` and `afterSave` events are emitted
      // via the appropriate doc type manager, then on a marked request
      // `afterSaveSettled` (see `emitSaveSettled` above `methods`).
      //
      // The second argument must be the document itself.
      // `$set`, `$inc`, etc. are NOT available via
      // this interface. This simplifies the implementation
      // of permissions and workflow. If you need to
      // update an object, find it first and then update it.
      //
      // Returns the updated doc.
      //
      // If a unique key error occurs, the `@apostrophecms/doc:fixUniqueError`
      // event is emitted and the doc is passed to all handlers.
      // Modify the document to fix any properties that may need to be
      // more unique due to a unique index you have added. It is
      // not possible to know which property was responsible. This method
      // takes care of the slug property directly.
      //
      // The `options` object may be omitted completely.
      //
      // If `options.permissions` is set explicitly to
      // `false`, permissions checks are bypassed.
      async update(req, doc, options) {
        const telemetry = self.apos.telemetry;
        return telemetry.startActiveSpan(`model:${doc.type}:update`, async (span) => {
          span.setAttribute(SemanticAttributes.CODE_FUNCTION, 'update');
          span.setAttribute(SemanticAttributes.CODE_NAMESPACE, self.__meta.name);
          span.setAttribute(telemetry.Attributes.TARGET_NAMESPACE, doc.type);
          span.setAttribute(telemetry.Attributes.TARGET_FUNCTION, 'update');

          let settles = startSettling(req, doc._id);
          try {
            options = options || {};
            const m = self.getManager(doc.type);
            const before = settles
              ? await self.db.findOne({ _id: doc._id })
              : null;
            await m.emit('beforeUpdate', req, doc, options);
            await m.emit('beforeSave', req, doc, options);

            await telemetry.startActiveSpan(`db:${doc.type}:update`, async (spanUpdate) => {
              spanUpdate.setAttribute(SemanticAttributes.CODE_FUNCTION, 'updateBody');
              spanUpdate.setAttribute(
                SemanticAttributes.CODE_NAMESPACE, self.__meta.name
              );
              spanUpdate.setAttribute(telemetry.Attributes.TARGET_NAMESPACE, doc.type);
              spanUpdate.setAttribute(telemetry.Attributes.TARGET_FUNCTION, 'update');
              try {
                const result = await self.updateBody(req, doc, options);
                spanUpdate.setStatus({ code: telemetry.api.SpanStatusCode.OK });
                return result;
              } catch (e) {
                telemetry.handleError(spanUpdate, e);
                throw e;
              } finally {
                spanUpdate.end();
              }
            }, span, {});

            await m.emit('afterUpdate', req, doc, options);
            await m.emit('afterSave', req, doc, options);
            // TODO: Remove `afterLoad` in next major version. Deprecated.
            await m.emit('afterLoad', req, [ doc ]);
            if (settles) {
              endSettling(req, doc._id);
              settles = false;
              await emitSaveSettled(req, doc, options, before);
            }
            span.setStatus({ code: telemetry.api.SpanStatusCode.OK });
            return doc;
          } catch (err) {
            telemetry.handleError(span, err);
            throw err;
          } finally {
            if (settles) {
              endSettling(req, doc._id);
            }
            span.end();
          }
        });
      },

      // True delete. To place a document in the archive,
      // update the archived property (for a piece) or move it
      // to be a child of the archive (for a page). True delete
      // cannot be undone.
      //
      // This operation ignores the locale and mode of `req`
      // in favor of the actual document's locale and mode.
      async delete(req, doc, options = {}) {
        const m = self.getManager(doc.type);
        await m.emit('beforeDelete', req, doc, options);
        await self.deleteBody(req, doc, options);
        await m.emit('afterDelete', req, doc, options);
      },

      // Publish the given draft. If `options.permissions` is explicitly
      // set to `false`, permissions checks are bypassed.
      async publish(req, draft, options = {}) {
        const m = self.getManager(draft.type);
        return m.publish(req, draft, options);
      },

      // Unpublish a given document.
      async unpublish(req, doc) {
        const m = self.getManager(doc.type);
        return m.unpublish(req, doc);
      },

      // Revert to the previously published content, or if
      // already equal to the previously published content, to the
      // publication before that. Returns `false` if the draft
      // cannot be reverted any further.
      async revert(req, draft) {
        const m = self.getManager(draft.type);
        return m.revert(req, draft);
      },

      // Recursively visit every property of a doc,
      // invoking an iterator function for each one. Optionally
      // deletes properties.
      //
      // The `_originalWidgets` property and its subproperties
      // are not walked because they are temporary information
      // present only to preserve widgets during save operations
      // performed by users without permissions for those widgets.
      //
      // The second argument must be a function that takes
      // an object, a key, a value, a "dot path" and an
      // array containing the ancestors of this property
      // (beginning with the original `doc` and including
      // "object") and explicitly returns `false` if that property
      // should be discarded. If any other value is returned the
      // property remains.
      //
      // Remember, keys can be numbers; toString() is
      // your friend.
      //
      // If the original object looks like:
      //
      // { a: { b: 5 } }
      //
      // Then when the iterator is invoked for b, the
      // object will be { b: 5 }, the key
      // will be `b`, the value will be `5`, the dotPath
      // will be the string `a.b`, and ancestors will be
      // [ { a: { b: 5 } } ].
      walk(doc, iterator) {
        return walkBody(doc, iterator, undefined, []);
        function walkBody(doc, iterator, _dotPath, _ancestors) {
          if (_ancestors.includes(doc)) {
            // No infinite loops on circular references
            return;
          }
          // Don't use concat, doc can be an array in which case
          // it is important to preserve the nesting
          _ancestors = [ ..._ancestors, doc ];
          if (_dotPath !== undefined) {
            _dotPath += '.';
          } else {
            _dotPath = '';
          }
          const remove = [];
          for (const key in doc) {
            const __dotPath = _dotPath + key.toString();
            const ow = '_originalWidgets';
            if (__dotPath === ow || __dotPath.substring(0, ow.length) === ow + '.') {
              continue;
            }
            if (iterator(doc, key, doc[key], __dotPath, _ancestors) === false) {
              remove.push(key);
            } else {
              const val = doc[key];
              if (typeof val === 'object') {
                walkBody(val, iterator, __dotPath, _ancestors);
              }
            }
          }
          for (const key of remove) {
            delete doc[key];
          }
        }
      },
      // Retry the given "actor" async function until it
      // does not yield a MongoDB error related to
      // unique indexes. The actor is not passed
      // any arguments and it will be awaited. If
      // an error related to uniqueness does occur, this module emits the
      // `fixUniqueError` event with `req, doc` before
      // the next retry. This is your opportunity to
      // tweak properties relating to unique indexes
      // this module does not know about.
      //
      // Passes on the return value of `actor`.
      //
      // Will make no more than 20 attempts, which statistically eliminates
      // any chance we just didn't try hard enough while avoiding
      // an infinite loop if the unique key error is due to a property
      // there is no handling for.
      async retryUntilUnique(req, doc, actor) {
        const maxAttempts = 20;
        let attempt = 0;
        let firstError;
        while (true) {
          try {
            return await actor();
          } catch (err) {
            if (!self.isUniqueError(err)) {
              throw err;
            }
            // fixUniqueError handlers adjust slug-like properties. Nothing
            // can make an _id unique, so retrying repeats the same failure.
            if (self.isIdUniqueError(err)) {
              throw err;
            }
            if (!firstError) {
              firstError = err;
            }
            attempt++;
            if (attempt === maxAttempts) {
              // Odds are now 1 in 100000000000000000000 that it is really due
              // to a duplicate path or slug; a far more likely explanation is
              // that another docFixUniqueError handler is needed to address
              // an additional property that has to be unique. Report the
              // original error to avoid confusion ("ZOMG, what are all these
              // digits!")
              firstError.aposAddendum = 'retryUntilUnique failed, most likely you need another docFixUniqueError method to handle another property that has a unique index, reporting original error';
              throw firstError;
            }
            await self.emit('fixUniqueError', req, doc);
          }
        }
      },
      // Called by an `@apostrophecms/doc-type:insert` event handler to confirm
      // that the user has the appropriate permissions for the doc's type and
      // content.
      testInsertPermissions(req, doc, options) {
        if (options.permissions !== false) {
          if (!self.apos.permission.can(req, 'create', doc)) {
            throw self.apos.error('forbidden');
          }
        }
      },
      // Do not call this yourself, it is called
      // by .update(). You will usually want to call the
      // update method of the appropriate doc type manager instead:
      //
      // self.apos.doc.getManager(doc.type).update(...)
      //
      // You may override this method to change the implementation.
      async updateBody(req, doc, options) {
        const manager = self.apos.doc.getManager(doc.type);
        if (manager.isLocalized(doc.type)) {
          // Performance hit now at write time is better than inaccurate
          // indicators of which docs are modified later (per Ben)
          if (doc.aposLocale.endsWith(':draft') && (options.setModified !== false)) {
            doc.modified = await manager.isModified(req, doc);
          }
        }
        const result = await self.retryUntilUnique(req, doc, async () => {
          return self.db.replaceOne({ _id: doc._id }, self.apos.util.clonePermanent(doc));
        });
        if (manager.isLocalized(doc.type)) {
          if (doc.aposLocale.endsWith(':published')) {
            // The reverse can happen too: published changes
            // (for instance because a move operation gets
            // repeated on it) and draft is no longer out of sync
            const modified = await manager.isModified(req, doc);
            await self.apos.doc.db.updateOne({
              _id: doc._id.replace(':published', ':draft')
            }, {
              $set: {
                modified
              }
            });
          }
        }
        return result;
      },

      async deleteBody(req, doc, options) {
        if ((options.permissions !== false) && (!self.apos.permission.can(req, 'delete', doc))) {
          throw self.apos.error('forbidden');
        }
        return self.db.removeOne({
          _id: doc._id
        });
      },

      // Insert the given document. Called by `.insert()`. You will usually
      // want to call the insert method of the appropriate doc type manager
      // instead:
      //
      // ```javascript
      // self.apos.doc.getManager(doc.type).insert(...)
      // ```
      //
      // However you can override this method to alter the
      // implementation.
      async insertBody(req, doc, options) {
        const manager = self.apos.doc.getManager(doc.type);
        if (manager.isLocalized(doc.type) && doc.aposLocale.endsWith(':draft')) {
          // We are inserting the draft for the first time so it is always
          // different from the published, which won't exist yet. An exception
          // is when the published doc is inserted first (like a parked page)
          // in which case setModified: false will be passed in
          if (options.setModified !== false) {
            doc.modified = true;
          }
        }
        if (!doc.visibility) {
          // If the visibility property has been removed from the schema
          // (images and files), make sure public queries can still match this
          // type
          doc.visibility = 'public';
        }
        return self.retryUntilUnique(req, doc, async function () {
          return self.db.insertOne(self.apos.util.clonePermanent(doc));
        });
      },
      // Set meta data for a given field, that will be live under `aposMeta`
      // doc property. It returns the path to the meta property without the
      // key. See `getMetaPath` method for more information.
      //
      // Signature:
      // `apos.doc.setMeta(doc, namespace, [subobject], ...pathComponents, key,
      // value);` where arguments are as follows: - `doc`: the document to
      // attach the meta property to. - `namespace`: the namespace of the meta
      // property, by convention the module name that is setting the meta
      // property. - `subobject`: (optional) the name of the field subobject
      // (e.g. array item, widget, or any other field type object that have
      // `_id` property). This argument dictates how `pathComponents` are
      // interpreted. If `subobject` is not provided, `pathComponents` are
      // interpreted as a path starting from `doc`. If `subobject` is provided,
      // `pathComponents` are interpreted as a relative path from the
      // `subobject` field. - `pathComponents`: the dot path to the field value.
      // It can be any number of strings with or without dot-separated
      // components. If `subobject` is provided, `pathComponents` are
      // interpreted as a relative path from the `subobject` field. If
      // `subobject` is not provided, `pathComponents` are interpreted as a
      // top-level path. `pathComponents` is optional when `subobject` field is
      // provided. This way you can set a meta property directly for e.g. array
      // or widget field. See examples below. - `key`: the key of the meta
      // property. Should be a string. Dot-path is not supported, dots will be
      // treated as part of the key. It's prefixed automatically with the
      // `namespace` (`namespace:key`) to avoid conflicts with other modules. -
      // `value`: the value of the meta property. Can be any JSON-serializable
      // value.
      //
      // The document field metadata can be consumed by admin UI components. See
      // `schema.addFieldMetadataComponent()` method for more information.
      //
      // Examples:
      // - Set value of a top-level meta property of a generic field (e.g.
      // string, number, boolean, etc.): `apos.doc.setMeta(doc, 'my-module',
      // 'title', 'myMetaKey', 'myMetaValue');`
      //
      // - Set value of a top-level meta property of an object field (can be
      //   further nested):
      // `apos.doc.setMeta(
      // doc,
      // 'my-module',
      // 'address',
      // 'city',
      // 'myMetaKey',
      // 'myMetaValue'
      // );`
      //
      // - Set value of a meta property of a field inside of an array field
      // type:

      // `apos.doc.setMeta(doc, 'my-module', arrayItemObject, 'city',
      // 'myMetaKey', 'myMetaValue');`
      //
      // - Set value of a meta property of a rich text widget
      // `apos.doc.setMeta(doc, 'my-module', widgetObject, 'myMetaKey',
      // 'myMetaValue');`
      //
      // - Dots in the `key` are treated as part of the key, dots in
      // `pathComponents` are treated as dot-path and are not altered:

      // `apos.doc.setMeta(doc, 'my-module', 'address', 'city.name',
      // 'myMetaKey.with.dots', 'myMetaValue');`

      // will set
      // `doc.aposMeta.address.aposMeta.city.name['my-module:myMetaKey.with.dots']:
      // 'myMetaValue'`.
      setMeta(doc, namespace, ...pathArgsWithKeyAndValue) {
        if (!_.isPlainObject(doc) || !namespace) {
          throw self.apos.error('invalid', 'Valid document and namespace are required.', {
            cause: 'invalidArguments'
          });
        }

        const pathArgs = [ ...pathArgsWithKeyAndValue ];
        const value = pathArgs.pop();
        const key = pathArgs.pop();

        if (!key) {
          throw self.apos.error('invalid', 'Key and value are required.', {
            cause: 'invalidArguments'
          });
        }
        if (typeof key !== 'string') {
          throw self.apos.error('invalid', 'Key must be a string.', {
            cause: 'invalidArguments'
          });
        }

        const metaPath = self.getMetaPath(...pathArgs);
        const metaPathFull = `aposMeta.${metaPath}`;
        const nsKey = `${namespace}:${key}`;

        const existingValue = _.get(doc, metaPathFull) || {};
        existingValue[nsKey] = value;
        _.set(doc, metaPathFull, existingValue);

        return metaPath;
      },
      // Get meta data for a given field. It has exactly the same signature as
      // `setMeta` method, except the last `value` argument.
      getMeta(doc, namespace, ...pathArgsWithKey) {
        if (!doc || !namespace) {
          throw self.apos.error('invalid', 'Document and namespace are required.', {
            cause: 'invalidArguments'
          });
        }

        const pathArgs = [ ...pathArgsWithKey ];
        const key = pathArgs.pop();

        if (!key) {
          throw self.apos.error('invalid', 'Key and value are required.', {
            cause: 'invalidArguments'
          });
        }
        if (typeof key !== 'string') {
          throw self.apos.error('invalid', 'Key must be a string.', {
            cause: 'invalidArguments'
          });
        }
        const nsKey = `${namespace}:${key}`;

        return _.get(
          doc,
          `aposMeta.${self.getMetaPath(...pathArgs)}`
        )?.[nsKey];
      },
      // Remove meta data key for a given field. It has exactly the same
      // signature as `setMeta` method, except the last `value` argument. A
      // cleanup is performed to remove empty meta properties on each call.
      removeMeta(doc, namespace, ...pathArgsWithKey) {
        if (!doc || !namespace) {
          throw self.apos.error('invalid', 'Document and namespace are required.', {
            cause: 'invalidArguments'
          });
        }

        const pathArgs = [ ...pathArgsWithKey ];
        const key = pathArgs.pop();
        const metaPath = self.getMetaPath(...pathArgs);
        const metaPathFull = `aposMeta.${metaPath}`;

        if (!_.has(doc, metaPathFull)) {
          return;
        }

        if (!key) {
          throw self.apos.error('invalid', 'Key and value are required.', {
            cause: 'invalidArguments'
          });
        }
        if (typeof key !== 'string') {
          throw self.apos.error('invalid', 'Key must be a string.', {
            cause: 'invalidArguments'
          });
        }
        const nsKey = `${namespace}:${key}`;

        const existingValue = _.get(doc, metaPathFull) || {};
        delete existingValue[nsKey];
        _.set(doc, metaPathFull, existingValue);

        cleanup(doc.aposMeta, 'aposMeta');

        return metaPath;

        function cleanup(object, path) {
          if (_.isEmpty(object)) {
            _.unset(object, path);
            return true;
          }

          for (const key of Object.keys(object)) {
            if (key.includes(':')) {
              return false;
            }
            if (!_.isPlainObject(object[key])) {
              delete object[key];
              continue;
            }
            if (!cleanup(object[key], `${path}.${key}`)) {
              return false;
            }

            delete object[key];
          }

          return true;
        }
      },
      // Get all meta keys for a given field. It has exactly the same signature
      // as `setMeta` method, except no key/value should be provided.
      getMetaKeys(doc, namespace, ...pathArgs) {
        return Object.keys(
          _.get(
            doc,
            `aposMeta.${self.getMetaPath(...pathArgs)}`
          ) || {}
        )
          .filter(key => key.startsWith(`${namespace}:`))
          .map(key => key.replace(`${namespace}:`, ''));
      },
      // Get the meta path for a given field.
      // Signature:
      // `apos.doc.getMetaPath([subobject,] ...pathComponents);`
      // See `setMeta` for more information about `subobject` and
      // `pathComponents` arguments.
      //
      // Returns the path to the meta property without the namespace and key.
      // The returned path can be directly used to access or modify the meta
      // property. It's supported by all meta API methods.
      //
      // Example:
      // ```js
      // const path = apos.doc.getMetaPath(subobject, 'address', 'city',
      // 'name'); apos.doc.setMeta(doc, ns, path, 'myMetaKey', 'myMetaValue');
      // apos.doc.getMeta(doc, ns, path, 'myMetaKey'); apos.doc.removeMeta(doc,
      // ns, path, 'myMetaKey');
      getMetaPath(...pathArgs) {
        const args = pathArgs
          .filter(arg => typeof arg !== 'undefined' && arg !== null);

        let subObject;
        if (_.isPlainObject(args[0])) {
          subObject = args.shift();
        }

        if (args.some(arg => typeof arg !== 'string')) {
          throw self.apos.error('invalid', 'All path components must be strings.', {
            cause: 'invalidArguments'
          });
        }
        const pathComponents = args.join('.aposMeta.');

        if (!subObject && !pathComponents) {
          throw self.apos.error(
            'invalid',
            'You must provide at least a "subobject" or at least one "pathComponent" string.',
            { cause: 'invalidArguments' }
          );
        }

        if (subObject && !subObject._id) {
          throw self.apos.error(
            'invalid',
            'Provided subobject must have an _id property.',
            { cause: 'subObjectNoId' }
          );
        }

        if (!subObject) {
          return pathComponents;
        }

        const metaPath = [];
        metaPath.push(`@${subObject._id}`);
        if (pathComponents) {
          metaPath.push(`aposMeta.${pathComponents}`);
        }

        return metaPath.join('.');
      },

      // Given either an id (as a string) or a criteria
      // object, return a criteria object.
      idOrCriteria(idOrCriteria) {
        if (typeof idOrCriteria === 'object') {
          return idOrCriteria;
        } else {
          return { _id: idOrCriteria };
        }
      },
      // Is this MongoDB error related to uniqueness? Great for retrying on
      // duplicates. Used heavily by the pages module and no doubt will be by
      // other things.
      //
      // There are three error codes for this: 13596 ("cannot change _id of a
      // document") and 11000 and 11001 which specifically relate to the
      // uniqueness of an index. 13596 can arise on an upsert operation,
      // especially when the _id is assigned by the caller rather than by
      // MongoDB.
      //
      // IMPORTANT: you are responsible for making sure ALL of your unique
      // indexes are accounted for before retrying... otherwise an infinite loop
      // will likely result.
      isUniqueError(err) {
        if (!err) {
          return false;
        }
        return err.code === 13596 ||
          err.code === 11000 ||
          err.code === 11001;
      },
      // True if `err` is a unique index error naming `_id`. Adapters report the
      // offending key in `keyValue`; MongoDB also supplies `keyPattern`.
      isIdUniqueError(err) {
        if (!self.isUniqueError(err)) {
          return false;
        }
        const key = err.keyValue || err.keyPattern;
        return !!key && Object.hasOwn(key, '_id');
      },
      // Set the manager object corresponding
      // to a given doc type. Typically `manager`
      // is a module that subclasses `@apostrophecms/doc-type`
      // (or its subclasses `@apostrophecms/piece-type` and
      // `@apostrophecms/page-type`).
      setManager(type, manager) {
        self.managers[type] = manager;
      },
      // Returns an array of all of the doc types that have a registered
      // manager.
      getManaged() {
        return Object.keys(self.managers);
      },
      // Fetch the manager object corresponding to a given
      // doc type. The manager object provides methods such
      // as find() specific to that type.
      //
      // If no manager has been registered, this method will
      // return undefined. **All** doc types used in your project must
      // have a registered manager (hint: all subclasses of
      // pieces, the `data.global` doc, and page types registered
      // with `@apostrophecms/page` always have one).
      getManager(type) {
        return self.managers[self.normalizeType(type)];
      },
      // The content types: the managers of the page and piece types whose
      // documents editors and AI work with, in registration order. Leaves
      // out virtual types, which own no documents of their own (`virtual:
      // true`, such as the recently edited manager and the archive page),
      // and the placeholders for types in the database without a module.
      // `kind` is `page` or `piece` for one kind only
      getContentTypes({ kind } = {}) {
        const bases = {
          page: '@apostrophecms/page-type',
          piece: '@apostrophecms/piece-type'
        };
        if (kind && !bases[kind]) {
          throw self.apos.error('invalid', `kind must be "page" or "piece", not "${kind}"`);
        }
        const wanted = kind ? [ bases[kind] ] : Object.values(bases);
        return Object.values(self.managers).filter(manager => !manager.options.virtual &&
          wanted.some(base => self.apos.instanceOf(manager, base)));
      },
      // Removes the fields the user may not view (`viewPermission`) from
      // every document found at any depth in `value`, a REST API response:
      // documents loaded through relationships (including those in widgets,
      // array and object fields, and nested or reverse relationships), pages
      // in `_ancestors` and `_children`, etc. Each document is passed to the
      // `removeForbiddenFields` method of its own type's manager. Called for
      // every `apiRoutes` and `restApiRoutes` response. Values that are not
      // plain objects or arrays (strings, buffers, streams...) are left
      // alone. Modifies and returns `value`.
      removeForbiddenFieldsDeep(req, value) {
        const seen = new Set();
        walk(value);
        return value;
        function walk(value) {
          if (
            !value ||
            (typeof value !== 'object') ||
            seen.has(value) ||
            ArrayBuffer.isView(value) ||
            (typeof value.pipe === 'function')
          ) {
            return;
          }
          seen.add(value);
          if (Array.isArray(value)) {
            for (const item of value) {
              walk(item);
            }
            return;
          }
          if (value.metaType === 'doc') {
            self.getManager(value.type)?.removeForbiddenFields(req, value);
          }
          for (const item of Object.values(value)) {
            walk(item);
          }
        }
      },
      // Moves the virtual `_explicitSave`, `_restoreVersion` and `_ai`
      // properties of a document about to be saved to `req.aposExplicitSave`,
      // `req.aposRestoreVersion` and `req.aposAi`. Called on REST write bodies
      // and on localized documents after `beforeLocalize`.
      // `_explicitSave: true` marks a save the user asked for, not an autosave.
      // `_restoreVersion` is the `_id` of the version being restored.
      // `_ai: true` marks a save whose content was written by an AI tool.
      setSaveFlags(req, input) {
        if (!input || (typeof input !== 'object')) {
          return;
        }
        const explicitSave = self.apos.launder.boolean(input._explicitSave);
        const restoreVersion = self.apos.launder.id(input._restoreVersion);
        const ai = self.apos.launder.boolean(input._ai);
        delete input._explicitSave;
        delete input._restoreVersion;
        delete input._ai;
        // Read before the route by whoever wrote the fields (see
        // `launderOutside`), never saved
        delete input._outside;
        if (explicitSave) {
          req.aposExplicitSave = true;
        }
        if (restoreVersion) {
          req.aposRestoreVersion = restoreVersion;
        }
        if (ai) {
          req.aposAi = true;
        }
      },
      // The paths of the fields AI wrote in a save a person makes, when
      // `doc` is the document that save is of, else `null`. Code that
      // checked them sets `req.aposAiFields` (such as the assistant, from
      // `_outside`), never from a body as is: `title`, `seo.title`,
      // `@<widget or item _id>.<field>`, `@<_id>` for one written whole. They
      // belong to the first document whose save begins on `req`, in any mode,
      // not to another one its handlers save
      getAiFields(req, doc) {
        return (req.aposAiFields && (req.aposAiFieldsDocId === doc.aposDocId))
          ? req.aposAiFields
          : null;
      },
      // The virtual `_outside` of a REST write body: which fields an editor
      // saves were written into it from outside, such as by the assistant,
      // as the browser sends it: `{ tabId, parts: [{ marker, fields }] }`,
      // one part per `marker` the writer gave, `fields` their paths in the
      // document (`title`, `@<widget or item _id>.<field>`). Only the shape is
      // checked: a module that marks the save from it checks the markers are
      // its own. `null` when there is nothing usable
      launderOutside(outside) {
        if (!outside || (typeof outside !== 'object') || !Array.isArray(outside.parts)) {
          return null;
        }
        const parts = outside.parts
          .filter(part => part && (typeof part === 'object'))
          .map(part => ({
            marker: launderMarker(part.marker),
            fields: Array.isArray(part.fields)
              ? [
                ...new Set(part.fields
                  .map(field => self.apos.launder.string(field))
                  .filter(Boolean))
              ]
              : []
          }))
          .filter(part => part.marker && part.fields.length);
        return parts.length
          ? {
            tabId: self.apos.launder.string(outside.tabId),
            parts
          }
          : null;

        // A writer's marker: an object of strings
        function launderMarker(marker) {
          if (!marker || (typeof marker !== 'object') || Array.isArray(marker)) {
            return null;
          }
          const entries = Object.entries(marker)
            .filter(([ , value ]) => typeof value === 'string')
            .map(([ key, value ]) => [ key, self.apos.launder.string(value) ]);
          return entries.length ? Object.fromEntries(entries) : null;
        }
      },
      // The advisory lock a PATCH body asks for, as its `_advisoryLock`
      // gives it: `{ tabId, lock, force }`, `tabId` null when there is none.
      // Pass a `tabId` with `lock: true` to `lock`, with `lock: false` to
      // `unlock`
      getPatchLock(input) {
        const advisoryLock = input._advisoryLock;
        if (!advisoryLock || ((typeof advisoryLock) !== 'object')) {
          return {
            tabId: null,
            lock: false,
            force: false
          };
        }
        return {
          tabId: self.apos.launder.string(advisoryLock.tabId) || null,
          lock: self.apos.launder.boolean(advisoryLock.lock),
          force: self.apos.launder.boolean(advisoryLock.force)
        };
      },
      // Lock the given doc to a given `tabId`, such
      // that other calls to `apos.doc.lock` for that doc id will
      // fail unless they have the same `tabId`. If
      // `options.force` is true, any existing lock is
      // overwritten. The `options` argument may be
      // omitted entirely.
      //
      // You cannot lock a document that has not yet been inserted,
      // nor do you need to.
      //
      // If a lock cannot be obtained due to a conflict
      // a 'locked' error is thrown, with the `me: true` property if
      // the lock is held by the same user in another tab, or
      // `username` and `title` properties if the lock is held
      // by someone else. Other errors are thrown as appropriate.
      //
      // If you need to refresh a lock in order to avoid
      // expiration, just lock it again. As long as the tabId
      // is the same as the current lock holder you will receive
      // another successful response.
      //
      // `options.family` lets a lock share the slot of another lock
      // id of the same user, usually the browser tab that locks the
      // page in edit mode: `lock(req, doc, chatId, { family: tabId })`.
      // The family's own lock, and a free slot, are compatible; the
      // lock id becomes the slot's `member` and expires on its own.
      // While a member holds the slot the family's own lock calls
      // still succeed and refresh only the family, so a second id of
      // the same family is refused. `unlock` of the member hands the
      // slot back to the family, or clears it when the family
      // doesn't hold it. A `locked` error with `me: true` carries the
      // holder's `lockId`.
      //
      // This method will set the `advisoryLock` property of the
      // document both in the database and in the `doc` object
      // that you pass to it. This ensures it is present if you
      // follow this call up with an `update()` of the document.

      async lock(req, doc, tabId, options) {
        if (!options) {
          options = {};
        }
        if (!(req && req.res)) {
          // Use 'error' because this is always a code bug, not a bad
          // HTTP request, and the message should not be disclosed to the client
          throw self.apos.error('error', 'You forgot to pass req as the first argument');
        }
        if (!doc && doc._id) {
          throw self.apos.error('invalid', 'No doc was passed');
        }
        const _id = doc._id;
        if (!tabId) {
          throw self.apos.error('invalid', 'no tabId was passed');
        }
        const { family, force } = options;
        if (family === tabId) {
          throw self.apos.error('invalid', 'a lock cannot be its own family');
        }
        const username = req.user && req.user.username;
        const title = req.user && req.user.title;
        const now = new Date();
        const expired = { $lt: self.getAdvisoryLockExpiration() };
        const noLiveMember = {
          $or: [
            { 'advisoryLock.member': { $exists: 0 } },
            { 'advisoryLock.member.updatedAt': expired }
          ]
        };
        const free = {
          $or: [
            { advisoryLock: { $exists: 0 } },
            {
              $and: [
                { 'advisoryLock.updatedAt': expired },
                noLiveMember
              ]
            }
          ]
        };
        if (!family) {
          doc.advisoryLock = {
            username,
            title,
            _id: tabId,
            updatedAt: now
          };
          const takeOrRefresh = {
            $or: [
              free,
              {
                $and: [
                  { 'advisoryLock._id': tabId },
                  noLiveMember
                ]
              }
            ]
          };
          if (await attempt(force ? null : takeOrRefresh, {
            $set: {
              advisoryLock: doc.advisoryLock
            }
          })) {
            return;
          }
          // The family's own lock while a member holds the slot
          // refreshes the family only
          if (!force && await attempt({
            'advisoryLock._id': tabId,
            'advisoryLock.username': username
          }, {
            $set: {
              'advisoryLock.title': title,
              'advisoryLock.updatedAt': now
            }
          })) {
            doc.advisoryLock = (await getSlot()).advisoryLock;
            return;
          }
        } else {
          const member = {
            _id: tabId,
            updatedAt: now
          };
          // Join the family's lock, or refresh the membership
          if (!force && await attempt({
            'advisoryLock._id': family,
            'advisoryLock.username': username,
            $or: [
              { 'advisoryLock.member._id': tabId },
              ...noLiveMember.$or
            ]
          }, {
            $set: {
              'advisoryLock.member': member
            }
          })) {
            doc.advisoryLock = (await getSlot()).advisoryLock;
            return;
          }
          // A free slot: the family doesn't hold it, so releasing
          // the member clears it
          const slot = {
            username,
            title,
            _id: family,
            updatedAt: new Date(0),
            member
          };
          if (await attempt(force ? null : free, {
            $set: {
              advisoryLock: slot
            }
          })) {
            doc.advisoryLock = slot;
            return;
          }
        }
        const info = await getSlot();
        if (!info) {
          throw self.apos.error('notfound');
        }
        if (!info.advisoryLock) {
          // Nobody else has a lock but you couldn't get one —
          // must be permissions
          throw self.apos.error('forbidden');
        }
        if (info.advisoryLock.username === req.user.username) {
          const { member } = info.advisoryLock;
          const memberAlive = member && (member.updatedAt >= expired.$lt);
          throw self.apos.error('locked', {
            me: true,
            lockId: memberAlive ? member._id : info.advisoryLock._id
          });
        }
        throw self.apos.error('locked', {
          title: info.advisoryLock.title,
          username: info.advisoryLock.username
        });

        async function attempt(criteria, update) {
          // Prevent nuisance locking by matching only
          // documents the user can edit
          const { result } = await self.db.updateOne({
            $and: [
              {
                _id,
                ...criteria
              },
              self.apos.permission.criteria(req, 'edit')
            ]
          }, update);
          // Matched, not modified: a refresh in the same millisecond
          // writes the timestamp already stored
          return result.n > 0;
        }

        function getSlot() {
          return self.db.findOne({
            _id
          }, {
            projection: {
              advisoryLock: 1
            }
          });
        }
      },
      // Whether `lock` with the same arguments would succeed, without
      // locking: `null` when it would, else the error it would throw, not
      // thrown (`locked`, `forbidden` or `notfound`).
      async checkLock(req, doc, tabId, options = {}) {
        const { family, force } = options;
        const stored = await self.db.findOne({
          $and: [
            { _id: doc._id },
            self.apos.permission.criteria(req, 'edit')
          ]
        }, {
          projection: {
            advisoryLock: 1
          }
        });
        if (!stored) {
          return (await self.db.findOne({ _id: doc._id }, { projection: { _id: 1 } }))
            ? self.apos.error('forbidden')
            : self.apos.error('notfound');
        }
        const lock = stored.advisoryLock;
        if (force || !lock) {
          return null;
        }
        const expiry = self.getAdvisoryLockExpiration();
        const memberAlive = Boolean(lock.member) && (lock.member.updatedAt >= expiry);
        const mine = lock.username === req.user?.username;
        const free = (lock.updatedAt < expiry) && !memberAlive;
        const compatible = family
          ? mine && (lock._id === family) &&
            (!memberAlive || (lock.member._id === tabId))
          : (lock._id === tabId) && (!memberAlive || mine);
        if (free || compatible) {
          return null;
        }
        return mine
          ? self.apos.error('locked', {
            me: true,
            lockId: memberAlive ? lock.member._id : lock._id
          })
          : self.apos.error('locked', {
            title: lock.title,
            username: lock.username
          });
      },
      // Any advisory lock whose `updatedAt` time is older than the Date
      // object returned by this method should be considered expired
      getAdvisoryLockExpiration() {
        return new Date(Date.now() - 1000 * self.options.advisoryLockTimeout);
      },
      // Release a document lock set via `lock` for a particular tabId.
      // If the lock is already gone no error occurs.
      //
      // A member of a family hands the slot back to the family's own
      // lock, or clears it when the family doesn't hold it. The family
      // releasing while a member holds the slot leaves the member in
      // place, and the member's release then clears the slot.
      //
      // This method will unset the `advisoryLock` property of the
      // document both in the database and in the `doc` object
      // that you pass to it. This ensures it is present if you
      // follow this call up with an `update()` of the document.
      async unlock(req, doc, tabId) {
        if (!(req && req.res)) {
          // Use 'error' because this is always a code bug, not a bad
          // HTTP request, and the message should not be disclosed to the client
          throw self.apos.error('error', 'You forgot to pass req as the first argument');
        }
        const id = doc && doc._id;
        if (!id) {
          throw self.apos.error('invalid', 'no doc');
        }
        if (!tabId) {
          throw self.apos.error('invalid', 'no tabId');
        }
        const expired = { $lt: self.getAdvisoryLockExpiration() };
        const clear = {
          $unset: {
            advisoryLock: 1
          }
        };
        const released = await attempt({
          'advisoryLock._id': tabId,
          $or: [
            { 'advisoryLock.member': { $exists: 0 } },
            { 'advisoryLock.member.updatedAt': expired }
          ]
        }, clear) ||
          await attempt({
            'advisoryLock.member._id': tabId,
            'advisoryLock.updatedAt': expired
          }, clear) ||
          await attempt({
            'advisoryLock.member._id': tabId
          }, {
            $unset: {
              'advisoryLock.member': 1
            }
          });
        if (!released) {
          await attempt({
            'advisoryLock._id': tabId
          }, {
            $set: {
              'advisoryLock.updatedAt': new Date(0)
            }
          });
        }
        delete doc.advisoryLock;

        async function attempt(criteria, update) {
          const { result } = await self.db.updateOne({
            _id: id,
            ...criteria
          }, update);
          return result.nModified > 0;
        }
      },
      // Returns the field names necessary to build URLs
      // for typical doc types. If a query specific to a
      // doc type is used, the `getUrlFields` method of
      // that module is called instead. This method is
      // used to implement "projections" for the
      // `_url` computed property
      getDefaultUrlFields() {
        return [
          'type',
          'slug'
        ];
      },

      // Add a context menu operation to be offered in AposDocContextMenu, the
      // "kebab menu" that provides extra operations on the current document or
      // a document listed in a manager modal.
      //
      // The required format is:
      //
      // {
      //   context: 'update',
      //   action: 'someAction',
      //   modal: 'ModalComponent',
      //   label: 'Context Menu Item Label',
      //   conditions: ['canEdit'],
      //   moduleName: 'some-specific-module'
      // }
      //
      // All properties are required except for `conditions`, `moduleName`,
      // `modifiers`, `manuallyPublished` and `location`.
      //
      // Context operations are universal, e.g. they are displayed by the
      // context menu no matter what the content type is, unless overridden by
      // `conditions`.
      //
      // `action` is the operation identifier and should be globally unique.
      // For convenience, if several modules add an operation with the same
      // `action`, it is only added once. This prevents duplicates if all
      // subclasses of `doc-type` or `piece-type` register the same operation.
      //
      // `context` currently must be `update`.
      //
      // `modal` is the name of the modal component to be opened by the
      // operation.
      //
      // `type` is `modal` (the default), `event` or `toggle`. An `event`
      // operation emits its `action` on `apos.bus` instead of opening a
      // modal. A `toggle` operation is an item that is on or off: it emits
      // its `action` with `checked`, the state asked for, and shows the
      // state that whatever owns it sets with `setChecked` of the
      // `contextOperations` store.
      //
      // `label` is the menu item label to be shown when expanding the context
      // menu.
      //
      // An additional `moduleName` property is supported. If it is not given,
      // it will be inferred from the `type` of the document in context, with
      // all page types using the page module (not their type-specific module).
      // This is almost always correct, therefore it only makes sense to pass an
      // explicit `moduleName` option here if the action API should be invoked
      // on a different module than expected.
      //
      // An additional optional `modifiers` property is supported - button
      // modifiers as supported by `AposContextMenu` (e.g. modifiers: [ 'danger'
      // ]).
      //
      // An optional `manuallyPublished` boolean property is supported - if true
      // the menu will be shown only for docs which have `autopublish: false`
      // and `localized: true` options.
      //
      // An optional `location` property limits the operation to the menu
      // shown in that place. The only location is `context-bar`, the menu
      // next to "Preview" for the document being viewed on the page, never
      // the one of an editor modal or a manager.
      //
      // `conditions` defines the circumstances under which the option should
      // be displayed. If all `conditions` are not met, the item is not
      // displayed for this particular document.
      //
      // `conditions` may be an array containing one or multiple of these
      // values:
      //
      // 'canPublish', 'canEdit', 'canDismissSubmission', 'canDiscardDraft',
      // 'canLocalize', 'canArchive', 'canUnpublish', 'canCopy', 'canRestore',
      // 'canCreate', 'canPreview', 'canShareDraft'

      addContextOperation(operation) {
        if (arguments.length === 2) {
          // For backwards compatibility. `moduleName` is rarely needed
          // so it should not be a separate argument in new code.
          operation = {
            ...arguments[1],
            moduleName: arguments[0]
          };
        }
        validate(operation);
        self.contextOperations = [
          ...self.contextOperations
            .filter(op => op.action !== operation.action),
          operation
        ];

        function validate ({
          action, context, type = 'modal', label, modal, conditions, if: ifProps,
          crossLocale, location
        }) {
          const allowedLocations = [ 'context-bar' ];
          const allowedConditions = [
            'canPublish',
            'canEdit',
            'canDismissSubmission',
            'canDiscardDraft',
            'canLocalize',
            'canArchive',
            'canUnpublish',
            'canCopy',
            'canRestore',
            'canCreate',
            'canPreview',
            'canShareDraft'
          ];

          if (![ 'event', 'modal', 'toggle' ].includes(type)) {
            throw self.apos.error('invalid', '`type` option must be `modal` (default), `event` or `toggle`');
          }

          if (!action || !context || !label || (type === 'modal' && !modal)) {
            throw self.apos.error('invalid', 'addContextOperation requires action, context, label and modal (if type is set to `modal` or unset) properties.');
          }

          if (
            conditions &&
            (!Array.isArray(conditions) ||
            conditions.some((perm) => !allowedConditions.includes(perm)))
          ) {
            throw self.apos.error(
              'invalid', `The conditions property in addContextOperation must be an array containing one or multiple of these values:\n\t${allowedConditions.join('\n\t')}.`
            );
          }

          if (
            ifProps &&
            (typeof ifProps !== 'object' || Array.isArray(ifProps))
          ) {
            throw self.apos.error(
              'invalid', 'The if property in addContextOperation must be an object containing properties and values that will be checked against the current document in order to show or not the context operation.'
            );
          }

          if (
            crossLocale !== undefined &&
            typeof crossLocale !== 'boolean'
          ) {
            throw self.apos.error(
              'invalid', 'The crossLocale property in addContextOperation must be a boolean.'
            );
          }

          if (location !== undefined && !allowedLocations.includes(location)) {
            throw self.apos.error(
              'invalid', `The location property in addContextOperation must be one of these values:\n\t${allowedLocations.join('\n\t')}.`
            );
          }
        }
      },
      getBrowserData(req) {
        return {
          action: self.action,
          contextOperations: self.contextOperations
        };
      },
      migrateRelationshipIds(doc) {
        if (doc.metaType === 'doc') {
          const manager = self.apos.doc.getManager(doc.type);
          if (!manager) {
            return false;
          }
          return forSchema(manager.schema, doc);
        } else if (doc.metaType === 'widget') {
          const manager = self.apos.area.getWidgetManager(doc.type);
          if (!manager) {
            return false;
          }
          return forSchema(manager.schema, doc);
        }
        function forSchema(schema, doc) {
          let needed = false;
          for (const field of schema) {
            if (field.type === 'area') {
              if (doc[field.name] && doc[field.name].items) {
                for (const widget of doc[field.name].items) {
                  self.migrateRelationshipIds(widget);
                }
              }
            } else if (field.type === 'array') {
              // Content stored before the field became an array may not be one
              if (Array.isArray(doc[field.name])) {
                doc[field.name].forEach(item => {
                  item.metaType = 'arrayItem';
                  forSchema(field.schema, item);
                });
              }
            } else if (field.type === 'object') {
              const value = doc[field.name];
              if (value) {
                value.metaType = 'object';
                forSchema(field.schema, value);
              }
            } else if (field.type === 'relationship') {
              doc[field.idsStorage] = (doc[field.idsStorage] || [])
                .map(self.apos.doc.toAposDocId);
              if (field.fieldsStorage) {
                doc[field.fieldsStorage] = Object.fromEntries(
                  Object.entries(doc[field.fieldsStorage] || {})
                    .map(([ key, value ]) => [ self.apos.doc.toAposDocId(key), value ])
                );
              }
              needed = true;
            }
          }
          return needed;
        }
      },
      isDraft(doc) {
        return doc.aposLocale.endsWith(':draft');
      },
      // Given a type name, normalize for any backwards compatibility
      // provisions such as accepting @apostrophecms/page for
      // @apostrophecms/any-page-type
      normalizeType(type) {
        if (type === '@apostrophecms/page') {
          // Backwards compatible
          return '@apostrophecms/any-page-type';
        }

        return type;
      },
      // Given a doc, an _id, or an aposDocId, this method
      // will return the aposDocId (the _id without the
      // mode and locale parts). This will work on a doc
      // even if the projection did not include aposDocId
      toAposDocId(input) {
        if (typeof input === 'object') {
          return input.aposDocId || self.toAposDocId(input._id);
        }
        const index = input.indexOf(':');
        if (index > -1) {
          return input.substring(0, index);
        } else {
          return input;
        }
      },
      // Replicate all documents that should automatically be replicated
      // across all locales: parked pages, and piece types with the
      // replicate: true option. The latter currently must be singletons
      // like the global doc or the palette doc, they cannot be types
      // with more than one instance per locale. Emits
      // `@apostrophecms/doc:beforeReplicate` with an array of criteria
      // to be used to locate docs that require replication, which can
      // be modified by event handlers. Also emits
      // `@apostrophecms/doc:afterReplicate` when replication is complete.
      async replicate() {
        const localeNames = Object.keys(self.apos.i18n.locales);
        const criteria = [];
        self.apos.page.parked.forEach(pushParkedPageAndParkedChildren);
        function pushParkedPageAndParkedChildren(page) {
          criteria.push({
            parkedId: page.parkedId
          });
          (page._children || []).forEach(pushParkedPageAndParkedChildren);
        }
        const pieceModules = Object.values(self.apos.modules)
          .filter(pieceModule =>
            self.apos.instanceOf(pieceModule, '@apostrophecms/piece-type') &&
            pieceModule.options.replicate
          );
        for (const pieceModule of pieceModules) {
          criteria.push({
            type: pieceModule.name
          });
        }
        self.replicateReached = true;
        // Include the criteria array in the event so that more entries
        // can be pushed to it
        await self.emit('beforeReplicate', criteria);
        // We can skip the core work of this method if there is only one locale,
        // but the events should always be emitted as the guarantee is still
        // there ("this is before replication if any," "this is after
        // replication if any") and we otherwise complicate modules that mainly
        // care about not missing out if there *is* replication
        if (localeNames.length > 1) {
          for (const criterion of criteria) {
            const existing = await self.apos.doc.db.find({
              ...criterion,
              aposLocale: {
                // Only interested in valid draft locales
                $in: Object.keys(self.apos.i18n.locales).map(locale => `${locale}:draft`)
              }
            }).project({
              _id: 1,
              aposLocale: 1
            }).toArray();
            for (const info of existing) {
              info.aposLocale = info.aposLocale.replace(':draft', '');
            }
            if ((existing.length > 0) && (existing.length < localeNames.length)) {
              const sourceInfo = self.apos.util.orderById(localeNames, existing, 'aposLocale')[0];
              const req = self.apos.task.getReq({
                locale: sourceInfo.aposLocale,
                mode: 'draft'
              });
              const sourceDoc = await self.apos.doc.find(req, {
                _id: sourceInfo._id
              }).archived(null).toObject();
              for (const locale of localeNames) {
                if (!existing.find(doc => doc.aposLocale === locale)) {
                  const manager = self.getManager(sourceDoc.type);
                  const localized = await manager.localize(req, sourceDoc, locale);
                  await manager.publish(req.clone({ locale }), localized);
                }
              }
            }
          }
        }
        await self.emit('afterReplicate');
      },
      // Determine which locales exist for the given doc _id. Only
      // locale and mode versions of the doc that `req` is allowed
      // to view are returned.
      async getLocales(req, _id) {
        const criteria = {
          $and: [
            {
              aposDocId: _id.split(':')[0]
            },
            self.apos.permission.criteria(req, 'view')
          ]
        };
        if (!self.apos.permission.can(req, 'view-draft')) {
          criteria.$and.push({
            aposMode: 'published'
          });
        }
        const existing = await self.apos.doc.db.find(criteria).project({
          _id: 1,
          aposLocale: 1
        }).toArray();
        return existing;
      },
      deduplicateWidgetIds(doc) {
        const seen = new Set();
        self.apos.area.walk(doc, (area, dotPath) => {
          if (dotPath.includes('_')) {
            // Ignore relationships so recursive references from a
            // doc to itself can't result in random regeneration of
            // widget ids in the doc proper
            return;
          }
          for (const widget of area.items || []) {
            if ((!widget._id) || seen.has(widget._id)) {
              widget._id = createId();
            } else {
              seen.add(widget._id);
            }
          }
        });
      },

      // Iterate through the document fields and call the provided handlers
      // for each item of an array, object and relationship field type.
      // Invoke the `widget` handler for widgets in areas if provided.
      walkByMetaType(doc, handlers) {
        const defaultHandlers = {
          arrayItem: () => {},
          object: () => {},
          relationship: () => {},
          widget: null
        };

        handlers = {
          ...defaultHandlers,
          ...handlers
        };

        if (doc.metaType === 'doc') {
          const manager = self.getManager(doc.type);
          if (!manager) {
            return;
          }
          forSchema(manager.schema, doc);
        } else if (doc.metaType === 'widget') {
          const manager = self.apos.area.getWidgetManager(doc.type);
          if (!manager) {
            return;
          }
          forSchema(manager.schema, doc);
        }

        function forSchema(schema, doc) {
          if (!doc) {
            return;
          }
          for (const field of schema) {
            if (field.type === 'area' && doc[field.name] && doc[field.name].items) {
              for (const widget of doc[field.name].items) {
                if (handlers.widget) {
                  handlers.widget(field, widget);
                }
                self.walkByMetaType(widget, handlers);
              }
            } else if (field.type === 'array') {
              // Content stored before the field became an array may not be one
              if (Array.isArray(doc[field.name])) {
                doc[field.name].forEach(item => {
                  handlers.arrayItem(field, item);
                  forSchema(field.schema, item);
                });
              }
            } else if (field.type === 'object') {
              const value = doc[field.name];
              handlers.object(field, value);
              forSchema(field.schema, value);
            } else if (field.type === 'relationship') {
              handlers.relationship(field, doc);
            }
          }
        }
      },

      async bestAposDocId(criteria) {
        const existing = await self.apos.doc.db
          .findOne(criteria, { projection: { aposDocId: 1 } });
        return existing?.aposDocId || self.apos.util.generateId();
      },

      async getAposDocId({
        _id, slug, locale
      }) {
        if (!_id && !slug) {
          throw self.apos.error('invalid', 'Either _id or slug must be provided');
        }
        if (!_id && !locale) {
          throw self.apos.error('invalid', 'Missing locale');
        }

        const criteria = _id
          ? { _id }
          : {
            slug,
            aposLocale: new RegExp(`^${self.apos.util.regExpQuote(locale)}:`)
          };

        const doc = await self.apos.doc.db
          .findOne(criteria, { projection: { aposDocId: 1 } });
        if (!doc || !doc.aposDocId) {
          throw self.apos.error('notfound');
        }

        return doc.aposDocId;
      },
      async setAposDocId({
        newId, oldId, slug, locale
      }) {
        if (!newId) {
          throw self.apos.error('invalid', 'Missing newId');
        }
        if (!oldId && !slug) {
          throw self.apos.error('invalid', 'Either oldId or slug must be provided');
        }
        if (!locale) {
          throw self.apos.error('invalid', 'Missing locale');
        }

        const originalId = (slug && !oldId)
          ? await self.getAposDocId({
            slug,
            locale
          })
          : oldId;

        const modes = [ 'draft', 'published' ];
        const pairs = modes.map(mode =>
          [
            `${originalId}:${locale}:${mode}`,
            `${newId}:${locale}:${mode}`
          ]
        );

        // Filter non existing from _id from the list
        const existing = (
          await self.apos.doc.db
            .find(
              { _id: { $in: pairs.map(([ from ]) => from) } },
              { projection: { _id: 1 } }
            )
            .toArray()
        )
          .map(({ _id }) => _id);
        const { renamed } = await self.changeDocIds(
          pairs.filter(([ from ]) => existing.includes(from)),
          { keep: false }
        );

        return {
          oldId: originalId,
          newId,
          locale,
          renamed
        };
      },

      ...legacyMigrations(self),
      ...migrations(self)
    };
  },
  tasks(self) {
    return {
      'get-apos-doc-id': {
        usage: 'Retrieve the aposDocId from the _id or slug, and the locale. Usage: "node app.js @apostrophecms/doc:get-apos-doc-id --_id=pfh0haxfpzowht3oi213cqos:fr:draft" or "node app.js @apostrophecms/doc:get-apos-doc-id --slug=test --locale=fr"',
        task: async (argv) => {
          const {
            _id, slug, locale
          } = argv;

          const aposDocId = await self.getAposDocId({
            _id,
            slug,
            locale
          });

          // Program output: the bare id, so that it can be scripted.
          // eslint-disable-next-line no-console
          console.log(aposDocId);

          return aposDocId;
        }
      },
      'set-apos-doc-id': {
        usage: 'Change the aposDocId of an existing document. You need the new aposDocId (new-id), the old aposDocId (old-id) or the slug, and the locale. Usage: "node app.js @apostrophecms/doc:set-apos-doc-id --new-id=tz4a98xxat96iws9zmbrgj3a --old-id=pfh0haxfpzowht3oi213cqos --locale=fr" or "node app.js @apostrophecms/doc:set-apos-doc-id --new-id=tz4a98xxat96iws9zmbrgj3a --slug=test --locale=fr"',
        task: async (argv) => {
          const {
            'new-id': newId, 'old-id': oldId, slug, locale
          } = argv;

          const result = await self.setAposDocId({
            newId,
            oldId,
            slug,
            locale
          });

          self.apos.util.info(`"${result.oldId}" has been changed to "${result.newId}" for locale "${result.locale}", ${result.renamed} documents changed.`);

          return result;
        }
      }
    };
  }
};

// `req.aposAiFields` belong to the first document whose save begins on `req`
// (see `getAiFields`)
function claimAiFields(req, doc) {
  if (req.aposAiFields && !req.aposAiFieldsDocId) {
    req.aposAiFieldsDocId = doc.aposDocId;
  }
}
