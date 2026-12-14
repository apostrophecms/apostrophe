const { SemanticAttributes } = require('@opentelemetry/semantic-conventions');
const _ = require('lodash');
const util = require('util');
const extendQueries = require('./lib/extendQueries');

// Dot path segments that could reach Object.prototype, see the
// `project` query builder
const unsafeProjectionSegments = new Set([ '__proto__', 'constructor', 'prototype' ]);

module.exports = {
  options: {
    localized: true,
    contextBar: true,
    editRole: 'contributor',
    publishRole: 'editor',
    viewRole: false,
    previewDraft: true,
    relatedDocType: null,
    relationshipSuggestionLabel: 'apostrophe:relationshipSuggestionLabel',
    relationshipSuggestionHelp: 'apostrophe:relationshipSuggestionHelp',
    relationshipSuggestionLimit: 25,
    relationshipSuggestionSort: { updatedAt: -1 },
    relationshipSuggestionIcon: 'text-box-icon',
    relationshipSuggestionFields: [ 'slug' ]
  },
  // Adding permissions for advanced permissions to allow modules to use it
  // without being forced to check if the module is used with advanced
  // permissions or not.
  cascades: [ 'fields', 'permissions' ],
  fields(self) {
    return {
      add: {
        title: {
          type: 'string',
          label: 'apostrophe:title',
          required: true,
          // Generate a titleSort property which can be sorted
          // in a human-friendly way (case insensitive, ignores the
          // same stuff slugs ignore)
          sortify: true
        },
        slug: {
          type: 'slug',
          label: 'apostrophe:slug',
          following: [ 'title', 'archived' ],
          required: true
        },
        archived: {
          type: 'boolean',
          label: 'apostrophe:archived',
          contextual: true,
          def: false
        },
        visibility: {
          type: 'select',
          label: 'apostrophe:visibility',
          help: 'apostrophe:visibilityHelp',
          def: 'public',
          required: true,
          choices: [
            {
              value: 'public',
              label: 'apostrophe:public'
            },
            {
              value: 'loginRequired',
              label: 'apostrophe:loginRequired'
            }
          ]
        }
      },
      group: {
        basics: {
          label: 'apostrophe:basics',
          fields: [
            'title'
          ]
        },
        utility: {
          fields: [
            'slug',
            'visibility'
          ]
        }
      }
    };
  },
  commands(self) {
    if (
      self.__meta.name === '@apostrophecms/any-doc-type' ||
      self.__meta.name === '@apostrophecms/global' ||
      self.apos.instanceOf(self, '@apostrophecms/any-page-type') ||
      self.apos.instanceOf(self, '@apostrophecms/page-type') ||
      self.options.showCreate === false ||
      self.options.showPermissions === false
    ) {
      return null;
    }

    return {
      add: {
        [`${self.__meta.name}:manager`]: {
          type: 'item',
          label: self.options.label,
          action: {
            type: 'admin-menu-click',
            payload: {
              itemName: `${self.__meta.name}:manager`
            }
          },
          permission: {
            action: 'edit',
            type: self.__meta.name
          },
          shortcut: self.options.shortcut ?? `G,${self.apos.task.getReq().t(self.options.label).slice(0, 1)}`
        },
        [`${self.__meta.name}:create-new`]: {
          type: 'item',
          label: {
            key: 'apostrophe:commandMenuCreateNew',
            type: self.options.label
          },
          action: {
            type: 'command-menu-manager-create-new'
          },
          permission: {
            action: 'create',
            type: self.__meta.name
          },
          shortcut: 'C'
        },
        [`${self.__meta.name}:search`]: {
          type: 'item',
          label: 'apostrophe:commandMenuSearch',
          action: {
            type: 'command-menu-manager-focus-search'
          },
          shortcut: 'Ctrl+F Meta+F'
        },
        [`${self.__meta.name}:select-all`]: {
          type: 'item',
          label: 'apostrophe:commandMenuSelectAll',
          action: {
            type: 'command-menu-manager-select-all'
          },
          shortcut: 'Ctrl+Shift+A Meta+Shift+A'
        },
        [`${self.__meta.name}:archive-selected`]: {
          type: 'item',
          label: 'apostrophe:commandMenuArchiveSelected',
          action: {
            type: 'command-menu-manager-archive-selected'
          },
          permission: {
            action: 'delete',
            type: self.__meta.name
          },
          shortcut: 'E'
        },
        [`${self.__meta.name}:exit-manager`]: {
          type: 'item',
          label: 'apostrophe:commandMenuExitManager',
          action: {
            type: 'command-menu-manager-close'
          },
          shortcut: 'Q'
        }
      },
      modal: {
        default: {
          '@apostrophecms/command-menu:manager': {
            label: 'apostrophe:commandMenuManager',
            commands: [
              `${self.__meta.name}:manager`
            ]
          }
        },
        [`${self.__meta.name}:manager`]: {
          '@apostrophecms/command-menu:manager': {
            label: 'apostrophe:commandMenuManager',
            commands: [
              `${self.__meta.name}:create-new`,
              `${self.__meta.name}:search`,
              `${self.__meta.name}:select-all`,
              `${self.__meta.name}:archive-selected`,
              `${self.__meta.name}:exit-manager`
            ]
          },
          '@apostrophecms/command-menu:general': {
            label: 'apostrophe:commandMenuGeneral',
            commands: [
              '@apostrophecms/command-menu:show-shortcut-list'
            ]
          }
        },
        [`${self.__meta.name}:editor`]: {
          '@apostrophecms/command-menu:content': {
            label: 'apostrophe:commandMenuContent',
            commands: [
              '@apostrophecms/area:cut-widget',
              '@apostrophecms/area:copy-widget',
              '@apostrophecms/area:paste-widget',
              '@apostrophecms/area:duplicate-widget',
              '@apostrophecms/area:remove-widget'
            ]
          },
          '@apostrophecms/command-menu:general': {
            label: 'apostrophe:commandMenuGeneral',
            commands: [
              '@apostrophecms/command-menu:show-shortcut-list'
            ]
          }
        }
      }
    };
  },
  init(self) {
    if (!self.options.name) {
      self.options.name = self.__meta.name;
    }
    if (self.options.singletonAuto) {
      self.options.singleton = true;
    }
    if (self.options.replicate === undefined) {
      self.options.replicate = self.options.localized && self.options.singletonAuto;
    }
    self.name = self.options.name;
    // Each doc-type has an array of fields which will be updated
    // if the document is moved to the archive. In most cases 'slug'
    // might suffice. For users, for instance, the email field should
    // be prefixed (de-duplicated) so that the email address is available.
    // An archive prefix should always be used for fields that have no bearing
    // on page tree relationships. A suffix should always be used for fields
    // that do (`slug` and `path`).
    //
    // For suffixes, @apostrophecms/page will take care of adding and removing
    // them from earlier components in the path or slug as required.
    self.deduplicatePrefixFields = [ 'slug' ];
    self.deduplicateSuffixFields = [];
    self.composeSchema();
    self.apos.doc.setManager(self.name, self);
    self.enableBrowserData();
    self.addContextMenu();

    // force autopublish to false when not localized to avoid bizarre
    // configuration
    if (!self.options.localized) {
      self.options.autopublish = false;
    }
  },
  handlers(self) {
    return {
      beforeSave: {
        prepareForStorage(req, doc, options) {
          self.apos.schema.prepareForStorage(req, doc, options);
        },
        async updateCacheField(req, doc) {
          await self.updateCacheField(req, doc);
        },
        slugPrefix(req, doc) {
          const prefix = self.options.slugPrefix;
          if (prefix) {
            if (!doc.slug) {
              doc.slug = 'none';
            }

            let archivePrefix;
            const archivedRegexp = new RegExp(`^deduplicate-[a-z0-9]+-${self.apos.util.regExpQuote(prefix)}`);

            // The doc may be going from archived to published, so it won't have
            // doc.archived === true. Remove the dedupe prefix, check the slug
            // prefix, then reapply the dedupe prefix.
            if (doc.slug.match(archivedRegexp)) {
              archivePrefix = doc.slug.match(/^deduplicate-[a-z0-9]+-/);
              doc.slug = doc.slug.replace(archivePrefix, '');
            }
            if (!doc.slug.startsWith(prefix)) {
              doc.slug = `${prefix}${doc.slug}`;
            }
            if (archivePrefix) {
              doc.slug = `${archivePrefix}${doc.slug}`;
            }
          }
        }
      },
      afterSave: {
        async emitAfterArchiveOrAfterRescue(req, doc) {
          if (doc.archived && (!doc.aposWasArchived)) {
            await self.apos.doc.db.updateOne({
              _id: doc._id
            }, {
              $set: {
                aposWasArchived: true
              }
            });
            return self.emit('afterArchive', req, doc);
          } else if ((!doc.archived) && (doc.aposWasArchived)) {
            await self.apos.doc.db.updateOne({
              _id: doc._id
            }, {
              $set: {
                aposWasArchived: false
              }
            });
            return self.emit('afterRescue', req, doc);
          }
        },
        async autopublish(req, doc, options) {
          if (!self.options.autopublish) {
            return;
          }
          if (doc.aposLocale.includes(':draft')) {
            return self.publish(req, doc, {
              ...options,
              autopublishing: true
            });
          }
        }
      },
      afterArchive: {
        async retainOnlyAsDraft(req, doc) {
          if (!self.options.localized) {
            return;
          }
          if (self.options.autopublish) {
            return;
          }
          if (!doc._id.includes(':draft')) {
            return;
          }
          if (doc.parkedId === 'archive') {
            // The root trash can exists in both draft and published to
            // avoid overcomplicating parked pages
            return;
          }

          if (doc.modified) {
            doc = await self.revertDraftToPublished(req, doc, {
              overrides: {
                archived: true
              }
            });
          }

          return self.unpublish(req, doc, { descendantsMustNotBePublished: false });
        },
        async deduplicate(req, doc) {
          const $set = await self.getDeduplicationSet(req, doc);
          Object.assign(doc, $set);
          if (Object.keys($set).length) {
            return self.apos.doc.db.updateOne({ _id: doc._id }, { $set });
          }
        }
      },
      afterDelete: {
        async deleteRelatedReverseId(req, doc) {
          // When deleting an unlocalized or draft document,
          // we remove related reverse IDs of documents having a relation to
          // the deleted one
          if (!doc.aposMode || doc.aposMode === 'draft') {
            await self.deleteRelatedReverseId(doc, true);
          }
        }
      },
      afterRescue: {
        async revertDeduplication(req, doc) {
          const $set = await self.getRevertDeduplicationSet(req, doc);
          if (Object.keys($set).length) {
            Object.assign(doc, $set);
            return self.apos.doc.db.updateOne({ _id: doc._id }, { $set });
          }
        }
      },
      '@apostrophecms/search:index': {
        // When a doc is indexed for search, this method adds
        // additional search texts to the `texts` array (modify it in place by
        // pushing new objects to it). These texts influence search results.
        // The default behavior is quite useful, so you won't often need to
        // override this.
        //
        // Each "text" is an *object* and must have at least `weight` and
        // `text` properties. If `weight` is >= 10, the text will be included in
        // autocomplete searches and given higher priority in full-text
        // searches. Otherwise it will be included only in full-text searches.
        //
        // If `silent` is `true`, the `searchSummary` property will not contain
        // the text.
        //
        // By default this method invokes `schemas.indexFields`, which will push
        // texts for all of the schema fields that support this unless they are
        // explicitly set `searchable: false`.
        //
        // In any case, the text of rich text widgets is always included as
        // lower-priority search text.
        async searchIndexBySchema(doc, texts) {
          if (doc.type !== self.name) {
            return;
          }
          await self.apos.schema.indexFields(self.schema, doc, texts);
        }
      }

    };
  },

  methods(self) {
    return {
      async deleteRelatedReverseId(doc, deleting = false) {
        const locales = doc.aposLocale && deleting
          ? [
            doc.aposLocale.replace(':draft', ':published'),
            doc.aposLocale.replace(':published', ':draft')
          ]
          : [ doc.aposLocale ];
        return self.apos.doc.db.updateMany({
          relatedReverseIds: { $in: [ doc.aposDocId ] },
          aposLocale: { $in: [ ...locales, null ] }
        }, {
          $pull: { relatedReverseIds: doc.aposDocId },
          $set: { cacheInvalidatedAt: doc.updatedAt }
        });
      },
      async updateCacheField(req, doc) {
        const relatedDocsIds = self.getRelatedDocsIds(req, doc);

        // - Remove current doc reference from docs that include it
        // - Update these docs' cache field
        await this.deleteRelatedReverseId(doc);

        if (relatedDocsIds.length) {
          // - Add current doc reference to related docs
          // - Update related docs' cache field
          await self.apos.doc.db.updateMany({
            aposDocId: { $in: relatedDocsIds },
            aposLocale: { $in: [ doc.aposLocale, null ] }
          }, {
            $push: { relatedReverseIds: doc.aposDocId },
            $set: { cacheInvalidatedAt: doc.updatedAt }
          });
        }

        if (doc.relatedReverseIds && doc.relatedReverseIds.length) {
          // Update related reverse docs' cache field
          await self.apos.doc.db.updateMany({
            aposDocId: { $in: doc.relatedReverseIds },
            aposLocale: { $in: [ doc.aposLocale, null ] }
          }, {
            $set: { cacheInvalidatedAt: doc.updatedAt }
          });
        }

        if (doc._parentSlug) {
          // Update piece index page's cache field
          await self.apos.doc.db.updateOne({
            slug: doc._parentSlug,
            aposLocale: { $in: [ doc.aposLocale, null ] }
          }, {
            $set: { cacheInvalidatedAt: doc.updatedAt }
          });
        }
      },
      addContextMenu() {
        self.apos.doc.addContextOperation({
          action: 'shareDraft',
          context: 'update',
          label: 'apostrophe:shareDraft',
          modal: 'AposModalShareDraft',
          manuallyPublished: true,
          hasUrl: true,
          conditions: [ 'canShareDraft' ]
        });
      },
      getRelatedDocsIds(req, doc) {
        const relatedDocsIds = [];
        const handlers = {
          relationship: (field, doc) => {
            relatedDocsIds.push(...(doc[field.idsStorage] || []));
          }
        };

        self.apos.doc.walkByMetaType(doc, handlers);

        return relatedDocsIds;
      },
      sanitizeFieldList(choices) {
        if ((typeof choices) === 'string') {
          return choices.split(/\s*,\s*/);
        } else {
          return self.apos.launder.strings(choices);
        }
      },
      addDeduplicatePrefixFields(fields) {
        self.deduplicatePrefixFields = self.deduplicatePrefixFields.concat(fields);
      },
      removeDeduplicatePrefixFields(fields) {
        self.deduplicatePrefixFields = _.difference(self.deduplicatePrefixFields, fields);
      },
      addDeduplicateSuffixFields(fields) {
        self.deduplicateSuffixFields = self.deduplicateSuffixFields.concat(fields);
      },
      removeDeduplicateSuffixFields(fields) {
        self.deduplicateSuffixFields = _.difference(self.deduplicateSuffixFields, fields);
      },
      // Returns a query that will only yield docs of the appropriate type
      // as determined by the `name` option of the module.
      // `criteria` is the MongoDB criteria object, and any properties of
      // `options` are invoked as query builder methods on the query with
      // their values.
      find(req, criteria, options) {
        const query = {
          state: {},
          methods: {},
          builders: {},
          afters: {}
        };
        for (const name of self.__meta.chain.map(entry => entry.name)) {
          const fn = self.queries[name];
          if (fn) {
            const result = fn(self, query);
            if (result.builders) {
              Object.assign(query.builders, result.builders);
            }
            if (result.methods) {
              Object.assign(query.methods, result.methods);
            }
          }
          if (self.extendQueries[name]) {
            const extendedQueries = self.extendQueries[name](self, query);
            extendQueries(query.builders, extendedQueries.builders || {});
            extendQueries(query.methods, extendedQueries.methods || {});
          }
        }
        Object.assign(query, query.methods);
        for (const [ name, definition ] of Object.entries(query.builders)) {
          query.addBuilder(name, definition);
        }
        // Add query builders for each field in the schema that doesn't
        // yet have one based on its schema field type
        self.apos.schema.addQueryBuilders(self.schema, query);
        query.handleFindArguments({
          req,
          criteria,
          options
        });
        query.type(self.options.name);
        return query;
      },
      // Returns a new instance of the doc type, with the appropriate default
      // values for each schema field.
      newInstance() {
        const doc = self.apos.schema.newInstance(self.schema);
        doc.type = self.name;
        return doc;
      },
      // Returns a MongoDB projection object to be used when querying
      // for this type if all that is needed is a title for display
      // in an autocomplete menu. Default behavior is to
      // return only the `title`, `_id` and `slug` properties.
      // Removing any of these three is not recommended.
      // `aposDocId` is required for building template filters when static
      // url's are enabled, `type` is required for various features including
      // permissions - do not remove these unless you know what you are doing.
      //
      // `query.field` will contain the schema field definition for
      // the relationship the user is attempting to match titles from.
      getRelationshipQueryBuilderChoicesProjection(query) {
        const projection = self.getAutocompleteProjection(query);

        return {
          ...projection,
          title: 1,
          type: 1,
          _id: 1,
          aposDocId: 1,
          _url: 1,
          slug: 1
        };
      },
      // Returns a MongoDB projection object to be used when querying
      // for this type if all that is needed is a title for display
      // in an autocomplete menu. Default behavior is to
      // return only the `title`, `_id` and `slug` properties.
      // Removing any of these three is not recommended.
      //
      // `query.field` will contain the schema field definition for
      // the relationship the user is attempting to match titles from.
      getAutocompleteProjection(query) {
        return {
          title: 1,
          _id: 1,
          slug: 1
        };
      },
      // Returns a string to represent the given `doc` in an
      // autocomplete menu. `doc` will contain only the fields returned
      // by `getAutocompleteProjection`. `query.field` will contain
      // the schema field definition for the relationship the user is attempting
      // to match titles from. The default behavior is to return
      // the `title` property. This is sometimes extended to include
      // event start dates and similar information that helps the
      // user distinguish between docs.
      getAutocompleteTitle(doc, query) {
        // TODO Remove in next major version.
        self.apos.util.warnDevOnce(
          'deprecate-get-autocomplete-title',
          'self.getAutocompleteTitle() is deprecated. Use the autocomplete(\'...\') query builder instead. More info at https://v3.docs.apostrophecms.org/reference/query-builders.html#autocomplete'
        );
        return doc.title;
      },
      // Used by `@apostrophecms/version` to label changes that
      // are made to relationships by ID. Set `change.text` to the
      // desired text.
      decorateChange(doc, change) {
        change.text = doc.title;
      },
      // Return a new schema containing only the fields the current user may
      // edit or view. A field with an `editPermission` is editable only with
      // that permission, otherwise a field with a `viewPermission` is
      // editable with that permission. A field the user may view but not
      // edit is included as a `readOnly` copy, so it is displayed but never
      // written.
      allowedSchema(req) {
        let disabled;
        let type;
        const can = ({ action, type }) => self.apos.permission.can(req, action, type);
        const schema = [];
        for (const field of self.schema) {
          const canView = !field.viewPermission || can(field.viewPermission);
          const canEdit = field.editPermission ? can(field.editPermission) : canView;
          if (canEdit) {
            schema.push(field);
          } else if (field.viewPermission && canView) {
            schema.push({
              ...field,
              readOnly: true
            });
          }
        }
        const typeIndex = _.findIndex(schema, { name: 'type' });
        if (typeIndex !== -1) {
          // This option exists so that the
          // @apostrophecms/option-overrides and @apostrophecms/workflow
          // modules, if present, can be used together to disable various types
          // based on locale settings
          disabled = self.apos.page.getOption(req, 'disabledTypes');
          if (disabled) {
            // Take care to clone so we don't wind up modifying
            // the original schema, the allowed schema is only
            // a shallow clone of the array so far
            type = _.cloneDeep(schema[typeIndex]);
            type.choices = _.filter(type.choices, function (choice) {
              return !_.includes(disabled, choice.value);
            });
            // Make sure the allowed schema refers to the clone,
            // not the original
            schema[typeIndex] = type;
          }
        }
        return schema;
      },
      // The schema AI tools read and write this type through. All fields by
      // default; override to keep fields away from AI. Treat it as read-only
      getAiSchema(req) {
        return self.schema;
      },
      composeSchema() {
        self.schema = self.apos.schema.compose({
          addFields: self.apos.schema.fieldsToArray(`Module ${self.__meta.name}`, self.fields),
          arrangeFields: self.apos.schema.groupsToArray(self.fieldsGroups)
        }, self);
        if (self.options.slugPrefix) {
          if (self.options.slugPrefix === 'deduplicate-') {
            const req = self.apos.task.getReq();
            throw self.apos.error('invalid', req.t('apostrophe:deduplicateSlugReserved'));
          }
          const slug = self.schema.find(field => field.name === 'slug');
          if (slug) {
            slug.prefix = self.options.slugPrefix;
          }
        }
        // Extend `composeSchema` to flag the use of field names
        // that are forbidden or nonfunctional in all doc types, i.e.
        // properties that will be overwritten by non-schema-driven
        // logic, such as `_id` or `docPermissions`
        const forbiddenFields = [
          '_id',
          'titleSortified',
          'highSearchText',
          'highSearchWords',
          'lowSearchText',
          'searchSummary'
        ];
        _.each(self.schema, function (field) {
          if (_.includes(forbiddenFields, field.name)) {
            throw new Error('Doc type ' + self.name + ': the field name ' + field.name + ' is forbidden');
          }
        });
      },

      isLocalized() {
        return this.options.localized;
      },

      // This method provides the back end of /autocomplete routes.
      // For the implementation of the autocomplete() query builder see
      // autocomplete.js.
      //
      // "query" must contain a "field" property which is the schema
      // relationship field that describes the relationship we're adding items
      // to.
      //
      // "query" must also contain a "term" property, which is a partial
      // string to be autocompleted; otherwise an empty array is returned.
      //
      // We don't launder the input here, see the 'autocomplete' route.
      async autocomplete(req, query) {
        // TODO Remove in next major version.
        self.apos.util.warnDevOnce(
          'deprecate-autocomplete',
          'self.autocomplete() is deprecated. Use the autocomplete(\'...\') query builder instead. More info at https://v3.docs.apostrophecms.org/reference/query-builders.html#autocomplete'
        );

        const _query = query.find(req, {}).sort('search');
        if (query.extendAutocompleteQuery) {
          query.extendAutocompleteQuery(_query);
        }
        _query.project(self.getAutocompleteProjection(), query);
        // Try harder not to call autocomplete with something that doesn't
        // result in a search
        if (query.term && query.term.toString && query.term.toString().length) {
          const term = self.apos.launder.string(query.term);
          _query.autocomplete(term);
        } else {
          return [];
        }
        if (!(query.builders && query.builders.limit)) {
          _query.limit(10);
        }
        _query.applyBuildersSafely(query.field.builders || {});
        // Format it as value & label properties for compatibility with
        // our usual assumptions on the front end
        let docs = await _query.toArray();
        // Put the snippets in id order
        if (query.values) {
          docs = self.apos.util.orderById(query.values, docs);
        }
        const results = _.map(docs, doc => {
          const response = {
            label: self.getAutocompleteTitle(doc, query),
            value: doc._id
          };
          _.defaults(response, _.omit(doc, 'title', '_id'));
          return response;
        });
        return results;
      },
      // Fields required to compute the `_url` property.
      // Used to implement a "projection" for `_url` if
      // requested by the developer
      getUrlFields() {
        return [
          'type',
          'slug'
        ];
      },
      // Most of the time, this is called for you. Any schema field
      // with `sortify: true` will automatically get a migration to
      // ensure that, if the field is named `lastName`, then
      // `lastNameSortified` exists.
      //
      // Adds a migration that takes the given field, such as `lastName`, and
      // creates a parallel `lastNameSortified` field, formatted with
      // `apos.util.sortify` so that it sorts and compares in a more
      // intuitive, case-insensitive way.
      //
      // After adding such a migration, you can add `sortify: true` to the
      // schema field declaration for `field`, and any calls to
      // the `sort()` query builder for `lastName` will automatically
      // use `lastNameSortified`. You can also do that explicitly of course.
      //
      // Note that you want to do both things (add the migration, and
      // add `sortify: true`) because `sortify: true` guarantees that
      // `lastNameSortified` gets updated on all saves of a doc of this type.
      // The migration is a one-time fix for existing data.
      addSortifyMigration(field) {
        if (!self.name) {
          return;
        }
        return self.apos.migration.addSortify(
          self.__meta.name,
          { type: self.name },
          field
        );
      },
      // Convert the untrusted data supplied in `input` via the schema and
      // update the doc object accordingly.
      //
      // If `options.presentFieldsOnly` is true, only fields that exist in
      // `input` are affected. Otherwise any absent fields get their default
      // values.
      //
      // To intentionally erase a field's contents when this option
      // is present, use `null` for that input field or another representation
      // appropriate to the type, i.e. an empty string for a string.
      //
      // If `options.copyingId` is present, the doc with the given id is
      // fetched and used as defaults for any schema fields not defined
      // in `input`. This overrides `presentFieldsOnly` as long as the fields
      // in question exist in the doc being copied. Also, the _id of the copied
      // doc is copied to the `copyOfId` property of doc.
      //
      // If `options.drops` is an array, what conversion leaves out of `input`
      // is recorded in it (see the schema module's `convert`).

      async convert(req, input, doc, options = {
        presentFieldsOnly: false,
        fetchRelationships: true,
        type: null,
        copyingId: null,
        createId: null
      }) {
        const fullSchema = self.apos.doc.getManager(options.type || self.name)
          .allowedSchema(req, doc);
        let schema;
        let copyOf;

        if (options.presentFieldsOnly) {
          schema = self.apos.schema.subset(fullSchema, self.fieldsPresent(input));
        } else {
          schema = fullSchema;
        }
        if (options.copyingId) {
          copyOf = await self.findOneForCopying(req, { _id: options.copyingId });
          if (!copyOf) {
            throw self.apos.error('notfound');
          }
          input = {
            ...copyOf,
            ...input
          };
        }
        const convertOptions = {
          fetchRelationships: options.fetchRelationships !== false,
          drops: options.drops
        };
        await self.apos.schema.convert(req, schema, input, doc, convertOptions);

        if (options.createId) {
          doc.aposDocId = options.createId;
        }

        if (copyOf) {
          if (copyOf._id) {
            doc.copyOfId = copyOf._id;
          }

          self.apos.schema.regenerateIds(req, fullSchema, doc);
        }
      },
      // Return the names of all schema fields present in the `input` object,
      // taking into account issues like relationship fields keeping their data
      // in a separate ids property, etc.
      fieldsPresent(input) {
        return self.schema
          .filter((field) => _.has(input, field.name))
          .map((field) => field.name);
      },
      // Returns a query that finds docs the current user can edit. Unlike
      // find(), this query defaults to including docs in the archive.
      // Subclasses of @apostrophecms/piece-type often extend this to remove
      // more default filters
      findForEditing(req, criteria, builders) {
        const query = self.find(req, criteria).permission('edit').archived(null);
        if (builders) {
          for (const [ key, value ] of Object.entries(builders)) {
            query[key](value);
          }
        }
        return query;
      },
      // Returns one editable doc matching the criteria, null if none match.
      // If `builders` is an object its properties are invoked as
      // query builders, for instance `{ attachments: true }`.
      async findOneForEditing(req, criteria, builders) {
        return self.findForEditing(req, criteria, builders).toObject();
      },
      // Identical to findOneForEditing by default, but could be
      // overridden usefully in subclasses.
      async findOneForCopying(req, criteria) {
        return self.findOneForEditing(req, criteria);
      },
      // Identical to findOneForEditing by default, but could be
      // overridden usefully in subclasses.
      async findOneForLocalizing(req, criteria) {
        return self.findOneForEditing(req, criteria);
      },
      // Submit the current draft for review. The identity
      // of `req.user` is associated with the submission.
      // Returns the `submitted` object, with `by`, `byId`,
      // and `at` properties.
      async submit(req, draft) {
        if (!self.apos.permission.can(req, 'edit', draft)) {
          throw self.apos.error('forbidden');
        }
        const submitted = {
          by: req.user && req.user.title,
          byId: req.user && req.user._id,
          at: new Date()
        };
        await self.apos.doc.db.updateOne({
          _id: draft._id
        }, {
          $set: {
            submitted
          }
        });
        return submitted;
      },
      // Dismisses a previous submission of the given draft for review.
      // The draft is unchanged; it simply is no longer marked as needing
      // review.
      async dismissSubmission(req, draft) {
        if (!self.apos.permission.can(req, 'publish', draft)) {
          if (!self.apos.permission.can(req, 'edit', draft)) {
            throw self.apos.error('forbidden');
          }
          if (!(draft.submitted && (draft.submitted.byId === req.user._id))) {
            throw self.apos.error('forbidden');
          }
        }
        // Don't use "return" here, that could leak mongodb details
        await self.apos.doc.db.updateOne({
          _id: draft._id
        }, {
          $unset: {
            submitted: 1
          }
        });
      },
      // Publish the given draft. If `options.permissions` is explicitly
      // set to `false`, permissions checks are bypassed. If
      // `options.autopublishing` is true, then the `edit` permission is
      // sufficient, otherwise the `publish` permission is checked for. Returns
      // the draft with its new `lastPublishedAt` value.
      async publish(req, draft, options = {}) {
        let firstTime = false;
        if (!self.isLocalized()) {
          throw new Error(`${self.__meta.name} is not a localized type, cannot be published`);
        }
        const publishedLocale = draft.aposLocale.replace(':draft', ':published');
        const publishedId = `${draft.aposDocId}:${publishedLocale}`;
        // pages can change type, so don't use a doc-type-specific find method
        const find = self.apos.page.isPage(draft)
          ? self.apos.page.findOneForEditing
          : self.findOneForEditing;
        let published = await find(req, {
          _id: publishedId
        }, {
          locale: publishedLocale
        });
        const lastPublishedAt = new Date();
        if (!published) {
          firstTime = true;
          published = {
            _id: publishedId,
            aposDocId: draft.aposDocId,
            aposLocale: publishedLocale,
            lastPublishedAt
          };
          // Might be omitted for editing purposes, but must exist
          // in the database (global doc for instance)
          published.slug = draft.slug;
          self.copyForPublication(req, draft, published);
          await self.emit('beforePublish', req, {
            draft,
            published,
            options,
            firstTime
          });
          published = await self.insertPublishedOf(req, draft, published, options);
        } else {
          self.copyForPublication(req, draft, published);
          await self.emit('beforePublish', req, {
            draft,
            published,
            options,
            firstTime
          });
          published.lastPublishedAt = lastPublishedAt;
          published = await self.update(req.clone({
            mode: 'published'
          }), published, options);
        }
        draft.modified = false;
        draft.lastPublishedAt = lastPublishedAt;
        await self.apos.doc.db.updateOne({
          _id: draft._id
        }, {
          $set: {
            modified: false,
            lastPublishedAt
          },
          $unset: {
            submitted: 1
          }
        });
        await self.emit('afterPublish', req, {
          draft,
          published,
          options,
          firstTime
        });
        return draft;
      },

      // Unpublish a document and update the draft version.
      // This method accepts the draft or the published version of the document
      // to achieve this.
      async unpublish(req, doc, options) {
        if (self.options.singleton) {
          throw self.apos.error('forbidden');
        }

        const DRAFT_SUFFIX = ':draft';
        const PUBLISHED_SUFFIX = ':published';

        const isDocDraft = doc._id.endsWith(DRAFT_SUFFIX);
        const isDocPublished = doc._id.endsWith(PUBLISHED_SUFFIX);

        if (!isDocDraft && !isDocPublished) {
          return;
        }

        const published = isDocPublished
          ? doc
          : await self.apos.doc.db.findOne({
            _id: doc._id.replace(DRAFT_SUFFIX, PUBLISHED_SUFFIX)
          });

        if (!published) {
          return;
        }

        const draft = isDocDraft
          ? doc
          : await self.apos.doc.db.findOne({
            _id: doc._id.replace(PUBLISHED_SUFFIX, DRAFT_SUFFIX)
          });

        if (!draft) {
          return;
        }

        await self.emit('beforeUnpublish', req, published, options);

        await self.apos.doc.db.updateOne(
          { _id: draft._id },
          {
            $set: {
              modified: true,
              lastPublishedAt: null
            }
          }
        );

        const updatedDraft = await self.apos.doc.db.findOne({
          _id: draft._id
        });

        const clonedReq = req.clone({ mode: 'published' });
        await self.apos.doc.delete(clonedReq, published, { checkForChildren: false });

        return updatedDraft;
      },
      // Localize (export) the given draft to another locale, creating the
      // document in the other locale if necessary. By default, if the document
      // already exists in the other locale, it is not overwritten. Use the
      // `update: true` option to change that. You can localize starting from
      // either draft or published content. Either way what gets created or
      // updated in the other locale is a draft.
      async localize(req, draft, toLocale, options = { update: false }) {
        if (!self.isLocalized()) {
          throw new Error(`${self.__meta.name} is not a localized type, cannot be localized`);
        }
        // Saves go through this request; `beforeLocalize` handlers set the
        // virtual save flags on the document (see `apos.doc.setSaveFlags`)
        const toReq = req.clone({
          locale: toLocale,
          mode: 'draft'
        });

        const toId = draft._id.replace(`:${draft.aposLocale}`, `:${toLocale}:draft`);
        const actionModule = self.apos.page.isPage(draft) ? self.apos.page : self;
        // Use findForEditing so that we are successful even for edge cases
        // like doc templates that don't appear in public renderings, but
        // also use permission('view') so that we are not actually restricted
        // to what we can edit, avoiding any confusion about whether there
        // is really an existing localized doc or not and preventing the
        // possibility of inserting an unwanted duplicate. The update() call
        // will still stop us if edit permissions are an issue
        const existing = await actionModule.findForEditing(toReq, {
          _id: toId
        }).permission('view').toObject();

        const eventOptions = {
          source: draft.aposLocale.split(':')[0],
          target: toLocale,
          existing: Boolean(existing)
        };

        // We only want to copy schema properties, leave non-schema
        // properties of the source document alone
        const data = Object.fromEntries(Object.entries(draft)
          .filter(
            ([ key, value ]) => key === 'type' || self.schema.find(field => field.name === key)
          ));
        // We need a slug even if removed from the schema for editing purposes
        data.slug = draft.slug;
        let result;
        if (!existing) {
          if (self.apos.page.isPage(draft)) {
            if (!draft.level) {
              const insert = {
                ...data,
                aposDocId: draft.aposDocId,
                aposLocale: `${toLocale}:draft`,
                _id: toId,
                path: draft.path,
                level: draft.level,
                rank: draft.rank,
                parked: draft.parked,
                parkedId: draft.parkedId
              };
              await self.emit('beforeLocalize', req, insert, eventOptions);
              self.apos.doc.setSaveFlags(toReq, insert);
              // Replicating the home page for the first time
              result = await self.apos.doc.insert(toReq, insert);
            } else {
              // A page that is not the home page, being replicated for the
              // first time
              let { lastTargetId, lastPosition } = await self.apos.page
                .inferLastTargetIdAndPosition(draft);
              let localizedTargetId = lastTargetId.replace(`:${draft.aposLocale}`, `:${toLocale}:draft`);
              // When fetching the target (parent or peer), always use
              // findForEditing so we don't miss doc templates and other edge
              // cases, but also use .permission('view') because we are not
              // actually editing the target and should not be blocked over edit
              // permissions. Later change this check to 'create' ("can create a
              // child of this doc"), but not until we're ready to do it for all
              // creation attempts
              const localizedTarget = await actionModule
                .findForEditing(toReq, self.apos.page.getIdCriteria(localizedTargetId))
                .permission('view')
                .archived(null)
                .areas(false)
                .relationships(false)
                .toObject();
              if (!localizedTarget) {
                if ((lastPosition === 'firstChild') || (lastPosition === 'lastChild')) {
                  throw self.apos.error('notfound', req.t('apostrophe:parentNotLocalized'), {
                    // Also provide as data for code that prefers to localize
                    // client side when it is certain an error message is user
                    // friendly
                    parentNotLocalized: true
                  });
                } else {
                  // The peer is a draft, so look in draft mode whatever mode
                  // the request was made in
                  const originalTarget = await actionModule
                    .findForEditing(
                      req.clone({ mode: 'draft' }),
                      self.apos.page.getIdCriteria(lastTargetId)
                    )
                    .permission('view')
                    .archived(null)
                    .areas(false)
                    .relationships(false)
                    .toObject();
                  if (!originalTarget) {
                    // Almost impossible (race conditions like someone removing
                    // it while we're in the modal)
                    throw self.apos.error('notfound');
                  }
                  const criteria = {
                    path: self.apos.page.getParentPath(originalTarget)
                  };
                  const localizedTarget = await actionModule
                    .findForEditing(toReq, criteria)
                    .permission('view')
                    .archived(null)
                    .areas(false)
                    .relationships(false)
                    .toObject();
                  if (!localizedTarget) {
                    throw self.apos.error('notfound', req.t('apostrophe:parentNotLocalized'), {
                      // Also provide as data for code that prefers to localize
                      // client side when it is certain an error message is user
                      // friendly
                      parentNotLocalized: true
                    });
                  }
                  localizedTargetId = localizedTarget._id;
                  lastPosition = 'lastChild';
                }
              }
              const insert = {
                ...data,
                aposLocale: `${toLocale}:draft`,
                _id: toId,
                parked: draft.parked,
                parkedId: draft.parkedId
              };
              await self.emit('beforeLocalize', req, insert, eventOptions);
              self.apos.doc.setSaveFlags(toReq, insert);
              result = await actionModule.insert(toReq,
                localizedTargetId,
                lastPosition,
                insert
              );
            }
          } else {
            const insert = {
              ...data,
              aposDocId: draft.aposDocId,
              aposLocale: `${toLocale}:draft`,
              _id: toId
            };
            await self.emit('beforeLocalize', req, insert, eventOptions);
            self.apos.doc.setSaveFlags(toReq, insert);
            result = await actionModule.insert(toReq, insert);
          }
        } else {
          if (!options.update) {
            throw self.apos.error('conflict');
          }
          if (self.apos.page.isPage(existing)) {
            self.apos.page.checkTypeChangePermission(toReq, existing, self);
          }
          const update = {
            ...existing,
            ...data,
            _id: toId,
            aposDocId: draft.aposDocId,
            aposLocale: `${toLocale}:draft`,
            metaType: 'doc'
          };
          await self.emit('beforeLocalize', req, update, eventOptions);
          self.apos.doc.setSaveFlags(toReq, update);
          result = await actionModule.update(toReq, update);
        }

        // Record when this document was localized. Uses a direct DB
        // update so the timestamp survives regardless of the schema
        // convert pipeline. Covers both single and batch localization
        // (localizeBatch calls this method per document).
        const localizedAt = new Date();
        await self.apos.doc.db.updateOne(
          { _id: result._id },
          { $set: { localizedAt } }
        );
        result.localizedAt = localizedAt;

        await self.emit('afterLocalize', req, draft, result, eventOptions);

        return result;
      },
      // Reverts the given draft to the most recent publication.
      //
      // Returns the draft's new value, or `false` if the draft
      // was not modified from the published version (`modified: false`)
      // or no published version exists yet.
      //
      // This is *not* the on-page `undo/redo` backend. This is the
      // "Revert to Published" feature.
      //
      // Emits the `afterRevertDraftToPublished` event before
      // returning, which receives `req, { draft }` and may
      // replace the `draft` property to alter the returned value.
      //
      // If you need to keep certain properties that would otherwise
      // revert, you can pass values for those properties in an
      // `options.overrides` object.
      async revertDraftToPublished(req, draft, options = {}) {
        if (!draft.modified) {
          return false;
        }
        const published = await self.apos.doc.db.findOne({
          _id: draft._id.replace(':draft', ':published')
        });
        if (!published) {
          return false;
        }

        // We must load relationships as if we had done a regular find
        // because relationships are read/write in A3,
        // but we don't have to call widget loaders
        const query = self.find(req).areas(false);
        await query.finalize();
        await query.after([ published ]);

        // Draft and published roles intentionally reversed
        self.copyForPublication(req, published, draft);
        draft.modified = false;
        delete draft.submitted;
        if (options.overrides) {
          Object.assign(draft, options.overrides);
        }
        // Setting it this way rather than setting it to published.updatedAt
        // guarantees no small discrepancy breaking equality comparisons
        draft.updatedAt = draft.lastPublishedAt;
        draft.cacheInvalidatedAt = draft.lastPublishedAt;
        draft.updatedBy = published.updatedBy;
        draft = await self.update(req.clone({
          mode: 'draft'
        }), draft, {
          setModified: false,
          setUpdatedAtAndBy: false
        });
        const result = {
          draft
        };
        await self.emit('afterRevertDraftToPublished', req, result);
        return result.draft;
      },
      // Used to implement "Undo Publish."
      //
      // Revert the doc `published` to its content as of its most recent
      // previous publication, the version recorded for it. If this has
      // already been done or there is no previous publication, throws an
      // `invalid` exception. The reverted content is recorded as a new
      // published version that names the one it returned to.

      async revertPublishedToPrevious(req, published) {
        if (!self.apos.permission.can(req, 'publish', published)) {
          throw self.apos.error('forbidden');
        }
        const version = await self.apos.docVersions
          .getPreviousPublication(req, published);
        if (!version) {
          throw self.apos.error('invalid');
        }
        const previous = version.doc;
        // We must load relationships as if we had done a regular find
        // because relationships are read/write in A3,
        // but we don't have to call widget loaders
        const query = self.find(req).areas(false);
        await query.finalize();
        await query.after([ previous ]);

        self.copyForPublication(req, previous, published);
        // A document inserted as published was recorded before it was given
        // its publication time; the version's own time stands in for it
        published.lastPublishedAt = previous.lastPublishedAt || version.createdAt;
        published = await self.update(req.clone({
          mode: 'published',
          aposRestoreVersion: version._id
        }), published);
        const result = {
          published
        };
        await self.emit('afterRevertPublishedToPrevious', req, result);
        const modified = await self.isModified(req, result.published);
        await self.apos.doc.db.updateOne({
          _id: published._id.replace(':published', ':draft')
        }, {
          $set: {
            modified
          }
        });
        return result.published;
      },

      // Returns true if the given draft has been modified from the published
      // version of the same document. If the draft has no published version
      // it is always considered modified.
      //
      // For convenience, you may also call with the published document. The
      // document mode you did not pass is retrieved and compared to the
      // one you did pass.
      async isModified(req, draftOrPublished) {
        // Straight to mongo for speed. We can even compare relationships
        // without loading joins because we are only interested in the permanent
        // storage of the ids and fields
        let draft, published;
        if (draftOrPublished._id.endsWith(':published')) {
          published = draftOrPublished;
          draft = await self.apos.doc.db.findOne({
            _id: published._id.replace(':published', ':draft')
          });
        } else {
          draft = draftOrPublished;
          published = await self.apos.doc.db.findOne({
            _id: draft._id.replace(':draft', ':published')
          });
        }
        if (!(published && draft)) {
          return true;
        }
        const schema = self.schema;
        return !self.apos.schema.isEqual(req, schema, draft, published);
      },
      // Called for you by `apos.doc.publish`. Copies properties from
      // `draft` to `published` where appropriate.
      copyForPublication(req, from, to) {
        // By default, we copy all schema properties not expressly excluded,
        // and no others.
        const schema = self.schema;
        for (const field of schema) {
          if (!field.unpublished) {
            to[field.name] = from[field.name];
          }
        }
      },
      // If the type is not localized, return the `_id` without modification to
      // either `_id` or `req`.
      //
      // If the type is localized, infer `req.locale` and `req.mode` from `_id`
      // if they were not set already by explicit query parameters. Conversely,
      // if the appropriate query parameters were set, rewrite
      // `_id` accordingly. Returns `_id`, after rewriting if appropriate.
      inferIdLocaleAndMode(req, _id) {
        if (!self.isLocalized()) {
          return _id;
        } else {
          return self.apos.i18n.inferIdLocaleAndMode(req, _id);
        }
      },

      // Returns an object containing the properties of doc that
      // require deduplication when archived, stored as
      // "previous published" or any other scenario where the slug
      // and similar properties should never be treated as "in conflict"
      // with content that is in play on the site. The returned object
      // contains values for those properties that have been deduplicated, and
      // can be passed to $set or Object.assign or both, depending on your
      // situation. `doc` is not changed.

      async getDeduplicationSet(req, doc) {
        const deduplicateKey = doc.aposDocId;
        if (doc.parkedId === 'archive') {
          // The primary archive itself should not deduplicate
          // and is never "previous published", either
          return {};
        }
        const prefix = 'deduplicate-' + deduplicateKey + '-';
        const suffix = '-deduplicate-' + deduplicateKey;
        const $set = {};
        _.each(self.deduplicatePrefixFields, function (name) {
          if (typeof doc[name] !== 'string') {
            // Presumably a sparse index
            return;
          }
          if (doc[name].substr(0, prefix.length) !== prefix) {
            $set[name] = prefix + doc[name];
          }
        });
        _.each(self.deduplicateSuffixFields, function (name) {
          if (typeof doc[name] !== 'string') {
            // Presumably a sparse index
            return;
          }
          if (doc[name].substr(doc[name].length - suffix.length) !== suffix) {
            $set[name] = doc[name] + suffix;
          }
        });
        return $set;
      },

      // Returns an object containing the properties of doc that
      // were formerly deduplicated (and require restoration of the original
      // slug and other potentially conflicting properties) when restored from
      // the archive, used to "undo publish" or any other scenario where the
      // slug and similar properties should once again treated as "in conflict"
      // with content that is in play on the site. The returned object contains
      // values for those properties that have been reduplicated, and can be
      // passed to $set or Object.assign or both, depending on your situation.
      // If existing docs on the site would immediately conflict, then those
      // particular fields are left in their "deduplicated" form for the user to
      // fix manually. `doc` is not changed.

      async getRevertDeduplicationSet(req, doc) {
        if (doc.parkedId === 'archive') {
          // The primary archive itself should not deduplicate
          return;
        }
        const deduplicateKey = doc.aposDocId;
        const prefix = 'deduplicate-' + deduplicateKey + '-';
        const suffix = '-deduplicate-' + deduplicateKey;
        const $set = {};
        _.each(self.deduplicatePrefixFields, function (name) {
          if (typeof doc[name] !== 'string') {
            // Presumably a sparse index
            return;
          }
          $set[name] = doc[name].replace(prefix, '');
        });
        _.each(self.deduplicateSuffixFields, function (name) {
          if (typeof doc[name] !== 'string') {
            // Presumably a sparse index
            return;
          }
          $set[name] = doc[name].replace(suffix, '');
        });
        const deduplicated = self.deduplicatePrefixFields
          .concat(self.deduplicateSuffixFields);
        for (const field of deduplicated) {
          await checkOne(field);
        }
        return $set;
        async function checkOne(name) {
          const query = {
            _id: { $ne: doc._id }
          };
          if (doc.aposLocale) {
            query.aposLocale = doc.aposLocale;
          }
          query[name] = $set[name];
          if ($set[name] === '') {
            // Assume sparse index if empty strings are seen; don't
            // generate lots of weird prefix-only email addresses
            return;
          }
          const found = await self.apos.doc.db.findOne(query, { _id: 1 });
          if (found) {
            delete $set[name];
          }
        }
      },

      async share(req, doc) {
        if (doc._edit !== true) {
          throw self.apos.error('notfound');
        }

        if (!doc._url) {
          return doc;
        }

        const { aposShareKey: _aposShareKey, ...draft } = doc;
        const aposShareKey = doc.aposShareKey || self.apos.util.generateId();

        await self.apos.doc.db.updateOne({
          _id: doc._id
        }, {
          $set: {
            aposShareKey
          }
        });

        return {
          ...draft,
          aposShareKey
        };
      },

      async unshare(req, doc) {
        if (doc._edit !== true) {
          throw self.apos.error('notfound');
        }

        if (!doc._url) {
          return doc;
        }

        const { aposShareKey: _aposShareKey, ...draft } = doc;

        await self.apos.doc.db.updateOne({
          _id: doc._id
        }, {
          $unset: {
            aposShareKey: 1
          }
        });

        return draft;
      },

      // Remove forbidden fields from document
      // A forbidden field is a field for which the current user does not have
      // the appropriate viewPermission to see it
      removeForbiddenFields(req, doc) {
        if (!doc) {
          return doc;
        }

        const forbiddenSchemaFields = Object.values(self.schema)
          .filter(field => {
            return field.viewPermission &&
              !self.apos.permission.can(
                req,
                field.viewPermission.action,
                field.viewPermission.type
              );
          });

        if (doc.aposMeta && !self.apos.permission.can(req, 'edit', doc)) {
          forbiddenSchemaFields.push({
            name: 'aposMeta'
          });
        }

        forbiddenSchemaFields.forEach(field => {
          delete doc[field.name];
          // A relationship field's stored ids and relationship fields
          if (field.idsStorage) {
            delete doc[field.idsStorage];
          }
          if (field.fieldsStorage) {
            delete doc[field.fieldsStorage];
          }
        });

        return doc;
      },

      // Resolve a `choices` / `counts` filter (i.e. a query builder name) to
      // the schema field whose distinct values that builder would expose, or
      // `undefined` when it does not correspond to a schema field.
      //
      // Most field types register a query builder named exactly after the
      // field, so an exact-name match is enough. Relationship fields are the
      // exception: they register additional builders whose names differ from
      // the schema field name — the `And` variant of the field name
      // (`_authorAnd`) and the "slug" builders that drop the leading
      // underscore (`author`, `authorAnd`). All of those run
      // `toDistinct(field.idsStorage)` against the host collection, so they
      // must resolve back to the underlying relationship field to be gated
      // exactly like the field itself. Dot-notated sub-field builders resolve
      // to their top-level schema field.
      choicesFilterField(filter) {
        if (typeof filter !== 'string') {
          return undefined;
        }
        // Exact match: covers every non-relationship field type, plus the
        // relationship field's own `field.name` builder.
        const exact = self.schema.find(f => f.name === filter);
        if (exact) {
          return exact;
        }
        // Dot-notated filters are gated by their top-level schema field.
        const topLevel = filter.split('.')[0];
        if (topLevel !== filter) {
          const parent = self.schema.find(f => f.name === topLevel);
          if (parent) {
            return parent;
          }
        }
        // Relationship alias builders. Strip an optional trailing `And`
        // operator suffix, then match either the relationship field name
        // (`_author`, reached via the `_authorAnd` operation builder) or the
        // field name without its leading underscore (`author`, reached via
        // the slug builders `author` / `authorAnd`).
        const base = filter.replace(/And$/, '');
        return self.schema.find(f =>
          f.type === 'relationship' &&
          (f.name === base || f.name.replace(/^_/, '') === base)
        );
      },

      // Returns true if the named filter is permitted to expose distinct
      // values through the `choices` / `counts` query builders given the
      // publicApiProjection. When no publicApiProjection is in effect
      // (authenticated API callers), all fields are permitted.
      //
      // This guards against leaking distinct values of fields excluded by
      // `publicApiProjection`, since MongoDB's `distinct` operator ignores
      // projections. Projections set explicitly by authenticated users are
      // not restricted — they are a voluntary narrowing of query results,
      // not a security boundary.
      choicesFieldAllowedByProjection(filter, projection) {
        if (!projection || !Object.keys(projection).length) {
          return true;
        }
        // Resolve the builder to its underlying schema field, mapping
        // relationship alias builders back to the relationship field so the
        // projection check cannot be bypassed by requesting the alias name.
        // Builders not backed by a schema field are not gated.
        const field = self.choicesFilterField(filter);
        if (!field) {
          return true;
        }
        // Projection keys that would expose this field's values to the client.
        // For a relationship, exposure of either the relationship property
        // itself or its `idsStorage` (the property MongoDB's `distinct`
        // actually reads) permits the choices.
        const keys = [ field.name ];
        if (field.idsStorage) {
          keys.push(field.idsStorage);
        }
        const values = Object.values(projection);
        const hasInclusion = values.some(v => v && v !== 0);
        const hasExclusion = values.some(v => v === 0 || v === false);
        if (hasInclusion) {
          // Inclusion projection: at least one relevant key must be included.
          return keys.some(key => Boolean(projection[key]));
        }
        if (hasExclusion) {
          // Exclusion projection: no relevant key may be explicitly excluded.
          return keys.every(
            key => projection[key] !== 0 && projection[key] !== false
          );
        }
        return true;
      },

      // Returns a copy of the laundered `sort` object without any keys that
      // refer to properties excluded by the `projection`. Used for public API
      // requests restricted by `publicApiProjection`, so that sorting cannot
      // be used to learn the relative values of hidden fields. Returns
      // `undefined` if no keys remain, so that the default sort applies.
      // Non-object sorts (e.g. `'search'`) are returned unchanged.
      sortAllowedByProjection(sort, projection) {
        if (!sort || (typeof sort !== 'object')) {
          return sort;
        }
        if (!projection || !Object.keys(projection).length) {
          return sort;
        }
        const values = Object.values(projection);
        const hasInclusion = values.some(v => v && v !== 0);
        const included = key => Object.hasOwn(projection, key) &&
          Boolean(projection[key]);
        const excluded = key => Object.hasOwn(projection, key) &&
          ((projection[key] === 0) || (projection[key] === false));
        const result = {};
        for (const [ key, value ] of Object.entries(sort)) {
          let allowed;
          if (key === '_id') {
            allowed = !excluded('_id');
          } else {
            // `titleSortified` reveals the same information as `title`.
            // A dot path is exposed if it, or any of its ancestors, is.
            const parts = key.replace(/Sortified$/, '').split('.');
            const paths = parts.map((part, i) => parts.slice(0, i + 1).join('.'));
            allowed = hasInclusion
              ? paths.some(included)
              : !paths.some(excluded);
          }
          if (allowed) {
            result[key] = value;
          }
        }
        return Object.keys(result).length ? result : undefined;
      },

      // Returns true if the current user is permitted to view the field
      // exposed by the named filter according to any schema-level
      // `viewPermission`. Filters that don't resolve to a schema field are
      // permitted. Relationship alias builders and dot-notated sub-field
      // builders resolve to their underlying top-level field (see
      // `choicesFilterField`), since `viewPermission` is declared on
      // top-level fields (see `removeForbiddenFields`) — matching only the
      // literal filter name would let the relationship alias builders bypass
      // this check the same way they bypassed the projection check.
      choicesFieldAllowedByViewPermission(req, filter) {
        const field = self.choicesFilterField(filter);
        if (!field || !field.viewPermission) {
          return true;
        }
        return self.apos.permission.can(
          req,
          field.viewPermission.action,
          field.viewPermission.type
        );
      },

      // Returns a copy of the laundered `sort` object without any keys that
      // refer to fields the current user may not view according to their
      // `viewPermission`, so that sorting cannot be used to learn the relative
      // values of those fields. Returns `undefined` if no keys remain, so that
      // the default sort applies. Non-object sorts (e.g. `'search'`) are
      // returned unchanged. The type-agnostic managers find docs of every
      // type, so for them the fields of every doc type are considered.
      sortAllowedByViewPermission(req, sort) {
        if (!sort || (typeof sort !== 'object')) {
          return sort;
        }
        const managers = [
          '@apostrophecms/any-doc-type',
          '@apostrophecms/any-page-type'
        ].includes(self.__meta.name)
          ? Object.values(self.apos.doc.managers)
          : [ self ];
        const result = {};
        for (const [ key, value ] of Object.entries(sort)) {
          const name = key.replace(/Sortified$/, '');
          if (managers.every(
            manager => manager.choicesFieldAllowedByViewPermission(req, name)
          )) {
            result[key] = value;
          }
        }
        return Object.keys(result).length ? result : undefined;
      },

      composeFilters() {
        // TODO: keep in sync with page/index.js composeFilters
        self.filters = Object.entries(self.filters)
          .map(([ name, filter ]) => ({
            name,
            ...filter,
            inputType: filter.inputType || 'select'
          }));

        // Add a null choice if not already added or set to `required`
        self.filters.forEach((filter) => {
          if (Array.isArray(filter.choices)) {
            if (
              !filter.required &&
              !filter.choices.find((choice) => choice.value === null)
            ) {
              filter.def = null;
              filter.choices = filter.inputType === 'checkbox'
                ? filter.choices
                : filter.choices.concat({
                  value: null,
                  label: 'apostrophe:none'
                });
            }
          } else {
            // Dynamic choices from the REST API, but
            // we need a label for "no opinion"
            filter.nullLabel = filter.inputType === 'radio'
              ? 'apostrophe:any'
              : 'apostrophe:filterMenuChooseOne';
          }
          if (filter.inputType === 'checkbox') {
            filter.def = [];
          }
        });
      },

      composeColumns() {
        self.columns = Object.keys(self.columns).map((key) => ({
          name: key,
          ...self.columns[key]
        }));
      },

      // Returns an object with `metadata` (array of URL metadata
      // entries) and `attachmentDocIds` (array of full `_id` strings
      // for docs referenced via relationships to types with
      // attachment fields).
      //
      // When `options.attachments` is truthy, each document is also
      // inspected for attachment references via
      // `attachment.collectUsedDocIds()`, otherwise `attachmentDocIds`
      // is returned as an empty array.
      async getAllUrlMetadata(req, { attachments = false } = {}) {
        const result = {
          metadata: [],
          attachmentDocIds: []
        };
        let skip = 0;
        let docs = [];

        do {
          // Paginate through 100 at a time to avoid exhausting
          // memory
          docs = await self.getUrlMetadataQuery(req)
            .skip(skip)
            .limit(100)
            .toArray();
          await Promise.all(docs.map(async doc => {
            result.metadata.push(...await self.getUrlMetadata(req, doc));
            if (attachments) {
              result.attachmentDocIds.push(
                ...self.apos.attachment.collectUsedDocIds(req, doc)
              );
            }
          }));
          skip += docs.length;
        } while (docs.length > 0);

        return result;
      },

      // Used to build sitemaps and assist in static site builds. Extend to
      // return all URLs that provide views of this document and
      // should be included in sitemaps and static builds. You may
      // use `async` when extending
      getUrlMetadata(req, doc) {
        if (!doc._url) {
          return [];
        }
        return [
          {
            url: doc._url,
            type: doc.type,
            aposDocId: doc.aposDocId,
            i18nId: doc.aposDocId,
            _id: doc._id,
            // For legacy reasons. Google 100% ignores this
            changefreq: 'daily',
            // For legacy reasons. Google 100% ignores this
            priority: 1.0
          }
        ];
      },

      // Extend to change the query used when fetching documents of this type
      // for purposes of building sitemaps and static sites. Should be efficient
      // while still capturing enough information to generate all URLs for
      // this particular type of document. By default no relationships are fetched
      // and widget loaders for areas are not run
      getUrlMetadataQuery(req) {
        return self.find(req, {})
          .relationships(false)
          .areas(false);
      }

    };
  },
  extendMethods(self) {
    return {
      getBrowserData(_super, req) {
        const initialBrowserOptions = _super(req);

        const {
          name, label, pluralLabel
        } = self.options;

        const browserOptions = {
          ...initialBrowserOptions,
          name,
          label,
          pluralLabel,
          relatedDocument: self.options.relatedDocument,
          canCreate: self.apos.permission.can(req, 'create', self.name, 'draft'),
          canEdit: self.apos.permission.can(req, 'edit', self.name, 'draft'),
          canPublish: self.apos.permission.can(req, 'publish', self.name),
          canArchive: self.apos.permission.can(req, 'delete', self.name)
        };
        browserOptions.canLocalize = browserOptions.canEdit &&
          self.options.localized &&
          Object.keys(self.apos.i18n.locales).length > 1 &&
          Object.values(self.apos.i18n.locales).some(locale => locale._edit);
        browserOptions.action = self.action;
        browserOptions.schema = self.allowedSchema(req);
        browserOptions.localized = self.isLocalized();
        browserOptions.autopublish = self.options.autopublish;
        browserOptions.versions = self.apos.docVersions.hasVersions(self.options);
        browserOptions.previewDraft = self.isLocalized() &&
          !browserOptions.autopublish &&
          self.options.previewDraft;
        browserOptions.relationshipSuggestionFields = self.options
          .relationshipSuggestionFields;

        return browserOptions;
      }
    };
  },
  queries(self, query) {
    return {
      builders: {
        transformDraftForSharing: {
          after(results) {
            if (!self.isShareDraftRequest(query.req)) {
              return;
            }

            const { aposShareId, aposShareKey } = query.req.query;

            // Change drafts values to make it pass for a published document
            results.forEach(transformDraftToPublished);

            function transformDraftToPublished (result) {
              if (result._id === aposShareId && result.aposShareKey === aposShareKey) {
                const changeToPublished = string => string.replace(':draft', ':published');

                result._id = changeToPublished(result._id);
                result.aposLocale = changeToPublished(result.aposLocale);
                result.aposMode = 'published';
              }
            }
          }
        },
        // `.criteria({...})` Sets the MongoDB criteria, discarding
        // criteria previously added using this
        // method or the `and` method. For this reason,
        // `and` is a more common choice. You can also
        // pass a criteria object as the second argument
        // to any `find` method.

        criteria: {
          def: {}
        },

        // If `.log(true)` is invoked, the query
        // criteria are logged to the console.
        log: {
          def: false
        },

        // `.addLateCriteria({...})` provides an object to be merged directly
        // into the final criteria object that will go to MongoDB. This is to be
        // used only in cases where MongoDB forbids the use of an operator
        // inside `$and`.
        //
        // TODO: Since `$near` can now be used in `$and` operators, this query
        // builder is deprecated and should be removed in the 4.x major version.
        addLateCriteria: {
          set(c) {
            let lateCriteria = query.get('lateCriteria');
            if (!lateCriteria) {
              lateCriteria = { ...c };
            } else {
              Object.assign(lateCriteria, c);
            }
            query.set('lateCriteria', lateCriteria);
          }
        },

        // `.and({ price: { $gte: 0 } })` requires the query to match only
        // documents with a price greater than 0, in addition to all other
        // criteria for the query.
        //
        // Since this is the main way additional criteria get merged, this
        // method performs a few transformations of the query to make it more
        // readable when APOS_LOG_ALL_QUERIES=1 is in the environment.

        and: {
          set(c) {
            if (!c) {
              // So we don't crash on our default value
              return;
            }
            if (!Object.keys(c).length) {
              // Don't add empty criteria objects to $and
              return;
            }
            // Simplify an $or chain of one
            if (c.$or && (Object.keys(c).length === 1) && (c.$or.length === 1)) {
              c = c.$or[0];
            }
            const criteria = query.get('criteria');
            // If the existing criteria is {} just replace it
            if ((!criteria) || (!Object.keys(criteria).length)) {
              query.criteria(c);
            } else {
              if (criteria.$and) {
                // Improve readability, avoid nesting
                criteria.$and.push(c);
              } else {
                query.criteria({
                  $and: [ criteria, c ]
                });
              }
            }
          }
        },

        // `.project({...})` sets the MongoDB projection. You can also
        // set the projection as the third argument to any
        // `find` method. The name was changed in 3.x to match
        // MongoDB's name for this chainable method of their
        // cursors.

        project: {
          launder (p) {
            // check that project is an object
            if (!p || typeof p !== 'object' || Array.isArray(p)) {
              return {};
            }

            const projection = Object.entries(p).reduce((acc, [ key, val ]) => {
              // Field names come from the query string. Never pass on
              // a path that could reach Object.prototype (CWE-1321)
              if (key.split('.').some(segment => unsafeProjectionSegments.has(segment))) {
                return acc;
              }
              return {
                ...acc,
                [key]: self.apos.launder.boolean(val)
              };
            }, {});

            return projection;
          },
          finalize() {
            let projection = { ...query.get('project') };
            const relationships = query.get('relationships');
            // Never exclude `type` and `metaType` (see below). Removing the
            // fields a user may not view from REST API responses also relies
            // on them (`apos.doc.removeForbiddenFieldsDeep`)
            for (const property of [ 'type', 'metaType' ]) {
              if ((property in projection) && !projection[property]) {
                delete projection[property];
              }
            }
            // Keys beginning with `_` are computed values
            // (exception: `_id`). They do not make sense
            // in MongoDB projections. However Apostrophe
            // projections take advantage of this opportunity
            // to look up the properties the developer
            // really needs to compute them, and add them
            // to the projection instead.
            const add = [];
            const remove = [];

            // MongoDB allows `_id: 0` in an inclusion projection, so it does
            // not make the projection an exclusion projection
            const entries = Object.entries(projection);
            const isInclusion = entries.some(([ key, value ]) => value) &&
              !entries.some(([ key, value ]) => !value && (key !== '_id'));

            // Add fundamentals by default to allow Apostrophe's core
            // operations to find what they expect (determining document type,
            // distinguishing documents from widgets)
            if (isInclusion) {
              add.push('type');
              add.push('metaType');
            }

            // Add relationships storage fields in projection
            if (Array.isArray(relationships) && isInclusion) {
              // Didn't find any other way, should work
              const type = query.get('type');
              const manager = self.apos.doc.getManager(type);
              const directRelations = relationships.map(rel => rel.split('.')[0]);

              if (manager) {
                for (const field of manager.schema) {
                  if (field.type !== 'relationship') {
                    continue;
                  }

                  if (relationships === true || directRelations.includes(field.name)) {
                    add.push(field.idsStorage);
                    if (field.fieldsStorage) {
                      add.push(field.fieldsStorage);
                    }
                  }
                }
              }
            }

            for (const [ key, val ] of Object.entries(projection)) {
              if (!val) {
                // For a negative projection this is just
                // not a good idea. We don't want to surprise
                // the developer by not fetching `slug` just
                // because they don't want `_url`.
                continue;
              }
              if (key.toString().substring(0, 1) === '_') {
                if (key === '_id') {
                  continue;
                }
                if (!query.projectComputedField(key, add)) {
                  self.apos.util.warn(self.__meta.name + ': a projection cannot find a computed field (' + key + ') unless it is _url\nor the name of a forward relationship in the schema for the type being found.\nThis does not mean the field will not work, but it is on you to know\nwhat fields power it, or if they are even coming from the doc itself.');
                } else {
                  // We don't get the _ property itself
                  // (for one thing, Apostrophe is removing it on every save)
                  remove.push(key);
                }
              }
            }
            projection = { ...projection };
            for (const property of add) {
              projection[property] = 1;
            }
            for (const property of remove) {
              delete projection[property];
            }
            if (query.get('search')) {
              // MongoDB mandates this if we want to sort on search result
              // quality
              projection.textScore = { $meta: 'textScore' };
            } else if (projection.textScore) {
              // Gracefully elide the textScore projection when it is not
              // useful and would cause an error anyway.
              //
              // This allows the reuse of the `project()` value passed to one
              // query in a second query without worrying about whether the
              // second query contains a search or not
              delete projection.textScore;
            }
            query.set('project', projection);
          }
        },

        // `.distinctCounts(true)` makes it possible to obtain
        // counts for each distinct value after a call to
        // `toCount()` is resolved by calling `query.get('distinctCounts')`.
        // These are returned as an object in which the keys are
        // the distinct values of the field, and the values
        // are the number of occurrences for each value.
        //
        // This has a performance impact.

        distinctCounts: {
          def: false
        },

        // `.defaultSort({ title: 1 })` changes the default value for the
        // `sort` query builder. The argument is the same as for the `sort`
        // query builder: an object like `{ title: 1 }`. `false` can be passed
        // to clear a default.
        //
        // This query builder is called by @apostrophecms/piece-type based on
        // its `sort` configuration option.
        //
        // It is distinct from the `sort` feature so that we can
        // distinguish between cases where a default sort should be ignored
        // (for instance, the `search` query builder is present) and cases
        // where a sort is explicitly demanded by the user.

        defaultSort: {
          // Actual implementation is in the sort feature
        },

        // `.sort({ title: 1 }` determines the sort order, similar to how
        // MongoDB does it, with some extra features.
        //
        // If `false` is explicitly passed, there is
        // *no sort at all* (helpful with `$near`).
        //
        // If this method is never called or the argument is
        // undefined, a case-insensitive sort on the title
        // is the default, unless `search()` has been
        // called, in which case a sort by search result
        // quality is the default.
        //
        // If you sort on a field that is defined in the
        // schema for the specific doc type you are finding,
        // and that field has the `sortify: true` option in
        // its schema field definition, then this query builder will
        // automatically substitute a "sortified" version of
        // the field that is case-insensitive, ignores
        // extra whitespace and punctuation, etc. for a
        // more natural sort than MongoDB normally provides.
        //
        // For instance, `title` has `sortify: true` for all
        // doc types, so you always get the more natural sort.

        sort: {
          launder(s) {
            if (s === 'search') {
              return s;
            }
            if ((typeof s) !== 'object') {
              return undefined;
            }
            const sort = {};
            for (let [ key, val ] of Object.entries(s)) {
              if (typeof (key) !== 'string') {
                return;
              }
              if (val === '-1') {
                val = -1;
              } else if (val === '1') {
                val = 1;
              }
              if ((val !== -1) && (val !== 1)) {
                return;
              }
              sort[key] = val;
            }
            return sort;
          },

          finalize: function() {
            query.finalizeSort();
          }
        },

        // `.skip(10)` skips the first 10 matching documents. Affects
        // `toArray` and `toObject`. Does not affect
        // `toDistinct` or `toMongo`.

        skip: {
          launder(s) {
            return self.apos.launder.integer(s, 0, 0);
          }
        },

        // `.limit(10)` limits the result to the first 10 matching
        // documents, after skip is taken into account. Affects `toArray` only.

        limit: {
          launder(s) {
            return self.apos.launder.integer(s, 0, 0);
          }
        },

        // `.perPage(10)` allows you to paginate docs rather than using
        // skip and limit directly.
        //
        // Sets the number of docs per page and enables the
        // use of the `page` query builder to indicate the current page number.
        //
        // Used by `@apostrophecms/piece-type` and
        // `@apostrophecms/piece-page-type`.

        perPage: {
          def: undefined,
          launder(i) {
            return self.apos.launder.integer(i, 1, 1);
          }
        },

        // `.page(5)` sets the current page number to the 5th page
        // overall (there is no page 0). You must also
        // use `perPage`.
        //
        // Used by `@apostrophecms/piece-type` and
        // `@apostrophecms/piece-page-type`.

        page: {
          def: 1,
          launder(i) {
            return self.apos.launder.integer(i, 1, 1);
          },
          finalize() {
            if (query.get('perPage')) {
              query.skip((query.get('page') - 1) * query.get('perPage'));
              query.limit(query.get('perPage'));
            }
          }
        },

        // `.permission('edit')` would limit the returned docs to those for
        // which the user associated with the query's `req` has the named
        // permission. By default, `view` is checked for. You might want to
        // specify `edit`.
        //
        // USE WITH CARE: If you pass `false`, permissions checks are disabled
        // for this particular query.
        //
        // If this method is never called, or you pass
        // `undefined` or `null`, `view` is still checked for.
        //
        // In all cases, all of the returned docs are marked
        // with `_edit: true` properties
        // if the user associated with the request is allowed to
        // do that. This is useful if you are fetching
        // docs for viewing but also want to know which ones
        // can be edited.

        permission: {
          finalize() {
            const permission = query.get('permission');
            if (permission !== false) {
              query.and(self.apos.permission.criteria(query.req, permission || 'view'));
            }
          },
          after(results) {
            // In all cases we mark the docs with ._edit and ._publish if
            // the req is permitted to do those things
            self.apos.permission.annotate(query.req, 'create', results);
            self.apos.permission.annotate(query.req, 'edit', results);
            self.apos.permission.annotate(query.req, 'publish', results);
            self.apos.permission.annotate(query.req, 'delete', results);
          }
        },

        // `.autocomplete('sta')` limits results to docs which are a good match
        // for a partial string beginning with `sta`, for instance `station`.
        // Appropriate words must exist in the title or other text schema fields
        // of the doc (autocomplete is not full text body search). Those words
        // are then fed back into the `search` query builder to prioritize the
        // results.

        autocomplete: require('./lib/autocomplete.js')(self, query),

        // `.search('tree')` limits results to those matching that text search.
        // Search is implemented using MongoDB's `$text` operator and a full
        // text index.
        //
        // If this query builder is set, the `sort` query builder will default
        // to sorting by search quality. This is important because the worst of
        // the full-text search matches will be of very poor quality.

        search: {
          finalize() {
            // Other finalizers also address other
            // aspects of this, like adjusting
            // projection and sort
            const search = query.get('search');
            if (search) {
              if (query.get('regexSearch')) {
                // TODO: is this necessary in MongoDB 3.4+?
                // A query builder like the `geo` query builder of
                // @apostrophecms/places has warned us that `$near` or another
                // operator incompatible with `$text` is present. We must dumb
                // down to regex search
                query.and({
                  highSearchText: self.apos.util.searchify(search)
                });
              } else {
                // Set up MongoDB text index search
                query.and({
                  $text: { $search: search }
                });
              }
            }
          },
          launder(s) {
            return self.apos.launder.string(s);
          }
        },

        // `.archived(flag)`. If flag is `false`, `undefined` or this method is
        // never called, the query returns only docs not in the archive. This is
        // the default behavior.
        //
        // if flag is `true`, returns only docs in the archive. Note permissions
        // would still prevent a typical site visitor from obtaining any
        // results, but an editor might.
        //
        // if flag is `null` (not undefined), return
        // docs regardless of archived status.

        archived: {
          finalize() {
            const archived = query.get('archived');
            if (archived === null) {
              // We are interested regardless of archived state
              return;
            }
            if (!archived) {
              // allow archived to work as a normal boolean; also treat
              // docs inserted with no archived property at all as not
              // being archived. Yes it is safe to use $ne with
              // an index: https://github.com/apostrophecms/apostrophe/issues/1601
              query.and({
                archived: {
                  $ne: true
                }
              });
              return;
            }
            query.and({
              archived: true
            });
          },
          launder(s) {
            return self.apos.launder.booleanOrNull(s);
          },
          choices() {
            // For the archive query builder, it is generally a mistake not to
            // offer "No" as a choice, even if everything is in the archive, as
            // "No" is often the default.
            return [
              {
                value: '0',
                label: 'apostrophe:no'
              },
              {
                value: '1',
                label: 'apostrophe:yes'
              }
            ];
          }
        },

        // `._ids([ id1, id2... ])` causes the query to return only those
        // documents, and to return them in that order, assuming the documents
        // with the specified ids exist. All documents are fetched in the
        // same locale regardless of the locale suffix of the _ids. If
        // no locale can be determined via query parameters, the locale is
        // inferred from the first _id in the set.
        //
        // Can also be called with a string, which is treated as a single `_id`.

        _ids: {
          set(values) {
            if (Array.isArray(values)) {
              query.set('_ids', values);
            } else if (values) {
              query.set([ values ]);
            }
          },
          launder(values) {
            return self.apos.launder.ids(values);
          },
          finalize() {
            if (!query.get('_ids')) {
              return;
            }
            const criteria = {};
            let values = query.get('_ids');
            if (!values.length) {
              // MongoDB gets mad if you have an empty $in
              criteria._id = { _id: null };
              query.and(criteria);
              return;
            }
            if (self.isLocalized()) {
              const parts = values[0].split(':');
              if (parts.length > 1) {
                values = values.map(value => self.inferIdLocaleAndMode(query.req, `${value.split(':')[0]}:${parts[1]}:${parts[2]}`));
              }
            }
            criteria._id = { $in: values };
            query.and(criteria);
            query.set('_idsSkip', query.get('skip'));
            query.set('_idsLimit', query.get('limit'));
            query.set('skip', undefined);
            query.set('limit', undefined);
          },
          after(results) {
            const values = query.get('_ids');
            if (!values) {
              return;
            }
            const temp = self.apos.util.orderById(values, results, '_id');
            let i;
            // Must modify array in place
            for (i = 0; (i < temp.length); i++) {
              results[i] = temp[i];
            }
            const skip = query.get('_idsSkip');
            const limit = query.get('_idsLimit');
            if ((typeof (skip) !== 'number') && (typeof (limit) !== 'number')) {
              return;
            }
            // Put them in the correct order as specified first
            // We must modify the array object in place, as there is no
            // provision for returning a new one
            results.splice(0, skip);
            results.splice(limit, results.length - limit);
          }
        },

        // If set to true, attach a `_publishedDoc` property to each draft
        // document, containing the related published document.

        withPublished: {
          launder(value) {
            return self.apos.launder.boolean(value);
          },
          async after(results) {
            if (!self.isLocalized()) {
              return;
            }
            const value = query.get('withPublished');
            if (!value) {
              return;
            }
            if (!results.length) {
              return;
            }
            const _req = query.req.clone({
              mode: 'published'
            });
            const publishedDocs = await self.find(_req)
              ._ids(results.map(result => {
                return result._id.replace(':draft', ':published');
              })).project(query.get('project')).toArray();

            for (const doc of results) {
              const publishedDoc = publishedDocs
                .find(publishedDoc => doc.aposDocId === publishedDoc.aposDocId);
              doc._publishedDoc = publishedDoc;
            }
          }
        },

        // `.type('product')` causes the query to only retrieve documents of the
        // specified type. Filters out everything else.
        //
        // Generally you don't want to call this method directly.
        // Call the `find()` method of the doc type manager
        // for the type you are interested in. This will also
        // give you a query of the right subclass.

        type: {
          finalize() {
            const type = query.get('type');
            if (type) {
              query.and({ type });
            }
          }
        },

        // `.relationships(true)`. Fetches relationships by default, for all
        // types retrieved, based on the schema for each type. If
        // `relationships(false)` is explicitly called no relationships are
        // fetched. If `relationships([ ... ])` is invoked with an array of
        // relationship names only those relationships and those intermediate to
        // them are fetched (dot notation). See `@apostrophecms/schema` for more
        // information.

        relationships: {
          def: true,
          async after(results) {
            const relationships = query.get('relationships');
            if (!relationships) {
              return;
            }
            const resultsByType = _.groupBy(results, 'type');
            for (const type of _.keys(resultsByType)) {
              const manager = self.apos.doc.getManager(type);
              // Careful, there will be no manager if type was not part of the
              // projection
              if (manager && manager.schema) {
                await self.apos.schema.relate(
                  query.req,
                  manager.schema,
                  resultsByType[type],
                  relationships
                );
              }
            }
          }
        },

        // `.attachments(true)` annotates all attachment fields in the
        // returned documents with URLs as documented for the
        // `apos.attachment.all` method. Used by our REST APIs.
        //
        // Must appear after the `relationships` builder so that
        // relationship `_fields` (e.g. crop coordinates) are
        // available when `attachment.all` generates `_urls`.

        attachments: {
          def: true,
          after(results) {
            const attachments = query.get('attachments');

            if (attachments) {
              self.apos.attachment.all(results, { annotate: true });
            }
          },
          launder(b) {
            return self.apos.launder.boolean(b);
          }
        },

        // `.addUrls(true)`. Invokes the `addUrls` method of all doc type
        // managers with relevant docs among the results, if they have one.
        //
        // The `addUrls` method receives `(req, docs)`. All of the docs will be
        // of the appropriate type for that manager.
        //
        // The `addUrls` method should add the `._url` property to each doc,
        // if possible.
        //
        // If it is not possible (there is no corresponding pieces-page)
        // it may be left unset.
        //
        // Defaults to `true`. If set to false, `addUrls` methods are
        // not invoked.

        addUrls: {
          def: true,
          async after(results) {
            const req = query.req;
            const val = query.get('addUrls');
            if (!val) {
              return;
            }

            async function addUrlsByType(reqForUrls, docs) {
              const byType = {};
              for (const doc of docs) {
                byType[doc.type] = byType[doc.type] || [];
                byType[doc.type].push(doc);
              }
              for (const type of Object.keys(byType)) {
                const manager = self.apos.doc.getManager(type);
                if (manager?.addUrls) {
                  await manager.addUrls(reqForUrls, byType[type]);
                }
              }
            }

            // When locale(null) was used, docs may span multiple
            // locales. Group by locale and resolve URLs with a
            // locale-appropriate req so each doc gets the correct
            // _url for its own locale.
            if (query.get('locale') === null) {
              const locales = self.apos.i18n.locales;
              const byLocale = {};
              for (const doc of results) {
                const locale =
                  doc.aposLocale?.split(':')[0] || req.locale;
                if (!locales[locale]) {
                  continue;
                }
                byLocale[locale] = byLocale[locale] || [];
                byLocale[locale].push(doc);
              }
              for (const [ locale, localeDocs ] of Object.entries(byLocale)) {
                const localeReq = locale === req.locale
                  ? req
                  : req.clone({ locale });
                await addUrlsByType(localeReq, localeDocs);
              }
              return;
            }

            await addUrlsByType(req, results);
          }
        },

        // `.previous({ doc object goes here })`. If set to a doc object, this
        // query builder will limit results to the docs that precede it in the
        // current sort order.
        //
        // In addition to the current sort, the `_id` is used as a tiebreaker
        // sort to avoid loops.

        previous: {
          def: false,
          finalize() {
            query.nextOrPrevious('previous');
          }
        },

        // `.next({ doc object goes here })`. If set to a doc object, this
        // query builder will limit results to the docs that follow it in the
        // current sort order.
        //
        // In addition to the current sort, the `_id` is used as a tiebreaker
        // sort to avoid loops.

        next: {
          def: false,
          finalize() {
            query.nextOrPrevious('next');
          }
        },

        // All docs that are part of the page tree (they have a slug
        // beginning with a `/`) receive a `._url` property, which takes the
        // sitewide prefix into account if necessary. Always use this property.
        // Never use the slug as a URL.
        //
        // This feature is turned on by default, but you may chain
        // `.pageUrl(false)` to disable it for a particular query.
        //
        // Note that many type-specific queries, such as those for `pieces`,
        // also add a `._url` property appropriate to their type if a suitable
        // pieces page is available.

        pageUrl: {
          def: true,
          after(results) {
            const req = query.req;
            const crossLocale = query.get('locale') === null;
            const localeReqs = {};
            for (const result of results) {
              if (
                (!result.archived) &&
                result.slug &&
                self.apos.page.isPage(result)
              ) {
                const urlReq = getReqForLocale(result);
                result._url = `${urlReq.prefix}${result.slug}`;
              }
            }
            function getReqForLocale(doc) {
              if (!crossLocale || !doc.aposLocale) {
                return req;
              }
              const locale = doc.aposLocale.split(':')[0];
              if (!self.apos.i18n.locales[locale]) {
                return req;
              }
              if (!localeReqs[locale]) {
                localeReqs[locale] =
                  locale === req.locale
                    ? req
                    : req.clone({ locale });
              }
              return localeReqs[locale];
            }
          }
        },

        // The areas query builder calls the `load` methods of the
        // widget type managers for widgets in areas. By default
        // this does occur. With `.areas(false)` you can
        // shut it off for a particular query. With
        // .areas([ 'thumbnail' ]) you can load just that
        // one area for all pages matching the query.

        areas: {
          def: true,
          async after(results) {
            const setting = query.get('areas');
            if (!setting) {
              return;
            }
            const req = query.req;

            const widgetsByType = {};

            for (const doc of results) {
              const areasInfo = [];
              const arrayItemsInfo = [];
              self.apos.doc.walk(doc, (o, k, v, dotPath) => {
                if (v) {
                  if (v.metaType === 'area') {
                    areasInfo.push({
                      area: v,
                      dotPath
                    });
                  } else if (doc._edit && (v.metaType === 'arrayItem')) {
                    arrayItemsInfo.push({
                      arrayItem: v,
                      dotPath
                    });
                  }
                }
              });

              if (areasInfo.length) {
                for (const info of areasInfo) {
                  const area = info.area;
                  const dotPath = info.dotPath;
                  if (setting && Array.isArray(setting)) {
                    if (!_.includes(setting, dotPath)) {
                      continue;
                    }
                  }
                  if (doc._edit) {
                    area._edit = true;
                  }

                  area._docId = doc._docId || ((doc.metaType === 'doc') ? doc._id : null);
                  for (const item of area.items) {
                    if (area._edit) {
                      // Keep propagating ._edit so a widget can be passed
                      // like a doc to aposArea if it contains nested areas.
                      // -Tom
                      item._edit = true;
                    }
                    item._docId = area._docId;
                    if (!widgetsByType[item.type]) {
                      widgetsByType[item.type] = [];
                    }
                    widgetsByType[item.type].push(item);
                  }
                }
              }
              // We also need to track which array items are editable,
              // for purposes of allowing areas nested in them to
              // be edited in context
              for (const info of arrayItemsInfo) {
                const arrayItem = info.arrayItem;
                arrayItem._docId = doc._docId || ((doc.metaType === 'doc') ? doc._id : null);
                arrayItem._edit = doc._edit;
              }
            }

            if (req.deferWidgetLoading && (!req.loadingDeferredWidgets)) {
              const types = Object.keys(widgetsByType);
              for (const type of types) {
                const manager = self.apos.area.getWidgetManager(type);
                if (!manager) {
                  self.apos.area.warnMissingWidgetType(type);
                } else if (manager.options.defer) {
                  req.deferredWidgets = req.deferredWidgets || {};
                  req.deferredWidgets[type] = (req.deferredWidgets[type] || [])
                    .concat(widgetsByType[type]);
                  delete widgetsByType[type];
                }
              }
            }

            for (const type of _.keys(widgetsByType)) {
              const manager = self.apos.area.getWidgetManager(type);
              if (!manager) {
                self.apos.area.warnMissingWidgetType(type);
              }
              if (!(manager && manager.load)) {
                continue;
              }
              await manager.loadIfSuitable(req, widgetsByType[type]);
            }
          }
        },

        choices: {
          def: false,
          launder(choices) {
            return self.sanitizeFieldList(choices);
          },
          prefinalize() {
            // Capture the query to be cloned before it is finalized so we can
            // still turn filters on and off, if we wait too long
            // those will already have been and()'ed into the criteria
            query.set('choices-query-prefinalize', query.clone());
          },
          async after(results) {
            const filters = query.get('choices');
            if (!filters) {
              return;
            }
            const choices = {};
            const baseQuery = query.get('choices-query-prefinalize');
            baseQuery.set('choices-query-prefinalize', null);
            const publicApiProjection = query.get('publicApiProjection');
            for (const filter of filters) {
              // The choices for each filter should reflect the effect of all
              // filters except this one (filtering by topic pairs down the list
              // of categories and vice versa)
              const _query = baseQuery.clone();
              // Make sure this is a legitimate builder before attempting to
              // shut it off
              if (!Object.hasOwn(query.builders, filter)) {
                continue;
              }
              // Make sure it would ever be accepted via a query parameter
              // before attempting to shut it off
              if (!query.builders[filter].launder) {
                continue;
              }
              // Do not leak distinct values of fields excluded by the
              // publicApiProjection. MongoDB's `distinct` ignores projections,
              // so we must enforce this ourselves here. Only applies to the
              // public API; authenticated users who set their own projections
              // are not restricted.
              if (!self.choicesFieldAllowedByProjection(filter, publicApiProjection)) {
                continue;
              }
              // Do not leak distinct values of fields the current user does
              // not have permission to view via a schema-level viewPermission.
              if (!self.choicesFieldAllowedByViewPermission(query.req, filter)) {
                continue;
              }
              // Now shut it off
              _query[filter](null);
              choices[filter] = await _query.toChoices(filter, { counts: query.get('counts') });
            }
            if (query.get('counts')) {
              query.set('countsResults', choices);
            } else {
              query.set('choicesResults', choices);
            }
          }
        },

        // Alternative to `choices` that also returns a count property for each
        // choice, has a higher impact on the db
        counts: {
          def: false,
          launder(counts) {
            return self.sanitizeFieldList(counts);
          },
          set(choices) {
            query.choices(choices);
            query.set('counts', true);
          }
        },

        locale: {
          def: false,
          finalize() {
            if (!self.isLocalized()) {
              return;
            }
            let queryLocale = query.get('locale');
            if (queryLocale === false) {
              queryLocale = `${query.req.locale}:${query.req.mode}`;
            }
            if (queryLocale) {
              const $or = [
                {
                  aposLocale: queryLocale
                },
                {
                  aposLocale: null
                }
              ];

              if (self.isShareDraftRequest(query.req)) {
                const { aposShareId, aposShareKey } = query.req.query;

                $or.push({
                  _id: aposShareId,
                  aposShareKey,
                  aposLocale: queryLocale.replace(':published', ':draft')
                });
              }

              query.and({ $or });
            }
          }
        },

        viewContext: {
          def: null,
          launder(viewContext) {
            return [ 'manage', 'relationship' ].includes(viewContext) ? viewContext : null;
          }
        }
      },

      methods: {

        // Add a query builder to the query. Used to implement
        // the builder section of the module specification, and
        // also called on the fly by the schemas module which
        // automatically adds query builders for the common
        // schema field types.

        addBuilder(name, definition) {
          const set = definition.set || (value => {
            query.set(name, value);
          });
          query[name] = function() {
            if (query._finalized) {
              throw new Error(`The query has already been finalized, refusing to invoke the ${name} query builder. You may want to clone the query: query.clone()`);
            }
            set.apply(query, arguments);
            return query;
          };
          query.builders[name] = definition;
        },

        // Returns an array of all distinct values
        // for the given `property`. Not chainable. Wraps
        // MongoDB's `distinct` and does not understand
        // relationship fields directly. However, see also
        // `toChoices`, which is built upon it.
        //
        // The `options` argument may be omitted entirely.
        //
        // If `distinctCounts(true)` has been called on this query,
        // you can obtain counts for each unique value via
        // `query.get('distinctCounts')` after this method returns.
        // These are returned as an object whose properties are
        // the distinct values and whose values are the counts.
        // This has a performance impact. Not chainable.

        toDistinct(property) {
          const telemetry = self.apos.telemetry;
          return telemetry.startActiveSpan(`db:${self.__meta.name}:query:toDistinct`, async (span) => {
            span.setAttribute(SemanticAttributes.CODE_FUNCTION, 'toDistinct');
            span.setAttribute(SemanticAttributes.CODE_NAMESPACE, self.__meta.name);

            async function distinctCounts(span) {
              const pipeline = [
                {
                  $match: query.get('criteria')
                },
                {
                  $unwind: '$' + property
                },
                {
                  $group: {
                    _id: '$' + property,
                    count: {
                      $sum: 1
                    }
                  }
                }
              ];
              span.setAttribute(
                SemanticAttributes.DB_STATEMENT,
                telemetry.stringify({ pipeline })
              );
              const results = await self.apos.doc.db.aggregate(pipeline).toArray();
              const counts = {};

              _.each(results, function(doc) {
                counts[doc._id] = doc.count;
              });
              query.set('distinctCounts', counts);
              return results.map(result => result._id);
            }

            try {
              await query.finalize();
              let result;

              if (!query.get('distinctCounts')) {
                const criteria = query.get('criteria');
                span.setAttribute(
                  SemanticAttributes.DB_STATEMENT,
                  telemetry.stringify({ criteria })
                );
                result = await self.apos.doc.db.distinct(property, criteria);
              } else {
                result = await distinctCounts(span);
              }

              span.setStatus({ code: telemetry.api.SpanStatusCode.OK });
              return result;
            } catch (err) {
              telemetry.handleError(span, err);
              throw err;
            } finally {
              span.end();
            }
          });
        },

        // Returns an array of objects with
        // `label` and `value` properties suitable for
        // display as a `select` menu or use as an
        // autocomplete API response. Most field types
        // support this well, including `relationship`.
        //
        // If `options.counts` is truthy, then each result
        // in the array will also have a `count` property,
        // wherever this is supported.
        //
        // the `options` object can be omitted completely.
        //
        // It is best to add your properties to your schema, using
        // a schema field type that features a `choices` property (most do), so
        // there is no ambiguity about what this method should do
        //
        // However, if there is no choices function or no query builder at all,
        // the distinct database values for the property are presented as the
        // options.
        //
        // In this scenario the explicit values `true` or `false` receive the
        // labels `Yes` and `No`.
        //
        // Not chainable.

        async toChoices(property, options) {
          options = options || {};
          if (options.counts) {
            query.distinctCounts(true);
          }
          let choicesFn;
          const builder = query.builders[property];
          if (builder) {
            if (builder.choices) {
              choicesFn = builder.choices;
            }
          }
          if (!choicesFn) {
            choicesFn = async () => query.toDistinct(property, options);
          }
          let results = await choicesFn(options);
          if (!results.length) {
            return results;
          }
          if (typeof (results[0]) !== 'object') {
            // Some choices methods just deliver an array of values
            results = results.map(result => {
              if (result === true) {
                return {
                  label: 'apostrophe:yes',
                  value: true
                };
              } else if (result === false) {
                return {
                  label: 'apostrophe:no',
                  value: false
                };
              } else {
                return {
                  label: result,
                  value: result
                };
              }
            });
          }
          const counts = query.get('distinctCounts');
          if (counts && ((typeof counts) === 'object')) {
            for (const result of results) {
              // For relationship slug builders the value is a slug, but
              // distinctCounts is keyed by aposDocId (from idsStorage).
              // Fall back to aposDocId when the value key yields nothing.
              result.count = counts[result.value] ?? counts[result.aposDocId];
            }
          }
          return results;
        },

        // Returns the first document matching the query.
        // Not chainable.

        async toObject() {
          const limit = query.get('limit');
          query.set('limit', 1);
          const result = (await query.toArray())[0];
          query.set('limit', limit);
          return result;
        },

        // Returns the number of documents matching
        // the query, ignoring the `page`, `skip` and `limit` query builders.
        //
        // If the `perPage` query builder is set, `totalPages` is
        // made available via `query.get('totalPages')`.
        //
        // Not chainable.

        toCount() {
          const telemetry = self.apos.telemetry;
          return telemetry.startActiveSpan(`db:${self.__meta.name}:query:toCount`, async (span) => {
            span.setAttribute(SemanticAttributes.CODE_FUNCTION, 'toCount');
            span.setAttribute(SemanticAttributes.CODE_NAMESPACE, self.__meta.name);

            try {
              const subquery = query.clone();
              subquery.skip(undefined);
              subquery.limit(undefined);
              subquery.page(undefined);
              subquery.perPage(undefined);
              await subquery.finalize();
              const count = await self.apos.doc.db.countDocuments({
                ...subquery.get('criteria'),
                ...(subquery.get('lateCriteria') || {})
              });
              if (query.get('perPage')) {
                const perPage = query.get('perPage');
                const totalPages = Math.ceil(count / perPage);

                query.set('totalPages', totalPages);
              }

              span.setAttribute(
                SemanticAttributes.DB_STATEMENT,
                telemetry.stringify({
                  criteria: {
                    ...subquery.get('criteria'),
                    ...(subquery.get('lateCriteria') || {})
                  },
                  totalPages: query.get('totalPages')
                })
              );
              span.setStatus({ code: telemetry.api.SpanStatusCode.OK });
              return count;
            } catch (err) {
              telemetry.handleError(span, err);
              throw err;
            } finally {
              span.end();
            }
          });
        },

        // Returns an array of documents matching the query. Not chainable.

        toArray() {
          const telemetry = self.apos.telemetry;
          return telemetry.startActiveSpan(`db:${self.__meta.name}:query:toArray`, async (span) => {
            span.setAttribute(SemanticAttributes.CODE_FUNCTION, 'toArray');
            span.setAttribute(SemanticAttributes.CODE_NAMESPACE, self.__meta.name);
            span.setAttribute(SemanticAttributes.DB_STATEMENT, telemetry.stringify({
              criteria: {
                ...query.get('criteria'),
                ...(query.get('lateCriteria') || {})
              },
              skip: query.get('skip'),
              limit: query.get('limit'),
              sort: query.get('sortMongo'),
              project: query.get('project')
            }));

            try {
              const mongo = await query.toMongo();
              const docs = await query.mongoToArray(mongo);
              await query.after(docs);
              span.setStatus({ code: telemetry.api.SpanStatusCode.OK });
              return docs;
            } catch (err) {
              telemetry.handleError(span, err);
              throw err;
            } finally {
              span.end();
            }
          });
        },

        // Returns a MongoDB query. You can use this
        // to access MongoDB's `nextObject` method, etc.
        // If you use it, you should also invoke `after`
        // for each result (see below). Generally you should
        // use `toObject`, `toArray`, etc. but for some
        // low-level operations this may be desirable. Not chainable.

        async toMongo() {
          await query.finalize();
          const criteria = query.get('criteria');
          const lateCriteria = query.get('lateCriteria');
          if (lateCriteria) {
            _.assign(criteria, lateCriteria);
          }
          if (query.get('log') || process.env.APOS_LOG_ALL_QUERIES) {
            self.apos.util.log(util.inspect({
              criteria: query.get('criteria'),
              skip: query.get('skip'),
              limit: query.get('limit'),
              sort: query.get('sortMongo'),
              project: query.get('project')
            }, { depth: 20 }));
          }
          return query.lowLevelMongoCursor(query.req, query.get('criteria'), query.get('project'), {
            skip: query.get('skip'),
            limit: query.get('limit'),
            sort: query.get('sortMongo')
          });
        },

        // Given the name of a computed field (a field other than _id that
        // begins with `_`), pushes the names of the necessary physical fields
        // to compute it onto `add` and returns `true` if able to do so.
        // Otherwise `false` is returned. The default implementation can
        // handle `_url` and `relationship` fields (not reverse).
        //
        // This method is a good candidate to be extended via
        // `extendQueryMethods`.
        //
        // Not chainable.

        projectComputedField(key, add) {
          if (key === '_url') {
            return query.projectUrlField(add);
          } else {
            return query.projectRelationshipField(key, add);
          }
        },

        // Pushes the names of the fields necessary to populate
        // `_url` onto the `add` array. Not chainable.

        projectUrlField(add) {
          const type = query.get('type');
          const manager = type && self.apos.doc.getManager(type);
          let fields;
          if (manager) {
            fields = manager.getUrlFields();
          } else {
            fields = self.apos.doc.getDefaultUrlFields();
          }
          _.each(fields, function(field) {
            add.push(field);
          });
          return true;
        },

        // Pushes the names of the fields necessary to populate
        // the relationship field named `key` onto the `add` array
        // and returns `true`.
        //
        // If there is no such `relationship`
        // field this method returns `false and does nothing.
        //
        // Note that this mechanism will not work for a
        // generic query obtained from `apos.doc.find`
        // without calling the `type` query builder.
        //
        // It will work for a query for a specific doc type.
        //
        // Not chainable.

        projectRelationshipField(key, add) {
          const schema = self.schema;
          const field = _.find(schema, { name: key });
          if (field) {
            add.push('type', field.idsStorage);
            if (field.fieldsStorage) {
              add.push(field.fieldsStorage);
            }
            return true;
          }
          return false;
        },

        // Create a mongo query directly from the given parameters. You don't
        // want this API. It is a low level implementation detail overridden by
        // `@apostrophecms/optimizer` as needed. Seemingly we don't need req at
        // all here, but overrides like @apostrophecms/optimizer need it, so it
        // must be provided

        lowLevelMongoCursor(req, criteria, projection, options) {
          const mongo = self.apos.doc.db.find(criteria).project(projection);
          if (_.isNumber(options.skip)) {
            mongo.skip(options.skip);
          }
          if (_.isNumber(options.limit)) {
            mongo.limit(options.limit);
          }
          mongo.sort(options.sort);
          return mongo;
        },

        // Clones a query, creating an independent
        // clone that can be modified without modifying
        // the original query. This should be called when
        // querying based on the same criteria multiple
        // times. Returns the new query.

        clone() {
          const subquery = self.find(query.req);
          subquery.state = _.cloneDeep(query.state);
          return subquery;
        },

        // Invoked by find() to handle its arguments

        handleFindArguments({
          req, criteria, options
        }) {
          if (!req || !req.res) {
            throw new Error('I think you forgot to pass req as the first argument to find()!');
          }
          if (req) {
            query.req = req;
          }
          if (criteria) {
            query.set('criteria', criteria);
          }
          if (options) {
            query.applyBuilders(options);
          }
        },

        // Query builders and methods should
        // store their state with this method rather than
        // by directly modifying `query` or `query.state`. The
        // default implementation of the `set` function for
        // each query just calls this with the query's name
        // and first argument.

        set(key, value) {
          query.state[key] = value;
          return query;
        },

        // Query builders and methods you add to queries should fetch their
        // state with this method rather than by directly
        // modifying `query` or `query.state`. By default the
        // first argument to the query builder is stored under
        // the query builder's name.

        get(key) {
          return query.state[key];
        },

        // Invoke builders whose names are present in a `params` object (often
        // this is `req.query`), skipping all builders without a `launder`
        // method. Never trust a browser.
        //
        // Builders that filter on schema fields the current user may not
        // view (`viewPermission`) are skipped, and sort keys on such fields
        // are dropped. If `options.publicApiProjection` is set, the same is
        // done for fields excluded by that projection. This way they cannot
        // be used to learn the values of hidden fields.

        applyBuildersSafely(params, { publicApiProjection } = {}) {
          for (let [ name, value ] of Object.entries(params)) {
            if (!Object.hasOwn(query.builders, name)) {
              continue;
            }
            if (!query.builders[name].launder) {
              continue;
            }
            if (!self.choicesFieldAllowedByProjection(name, publicApiProjection)) {
              continue;
            }
            if (!self.choicesFieldAllowedByViewPermission(query.req, name)) {
              continue;
            }
            value = query.builders[name].launder(value);
            if (name === 'sort') {
              if (publicApiProjection) {
                value = self.sortAllowedByProjection(value, publicApiProjection);
              }
              value = self.sortAllowedByViewPermission(query.req, value);
            }
            query[name](value);
          }
          return query;
        },

        // Invoke the query builders whose names are present in the given
        // object, passing the corresponding value for each, WITHOUT checking
        // for safety or laundering the data in any way. ALWAYS use
        // `applyBuildersSafely` instead for anything coming directly from the
        // user. If `obj` is not an object this call does nothing.

        applyBuilders(obj) {
          for (const [ name, val ] of Object.entries(obj || {})) {
            query[name](val);
          }
          // Chainable method
          return query;
        },

        // Applies all defaults and transformations prior
        // to handing off the query to MongoDB. This is where
        // most builders add criteria, and it is where tricky builders
        // like `autocomplete` make database queries.
        //
        // If the query has already been finalized, nothing happens.
        //
        // First, defaults are applied. Then,
        // the `refinalize` function of each query builder
        // that has one is awaited. Next, the `finalize`
        // function of each query builder that has one is awaited.

        async finalize() {
          // We don't need to finalize twice because we disallow new
          // calls to query builder methods after initial finalization.
          if (query._finalized) {
            return;
          }
          const names = Object.keys(query.builders);
          for (const name of names) {
            if (query.get(name) === undefined) {
              const builder = query.builders[name];
              query.set(name, builder.def);
            }
          }
          for (const name of names) {
            const builder = query.builders[name];
            if (builder.prefinalize) {
              await builder.prefinalize();
            }
          }
          for (const name of names) {
            const builder = query.builders[name];
            if (builder.finalize) {
              await builder.finalize();
            }
          }
          query._finalized = true;
        },

        // An implementation detail of `toArray`, subject to
        // change. You probably wanted toMongo.

        async mongoToArray(mongo) {
          return mongo.toArray();
        },

        // Invokes "after" methods of all builders
        // that have them. Invoked for you by `toArray`.
        // Occasionally called directly when you have
        // obtained the data by other means. Returns
        // the `results`, often after adding properties
        // to them via further queries, etc.

        async after(results) {
          for (const doc of results) {
            self.apos.schema.annotateFieldIds(doc);
          }
          // Since "afters," in some cases, invoke query builders, we have to
          // set query._finalized to false so these invocations don't
          // throw an exception.
          const originalFinalized = query._finalized;
          query._finalized = false;
          for (const name of _.keys(query.builders)) {
            const builder = query.builders[name];
            if (builder.after) {
              await builder.after(results);
            }
          }
          query._finalized = originalFinalized;
          return results;
        },

        // Implementation detail of the `previous` and `next` query builders
        nextOrPrevious(verb) {
          const doc = query.get(verb);
          if (!doc) {
            return;
          }
          // Finalize the sort if it hasn't been already,
          // we need to know what it is so we can build
          // $gte/$lte queries around it
          if (!query.get('sortMongo')) {
            query.finalizeSort();
          }
          const sort = query.get('sortMongo');
          const direction = (verb === 'next') ? 1 : -1;
          if (!sort) {
            return;
          }
          const clauses = [];
          const criteria = {
            $or: clauses
          };
          const leftHand = {};
          // If sort is { lastName: 1, firstName: 1 } then
          // we are interested in cases where
          // { lastName: { $lte: doc.lastName } } OR
          // { lastName: doc.lastName, firstName: { $lte: doc.firstName } },
          // and so on and so forth
          _.each(sort, function(val, key) {
            let clause;
            if (val === 1) {
              clause = _.clone(leftHand);
              if (direction === 1) {
                clause[key] = { $gt: doc[key] };
              } else {
                clause[key] = { $lt: doc[key] };
              }
              leftHand[key] = doc[key];
              clauses.push(clause);
            } else if (val === -1) {
              clause = _.clone(leftHand);
              if (direction === 1) {
                clause[key] = { $lt: doc[key] };
              } else {
                clause[key] = { $gt: doc[key] };
              }
              leftHand[key] = doc[key];
              clauses.push(clause);
            } else {
              // We don't understand this sort, ignore it.
              // For instance, it's not clear what we
              // want is even possible with a geo
              // or text index sort
            }
          });

          // What if there are three docs with the same
          // values for all the sort fields? Make sure we
          // always compare on the id in a deterministic way
          // as a guarantee we don't get stuck in a loop
          if (!sort._id) {
            if (direction === 1) {
              clauses.push(
                _.assign(
                  leftHand,
                  {
                    _id: {
                      $gt: doc._id
                    }
                  }
                )
              );
            } else {
              clauses.push(
                _.assign(
                  leftHand,
                  {
                    _id: {
                      $lt: doc._id
                    }
                  }
                )
              );
            }
          };
          if (direction === -1) {
            // Flip the sort, we need to look backwards
            for (const [ key, val ] of Object.entries(sort)) {
              if (typeof (val) === 'number') {
                sort[key] = -val;
              }
            }
          }
          if (!sort._id) {
            // So we don't get stuck bouncing back and forth
            // between four items that have the same value
            // for the primary sort
            sort._id = direction;
          }
          query.and(criteria);
        },

        finalizeSort() {

          // adjust the sort option taking the search
          // option into account, and supplying a default
          // sort unless expressly declined. Exception: if the
          // autocomplete query builder is in play don't do this, as it
          // will wind up forcing a default sort and ruining the quality
          // of the results

          if (query.get('autocomplete')) {
            return;
          }

          let sort = query.get('sort');

          if ((!query.get('search')) && (sort === 'search')) {
            // A search is not present, and yet { sort: 'search' }
            // was specified. That doesn't make sense, so let the
            // default sort shine through
            sort = undefined;
          }

          if (sort === false) {
            // OK, you really truly don't want a sort
            // (for instance, you are relying on the
            // implicit sort of $near)
          } else if (query.get('search')) {
            // Text search is in the picture. If they don't
            // specify a sort or specify "sort: 'search'",
            // sort by search result quality. Offer void if
            // we are using regex search
            if (!query.get('regexSearch')) {
              if ((!sort) || (sort === 'search')) {
                sort = {
                  textScore: { $meta: 'textScore' },
                  _id: 1
                };
              }
            }
          } else if (!sort) {
            sort = query.finalizeDefaultSort();
          }

          // So interested parties can see how the sort
          // ultimately worked out
          query.set('sort', sort);

          // Below here we're making it more mongo-tastic. Don't modify
          // the A2-tastic version, preserve it for inspection
          if (sort) {
            sort = _.cloneDeep(sort);
          }

          if (sort) {

            // SORTIFY BEHAVIOR
            //
            // If a field has "sortify: true" in the schema, automatically
            // fix sort({ title: 1 }) to be sort({ titleSortify: 1 })

            // If the type query builder was not used, we're limited to
            // sortified fields that exist for all pages, but that's still
            // useful (title).
            //
            // There's an @apostrophecms/page "type" that is never really in
            // the database but has a manager thanks to
            // @apostrophecms/any-page-type. Use that as a default so that we
            // always get a manager object

            const manager = self.apos.doc.getManager(query.get('type') || '@apostrophecms/any-page-type');
            if (!(manager && manager.schema)) {
              return;
            }

            const sortify = {};
            for (const field of manager.schema) {
              if (field.sortify) {
                sortify[field.name] = true;
              }
            }
            for (const key of Object.keys(sort)) {
              // automatically switch to sort-friendly versions of properties
              if (_.has(sortify, key)) {
                sort[key + 'Sortified'] = sort[key];
                delete sort[key];
              }
            }

          }

          query.set('sortMongo', sort);
        },

        // Invoked when the default sort will be used. Figure out what that is,
        // starting with the `defaultSort` query builder's value and falling
        // back to `title` (which the sortify behavior will turn into
        // `titleSortify` later). Makes sure the default sort is not `search` as
        // in the absence of an actual search a mongodb error would occur.
        //
        // A good override point for changing the default sort
        // behavior in additional ways.
        //
        // Returns a sort object, for instance `{ title: 1 }`.

        finalizeDefaultSort() {
          let sort = query.get('defaultSort') || { title: 1 };
          if ((!query.get('search')) && (sort === 'search')) {
            // A search is not present, and yet `{ sort: 'search' }`
            // was specified as the default. That doesn't make sense
            // (and will crash if it bleeds through to the mongo layer),
            // so revert to title sort.
            sort = { title: 1 };
          }
          return sort;
        }
      }
    };
  }
};
