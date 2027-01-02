// This module provides schemas, a flexible and fast way to create new data
// types by specifying the fields that should make them up. Schemas power
// [@apostrophecms/piece-type](../@apostrophecms/piece-type/index.html),
// [@apostrophecms/widget-type](../@apostrophecms/widget-type/index.html),
// custom field types in page settings for
// [@apostrophecms/page-type](../@apostrophecms/page-type/index.html) and more.
//
// A schema is simply an array of "plain old objects."
// Each object describes one field in the schema via `type`, `name`, `label`
// and other properties.
//
// See the [schema guide](../../tutorials/getting-started/schema-guide.html)
// for a complete overview and list of schema field types. The methods
// documented here on this page are most often used when you choose to work
// independently with schemas, such as in a custom project that requires forms.

const _ = require('lodash');
const { klona } = require('klona');
const { stripIndents } = require('common-tags');
const addFieldTypes = require('./lib/addFieldTypes');
const newInstance = require('./lib/newInstance.js');
const { finalize, consultProbe } = require('./lib/extract.js');
const { dropPathOf, relationshipIds } = require('./lib/drops.js');

// Cache for `getFieldReads`, by field definition
const fieldReadsCache = new WeakMap();

// Properties of a patch that are acted upon by the PATCH routes themselves
// and never reach `convert`. See `patchWidgetIfSuitable`.
const patchControlProperties = new Set([
  '_advisory',
  '_advisoryLock',
  '_lossless',
  '_patches',
  '_position',
  '_publish',
  '_targetId'
]);

module.exports = {
  options: {
    alias: 'schema'
  },
  async init(self) {
    self.fieldTypes = {};
    self.fieldsById = {};
    self.fieldMetadataComponents = [];
    self.uiManagerIndicators = [];

    self.enableBrowserData();

    addFieldTypes(self);

    self.validatedSchemas = {};

    // Universal ESM library, an async import is required.
    const { default: checkIfCondition, isExternalCondition } = await import('../../../lib/universal/check-if-conditions.mjs');
    self.checkIfCondition = checkIfCondition;
    self.isExternalCondition = isExternalCondition;
  },

  methods(self) {
    const defaultGroup = self.options.defaultGroup || {
      name: 'ungrouped',
      label: 'apostrophe:ungrouped'
    };

    return {
      // Compose a schema based on addFields, removeFields, orderFields
      // and, occasionally, alterFields options. This method is great for
      // merging the schema requirements of subclasses with the schema
      // requirements of a superclass. See the @apostrophecms/schema
      // documentation for a thorough explanation of the use of each option. The
      // alterFields option should be avoided if your needs can be met via
      // another option.

      compose(options, module) {
        let schema = [];

        // Useful for finding good unit test cases
        /* self.apos.util.log( */
        /*   JSON.stringify( */
        /**
         * _.pick(options, 'addFields', 'removeFields', 'arrangeFields'),
         */
        /*     null, */
        /*     '  ' */
        /*   ) */
        /* ); */

        if (options.addFields) {
          // loop over our addFields
          _.each(options.addFields, function (field) {
            let i;
            // remove it from the schema if we've already added it, last one
            // wins
            for (i = 0; i < schema.length; i++) {
              if (schema[i].name === field.name) {
                schema.splice(i, 1);
                break;
              }
            }
            // add the new field to the schema
            schema.push(field);
          });
        }

        if (options.removeFields) {
          schema = _.filter(schema, function (field) {
            return !_.includes(options.removeFields, field.name);
          });
        }

        if (options.requireFields) {
          _.each(options.requireFields, function (name) {
            const field = _.find(schema, function (field) {
              return field.name === name;
            });
            if (field) {
              field.required = true;
            }
          });
        }

        // The `wysiwygFields` option of a doc type or widget type names the
        // fields an external front renders in place, including the ones it
        // inherited rather than declared, like `title`. Adding a field again
        // just to set `wysiwyg: true` on it would replace the original
        // definition, prefix, `required` and all
        for (const name of (module?.options.wysiwygFields || [])) {
          const field = _.find(schema, { name });
          if (!field) {
            throw new Error(`Module ${module.__meta.name}: the wysiwygFields option names ${name}, which is not in the schema.`);
          }
          field.wysiwyg = true;
        }

        // If nothing else will do, just modify the schema with a function
        if (options.alterFields) {
          options.alterFields(schema);
        }

        const groups = self.composeGroups(schema, options.arrangeFields);

        // all fields in the schema will end up in this variable
        let newSchema = [];

        // loop over any groups and orders we want to respect
        _.each(groups, function (group) {

          _.each(group.fields, function (field) {
            // find the field we are ordering
            let f = _.find(schema, { name: field });

            if (!f) {
              // May have already been migrated due to subclasses re-grouping
              // fields
              f = _.find(newSchema, { name: field });
            }

            // make sure it exists
            if (f) {
              // set the group for this field
              const g = _.clone(group, true);
              delete g.fields;
              f.group = g;

              // push the field to the new schema, if it is a
              // duplicate due to subclasses pushing more
              // groupings, remove the earlier instance
              let fIndex = _.findIndex(newSchema, { name: field });
              if (fIndex !== -1) {
                newSchema.splice(fIndex, 1);
              }

              newSchema.push(f);

              // remove the field from the old schema, if that is where we got
              // it from
              fIndex = _.findIndex(schema, { name: field });
              if (fIndex !== -1) {
                schema.splice(fIndex, 1);
              }
            }
          });
        });

        // put remaining fields in the default group
        _.each(schema, function (field) {
          const g = _.clone(groups[0], true);
          delete g.fields;
          field.group = g;
        });

        // add any fields not in defined groups to the end of the schema
        schema = newSchema.concat(schema);

        // If a field is not consecutive with other fields in its group,
        // move it after the last already encountered in its group,
        // to simplify rendering logic

        newSchema = [];
        const groupIndexes = {};
        _.each(schema, function (field) {
          if (field.group && field.group.name) {
            if (_.has(groupIndexes, field.group.name)) {
              newSchema.splice(groupIndexes[field.group.name], 0, field);
              groupIndexes[field.group.name]++;
            } else {
              newSchema.push(field);
              groupIndexes[field.group.name] = newSchema.length;
            }
          }
        });
        schema = newSchema;

        // Move the leftover group to the end, it's just too
        // obnoxious otherwise with one-off fields popping up
        // before title etc.

        schema = _.filter(schema, function (field) {
          return !(field.group && field.group.name === defaultGroup.name);
        }).concat(_.filter(schema, function (field) {
          return field.group && field.group.name === defaultGroup.name;
        }));

        // Shallowly clone the fields. This allows modules
        // like workflow to patch schema fields of various modules
        // without inadvertently impacting other apos instances
        // when running with @apostrophecms/multisite
        schema = _.map(schema, function (field) {
          return _.clone(field);
        });

        _.each(schema, function(field) {
          // For use in resolving options like "choices" when they
          // contain a method name. For bc don't mess with possible
          // existing usages in custom schema field types predating
          // this feature
          self.setModuleName(field, module);
        });
        return schema;
      },

      composeGroups (schema, arrangeFields) {
        // always make sure there is a default group
        let groups = [ {
          name: defaultGroup.name,
          label: defaultGroup.label,
          fields: _.map(schema, 'name')
        } ];

        // if we are getting arrangeFields and it's not empty
        if (arrangeFields && arrangeFields.length > 0) {
          // if it's full of strings, use them for the default group
          if (_.isString(arrangeFields[0])) {
            // if it's full of objects, those are groups, so use them
            groups[0].fields = arrangeFields;
          } else if (_.isPlainObject(arrangeFields[0])) {
            // reset the default group's fields, but keep it around,
            // in case they have fields they forgot to put in a group
            groups[0].fields = [];
            groups = groups.concat(arrangeFields);
          }
        }

        // If there is a later group with the same name, the later
        // one wins and the earlier is forgotten. Otherwise you can't
        // ever toss a field out of a group without putting it into
        // another one, which makes it impossible to un-group a
        // field and have it appear outside of tabs in the interface.
        //
        // A reconfigured group is ordered to the bottom of the list
        // of groups again, which has the intended effect if you
        // arrange all of the groups in your module config. However
        // it comes before any groups with the `last: true` flag that
        // were not reconfigured. Reconfiguring a group without that
        // flag clears it.

        const newGroups = [];
        _.each(groups, function (group) {
          const index = _.findIndex(newGroups, { name: group.name });
          if (index !== -1) {
            newGroups.splice(index, 1);
          }
          let i = _.findIndex(newGroups, { last: true });
          if (i === -1) {
            i = groups.length;
          }
          newGroups.splice(i, 0, group);
        });

        return newGroups;
      },

      // Recursively set moduleName property of the field and any subfields,
      // as might be found in array or object fields. `module` is an actual
      // module
      setModuleName(field, module) {
        field.moduleName = field.moduleName || (module && module.__meta.name);
        if ((field.type === 'array') || (field.type === 'object')) {
          _.each(field.schema || [], function(subfield) {
            self.setModuleName(subfield, module);
          });
        }
      },

      // refine is like compose, but it starts with an existing schema array
      // and amends it via the same options as compose.

      refine(schema, _options) {
        // Don't modify the original schema which may be in use elsewhere
        schema = _.cloneDeep(schema);
        // Deep clone is not required here, we just want
        // to modify the addFields property
        const options = _.clone(_options);
        options.addFields = schema.concat(options.addFields || []);
        // The arrangeFields option is trickier because we've already
        // done a compose() and so the groups are now denormalized as
        // properties of each field. Reconstruct the old
        // arrangeFields option so we can concatenate the new one
        const oldArrangeFields = [];
        _.each(schema, function (field) {
          if (field.group) {
            let group = _.find(oldArrangeFields, { name: field.group.name });
            if (!group) {
              group = _.clone(field.group);
              group.fields = [];
              oldArrangeFields.push(group);
            }
            group.fields.push(field.name);
          }
        });
        options.arrangeFields = oldArrangeFields.concat(options.arrangeFields || []);
        return self.compose(options);
      },

      // Converts a flat schema (array of field objects) into a two
      // dimensional schema, broken up by groups
      toGroups(fields) {
        // bail on empty schemas
        if (fields.length === 0) {
          return [];
        }

        // bail if we're already in groups
        if (fields[0].type === 'group') {
          return fields;
        }

        const groups = [];
        let currentGroup = -1;
        _.each(fields, function (field) {
          if (field.contextual) {
            return;
          }

          if (!field.group) {
            field.group = {
              name: defaultGroup.name,
              label: defaultGroup.label
            };
          }
          // first group, or not the current group
          if (groups.length === 0 || groups[currentGroup].name !== field.group.name) {
            groups.push({
              type: 'group',
              name: field.group.name,
              label: field.group.label,
              fields: []
            });
            currentGroup++;
          }
          // add field to current group
          groups[currentGroup].fields.push(field);
        });
        return groups;
      },

      // Return a new schema containing only the fields named in the
      // `fields` array, while maintaining existing group relationships.
      // Any empty groups are dropped. Do NOT include group names
      // in `fields`.

      subset(schema, fields) {

        let groups;

        // check if we're already grouped
        if (schema[0].type === 'group') {
          // Don't modify the original schema which may be in use elsewhere
          groups = _.cloneDeep(schema);

          // loop over each group and remove fields from them that aren't in
          // this subset
          _.each(groups, function (group) {
            group.fields = _.filter(group.fields, function (field) {
              return _.includes(fields, field.name);
            });
          });

          // remove empty groups
          groups = _.filter(groups, function (group) {
            return group.fields.length > 0;
          });

          return groups;
        } else {
          // otherwise this is a simple filter
          return _.filter(schema, function (field) {
            return _.includes(fields, field.name);
          });
        }
      },

      // Return a new object with all default settings
      // defined in the schema
      newInstance(schema) {
        return newInstance(schema, self);
      },

      subsetInstance(schema, instance) {
        const subset = {};
        _.each(schema, function (field) {
          if (field.type === 'group') {
            return;
          }
          const subsetCopy = self.fieldTypes[field.type].subsetCopy;
          if (!subsetCopy) {
            // These rules suffice for our standard fields
            subset[field.name] = instance[field.name];
            if (field.idsStorage) {
              subset[field.idsStorage] = instance[field.idsStorage];
            }
            if (field.fieldsStorage) {
              subset[field.fieldsStorage] = instance[field.fieldsStorage];
            }
          } else {
            subsetCopy(field.name, instance, subset, field);
          }
        });
        return subset;
      },

      // Determine whether an object is empty according to the schema.
      // Note this is not the same thing as matching the defaults. A
      // nonempty string or array is never considered empty. A numeric
      // value of 0 is considered empty

      empty(schema, object) {
        return !_.find(schema, function (field) {
          // Return true if not empty
          const value = object[field.name];
          if (value !== null && value !== undefined && value !== false) {
            const emptyTest = self.fieldTypes[field.type].empty;
            if (!emptyTest) {
              // Type has no method to check emptiness, so assume not empty
              return true;
            }
            return !emptyTest(field, value);
          }
        });
      },

      // Wrapper around isEqual method to get modified fields between two
      // documents instead of just getting a boolean, it will return an array of
      // the modified fields

      getChanges(req, schema, one, two) {
        return self.isEqual(req, schema, one, two, { getChanges: true });
      },

      // Compare two objects and return true only if their schema fields are
      // equal.
      //
      // Note that for relationship fields this comparison is based on the
      // idsStorage and fieldsStorage, which are updated at the time a document
      // is saved to the database, so it will not work on a document not yet
      // inserted or updated unless `prepareForStorage` is used.
      //
      // This method is invoked by the doc module to compare draft and published
      // documents and set the modified property of the draft, just before
      // updating the published version.
      //
      // When passing the option `getChange: true` it'll return an array of
      // changed fields in this case the method won't short circuit by directly
      // returning false when finding a changed field

      isEqual(req, schema, one, two, options = {}) {
        const changedFields = [];
        for (const field of schema) {
          const fieldType = self.fieldTypes[field.type];

          if (fieldType.isEqual) {
            if (!fieldType.isEqual(req, field, one, two)) {
              if (options.getChanges) {
                changedFields.push(field.name);
              } else {
                return false;
              }
            }
            continue;
          }

          if (
            !_.isEqual(one[field.name], two[field.name]) &&
            !((one[field.name] == null) && (two[field.name] == null))
          ) {
            if (options.getChanges) {
              changedFields.push(field.name);
            } else {
              return false;
            }
          }
        }

        return options.getChanges ? changedFields : true;
      },

      // Index the object's fields for participation in Apostrophe search unless
      // `searchable: false` is set for the field in question. Fields with a
      // `viewPermission` are never indexed, since the search texts are
      // visible to, and searchable by, users who may not view those fields

      indexFields(schema, object, texts) {
        _.each(schema, function (field) {
          if ((field.searchable === false) || field.viewPermission) {
            return;
          }
          const fieldType = self.fieldTypes[field.type];
          if (!fieldType.index) {
            return;
          }
          fieldType.index(object[field.name], field, texts);
        });
      },

      // Extract the content of `doc` (or any sub-object matching `schema`,
      // such as a widget) as a flat array of items, by walking the schema.
      // Whether a field extracts, and with which tags, is the `extractable`
      // policy resolved once at schema validation time — the walk never
      // recomputes it, so only validated schemas (any schema registered
      // with a doc type or widget type) yield items.
      //
      // Each item has:
      //
      // - `path`: a dot path to the content in `doc`, compatible with
      //   `apos.util.get` and `apos.util.set`. Content nested in array
      //   items and widgets is anchored on the nearest `_id`
      //   (`@xyz.field`), never on array indexes.
      // - `schemaPath`: the field-name hierarchy, for labels and debugging.
      // - `type`: the field type, or `widget:name` for widget content.
      // - `label`: the field label.
      // - `tags`: the item's resolved tags (see `extractable`).
      // - `text`: the text content, on text-bearing items.
      // - `image`: `{ url }` or `{ data, mediaType }`, on image items.
      // - `metaOnly`: `true` on structural container markers (arrays,
      //   areas), which carry no direct content.
      //
      // Options:
      //
      // - `include`: keep only items carrying at least one of these tags
      //   (omit to keep everything extracted). Structural `metaOnly`
      //   markers carry no content to select on and are always kept —
      //   filter them out yourself if unwanted.
      // - `exclude`: drop items carrying any of these tags, `metaOnly`
      //   markers included. Wins over `include`.
      // - `extend`: an object mapping an item `type` to a function. Each
      //   matching item is replaced by the function's return value, with
      //   the original item as the sole argument. Consumer-specific
      //   transforms belong here, per call, never in the field type
      //   itself, so one consumer's reshaping can never leak into
      //   another's call.
      // - `maxLength`: a budget for the total `text` length. Items are
      //   kept in walk order until the budget would be exceeded; the first
      //   item over budget and everything after it are dropped.
      // - `path`, `schemaPath`, `tags`: prefixes for the emitted paths,
      //   and container tags to union into everything the sub-walk emits.
      //   Passed by extractors and widget managers reentering the walk for
      //   a sub-schema; rarely useful otherwise.
      // - `probe`: a function consulted at each dispatch point before the
      //   default extractor runs. It receives a context object — for
      //   fields `{ kind: 'field', field, value, path, schemaPath, tags }`,
      //   for widgets in areas `{ kind: 'widget', manager, widget, path,
      //   schemaPath, tags }` — and returns an array of items to use in
      //   place of the default extraction (finalized with the same
      //   defaults; an empty array suppresses the dispatch point), or
      //   `undefined` to proceed normally. With a probe, every field of a
      //   validated schema is consulted, including fields whose type does
      //   not extract or that are opted out — a consumer may own content
      //   core cannot see — and their items inherit the container's tags.
      //   Unvalidated schemas are never walked, probe or not. Widgets keep
      //   their opt-out semantics: a widget opted out at the module or
      //   area level is skipped without consulting the probe. The probe
      //   travels with `path`/`schemaPath`/`tags` through container
      //   extractors and widget managers to every depth.
      //
      // Container field types (arrays, objects, areas) implement `extract`
      // by calling this method again on their sub-schema, without query
      // options.

      extract(req, schema, doc, options = {}) {
        const {
          include = null,
          exclude = null,
          extend = null,
          maxLength = null,
          path = '',
          schemaPath = '',
          tags: inherited = null,
          probe = null
        } = options;
        if (include !== null && !isTagArray(include)) {
          throw self.apos.error('invalid', '"include" must be an array of tag strings');
        }
        if (exclude !== null && !isTagArray(exclude)) {
          throw self.apos.error('invalid', '"exclude" must be an array of tag strings');
        }
        if (inherited !== null && !isTagArray(inherited)) {
          throw self.apos.error('invalid', '"tags" must be an array of tag strings');
        }
        if (extend !== null && (
          typeof extend !== 'object' ||
          Array.isArray(extend) ||
          !Object.values(extend).every(fn => typeof fn === 'function')
        )) {
          throw self.apos.error(
            'invalid',
            '"extend" must be an object mapping field types to functions'
          );
        }
        if (maxLength !== null && (!Number.isInteger(maxLength) || maxLength <= 0)) {
          throw self.apos.error('invalid', '"maxLength" must be a positive integer');
        }
        if (probe !== null && typeof probe !== 'function') {
          throw self.apos.error('invalid', '"probe" must be a function');
        }
        const items = [];
        for (const field of schema) {
          // Only fields of validated schemas carry `_extractable`. The
          // probe is consulted for all of them, even `false` ones — that
          // value conflates "the type cannot extract" with "opted out",
          // and a probe may own content core cannot see
          const active = Array.isArray(field._extractable);
          if (!active && !(probe && field._extractable === false)) {
            continue;
          }
          const own = active ? field._extractable : [];
          const fieldTags = inherited?.length
            ? _.uniq([ ...inherited, ...own ])
            : own;
          const fieldPath = {
            value: path ? `${path}.${field.name}` : field.name,
            schema: schemaPath ? `${schemaPath}.${field.name}` : field.name,
            tags: fieldTags,
            probe
          };
          let found = probe && consultProbe(self, probe, {
            kind: 'field',
            field,
            value: doc?.[field.name],
            path: fieldPath.value,
            schemaPath: fieldPath.schema,
            tags: fieldTags
          });
          found ??= active
            ? self.fieldTypes[field.type]
              .extract(req, field, doc?.[field.name], fieldPath) ?? []
            : [];
          const defaults = {
            path: fieldPath.value,
            schemaPath: fieldPath.schema,
            type: field.type,
            label: field.label,
            tags: fieldTags
          };
          for (const item of found) {
            items.push(finalize(item, defaults));
          }
        }
        if (!include && !exclude && !extend && (maxLength === null)) {
          return items;
        }
        const kept = [];
        let total = 0;
        for (const item of items) {
          if (include && !item.metaOnly && !hasAny(item.tags, include)) {
            continue;
          }
          if (exclude && hasAny(item.tags, exclude)) {
            continue;
          }
          const final = (extend && extend[item.type])
            ? extend[item.type](item)
            : item;
          if ((maxLength !== null) && final.text) {
            total += final.text.length;
            if (total > maxLength) {
              break;
            }
          }
          kept.push(final);
        }
        return kept;

        function hasAny(itemTags, query) {
          return itemTags.some(tag => query.includes(tag));
        }
        function isTagArray(value) {
          return Array.isArray(value) &&
            value.every(tag => typeof tag === 'string' && tag.length);
        }
      },

      async evaluateCondition(
        req, field, clause, destination, conditionalFields,
        followingValues = {}
      ) {
        const allValues = {
          ...followingValues,
          ...destination
        };

        // 1. Evaluate all conditions without the externals.
        const savedExternalConditions = [];
        const result = self.checkIfCondition(
          allValues,
          clause,
          (propName, conditionValue, docValue) => {
            if (conditionalFields?.[propName] === false) {
              return false;
            }
            if (self.isExternalCondition(propName)) {
              savedExternalConditions.push({
                name: propName,
                value: conditionValue
              });
            }
            // Non-boolean return values are ignored
          }
        );

        // 2. If the conditions evaluate to false or no external conditionss, stop.
        if (!result || savedExternalConditions.length === 0) {
          return result;
        }

        // 3. Otherwise, evaluate the external conditions.
        // Handle external conditions:
        //  - `if: { 'methodName()': true }`
        //  - `if: { 'moduleName:methodName()': 'expected value' }`
        const promises = savedExternalConditions.map(({ name }) => {
          return self.evaluateMethod(
            req,
            name,
            field.name,
            field.moduleName,
            destination._id
          );
        });

        try {
          const externalResults = await Promise.all(promises);
          return externalResults.every((externalResult, index) => {
            return externalResult === savedExternalConditions[index].value;
          });
        } catch (error) {
          throw self.apos.error('invalid', error.message);
        }
      },

      // `ancestors` are the objects containing `destination`, outermost
      // first, as `convert` receives them. `requiredIf` reads their fields
      // with `<` paths, one `<` per level

      async isFieldRequired(req, field, destination, ancestors = []) {
        if (!field.requiredIf) {
          return field.required;
        }
        const followingValues = {};
        forEachConditionKey(field.requiredIf, key => {
          const climb = key.match(/^<*/)[0].length;
          const ancestor = climb && ancestors[ancestors.length - climb];
          if (ancestor) {
            const name = key.substring(climb).split('.')[0];
            followingValues[`${'<'.repeat(climb)}${name}`] = ancestor[name];
          }
        });
        return self.evaluateCondition(
          req,
          field,
          field.requiredIf,
          destination,
          null,
          followingValues
        );
      },

      // Convert submitted `data` object according to `schema`, sanitizing it
      // and populating the appropriate properties of `destination` with it.
      //
      // Most field types may be converted as plaintext or in the
      // format used for Apostrophe schema forms, which in most cases
      // is identical to that in which they will be stored in the database.
      // In Apostrophe 3.x, field converters automatically determine whether
      // they are being given plaintext or form data.
      //
      // If the submission cannot be converted due to an error that can't be
      // sanitized, this method throws an exception consisting of an array
      // of objects with `path` and `error` properties. `path` is the field
      // name, or a dot-separated path to the field name if the error was in a
      // nested `array` or `object` schema field, and `error` is the error code
      // which may  be a short string such as `required` or `min` that can be
      // used to set error class names, etc. If the error is not a string, it is
      // a database error etc. and should not be displayed in the browser
      // directly.
      //
      // ancestors consists of an array of objects where each represents
      // the context object at each level of nested sanitization, excluding
      // `destination` (the current level). This allows resolution of relative
      // `following` paths during sanitization.
      //
      // Conversion quietly drops a widget its area refuses or doesn't know, a
      // relationship entry that doesn't resolve and array items past the
      // field's `limit`, and ignores input for a read only field or a
      // relationship this user can't view. If `drops` is an array, each such
      // drop is pushed to it as `{ path, reason }`, plus `type` for a widget
      // and `_id` when the dropped item has one. Ignored input is recorded
      // only when it differs from what `destination` holds. `path` is the dot
      // path in `data` of the item or field, `dropPath` the dot path of
      // `data` itself when it is nested in a larger object. `reason` is
      // `notAllowed`, `unknownType`, `notFound`, `invalid`, `limit`,
      // `readOnly` or `forbidden`. A field type may record a value it
      // replaces as `invalid` with a `message` saying what it takes: an
      // unknown choice, a number or date outside its limits, text that is
      // too long, something that is no color.

      async convert(
        req,
        schema,
        data,
        destination,
        {
          fetchRelationships = true,
          ancestors = [],
          rootConvert = true,
          conditionSchema = schema,
          drops,
          dropPath = ''
        } = {}
      ) {
        const options = {
          fetchRelationships,
          ancestors,
          drops,
          dropPath
        };
        if (Array.isArray(req)) {
          throw new Error('convert invoked without a req, do you have one in your context?');
        }

        const convertErrors = [];
        for (const field of schema) {
          if (field.readOnly) {
            if (drops && _.has(data, field.name) && changesReadOnly(field)) {
              drops.push({
                path: dropPathOf(dropPath, field.name),
                reason: 'readOnly'
              });
            }
            continue;
          }

          // Fields that are contextual are left alone, not blanked out, if
          // they do not appear at all in the data object.
          if (field.contextual && !_.has(data, field.name)) {
            continue;
          }

          const { convert } = self.fieldTypes[field.type];
          if (!convert) {
            continue;
          }

          try {
            const isRequired = await self.isFieldRequired(
              req,
              field,
              destination,
              ancestors
            );
            await convert(
              req,
              {
                ...field,
                required: isRequired
              },
              data,
              destination,
              {
                ...options,
                rootConvert: false
              }
            );
          } catch (err) {
            const error = Array.isArray(err)
              ? self.apos.error('invalid', { errors: err })
              : err;

            error.path = field.name;
            error.schemaPath = field.aposPath;
            convertErrors.push(error);
          }
        }

        if (!rootConvert) {
          if (convertErrors.length) {
            throw convertErrors;
          }

          return;
        }

        const nonVisibleFields = await self.getNonVisibleFields({
          req,
          schema,
          conditionSchema,
          destination
        });

        const validErrors = await self.handleConvertErrors({
          req,
          schema,
          convertErrors,
          destination,
          nonVisibleFields
        });

        if (validErrors.length) {
          throw validErrors;
        }

        // Patch input carries a relationship's documents, not its stored ids
        function changesReadOnly(field) {
          if (field.type === 'relationship') {
            return !_.isEqual(
              relationshipIds(data[field.name]),
              relationshipIds(destination[field.name])
            );
          }
          return !self.isEqual(req, [ field ], data, destination);
        }
      },

      // `conditionSchema` is the schema whose `if` conditions decide what is
      // visible, when `schema` is only a subset of it. It defaults to `schema`
      async getNonVisibleFields({
        req, schema, conditionSchema = schema, destination,
        nonVisibleFields = new Set(), fieldPath = '',
        parentFollowingValues = {}
      }) {
        for (const field of schema) {
          const curPath = fieldPath ? `${fieldPath}.${field.name}` : field.name;
          const isVisible = await self.isVisible(
            req,
            conditionSchema,
            destination,
            field.name,
            parentFollowingValues
          );
          if (!isVisible) {
            nonVisibleFields.add(curPath);
            continue;
          }
          if (!field.schema) {
            continue;
          }

          // Get following values for the current parent before
          // going deeper into the schema.
          parentFollowingValues = self.getNextFollowingValues(
            conditionSchema,
            destination,
            parentFollowingValues
          );

          // Relationship does not support conditional fields right now
          if ([ 'array' /*, 'relationship' */].includes(field.type) && field.schema) {
            for (const arrayItem of destination[field.name] || []) {
              await self.getNonVisibleFields({
                req,
                schema: field.schema,
                destination: arrayItem,
                nonVisibleFields,
                fieldPath: `${curPath}.${arrayItem._id}`,
                parentFollowingValues
              });
            }
          } else if (field.type === 'object') {
            await self.getNonVisibleFields({
              req,
              schema: field.schema,
              destination: destination[field.name],
              nonVisibleFields,
              fieldPath: curPath,
              parentFollowingValues
            });
          }
        }

        return nonVisibleFields;
      },

      async handleConvertErrors({
        req,
        schema,
        convertErrors,
        nonVisibleFields,
        destination,
        destinationPath = '',
        hiddenAncestors = false
      }) {
        const validErrors = [];
        for (const error of convertErrors) {
          const [ destId, destPath ] = error.path.includes('.')
            ? error.path.split('.')
            : [ null, error.path ];
          const curDestination = destId
            ? (destination?.items || destination || []).find(({ _id }) => _id === destId)
            : destination;

          const errorPath = destinationPath
            ? `${destinationPath}.${error.path}`
            : error.path;

          // Case were this error field hasn't been treated
          // Should check if path starts with, because parent can be invisible
          const nonVisibleField = hiddenAncestors || nonVisibleFields.has(errorPath);

          // We set default values only on final error fields
          if (nonVisibleField && !error.data?.errors) {
            const curSchema = self.getFieldLevelSchema(schema, error.schemaPath);
            self.setDefaultToInvisibleField(curDestination, curSchema, error.path);
            continue;
          }

          if (error.data?.errors) {
            const subErrors = await self.handleConvertErrors({
              req,
              schema,
              convertErrors: error.data.errors,
              nonVisibleFields,
              destination: curDestination[destPath],
              destinationPath: errorPath,
              hiddenAncestors: nonVisibleField
            });

            // If invalid error has no sub error, this one can be removed
            if (!subErrors.length) {
              continue;
            }

            error.data.errors = subErrors;
          }
          validErrors.push(error);
        }

        return validErrors;
      },

      setDefaultToInvisibleField(destination, schema, fieldPath) {
        // Field path might contain the ID of the object in which it is
        // contained We just want the field name here
        const [ _id, fieldName ] = fieldPath.includes('.')
          ? fieldPath.split('.')
          : [ null, fieldPath ];
        // It is not reasonable to enforce required,
        // min, max or anything else for fields
        // hidden via "if" as the user cannot correct it
        // and it will not be used. If the user changes
        // the conditional field later then they won't
        // be able to save until the erroneous field
        // is corrected
        const field = schema.find(field => field.name === fieldName);
        if (field) {
          // To protect against security issues, an invalid value
          // for a field that is not visible should be quietly discarded.
          // We only worry about this if the value is not valid, as otherwise
          // it's a kindness to save the work so the user can toggle back to it
          destination[field.name] = klona((field.def !== undefined)
            ? field.def
            : self.fieldTypes[field.type]?.def);
        }
      },

      getFieldLevelSchema(schema, fieldPath) {
        if (!fieldPath || fieldPath === '/') {
          return schema;
        }
        let curSchema = schema;
        const parts = fieldPath.split('/');
        parts.pop();
        for (const part of parts) {
          const curField = curSchema.find(({ name }) => name === part);
          curSchema = curField.schema;
        }

        return curSchema;
      },

      // Retrieve all `following` fields from a schema (ignore sub-schema),
      // merge it with the provided `parentFollowingValues` and apply the
      // `<` prefix to the keys of the resulting object to increase the nesting
      // level so that they can be passed to a sub-schema.
      getNextFollowingValues(schema, values, parentFollowingValues = {}) {
        const newFollowingValues = {};
        for (const field of schema) {
          if (!field.following) {
            continue;
          }
          const following = Array.isArray(field.following)
            ? field.following
            : [ field.following ];
          for (const followingField of following) {
            // Add the parent prefix to the following field
            newFollowingValues[`<${followingField}`] = values[followingField];
          }
        }

        for (const [ name, value ] of Object.entries(parentFollowingValues)) {
          newFollowingValues[`<${name}`] = value;
        }

        return newFollowingValues;
      },
      // Determine whether the given field is visible
      // based on `if` conditions of all fields
      async isVisible(
        req, schema, destination, name, followingValues = {}
      ) {
        const conditionalFields = {};
        const errors = {};

        while (true) {
          let change = false;
          for (const field of schema) {
            if (field.if) {
              try {
                const result = await self.evaluateCondition(
                  req,
                  field,
                  field.if,
                  destination,
                  conditionalFields,
                  followingValues
                );
                const previous = conditionalFields[field.name];
                if (previous !== result) {
                  change = true;
                }
                conditionalFields[field.name] = result;
              } catch (error) {
                errors[field.name] = error;
              }
            }
          }

          // send the error related to the given field via the `name` param
          if (errors[name]) {
            throw errors[name];
          }

          if (!change) {
            break;
          }
        }
        if (_.has(conditionalFields, name)) {
          return conditionalFields[name];
        } else {
          return true;
        }
      },

      async evaluateMethod(
        req,
        methodKey,
        fieldName,
        fieldModuleName,
        docId = null,
        optionalParenthesis = false,
        following = {},
        featureType = 'field'
      ) {
        const [ methodDefinition, rest ] = methodKey.split('(');
        const hasParenthesis = rest !== undefined;

        if (!hasParenthesis && !optionalParenthesis) {
          throw new Error(`The method "${methodDefinition}" defined in the "${fieldName}" ${featureType} should be written with parenthesis: "${methodDefinition}()".`);
        }
        if (hasParenthesis && !methodKey.endsWith('()')) {
          self.apos.util.warn(`The method "${methodDefinition}" defined in the "${fieldName}" ${featureType} should be written without argument: "${methodDefinition}()".`);
          methodKey = methodDefinition + '()';
        }

        const [ methodName, moduleName = fieldModuleName ] = methodDefinition
          .split(':')
          .reverse();

        const module = self.apos.modules[moduleName];

        if (!module) {
          throw new Error(`The "${moduleName}" module defined in the "${fieldName}" ${featureType} does not exist.`);
        } else if (!module[methodName]) {
          throw new Error(`The "${methodName}" method from "${moduleName}" module defined in the "${fieldName}" ${featureType} does not exist.`);
        }

        return module[methodName](req, { docId }, following);
      },

      // Driver invoked by the "relationship" methods of the standard
      // relationship field types.
      //
      // All arguments must be present, however fieldsStorage
      // may be undefined to indicate none is needed.
      async relationshipDriver(
        req,
        method,
        reverse,
        items,
        idsStorage,
        fieldsStorage,
        objectField,
        options
      ) {
        if (!options) {
          options = {};
        }
        const find = options.find;
        const builders = options.builders || {};
        const getCriteria = options.getCriteria || {};
        await method(items, idsStorage, fieldsStorage, objectField, ids => {
          const idsCriteria = {};
          if (reverse) {
            idsCriteria[idsStorage] = { $in: ids };
          } else {
            idsCriteria.aposDocId = { $in: ids };
          }
          const criteria = {
            $and: [
              getCriteria,
              idsCriteria
            ]
          };
          const query = find(req, criteria);
          // Builders hardcoded as part of this relationship's options don't
          // require any sanitization
          query.applyBuilders(builders);
          return query.toArray();
        }, self.apos.doc.toAposDocId);
      },

      // Fetch all the relationships in the schema on the specified object or
      // array of objects. The withRelationships option may be omitted.
      //
      // If withRelationships is omitted, null or undefined, all the
      // relationships in the schema are performed, and also any relationships
      // specified by the 'withRelationships' option of each relationship field
      // in the schema, if any. And that's where it stops. Infinite recursion is
      // not possible.
      //
      // If withRelationships is specified and set to "false",
      // no relationships at all are performed.
      //
      // If withRelationships is set to an array of relationship names found
      // in the schema, then only those relationships are performed, ignoring
      // any 'withRelationships' options found in the schema.
      //
      // If a relationship name in the withRelationships array uses dot
      // notation, like this:
      //
      // _events._locations
      //
      // Then the related events are fetched, and the locations related to
      // those events are fetched, assuming that _events is defined as a
      // relationship in the original schema and _locations is defined as a
      // relationship in the schema for the events module. Multiple "dot
      // notation" relationships may share a prefix.
      //
      // Relationships are also supported in the schemas of array fields.

      async relate(req, schema, objectOrArray, withRelationships) {

        if (withRelationships === false) {
          // Relationships explicitly deactivated for this call
          return;
        }

        const objects = _.isArray(objectOrArray) ? objectOrArray : [ objectOrArray ];

        if (!objects.length) {
          // Don't waste effort
          return;
        }

        // build an array of relationships of interest, found at any level
        // in the schema, even those nested in array schemas. Add
        // an _arrays property to each one which contains the names
        // of the array fields leading to this relationship, if any, so
        // we know where to store the results. Also set a
        // _dotPath property which can be used to identify relevant
        // relationships when the withRelationships option is present

        let relationships = [];

        function findRelationships(schema, arrays) {
          // Shallow clone of each relationship to allow
          // for independent _dotPath and _arrays properties
          // for different requests
          const _relationships = _.filter(schema, function (field) {
            return !!self.fieldTypes[field.type].relate;
          }).map(relationship => ({ ...relationship }));
          _.each(_relationships, function (relationship) {
            if (!arrays.length) {
              relationship._dotPath = relationship.name;
            } else {
              relationship._dotPath = arrays.join('.') + '.' + relationship.name;
            }
            // If we have more than one object we're not interested in
            // relationships with the ifOnlyOne restriction right now.
            if (objects.length > 1 && relationship.ifOnlyOne) {
              return;
            }
            relationship._arrays = _.clone(arrays);
          });
          relationships = relationships.concat(_relationships);
          _.each(schema, function (field) {
            if (field.type === 'array' || field.type === 'object') {
              findRelationships(field.schema, arrays.concat(field.name));
            }
          });
        }

        findRelationships(schema, []);

        // The withRelationships option allows restriction of relationships.
        // Set to false it blocks all relationships. Set to an array, it allows
        // the relationships named within. Dot notation can be used to specify
        // relationships in array properties, or relationships reached via other
        // relationships.
        //
        // By default, all configured relationships will take place, but
        // withRelationships: false
        // will be passed when fetching the objects on the other end of the
        // relationship, so that infinite recursion never takes place.

        const withRelationshipsNext = {};
        // Explicit withRelationships option passed to us
        if (Array.isArray(withRelationships)) {
          relationships = _.filter(relationships, function (relationship) {
            const dotPath = relationship._dotPath;
            let winner;
            _.each(withRelationships, function (withRelationshipName) {
              if (withRelationshipName === dotPath) {
                winner = true;
                return;
              }
              if (withRelationshipName.substr(0, dotPath.length + 1) === dotPath + '.') {
                if (!withRelationshipsNext[dotPath]) {
                  withRelationshipsNext[dotPath] = [];
                }
                withRelationshipsNext[dotPath].push(
                  withRelationshipName.substr(dotPath.length + 1)
                );
                winner = true;
              }
            });
            return winner;
          });
        } else {
          // No explicit withRelationships option for us, so we do all the
          // relationships we're configured to do, and pass on the
          // withRelationships options we have configured for those
          _.each(relationships, function (relationship) {
            if (relationship.withRelationships) {
              withRelationshipsNext[relationship._dotPath] = relationship
                .withRelationships;
            }
          });
        }

        for (const relationship of relationships) {
          const arrays = relationship._arrays;

          const _objects = findObjectsInArrays(objects, arrays);

          if (!relationship.name.match(/^_/)) {
            throw Error('Relationships should always be given names beginning with an underscore (_). Otherwise we would waste space in your database storing the results statically. There would also be a conflict with the array field withRelationships syntax. Relationship name is: ' + relationship._dotPath);
          }
          const manager = self.apos.doc.getManager(relationship.withType);
          if (!manager) {
            throw Error('I cannot find the instance type ' + relationship.withType);
          }

          // If it has a getter, use it, otherwise supply one
          const find = manager.find;

          const relationships = withRelationshipsNext[relationship._dotPath] || false;
          const options = {
            find,
            builders: { relationships }
          };

          // Allow options to the get() method to be
          // specified in the relationship configuration
          if (relationship.builders) {
            _.extend(options.builders, relationship.builders);
          }

          // If there is a projection for a reverse relationship, make sure it
          // includes the idsStorage and fieldsStorage for the relationship,
          // otherwise no related documents will be returned. Make sure the
          // projection is positive, not negative, before attempting to add more
          // positive assertions to it
          if ((relationship.type === 'relationshipReverse') && options.builders.project && Object.values(options.builders.project).some(v => !!v)) {
            if (relationship.idsStorage) {
              options.builders.project[relationship.idsStorage] = 1;
            }
            if (relationship.fieldsStorage) {
              options.builders.project[relationship.fieldsStorage] = 1;
            }
          }

          // Allow options to the getter to be specified in the schema
          await self.apos.util.recursionGuard(req, `${relationship.type}:${relationship.withType}`, () => {
            return self.fieldTypes[relationship.type]
              .relate(req, relationship, _objects, options);
          });
        }

        function findObjectsInArrays(objects, arrays) {
          if (!arrays) {
            return [];
          }
          if (!arrays.length) {
            return objects;
          }
          const array = arrays[0];
          let _objects = [];
          _.each(objects, function (object) {
            _objects = _objects.concat(object[array] || []);
          });
          return findObjectsInArrays(_objects, arrays.slice(1));
        }
      },

      // In the given document or widget, update any underlying
      // storage needs required for relationships, arrays, etc.,
      // such as populating the idsStorage and fieldsStorage
      // properties of relationship fields, or setting the
      // metaType property of array items. This method is
      // always invoked for you by @apostrophecms/doc-type in a
      // beforeSave handler. This method also recursively invokes
      // itself as needed for relationships nested in widgets,
      // array fields and object fields.
      //
      // If a relationship field is present by name (such as `_products`)
      // in the document, that is taken as authoritative, and any
      // existing values in the `idsStorage` and `fieldsStorage`
      // are overwritten. If the relationship field is not present, the
      // existing values are left alone. This allows the developer
      // to safely update a document that was fetched with
      // `.relationships(false)`, provided the projection included
      // the ids.
      //
      // Currently `req` does not impact this, but that may change.

      prepareForStorage(req, doc, options = {}) {
        const can = (field) => {
          const canEdit = () => self.apos.permission.can(
            req,
            field.editPermission.action,
            field.editPermission.type
          );
          const canView = () => self.apos.permission.can(
            req,
            field.viewPermission.action,
            field.viewPermission.type
          );
          return options.permissions === false ||
            (!field.withType && !field.editPermission && !field.viewPermission) ||
            (field.withType && self.apos.permission.can(req, 'view', field.withType)) ||
            (field.editPermission && canEdit()) ||
            (field.viewPermission && canView()) ||
            false;
        };

        const handlers = {
          arrayItem: (field, object) => {
            if (!object || !can(field)) {
              return;
            }

            object._id = object._id || self.apos.util.generateId();
            object.metaType = 'arrayItem';
          },
          object: (field, object) => {
            if (!object || !can(field)) {
              return;
            }

            object.metaType = 'object';
          },
          relationship: (field, doc) => {
            if (!Array.isArray(doc[field.name]) || !can(field)) {
              return;
            }

            doc[field.idsStorage] = doc[field.name]
              .map(relatedDoc => self.apos.doc.toAposDocId(relatedDoc));
            if (field.fieldsStorage) {
              const fieldsById = doc[field.fieldsStorage] || {};
              for (const relatedDoc of doc[field.name]) {
                if (relatedDoc._fields) {
                  fieldsById[self.apos.doc.toAposDocId(relatedDoc)] = relatedDoc._fields;
                }
              }
              doc[field.fieldsStorage] = fieldsById;
            }
          }
        };

        self.apos.doc.walkByMetaType(doc, handlers);
        // Not stored, but saves the doc from going unannotated until
        // it is loaded again
        self.annotateFieldIds(doc);
      },

      simulateRelationshipsFromStorage(req, doc) {
        const handlers = {
          relationship: (field, object) => {
            const manager = self.apos.doc.getManager(field.withType);
            const setId = (id) => manager.options.localized !== false
              ? `${id}:${doc.aposLocale}`
              : id;

            const itemIds = object[field.idsStorage] || [];
            object[field.name] = itemIds.map(id => ({
              _id: setId(id),
              _fields: object[field.fieldsStorage]?.[id] || {}
            }));
          }
        };

        self.apos.doc.walkByMetaType(doc, handlers);
      },

      // Add a new field type. The `type` object may contain the following
      // properties:
      //
      // ### `name`
      //
      // Required. The name of the field type, such as `select`. Use a unique
      // prefix to avoid collisions with future official Apostrophe field types.
      //
      // ### `convert`
      //
      // Required. An `async` function which takes `(req, field, data,
      // destination)`. The value of the field is drawn from the untrusted input
      // object `data` and sanitized if possible, then copied to the appropriate
      // property (or properties) of `destination`.
      //
      // `field` contains the schema field definition, useful to access
      // `def`, `min`, `max`, etc.
      //
      // If the field cannot be sanitized an error can be thrown. To signal an
      // error that can be examined by browser code and used for UI, throw a
      // string like `required`. If the field is a composite field (`array` or
      // `object`), throw an array of objects with `path` and `error`
      // properties. For other errors, throw them directly and the browser will
      // receive a generic error.
      //
      // ### `empty`
      //
      // Optional. A function which accepts `field, value` and returns
      // true only if the field should be considered empty, for purposes of
      // deciding if the entire object is empty or not.
      //
      // ### `index`
      //
      // Optional. A function which accepts `value, field, texts` and pushes
      // objects containing search engine-friendly text onto `texts`, if
      // desired:
      //
      // ```javascript
      // index: function(value, field, texts) {
      //   const silent = (field.silent === undefined) ? true : field.silent;
      //   texts.push({
      //    weight: field.weight || 15,
      //    text: (value || []).join(' '),
      //    silent: silent
      //  });
      // }
      // ```
      //
      // Note that areas are *always* indexed.
      //
      // ### `aiHow`
      //
      // Optional. How AI should fill every field of this type: static text,
      // sent to the model as is (never an i18n key) with the schema of a
      // type that has such a field. A field's own `aiHow` adds to it.

      addFieldType(type) {
        if ((type.aiHow != null) && (typeof type.aiHow !== 'string')) {
          throw new Error(`The "${type.name}" field type's aiHow must be a string.`);
        }
        let fieldType = type;
        if (type.extend) {
          // Allow a field type to extend another field type and merge
          // in some differences.
          const parent = self.fieldTypes[type.extend];
          fieldType = _.cloneDeep(parent);
          _.merge(fieldType, type);
          // A subtype's extractable tags union with its parent's;
          // lodash merges arrays index-wise, which would drop parent tags
          if (parent && Array.isArray(parent.extractable) &&
            Array.isArray(type.extractable)) {
            fieldType.extractable = _.uniq([
              ...parent.extractable,
              ...type.extractable
            ]);
          }
        }
        // For bc. csv was a bad name for the string converter, but
        // we need to accept it, and even keep the property around
        // for bc with those extending in sneaky ways
        if (fieldType.converters) {
          fieldType.converters.string = fieldType.converters.string ||
            fieldType.converters.csv;
          fieldType.converters.csv = fieldType.converters.string;
          // Allow a field type to reuse another converter by specifying
          // its name. Allows 'form' to expressly reuse 'string'
          _.each(_.keys(fieldType.converters), function (key) {
            let value = fieldType.converters[key];
            if (typeof value === 'string') {
              if (value === 'csv') {
                // bc
                value = 'string';
              }
              fieldType.converters[key] = fieldType.converters[value];
            }
          });
        }
        // bc with the old method name `empty()`
        fieldType.isEmpty = fieldType.isEmpty || fieldType.empty;
        fieldType.empty = fieldType.isEmpty;
        self.fieldTypes[type.name] = fieldType;
      },

      getFieldType(typeName) {
        return self.fieldTypes[typeName];
      },

      // Implementation of the `{% field %}` custom tag. Renders the named
      // field of the given doc, widget, array item or object, and makes it
      // editable in place if the user is editing and the field type has an
      // on-page editor.
      //
      // If the field is an area this is exactly equivalent to `{% area %}`.
      //
      // `usage` is an optional function accepting a message and returning an
      // error that also explains the correct syntax of the tag.
      async renderFieldTag(req, object, name, _with, {
        usage = (message) => new Error(message)
      } = {}) {
        if ((!object) || ((typeof object) !== 'object')) {
          throw usage('You must pass an existing doc or widget as the first argument.');
        }
        if ((typeof name) !== 'string') {
          throw usage('The second argument must be a field name.');
        }
        if (!name.match(/^\w+$/)) {
          throw usage('Field names are made up only of letters, underscores and digits.');
        }
        const manager = self.apos.util.getManagerOf(object);
        const field = manager.schema.find(field => field.name === name);
        if (!field) {
          throw usage(`The ${object.metaType} of type ${object.type} has no field named ${name}.`);
        }
        if (field.type === 'area') {
          // An area is already editable in place, and its own tag knows
          // everything there is to know about doing that
          return self.apos.area.renderAreaTag(req, object, name, _with, { usage });
        }
        return self.renderWysiwygField(req, object, field, _with, { usage });
      },

      // Render one non-area field of `object` in place, per the `{% field %}`
      // custom tag. See `renderFieldTag`.
      async renderWysiwygField(req, object, field, _with, {
        usage = (message) => new Error(message)
      } = {}) {
        return self.render(
          req,
          'wysiwygField',
          await self.wysiwygFieldData(req, object, field, _with, { usage })
        );
      },

      // Whether a field of the document with this `_id` can be edited in
      // place on this request. Exactly one document is edited on a page — the
      // piece of a show page, otherwise the page itself — and it is the one
      // the admin bar takes as its context. Everything else a page renders is
      // there to be displayed: the fifty pieces of an index page, the home
      // page and the ancestors and children behind the navigation, the global
      // doc. Their fields are edited on their own pages, so annotating them
      // here would cost bytes on every page and buy nothing.
      //
      // A request that is not rendering a page has no such context to go by,
      // as when the area editor asks for fresh markup for a single widget.
      // The only document in play there is the one being edited, so nothing
      // is ruled out.
      editableInPlace(req, docId) {
        const context = req.data?.piece || req.data?.page;
        return !context || (docId === context._id);
      },

      // Everything there is to say about one non-area field of `object`
      // rendered in place: the markup a visitor sees, and what the editor
      // needs to take over from it if the user is editing. Nunjucks passes
      // this to the `wysiwygField` template, JSX renders it directly, and an
      // external front such as Astro receives it as JSON. See
      // `renderWysiwygField` and `renderFieldTag`.
      //
      // Note that the field definition itself is named by `fieldId` rather
      // than sent. Every doc type and widget type already ships its schema to
      // the browser, so the definition is there to be looked up, and a page
      // with fifty fields on it would otherwise carry fifty copies of
      // something it already has.
      async wysiwygFieldData(req, object, field, _with, {
        usage = (message) => new Error(message)
      } = {}) {
        const fieldType = self.fieldTypes[field.type];
        if (!fieldType.wysiwyg) {
          throw usage(`The field ${field.name} is of type ${field.type}, which has no on-page editor.

Only field types with the "wysiwyg" property can be edited in place. You can
still output the value of this field with a regular template expression.`);
        }
        _with = _with || {};
        const tag = _with.tag || self.wysiwygTagName(field);
        if (!tag.match(/^[a-zA-Z][a-zA-Z0-9-]*$/)) {
          throw usage(`"${tag}" is not a valid HTML tag name.`);
        }
        const value = object[field.name];
        const docId = object._docId || ((object.metaType === 'doc') ? object._id : null);
        const canEdit = !!(
          object._edit &&
          !field.readOnly &&
          (_with.edit !== false) &&
          req.query.aposEdit &&
          self.editableInPlace(req, docId)
        );
        // `className` is an alternative to `class`, for those used to JSX
        const className = _with.class || _with.className;
        const classes = [
          'apos-wysiwyg-field',
          `apos-wysiwyg-field--${field.type}`,
          ...(fieldType.wysiwygModifiers
            ? fieldType.wysiwygModifiers(field).map(modifier => `apos-wysiwyg-field--${modifier}`)
            : []),
          ...(className ? [ className ] : [])
        ];
        return {
          fieldId: field._id,
          // Always JSON, so that the editor gets the value the user typed and
          // not a rendering of it, whatever the field type stores. Only the
          // editor reads it, so a field that will not be edited here is spared
          // carrying a second copy of its own value
          valueJson: canEdit
            ? JSON.stringify((value === undefined) ? null : value)
            : null,
          rendered: await self.renderWysiwygValue(req, field, value),
          tag,
          classes: classes.join(' '),
          canEdit,
          component: self.wysiwygComponentName(field.type),
          icon: self.wysiwygIconName(field),
          docId,
          patchKey: (object.metaType === 'doc')
            ? field.name
            : `@${object._id}.${field.name}`,
          _with
        };
      },

      // Render the value of a wysiwyg field as the markup a visitor sees when
      // not editing. Field types that store markup, like `richText`, take care
      // of this themselves via a `wysiwygRender` method; for everything else
      // the value is escaped as text.
      async renderWysiwygValue(req, field, value) {
        const fieldType = self.fieldTypes[field.type];
        if (fieldType.wysiwygRender) {
          return fieldType.wysiwygRender(req, field, value);
        }
        return self.apos.util.escapeHtml((value == null) ? '' : value.toString());
      },

      // The Vue component that edits the given field type in place. Field
      // types may specify `wysiwygComponent`, otherwise the name follows
      // the standard pattern, e.g. `AposWysiwygInputRichText`.
      wysiwygComponentName(type) {
        const fieldType = self.fieldTypes[type];
        return (fieldType && fieldType.wysiwygComponent) ||
          'AposWysiwygInput' + self.apos.util.capitalizeFirst(type);
      },

      // The icon that opens the breadcrumb trail of a field edited in place,
      // as a widget's trail opens with the icon of the widget type. A field
      // may name its own `wysiwygIcon`, otherwise the field type speaks for
      // all of its fields. Whichever icon is named must be registered with
      // the `icons` section of a module, as all icons are.
      wysiwygIconName(field) {
        const fieldType = self.fieldTypes[field.type];
        return field.wysiwygIcon ||
          (fieldType && fieldType.wysiwygIcon) ||
          'pencil-icon';
      },

      // The tag a field is rendered as when the template does not say. A
      // field type answers with `wysiwygTag(field)`, which may depend on how
      // the field is configured: a single line string is part of the line the
      // template put it on, so it is a `span`, while a `textarea: true` string
      // and rich text are blocks. Anything with nothing to say gets a `div`.
      // The `tag` of the `with` clause outranks all of this.
      wysiwygTagName(field) {
        const fieldType = self.fieldTypes[field.type];
        return (fieldType && fieldType.wysiwygTag && fieldType.wysiwygTag(field)) ||
          'div';
      },

      addFieldMetadataComponent(namespace, component) {
        self.fieldMetadataComponents.push({
          name: component,
          namespace
        });
      },

      // Given a schema and a query, add query builders to the query
      // for each of the fields in the schema, based on their field type,
      // if supported by the field type. If the field already has a
      // query builder (i.e. an explicit one was implemented by
      // @apostrophecms/doc-type or a subclass), do not replace it.

      addQueryBuilders(schema, query) {
        _.each(schema, function (field) {
          const fieldType = self.fieldTypes[field.type];
          if (query[field.name]) {
            return;
          }
          if (fieldType.addQueryBuilder) {
            fieldType.addQueryBuilder(field, query);
          }
        });
      },

      // You don't need to call this. It returns an async function that, when
      // later called with no arguments, will give you query builder choices
      // based on the given field, query and value field of interest.
      // Relationship field types use this method to implement their query
      // builder `choices`.

      relationshipQueryBuilderChoices(field, query, valueField) {
        return async function () {
          const idsStorage = field.idsStorage;
          const ids = await query.toDistinct(idsStorage);
          const manager = self.apos.doc.getManager(field.withType);
          const relationshipQuery = manager
            .find(query.req, { aposDocId: { $in: ids } })
            .project(manager.getRelationshipQueryBuilderChoicesProjection({ field }));
          if (field.builders) {
            relationshipQuery.applyBuilders(field.builders);
          }
          const docs = await relationshipQuery.toArray();
          _.each(docs, function (doc) {
            doc.label = doc.title;
            doc.value = doc[valueField];
            delete doc.title;
            delete doc[valueField];
          });
          self.apos.util.insensitiveSortByProperty(docs, 'label');
          return docs;
        };
      },

      // You don't need to call this. It is called for you as part of the
      // mechanism that adds query builders for all relationships.
      //
      // If you named your relationship properly (leading _), you also get a
      // query builder *without* the `_` that accepts slugs rather than ids -
      // it's suitable for public use in URLs (and it's good naming because the
      // public would find the _ weird).
      //
      // If you're wondering, you should have had the leading _ anyway to keep
      // it from persisting the loaded data for the relationship back to your
      // doc, which could easily blow mongodb's doc size limit and in any case
      // is out of data info in your database.

      addRelationshipSlugQueryBuilder(field, query, suffix) {

        suffix = suffix || '';
        const name = field.name.replace(/^_/, '');

        if (name === field.name) {
          // Nope, your relationship is not well-named
          return;
        }
        if (query.builders[name + suffix]) {
          // Don't crush an existing builder by this name
          return;
        }

        query.addBuilder(name + suffix, {
          prefinalize: async function () {
            if (!self.queryBuilderInterested(query, name + suffix)) {
              return;
            }
            const value = query.get(name + suffix);
            if (value === 'none') {
              query.set(field.name + suffix, 'none');
              query.set(name + suffix, undefined);
              return;
            }
            const relationshipQuery = self.apos.doc.getManager(field.withType)
              .find(query.req)
              .relationships(false)
              .areas(false);
            const criteria = {};
            // Even programmers appreciate shortcuts, so it's not enough that
            // the sanitizer (which doesn't apply to programmatic use) accepts
            // these
            if (Array.isArray(value)) {
              criteria.slug = { $in: value };
            } else {
              criteria.slug = value;
            }
            relationshipQuery.and(criteria);
            relationshipQuery.project({ _id: 1 });
            const docs = await relationshipQuery.toArray();
            query.set(field.name + suffix, _.map(docs, '_id'));
            query.set(name + suffix, undefined);
          },
          choices: self.relationshipQueryBuilderChoices(field, query, 'slug'),
          launder: relationshipQueryBuilderSlugLaunder
        });

        function relationshipQueryBuilderSlugLaunder(v) {
          if (Array.isArray(v)) {
            return self.apos.launder.strings(v);
          } else if (typeof v === 'string' && v.length) {
            return [ self.apos.launder.string(v) ];
          } else if (v === 'none') {
            return 'none';
          }
          return undefined;
        }
      },

      // Fetch the distinct values for the specified property via the specified
      // query and sort them before returning them.
      //
      // Like `toDistinct`, but sorted. A convenience used by the standard
      // query builders for many field types.

      async sortedDistinct(property, query) {
        const results = await query.toDistinct(property);
        self.apos.util.insensitiveSort(results);
        return results;
      },

      // For most query builders, if the value is undefined or null,
      // the query builder should do nothing. This method implements that test.

      queryBuilderInterested(query, name) {
        const value = query.get(name);
        return value !== undefined && value !== null;
      },

      // Validate a schema for errors. This is about validating the schema
      // itself, not a data object. For instance, a field without a type
      // property is flagged. Serious errors throw an exception, while certain
      // lesser errors just print a message to stderr for bc.
      //
      // This method may also prevent errors by automatically supplying
      // reasonable values for certain properties, such as the `idsStorage`
      // property of a `relationship` field, or the `label` property of
      // anything.

      validate(schema, options, parent = null) {
        schema.forEach(field => {
          // Infinite recursion prevention
          const key = `${options.type}:${options.subtype}.${field.name}`;
          if (!self.validatedSchemas[key]) {
            self.validatedSchemas[key] = true;
            self.validateField(field, options, parent);
          }
        });
      },

      // Validates a single schema field. See `validate`.
      validateField(field, options, parent = null) {
        field.aposPath = parent
          ? `${parent.aposPath}/${field.name}`
          : field.name;

        const fieldType = self.fieldTypes[field.type];
        if (!fieldType) {
          fail('Unknown schema field type.');
        }
        if (!field.name) {
          fail('name property is missing.');
        }
        if (!field.label && !field.contextual) {
          field.label = _.startCase(field.name.replace(/^_/, ''));
        }
        if (field.hidden && field.hidden !== true && field.hidden !== false) {
          fail(`hidden must be a boolean, "${field.hidden}" provided.`);
        }
        // How AI should fill the field, sent to the model as is
        if ((field.aiHow != null) && (typeof field.aiHow !== 'string')) {
          fail('aiHow must be a string.');
        }
        if (field.if && field.if.$or && !Array.isArray(field.if.$or)) {
          fail(`$or conditional must be an array of conditions. Current $or configuration: ${JSON.stringify(field.if.$or)}`);
        }
        if (
          field.requiredIf &&
          field.requiredIf.$or &&
          !Array.isArray(field.requiredIf.$or)
        ) {
          fail(`$or conditional must be an array of conditions. Current $or configuration: ${JSON.stringify(field.requiredIf.$or)}`);
        }
        if (field.followingIgnore != null) {
          self.apos.util.warnDev(format(stripIndents`
            followingIgnore is deprecated and unnecessary. Conditions never need
            "following": "if" and "requiredIf" read sibling fields directly and
            parent fields with "<" paths. Remove followingIgnore, and remove the
            "following" entries you only listed for conditions.
          `));
        }
        if (!field.editPermission && field.permission) {
          field.editPermission = field.permission;
        }
        if (options.type !== 'doc type' && (field.editPermission || field.viewPermission)) {
          warn(`editPermission or viewPermission must be defined on doc-type schemas only, "${options.type}" provided`);
        }
        if (options.type === 'doc type' && (field.editPermission || field.viewPermission) && parent) {
          warn(`editPermission or viewPermission must be defined on root fields only, provided on "${parent.name}.${field.name}"`);
        }
        resolveExtractable();
        if (fieldType.validate) {
          fieldType.validate(field, options, warn, fail);
        }
        // Ancestors hoisting should happen AFTER the validation recursion,
        // so that ancestors are processed as well.
        self.hoistFollowingFieldsToParent(field, parent);
        function fail(s) {
          throw new Error(format(s));
        }
        function warn(s) {
          self.apos.util.error(format(s));
        }
        function format(s) {
          const fieldName = parent && parent.name
            ? `${parent.name}.${field.name}`
            : field.name;

          return stripIndents`
            ${options.type} ${options.subtype}, ${field.type} field "${fieldName}":

            ${s}

          `;
        }
        // Resolves the field's extraction policy to `false` or an array of
        // tags, cached as `field._extractable` so the extraction walk is a
        // single read. The type is the gate: a field instance can opt out of
        // an extractable type or extend its tags, but can never force in a
        // type that does not extract.
        function resolveExtractable() {
          const typeTags = normalizeExtractable(
            fieldType.extractable ?? !!fieldType.extract,
            `The "${field.type}" field type's "extractable" property`
          );
          if (typeTags !== false && !fieldType.extract) {
            fail(`The "${field.type}" field type declares "extractable" but has no extract method.`);
          }
          const fieldTags = normalizeExtractable(
            field.extractable ?? true,
            'The "extractable" property'
          );
          field._extractable = (typeTags === false || fieldTags === false)
            ? false
            : _.uniq([ ...typeTags, ...fieldTags ]);
        }
        function normalizeExtractable(value, label) {
          if (value === false) {
            return false;
          }
          if (value === true) {
            return [];
          }
          if (Array.isArray(value) &&
            value.every(tag => typeof tag === 'string' && tag.length)) {
            return value;
          }
          return fail(`${label} must be true, false or an array of tag strings.`);
        }
      },

      // Hoist the `<` paths a field reads to its parent's `following`, one
      // `<` less, so that the parent receives those values and passes them
      // down. The paths come from the field's own `following` and from the
      // keys of its `if` and `requiredIf` conditions. Only the parent's
      // `following` changes: a field copies a value only when it lists it
      // in `following` itself.
      hoistFollowingFieldsToParent(field, parent) {
        if (!parent) {
          return;
        }
        const following = typeof field.following === 'string'
          ? [ field.following ]
          : (field.following || []);
        const paths = [ ...following ];
        for (const conditions of [ field.if, field.requiredIf ]) {
          forEachConditionKey(conditions, key => {
            if (key.startsWith('<') && !self.isExternalCondition(key)) {
              paths.push(key.split('.')[0]);
            }
          });
        }
        const hoistFollowing = paths
          .filter(f => f.startsWith('<'))
          .map(f => f.slice(1));
        if (!hoistFollowing.length) {
          return;
        }
        const parentFollowing = typeof parent.following === 'string'
          ? [ parent.following ]
          : parent.following;
        parent.following = _.uniq([
          ...(parentFollowing || []),
          ...hoistFollowing
        ]);
      },

      // Recursively register the given schema, giving each field an _id and
      // making provision to be able to fetch its definition via
      // apos.schema.getFieldById().
      //
      // metaType and type refer to the doc or widget that ultimately contains
      // this schema, even if it is nested as an array schema. `metaType` will
      // be "doc" or "widget" and `type` will be the type name.
      //
      // parentPath is a complete path describing the parent context
      // sufficiently to set the field _id from the field's position in the
      // schema tree rather than from its definition. It begins with
      // metaType.type and is followed by breadcrumbs for each array or object
      // field name until we reach the immediate parent.
      //
      // Deriving the _id this way keeps it stable when unrelated properties of
      // the field, such as its label, change. Ids hashed from the definition
      // differ between processes running slightly different code, as during a
      // rolling deploy, which invalidates any field id already held by the
      // browser.

      register(metaType, type, schema, parentPath) {
        if (!parentPath) {
          throw self.apos.error('error', 'Field ids are now derived from the position of the field in the\n' +
            'schema tree, so calls to schema.register must include the new parentPath argument.\n' +
            'If you are seeing this message you have overridden a method that calls\n' +
            'schema.register and must update it. See the stack trace.'
          );
        }
        for (const field of schema) {
          const fieldPath = `${parentPath}.${field.name}`;
          // _id needs to be consistent across processes
          field._id = fieldPath;
          if (field.def === undefined) {
            // Pull fallback default into field definition to save
            // code and so that it is available on the browser side
            field.def = self.fieldTypes[field.type].def;
          }
          self.fieldsById[field._id] = field;
          const fieldType = self.fieldTypes[field.type];
          if (fieldType.register) {
            fieldType.register(metaType, type, field, fieldPath);
          }
        }
      },
      // Fetch a schema field definition by its _id. The _id comes into being at
      // afterInit time and is used later to determine the options for widgets
      // nested in areas when rendering a newly added widget in the context of a
      // modal.
      getFieldById(_id) {
        return self.fieldsById[_id];
      },

      // Returns false if the top level field containing the field with the
      // given _id has a `viewPermission` that `req` does not satisfy.
      // `viewPermission` is only declared on top level fields, so this is
      // the first field found walking the id's path from the root.
      canViewFieldById(req, _id) {
        const segments = _id.split('.');
        for (let i = 1; i <= segments.length; i++) {
          const field = self.fieldsById[segments.slice(0, i).join('.')];
          if (field) {
            return !field.viewPermission || self.apos.permission.can(
              req,
              field.viewPermission.action,
              field.viewPermission.type
            );
          }
        }
        return true;
      },

      // Optimization, called for you by the `applyPatch` methods of pieces
      // and pages just before `implementPatchOperators`. If `patch` does
      // nothing more than replace one widget in its entirety, via the `@_id`
      // syntax, then sanitize just that widget, store it in place in
      // `destination` and return the name of the top level field containing
      // it. The caller must then skip both `implementPatchOperators` and the
      // `convert` call that normally follows it.
      //
      // The general code path has to copy every top level property touched by
      // the patch out of the document and re-convert all of it, so that
      // conditional fields can be evaluated with the whole picture in view.
      // For a patch aimed at one widget of a large area that can easily mean
      // thousands of awaits. Widget schemas are independent: a widget field
      // may not depend on a field of the parent document, and vice versa. So
      // when the patch is confined to a single widget the rest of the
      // document does not have to be revisited at all.
      //
      // `schema` must be the document's allowed schema, i.e. what the caller
      // would otherwise pass to `subsetSchemaForPatch`.
      //
      // `drops` and `patchPaths` are recorded as `convert` and
      // `implementPatchOperators` would record them.
      //
      // Returns `false` if the patch is not that simple case, or if any part
      // of it cannot be verified, in which case the caller must carry on with
      // the general code path. Widgets can be patched in other valid ways
      // too, those just don't benefit from this shortcut.

      async patchWidgetIfSuitable(
        req,
        schema,
        patch,
        destination,
        {
          fetchRelationships = true,
          drops,
          patchPaths
        } = {}
      ) {
        const keys = Object.keys(patch)
          .filter(key => !patchControlProperties.has(key));
        if (keys.length !== 1) {
          return false;
        }
        const [ key ] = keys;
        // Must be an `@_id` reference to an entire widget, with no dot path
        // narrowing it to a property of that widget
        if ((key.charAt(0) !== '@') || (key.indexOf('.') !== -1)) {
          return false;
        }
        const value = patch[key];
        // The browser tells us it means to replace a widget. Take its word
        // for it only if there really is one there already
        if (
          !value ||
          ((typeof value) !== 'object') ||
          (value.metaType !== 'widget') ||
          ((typeof value.type) !== 'string')
        ) {
          return false;
        }
        const found = self.apos.util.findNestedObjectAndDotPathById(
          destination,
          key.substring(1),
          { ignoreDynamicProperties: true }
        );
        if (!found || (found.object.metaType !== 'widget')) {
          return false;
        }
        // The dot path looks like `main.items.3`, or `main.items.3.inner.
        // items.0` for a widget of an area nested in another widget. Lop off
        // the index and `items` to arrive at the area, and one more component
        // to arrive at whatever object the area field belongs to
        const components = found.dotPath.split('.');
        const [ topLevelName ] = components;
        const index = parseInt(components.pop(), 10);
        components.pop();
        const name = components.pop();
        const ownerPath = components.join('.');
        const owner = ownerPath.length
          ? self.apos.util.get(destination, ownerPath)
          : destination;
        const area = owner && owner[name];
        // Confirms in one stroke that we lopped off exactly the right
        // components and that `area` really is the area containing the widget
        if (!area || (area.items && area.items[index]) !== found.object) {
          return false;
        }
        // However deep the widget lies, the general code path would reach it
        // only through a top level field, so that field must be one this user
        // is allowed to edit. `convert` also leaves read-only fields alone,
        // so a patch aimed inside one is not ours to apply
        const topLevelField = schema.find(field => field.name === topLevelName);
        if (!topLevelField || topLevelField.readOnly) {
          return false;
        }
        // At the top level the caller's schema already reflects the fields
        // this user is allowed to edit. Deeper down that is the manager's job
        const ownerSchema = (owner === destination)
          ? schema
          : ownerSchemaOf(owner);
        const field = ownerSchema && ownerSchema
          .find(field => field.name === name);
        if (!field || (field.type !== 'area') || field.readOnly) {
          return false;
        }
        const options = self.apos.area.getWidgets(field.options || {})[value.type];
        const manager = self.apos.area.getWidgetManager(value.type);
        if (!options || !manager) {
          // Not a widget type this area accepts, or not one this site has at
          // all. Let the general code path decide what to do about that
          return false;
        }
        let widget;
        // Kept apart until the shortcut is sure, like the widget itself
        const widgetDrops = drops && [];
        try {
          // Clone so that a failed attempt leaves nothing behind for the
          // general code path to trip over
          widget = await manager.sanitize(req, klona(value), options, {
            fetchRelationships,
            drops: widgetDrops,
            dropPath: found.dotPath,
            existing: (found.object.type === value.type) ? found.object : null
          });
        } catch (e) {
          // The general code path reports validation errors with the dot path
          // context the browser expects, so let it do that work
          return false;
        }
        area.items[index] = widget;
        drops?.push(...widgetDrops);
        patchPaths?.push(found.dotPath);
        return topLevelName;
        function ownerSchemaOf(owner) {
          const manager = self.apos.util.getManagerOf(owner, { log: false });
          if (!manager) {
            return null;
          }
          // Widgets filter by permission, arrays and objects have no such
          // concept and expose their schema directly
          return manager.allowedSchema
            ? manager.allowedSchema(req)
            : manager.schema;
        }
      },

      // Implementation detail, called for you by the PATCH routes.
      // Alters `patch` into input suitable for a `convert` call
      // to update `existingPage`. Does so by copying content from
      // `existingPage` based on the operators and dot notation references
      // initially present in `patch`. When this operation is complete every top
      // level object impacted by the patch will be present in `patch`.
      // Implements `$push`, $pullAll` and `$pullAllById` in addition to dot
      // notation support and support for the use of `@_id` syntax in the first
      // component of a path. `$push` includes support for `$each`, `$position`,
      // and the apostrophe-specific `$before` and `$after` which take the `_id`
      // of an existing object in the array to insert before or after, as an
      // alternative to `$position`. Like MongoDB, Apostrophe requires `$each`
      // when using `$position`, `$before` or `$after`. For durability, if
      // `$position`, `$before` or `$after` has an invalid value the insertion
      // takes place at the end of the existing array.
      //
      // If `patchPaths` is an array, the dot path in `patch` of everything the
      // patch itself supplies is pushed to it: each pushed item, each value
      // set by dot path or `@` reference, and each top level property. What
      // lies beneath those paths is the patch's own, the rest was copied from
      // `existingPage`.

      implementPatchOperators(patch, existingPage, { patchPaths } = {}) {
        const clonedBases = {};
        // An `@` reference names the document's own content, never what was
        // loaded into it, such as a related document holding the same `_id`
        const own = { ignoreDynamicProperties: true };
        // Before any base is copied in from `existingPage`
        patchPaths?.push(...Object.keys(patch).filter(key => {
          return !'$@'.includes(key.charAt(0)) && !key.includes('.');
        }));
        if (patch.$push) {
          append(patch.$push);
        } else if (patch.$pullAll) {
          _.each(patch.$pullAll, function(val, key) {
            cloneOriginalBase(key);
            self.apos.util.set(
              patch,
              key,
              _.differenceWith(
                self.apos.util.get(patch, key, own) || [],
                Array.isArray(val) ? val : [],
                (a, b) => _.isEqual(a, b))
            );
          });
        } else if (patch.$pullAllById) {
          _.each(patch.$pullAllById, function(val, key) {
            cloneOriginalBase(key);
            if (!Array.isArray(val)) {
              val = [ val ];
            }
            self.apos.util.set(
              patch,
              key,
              _.differenceWith(
                self.apos.util.get(patch, key, own) || [],
                Array.isArray(val) ? val : [],
                (a, b) => a._id === b
              ));
          });
        } else if (patch.$move) {
          _.each(patch.$move, function(val, key) {
            cloneOriginalBase(key);
            if ((val == null) || (!((typeof val) === 'object'))) {
              return;
            }
            const existing = self.apos.util.get(patch, key, own) || [];
            const index = existing.findIndex(item => item._id === val.$item);
            if (index === -1) {
              return;
            }
            const itemValue = existing[index];
            existing.splice(index, 1);
            if (val.$before) {
              const beforeIndex = existing.findIndex(item => item._id === val.$before);
              if (beforeIndex !== -1) {
                existing.splice(beforeIndex, 0, itemValue);
              } else {
                existing.splice(index, 0, itemValue);
              }
            } else if (val.$after) {
              const afterIndex = existing.findIndex(item => item._id === val.$after);
              if (afterIndex !== -1) {
                existing.splice(afterIndex + 1, 0, itemValue);
              } else {
                existing.splice(index, 0, itemValue);
              }
            } else {
              existing.splice(index, 0, itemValue);
            }
          });
        }
        _.each(patch, function(val, key) {
          if (key.charAt(0) !== '$') {
            let atReference = false;
            if (key.charAt(0) === '@') {
              atReference = key;
              key = self.apos.util.resolveAtReference(existingPage, key, own);
              if (key && patch[key.split('.')[0]]) {
                // This base has already been cloned into the patch, or it
                // otherwise touches this base, so we need to re-resolve
                // the reference or indexes may be incorrect. Among the bases
                // only: the value of an `@` key holds its own `_id`
                const bases = _.omitBy(patch, (value, name) => '$@'.includes(name.charAt(0)));
                key = self.apos.util.resolveAtReference(bases, atReference, own);
              }
            }
            // Simple replacement with a dot path
            if (atReference || (key.indexOf('.') !== -1)) {
              cloneOriginalBase(key);
              self.apos.util.set(patch, key, val);
              patchPaths?.push(key);
            }
          }
        });
        function append(data) {
          _.each(data, function(val, key) {
            cloneOriginalBase(key);
            if (val && val.$each) {
              const each = Array.isArray(val.$each) ? val.$each : [];
              const existing = self.apos.util.get(patch, key, own) || [];
              if (!Array.isArray(existing)) {
                throw self.apos.error('invalid', 'existing property is not an array', {
                  dotPath: key
                });
              }
              let position;
              if (_.has(val, '$position')) {
                position = self.apos.launder.integer(val.$position);
                if ((position < 0) || (position > existing.length)) {
                  position = existing.length;
                }
              } else if (_.has(val, '$before')) {
                position = _.findIndex(existing, item => item._id === val.$before);
                if (position === -1) {
                  position = existing.length;
                }
              } else if (_.has(val, '$after')) {
                position = _.findIndex(existing, item => item._id === val.$after);
                if (position === -1) {
                  position = existing.length;
                } else {
                  // after
                  position++;
                }
              } else {
                position = existing.length;
              }
              const updated = existing
                .slice(0, position)
                .concat(each)
                .concat(existing.slice(position));
              self.apos.util.set(patch, key, updated);
              if (patchPaths) {
                const path = self.apos.util.resolveAtReference(patch, key, own);
                for (let i = 0; i < each.length; i++) {
                  patchPaths.push(`${path}.${position + i}`);
                }
              }
            } else {
              const existing = self.apos.util.get(patch, key, own) || [];
              existing.push(val);
              self.apos.util.set(patch, key, existing);
              if (patchPaths) {
                const path = self.apos.util.resolveAtReference(patch, key, own);
                patchPaths.push(`${path}.${existing.length - 1}`);
              }
            }
          });
        }
        function cloneOriginalBase(key) {
          if (key.charAt(0) === '@') {
            let _id = key.substring(1);
            const dot = _id.indexOf('.');
            if (dot !== -1) {
              _id = _id.substring(0, dot);
            }
            const result = self.apos.util.findNestedObjectAndDotPathById(
              existingPage,
              _id,
              { ignoreDynamicProperties: true }
            );
            if (!result) {
              throw self.apos.error('invalid', {
                '@path': key
              });
            }
            key = result.dotPath;
          }
          if (key.indexOf('.') === -1) {
            // No need, we are replacing the base
          }
          const base = key.split('.')[0];
          if (!clonedBases[base]) {
            if (_.has(existingPage, base)) {
              // We need all the properties, even impermanent ones,
              // because relationships are read-write in 3.x
              patch[base] = klona(existingPage[base]);
            }
            clonedBases[base] = true;
          }
        }
      },

      // For a patch flagged `_lossless`, called by `applyPatch` once it is
      // converted, with what `convert` dropped and the paths the patch
      // sets (`patchPaths`). A drop that overlaps the patch's own content, lying within
      // it or holding some of it, refuses the patch as `invalid`, naming each
      // such drop. The other drops healed stale content, as any save does,
      // and are kept in `req.aposHealedDrops` by document `_id`.
      checkLosslessPatch(req, doc, drops, patchPaths) {
        const own = drops.filter(drop => patchPaths.some(path => {
          return (drop.path === path) ||
            drop.path.startsWith(`${path}.`) ||
            path.startsWith(`${drop.path}.`);
        }));
        if (own.length) {
          const names = own.map(drop => `${drop.path} (${drop.reason})`);
          throw self.apos.error(
            'invalid',
            `The patch would drop content it supplies: ${names.join(', ')}`,
            { drops: own }
          );
        }
        if (drops.length) {
          req.aposHealedDrops ||= {};
          req.aposHealedDrops[doc._id] = [
            ...(req.aposHealedDrops[doc._id] || []),
            ...drops
          ];
        }
      },

      // A patch converts only the top level fields it names. Call this once
      // the patches to `doc` are all applied, with the names of the top level
      // fields they changed, to convert again every field of `schema` whose
      // `if`, `requiredIf` or dynamic choices read one of them, however
      // indirectly, now that its conditions may come out differently. It
      // throws the errors a save of the whole document by `schema` would
      // throw for those fields, and leaves `doc` as such a save would.
      // Fields that depend on nothing that changed are left alone.
      //
      // Pass `all: true` to convert every field of `schema` not in `changed`,
      // as when the patches changed the document's type.

      async convertPatchDependents(
        req,
        schema,
        doc,
        changed,
        {
          fetchRelationships = true,
          all = false
        } = {}
      ) {
        changed = new Set(changed);
        const names = all
          ? new Set(schema.map(field => field.name).filter(name => !changed.has(name)))
          : self.getPatchDependents(schema, changed);
        if (!names.size) {
          return;
        }
        const dependents = schema.filter(field => names.has(field.name));
        const input = {};
        for (const field of dependents) {
          input[field.name] = klona(doc[field.name]);
        }
        await self.convert(req, dependents, input, doc, {
          fetchRelationships,
          conditionSchema: schema
        });
      },

      // Returns the set of names of the fields of `schema` that read, through
      // their `if`, `requiredIf` or dynamic choices, any field named in the
      // set `changed`, directly or through other fields that do. A field in
      // `changed` is included when it reads another field in `changed`.

      getPatchDependents(schema, changed) {
        const readers = new Map();
        for (const field of schema) {
          for (const name of self.getFieldReads(field)) {
            if (name === field.name) {
              continue;
            }
            if (!readers.has(name)) {
              readers.set(name, []);
            }
            readers.get(name).push(field.name);
          }
        }
        const dependents = new Set();
        const pending = [ ...changed ];
        while (pending.length) {
          for (const reader of readers.get(pending.pop()) || []) {
            if (!dependents.has(reader)) {
              dependents.add(reader);
              pending.push(reader);
            }
          }
        }
        return dependents;
      },

      // Returns the set of names of the sibling fields that the top level
      // `field` reads to decide whether it is visible, whether it is required
      // or which choices it offers. That includes those its array and object
      // subfields reach with `<` paths. A widget's fields cannot read beyond
      // the widget, and conditions that call a method (`method()`) are
      // evaluated against the stored document, so neither contributes.
      // Cached per field definition

      getFieldReads(field) {
        let reads = fieldReadsCache.get(field);
        if (reads) {
          return reads;
        }
        reads = new Set();
        addFieldReads(field, 0);
        fieldReadsCache.set(field, reads);
        return reads;

        // `depth` is the number of `<` that climb from `field` to the top level
        function addFieldReads(field, depth) {
          for (const conditions of [ field.if, field.requiredIf ]) {
            forEachConditionKey(conditions, key => {
              if (!self.isExternalCondition(key)) {
                addPath(key, depth);
              }
            });
          }
          if ((typeof field.choices) === 'string') {
            const following = (typeof field.following === 'string')
              ? [ field.following ]
              : (field.following || []);
            for (const path of following) {
              addPath(path, depth);
            }
          }
          if ([ 'array', 'object' ].includes(field.type)) {
            for (const subfield of field.schema || []) {
              addFieldReads(subfield, depth + 1);
            }
          }
        }
        function addPath(path, depth) {
          const climb = path.match(/^<*/)[0].length;
          // Fewer reach a field within the same top level field, which
          // changes only along with it. More would climb above the document
          if (climb === depth) {
            reads.add(path.substring(climb).split('.')[0]);
          }
        }
      },

      // Given a `patch` containing mongo-style patch operators like `$push`,
      // return a subset of `schema` containing the root fields that would
      // ultimately be updated by those operations.
      subsetSchemaForPatch(schema, patch) {
        const idsStorageFields = {};
        schema.forEach(function(field) {
          if (field.type === 'relationship') {
            idsStorageFields[field.idsStorage] = field.name;
          }
        });
        return self.apos.schema.subset(
          schema,
          _.map(_.keys(patch).concat(operatorKeys()), idsStorageFieldToSchemaField)
        );
        function operatorKeys() {
          return _.uniq(_.flatten(
            _.map([ '$push', '$pullAll', '$pullAllById' ], function(o) {
              return _.map(_.keys(patch[o] || {}), function(key) {
                return key.toString().split(/\./)[0];
              });
            })
          ));
        }
        function idsStorageFieldToSchemaField(name) {
          return idsStorageFields[name] || name;
        }
      },
      groupsToArray(groups = {}) {
        return Object.keys(groups).map(name => ({
          name,
          ...groups[name]
        }));
      },
      fieldsToArray(context, fields = {}) {
        const result = [];
        for (const name of Object.keys(fields)) {
          const field = {
            name,
            ...fields[name]
          };
          const fieldTypesWithSchemas = [ 'object', 'array', 'relationship' ];
          if (fieldTypesWithSchemas.includes(field.type)) {
            if (field.type !== 'relationship' && !field.fields) {
              throw new Error(`${context}: the subfield ${name} requires a 'fields' property, with an 'add' subproperty containing its own fields.`);
            }
            if (field.fields) {
              if (!field.fields.add) {
                if (Object.keys(field.fields).length) {
                  throw new Error(`${context}: the subfield ${name} has a 'fields' property with no 'add' subproperty. You probably forgot to nest its fields in 'add.'`);
                } else {
                  throw new Error(`${context}: the subfield ${name} must have a 'fields' property with an 'add' subproperty containing its own fields.`);
                }
              }

              field.schema = self.compose({
                addFields: self.fieldsToArray(context, field.fields.add),
                arrangeFields: self.groupsToArray(field.fields.group)
              });
            }
          }
          result.push(field);
        }

        return result;
      },
      // The "manager" of an array item is its array field, which has a
      // schema property for parallelism with doc type and widget managers.
      // This allows the getManagerOf method to operate on objects of any of
      // four types: doc, widget, array item or object.
      //
      // `_id` is the _id of the array field, as found in the _arrayFieldId
      // property of its items
      getArrayManager(_id) {
        const field = self.fieldsById[_id];
        return (field?.type === 'array') ? field : undefined;
      },
      // `_id` is the _id of the object field, as found in the _objectFieldId
      // property of the object. See getArrayManager
      getObjectManager(_id) {
        const field = self.fieldsById[_id];
        return (field?.type === 'object') ? field : undefined;
      },
      // Set _arrayFieldId on every array item and _objectFieldId on every
      // object in `doc`, a doc or widget, to the _id of its own field, so
      // that getManagerOf can find the schema of each. Field ids are unique
      // even when a nested array or object shares the name of its parent.
      // Like other properties beginning with `_` they are not stored. Called
      // for you when docs are loaded and saved
      annotateFieldIds(doc) {
        self.apos.doc.walkByMetaType(doc, {
          arrayItem(field, item) {
            if (item && ((typeof item) === 'object')) {
              item._arrayFieldId = field._id;
            }
          },
          object(field, value) {
            if (value && ((typeof value) === 'object') && !Array.isArray(value)) {
              value._objectFieldId = field._id;
            }
          }
        });
      },
      // Regenerate all array item, area and widget ids so they are considered
      // new. Useful when copying an entire doc.
      regenerateIds(req, schema, doc) {
        for (const field of schema) {
          if (field.type === 'array') {
            for (const item of (doc[field.name] || [])) {
              item._originalId = item._id;
              item._id = self.apos.util.generateId();
              self.regenerateIds(req, field.schema, item);
            }
          } else if (field.type === 'object') {
            self.regenerateIds(req, field.schema, doc[field.name] || {});
          } else if (field.type === 'area') {
            if (doc[field.name]) {
              doc[field.name]._originalId = doc[field.name]._id;
              doc[field.name]._id = self.apos.util.generateId();
              // A copy drops widgets whose type has no module, as a save does
              doc[field.name].items = (doc[field.name].items || []).filter(item => {
                if (!self.apos.area.getWidgetManager(item.type)) {
                  self.apos.area.warnMissingWidgetType(item.type);
                  return false;
                }
                return true;
              });
              for (const item of doc[field.name].items) {
                item._originalId = item._id;
                item._id = self.apos.util.generateId();
                const manager = self.apos.area.getWidgetManager(item.type);
                self.regenerateIds(req, manager.schema, item);
              }
            }
          }
          // We don't want to regenerate attachment ids. They correspond to
          // actual files, and the reference count will update automatically
        }
      },

      validateAllSchemas() {
        _.each(self.apos.doc.managers, function (manager, type) {
          self.validate(manager.schema, {
            type: 'doc type',
            subtype: type
          });
          self.warnRelationshipSlugQueryBuilderConflicts(manager.schema, type);
        });
        _.each(self.apos.area.widgetManagers, function (manager, type) {
          self.validate(manager.schema, {
            type: 'widget type',
            subtype: type
          });
          self.validate(manager.shadowSchema, {
            type: 'widget type shadow fields',
            subtype: type
          });
          self.markConditionKeysOutsideWidget(manager.schema, type);
        });
      },

      // Widgets are independent of the document that contains them, so that
      // they can be copied and pasted into any document that allows their
      // type. The server never gives their conditions a value from outside
      // the widget. Record the `<` condition keys that climb out of the
      // widget as `conditionKeysOutsideWidget`, so that the editor leaves
      // them without a value too.
      markConditionKeysOutsideWidget(schema, type, depth = 0) {
        for (const field of schema) {
          const outside = new Set();
          for (const conditions of [ field.if, field.requiredIf ]) {
            forEachConditionKey(conditions, key => {
              if (self.isExternalCondition(key)) {
                return;
              }
              const climb = key.match(/^<*/)[0].length;
              if (climb > depth) {
                outside.add(key.split('.')[0]);
              }
            });
          }
          if (outside.size) {
            field.conditionKeysOutsideWidget = [ ...outside ];
            self.apos.util.warnDev(stripIndents`
              widget type ${type}, field "${field.name}":

              Conditions in a widget can't read fields outside the widget,
              so these are treated as having no value:
              ${field.conditionKeysOutsideWidget.join(', ')}
            `);
          }
          if ([ 'array', 'object' ].includes(field.type)) {
            self.markConditionKeysOutsideWidget(field.schema || [], type, depth + 1);
          }
        }
      },

      // A relationship field such as `_author` gets slug query builders
      // named `author` and `authorAnd`. If another field of the same doc
      // type has one of those names and a query builder of its own, only
      // one of the two fields gets the builder, so warn at startup.
      warnRelationshipSlugQueryBuilderConflicts(schema, type) {
        const fieldsByName = new Map(schema.map(field => [ field.name, field ]));
        for (const field of schema) {
          if (field.type !== 'relationship') {
            continue;
          }
          const name = field.name.replace(/^_/, '');
          if (name === field.name) {
            continue;
          }
          for (const builderName of [ name, `${name}And` ]) {
            const other = fieldsByName.get(builderName);
            if (!other || !self.fieldTypes[other.type]?.addQueryBuilder) {
              continue;
            }
            self.apos.util.warn(stripIndents`
              The "${type}" doc type has a relationship field "${field.name}" and a field named "${other.name}".
              Both use the "${builderName}" query builder, so filtering by one of them will not work as expected.
              Rename one of these fields.
            `);
          }
        }
      },

      registerAllSchemas() {
        self.schemaPointers = {};
        registerMetaType(self.apos.doc.managers, 'doc');
        registerMetaType(self.apos.area.widgetManagers, 'widget');
        function registerMetaType(managers, metaType) {
          for (const [ type, manager ] of Object.entries(managers)) {
            const schema = manager.schema;
            self.register(metaType, type, schema, `${metaType}.${type}`);
            const pointer = {
              parent: null,
              fieldIdsByName: getFieldIdsByName(schema)
            };
            for (const field of schema) {
              setSchemaPointers(pointer, field);
            }
          }
        }
        function setSchemaPointers(parent, field) {
          const pointer = {
            parent
          };
          if (field.schema) {
            pointer.fieldIdsByName = getFieldIdsByName(field.schema);
            for (const child of field.schema) {
              setSchemaPointers(pointer, child);
            }
          }
          self.schemaPointers[field._id] = pointer;
        }
        function getFieldIdsByName(schema) {
          const idsByName = {};
          for (const field of schema) {
            idsByName[field.name] = field._id;
          }
          return idsByName;
        }
      },

      // resolves paths such as:
      // 'siblingname'
      // '<fieldofparentname'
      // '<<fieldofgrandparentname'
      //
      // Throws an 'invalid' exception if id is not a
      // valid field id, the field does not list the path
      // in its 'following' property or relativePath does
      // not point to a valid field

      getFieldByRelativePath(id, relativePath) {
        const field = self.apos.schema.getFieldById(id);
        if (!field) {
          throw self.apos.error('invalid', 'no such field id');
        }
        if (!(field.following || []).includes(relativePath)) {
          throw self.apos.error('invalid', `${relativePath} does not appear in "following" for this field`);
        }
        let pointer = self.schemaPointers[field._id];
        if (!pointer) {
          // Should not be possible
          throw self.apos.error('error', 'schema pointer not found even though field id is valid');
        }
        let path = relativePath;
        // We are at the field level, first step to our own parent, which is a
        // schema, so that a path like "peername" works
        pointer = pointer.parent;
        // Now deal with any ancestor paths
        while (path.startsWith('<')) {
          pointer = pointer.parent;
          if (!pointer) {
            throw self.apos.error('invalid', `${path} (${relativePath}) points above the schema tree`);
          }
          path = path.substring(1);
        }
        const relatedId = pointer.fieldIdsByName[path];
        if (!relatedId) {
          throw self.apos.error('invalid', `${path} (${relativePath}) is not a valid field in the schema tree`);
        }
        const relatedField = self.getFieldById(relatedId);
        if (!relatedField) {
          throw self.apos.error('error', `${path} (${relativePath}) resolves to a field id but getFieldById somehow does not return a field`);
        }
        return relatedField;
      },

      async getChoicesForQueryBuilder(field, query) {
        const req = self.apos.task.getReq();
        const allChoices = await self.getChoices(req, field);
        const values = await query.toDistinct(field.name);

        const choices = values
          .filter(Boolean)
          .map(value => {
            const choice = _.find(allChoices, { value });
            return {
              value,
              label: choice && (choice.label || value)
            };
          });

        self.apos.util.insensitiveSortByProperty(choices, 'label');

        return choices;
      },

      async getChoices(req, field, contexts = []) {
        if (typeof field.choices !== 'string') {
          return field.choices;
        }

        try {
          const following = {};
          for (const follows of field.following || []) {
            let level = contexts.length - 1;
            let path = follows;
            while (true) {
              if (level < 0) {
                throw self.apos.error('invalid', `${follows} is not a valid path in ${field.name}`);
              }
              if (!path.startsWith('<')) {
                following[follows] = contexts[level][path];
                break;
              }
              path = path.substring(1);
              level--;
            }
          }
          const result = await self.evaluateMethod(
            req,
            field.choices,
            field.name,
            field.moduleName,
            null,
            true,
            following
          );
          return result;
        } catch (error) {
          throw self.apos.error('invalid', error.message);
        }
      },

      getSlugFieldOptions(field, data) {
        const options = {
          def: field.def
        };
        if (field.page) {
          options.allow = '/';
        }
        return options;
      },

      // Register a Vue component as custom indicator in the UI manager.
      // The component should be already exist in the admin UI
      // (created in `ui/apos/components`).
      // Properties:
      // - `component`: the name of the Vue component
      // - `props`: (optional, object) additional props to pass to the
      // component. - `if`: (optional, object) a standard Apostrophe condition
      // to show/hide the indicator. Keep in mind the component can also decide
      // internally to show/hide itself. The condition is evaluated against the
      // draft doc. The keys represent field names and support dot notation.
      //
      // Example:
      // ```javascript
      // self.apos.schema.addManagerIndicator({
      //   component: 'MyCustomIndicator',
      //   props: {
      //     label: 'My indicator'
      //   },
      //   if: {
      //     type: 'my-type',
      //     'myField': 'my-value',
      //     'myObject.field': 'my-nested-value'
      //   }
      // });
      addManagerIndicator({
        component, props, if: condition
      }) {
        self.uiManagerIndicators.push({
          component,
          props,
          if: condition
        });
      },

      async getFilterDynamicChoices(req, dynamicChoices, manager) {
        if (!dynamicChoices.length) {
          return {};
        }

        const moduleName = manager.__meta.name;
        const result = {};
        for (const choice of dynamicChoices) {
          const filter = manager.filters.find(f => f.name === choice);

          if (!filter) {
            throw self.apos.error('invalid', `Filter "${choice}" not found in module "${moduleName}".`);
          }

          try {
            const choices = await self.evaluateMethod(
              req,
              filter.choices,
              filter.name,
              moduleName,
              null,
              true,
              {},
              'filter'
            );

            if (Array.isArray(choices)) {
              result[choice] = choices;
            } else {
              throw self.apos.error('invalid', `The method ${filter.choices} from the module ${moduleName} did not return an array`);
            }
          } catch (error) {
            throw self.apos.error('invalid', error.message);
          }
        }

        return result;
      },

      // The choices and external condition routes serve the admin UI, so
      // only logged in users may call them, and only for fields their
      // `viewPermission` allows them to see. Throws `forbidden` otherwise.
      checkFieldRouteAccess(req, fieldId) {
        if (!req.user || !self.canViewFieldById(req, fieldId)) {
          throw self.apos.error('forbidden');
        }
      },

      async choicesRoute(req) {
        const fieldId = self.apos.launder.string(req.query.fieldId);
        self.checkFieldRouteAccess(req, fieldId);
        const docId = self.apos.launder.string(req.query.docId);
        const followingData = req.body?.following || {};
        const following = {};
        const field = self.getFieldById(fieldId);
        let choices = [];
        if (
          !field ||
          !self.fieldTypes[field.type].dynamicChoices ||
          !(field.choices && typeof field.choices === 'string')
        ) {
          throw self.apos.error('invalid');
        }
        if (field.following) {
          for (const follows of field.following) {
            const relatedField = self.getFieldByRelativePath(field._id, follows);
            relatedField.if = undefined;
            relatedField.requiredIf = undefined;
            const subset = [ relatedField ];
            const source = {
              [relatedField.name]: followingData && followingData[follows]
            };
            const output = {};
            try {
              await self.convert(req, subset, source, output);
              following[follows] = output[relatedField.name];
            } catch (e) {
              self.apos.util.debug(e);
              // the fields we are following are not yet in a valid state
              // (if they ever will be), so no choices offered yet
              return {
                choices: []
              };
            }
          }
        }
        try {
          choices = await self.evaluateMethod(
            req,
            field.choices,
            field.name,
            field.moduleName,
            docId,
            true,
            following
          );
        } catch (error) {
          throw self.apos.error('invalid', error.message);
        }
        if (Array.isArray(choices)) {
          return {
            choices
          };
        } else {
          throw self.apos.error('invalid', `The method ${field.choices} from the module ${field.moduleName} did not return an array`);
        }
      }

    };
  },
  apiRoutes(self) {
    return {
      get: {
        async choices(req) {
          return self.choicesRoute(req);
        },
        async evaluateExternalCondition(req) {
          const fieldId = self.apos.launder.string(req.query.fieldId);
          self.checkFieldRouteAccess(req, fieldId);
          const docId = self.apos.launder.string(req.query.docId, null);
          const conditionKey = self.apos.launder.string(req.query.conditionKey);

          const field = self.getFieldById(fieldId);
          const allowedKeys = getFieldExternalConditionKeys(field);
          // We must tolerate arguments at this stage as we only warn about
          // them later
          if (!allowedKeys.includes(conditionKey.replace(/\(.*\)/, '()'))) {
            throw self.apos.error('forbidden', `${conditionKey} is not registered as an external condition.`);
          }
          try {
            const result = await self.evaluateMethod(
              req,
              conditionKey,
              field.name,
              field.moduleName,
              docId
            );
            return { result };
          } catch (error) {
            throw self.apos.error('invalid', error.message);
          }
        }
      },
      post: {
        async choices(req) {
          return self.choicesRoute(req);
        }
      }
    };
  },
  extendMethods(self) {
    return {
      getBrowserData(_super, req) {
        const browserOptions = _super(req);
        const fields = {};
        for (const name in self.fieldTypes) {
          let component = self.fieldTypes[name].vueComponent;
          // If explicitly false, it intentionally has no UI at all
          if (component !== false) {
            // Otherwise fall back to the standard naming pattern
            // if not otherwise specified
            component = component || 'AposInput' + self.apos.util.capitalizeFirst(name);
          }
          fields[name] = component;
        }
        browserOptions.action = self.action;
        browserOptions.components = { fields };
        browserOptions.fieldMetadataComponents = self.fieldMetadataComponents;
        browserOptions.customCellIndicators = self.uiManagerIndicators;
        return browserOptions;
      }
    };
  },

  customTags(self) {
    return {
      field: require('./lib/custom-tags/field.js')(self)
    };
  }
};

// Calls `fn` with each field path an `if` or `requiredIf` condition object
// tests, including those nested in `$or` and `$and`
function forEachConditionKey(conditions, fn) {
  for (const [ key, value ] of Object.entries(conditions || {})) {
    if ((key === '$or') || (key === '$and')) {
      for (const clause of value || []) {
        forEachConditionKey(clause, fn);
      }
    } else {
      fn(key);
    }
  }
}

function getFieldExternalConditionKeys(field) {
  const conditionTypes = [ 'if', 'requiredIf' ];
  const getConditionKeys = conditionType => getConditionTypeExternalConditionKeys(
    field[conditionType] || {}
  );
  return [
    ...new Set(conditionTypes
      .map(getConditionKeys)
      .flat())
  ];
}

function getConditionTypeExternalConditionKeys(conditions) {
  let results = [];
  if (conditions.$or) {
    results = conditions.$or.map(getConditionTypeExternalConditionKeys).flat();
  }
  for (const key of Object.keys(conditions)) {
    if (key === '$or') {
      results = [
        ...results,
        conditions.$or.map(getConditionTypeExternalConditionKeys).flat()
      ];
    } else {
      if (key.endsWith('()')) {
        results.push(key);
      }
    }
  }
  return results;
}
