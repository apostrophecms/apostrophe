// The read tools' handlers: find content, read it compactly, learn its types.
// Every read is in draft mode, as the user, through the AI-facing schema, and
// names the locale it read.

const PREVIEW_CHARS = 80;
// Characters of the page tree's result budget kept for the result's fields
// other than `pages` (`locale`, `reducedDepth`, `truncated`, `next`)
const TREE_HEADROOM = 200;

module.exports = (self) => {
  return {
    async searchContent(req, {
      query, type, locale, state, sort, limit, offset
    }) {
      if (!query && !type) {
        throw self.apos.error('aiToolError', 'Give a "query", a "type", or both.');
      }
      const readReq = req.clone({
        mode: 'draft',
        ...(locale && { locale })
      });
      const types = type ? [ type ] : self.getDocTypeNames();
      // Published on save or without drafts: every document of them is live
      const alwaysLive = types.filter(name => self.getPublishing(name) !== 'drafts');
      const filtered = state && (alwaysLive.length < types.length);
      let cursor = self.apos.doc.find(readReq, {
        type: type || { $in: types },
        ...(filtered && getStateCriteria())
      });
      if (query) {
        cursor = cursor.search(query);
      }
      if (sort || !query) {
        cursor = cursor.sort({ [sort || 'updatedAt']: -1 });
      }
      const total = await cursor.toCount();
      const page = await cursor
        .project({
          _id: 1,
          type: 1
        })
        .skip(offset)
        .limit(limit + 1)
        .toArray();
      const found = page.slice(0, limit);
      // Each type's own query adds its URLs
      const byType = Map.groupBy(found, doc => doc.type);
      const docs = [];
      for (const [ name, matches ] of byType) {
        docs.push(...await self.apos.doc.getManager(name)
          .find(readReq, { _id: { $in: matches.map(doc => doc._id) } })
          .areas(false)
          .relationships(false)
          .toArray());
      }
      return {
        locale: readReq.locale,
        total,
        results: self.apos.util.orderById(found.map(doc => doc._id), docs)
          .map(doc => ({
            _id: doc._id,
            type: doc.type,
            title: doc.title,
            ...(doc.slug && { slug: doc.slug }),
            ...(doc._url && {
              url: doc._url,
              // The href rich text links to it by, as the editor's link
              // dialog writes it. Given here, where the model looks a link
              // target up, it was always used in live runs. A candidate for
              // the tool's description alone, if data shows that is enough
              richTextPermalink: `#apostrophe-permalink-${doc.aposDocId}?updateTitle=0`
            }),
            updatedAt: doc.updatedAt,
            ...self.getPublication(doc)
          })),
        ...((page.length > limit) && { next: offset + limit }),
        ...((state && !filtered && type) && {
          note: `Every "${type}" document is live ` +
            `(${(self.getPublishing(type) === 'autopublish') ? 'published on save' : 'no drafts'}), ` +
            'so "state" does not apply.'
        })
      };

      // A type that publishes on save or has no drafts is live, never
      // modified or unpublished
      function getStateCriteria() {
        const withDrafts = alwaysLive.length
          ? { type: { $nin: alwaysLive } }
          : {};
        if (state === 'live') {
          return {
            $or: [
              { lastPublishedAt: { $ne: null } },
              ...(alwaysLive.length ? [ { type: { $in: alwaysLive } } ] : [])
            ]
          };
        }
        if (state === 'modified') {
          return {
            $and: [
              withDrafts,
              { lastPublishedAt: { $ne: null } },
              { modified: true }
            ]
          };
        }
        return {
          $and: [
            withDrafts,
            { lastPublishedAt: null }
          ]
        };
      }
    },

    async getDocument(req, {
      _id, view, paths, before
    }) {
      const {
        doc, manager, draftReq
      } = await self.findReadable(req, _id);
      const header = await self.getReadHeader(draftReq, doc);
      if (view === 'versions') {
        return {
          ...header,
          ...await getVersions()
        };
      }
      checkPaths(view, paths);
      // A write of the door to a document saved since is refused
      await self.rememberSeen(draftReq, doc, { read: true });
      return {
        ...header,
        ...readView(
          draftReq,
          self.getAiSchemaOf(draftReq, manager),
          self.projectDocument(draftReq, doc),
          {
            view,
            paths
          }
        )
      };

      async function getVersions() {
        const versions = self.apos.docVersions;
        if (!self.apos.ai.can(draftReq, 'edit', doc)) {
          throw self.apos.error('aiToolError', 'The user may not see the version history of this document.');
        }
        if (!versions.isVersioned(doc)) {
          return {
            versions: [],
            note: 'Documents of this type keep no version history.'
          };
        }
        const date = before ? new Date(before) : null;
        if (date && isNaN(date)) {
          throw self.apos.error('aiToolError', '"before" must be the "next" of an earlier versions read.');
        }
        const page = await versions.getTimelinePage(
          draftReq,
          versions.getTimelineCriteria(doc),
          {
            before: date,
            consolidate: true,
            forbidden: versions.getForbiddenFieldNames(draftReq, manager)
          }
        );
        return {
          versions: page.results.map(version => ({
            versionId: version._id,
            at: version.updatedAt || version.createdAt,
            by: version.author,
            ai: version.ai,
            ...((version.mode === 'published') && { published: true }),
            changes: version.changeCount,
            ...(version.restoredFrom && { restoredFrom: version.restoredFrom._id })
          })),
          ...(page.next && { next: page.next })
        };
      }
    },

    /**
     * Reads what an open editor holds, as `get_document` reads a document:
     * its `outline` or its `properties` at `paths`, unsaved changes
     * included. Paths are relative to the root; a widget root's own fields
     * are also read as `@<root id>.<field>`, an array root's items as
     * `@<item id>`. The caller checks that
     * AI may read the root's document.
     *
     * @param {object} req
     * @param {object} root See `getContentRoot`.
     * @param {object} [options]
     * @param {string} [options.view] `outline` (the default) or
     *   `properties`.
     * @param {string[]} [options.paths]
     * @returns {object} The root's header (`locale`, a document's `_id`,
     *   `type` and `title`, a widget's `_id` and `type`, an array's
     *   `field`), then the read as `get_document` gives it.
     */
    readContent(req, root, { view = 'outline', paths } = {}) {
      checkPaths(view, paths);
      const opened = self.getContentRoot(req, root);
      const projected = {
        ...((opened.kind !== 'array') && {
          _id: opened.value._id,
          type: opened.value.type
        }),
        ...self.projectFields(opened.req, opened.schema, opened.value)
      };
      const rootId = (opened.kind === 'widget') && opened.value._id;
      return {
        ...opened.header,
        ...readView(opened.req, opened.schema, projected, {
          view,
          paths,
          rootId
        })
      };
    },

    /**
     * The outline of a projected document (see `projectDocument`): the
     * size of every field that is not an area, with its value when it is a
     * short string, number or boolean, and every area with its widgets,
     * each widget with a short text preview, its size and the areas below
     * it. The widgets of `widgetIds` list their own fields as the document
     * does. An area's `path` addresses it as `update_document` and
     * `add_widgets` do: its field name, or `@<_id>.<field>` below the
     * nearest item with an `_id`.
     *
     * @param {object} req
     * @param {object[]} schema The AI-facing schema of its fields.
     * @param {object} projected
     * @param {string[]} [widgetIds]
     * @returns {{ chars: number, fields: object[], areas: object[] }}
     */
    getOutline(req, schema, projected, widgetIds = []) {
      const areas = [];
      collectAreas(schema, projected, '', areas);
      return {
        chars: getSize(projected),
        fields: getFields(schema, projected),
        areas
      };

      // Every field of `value` that is not an area, with its size and its
      // value when short, unless a widget's preview already shows it
      function getFields(schema, value, previewed) {
        return schema
          .filter(field => (field.type !== 'area') && (field.name in value))
          .map(field => {
            const given = value[field.name];
            const short = [ 'string', 'number', 'boolean' ].includes(typeof given) &&
              (String(given).length <= PREVIEW_CHARS);
            return {
              name: field.name,
              chars: getSize(given),
              ...((short && (field.name !== previewed)) && { value: given })
            };
          });
      }

      function collectAreas(schema, value, base, areas) {
        for (const field of schema) {
          const path = base ? `${base}.${field.name}` : field.name;
          const given = value?.[field.name];
          if (field.type === 'area') {
            areas.push({
              path,
              widgets: (given?.items || []).map(outlineWidget)
            });
          } else if ((field.type === 'array') && Array.isArray(given)) {
            for (const item of given) {
              collectAreas(field.schema, item, `@${item._id}`, areas);
            }
          } else if ((field.type === 'object') && given) {
            collectAreas(field.schema, given, path, areas);
          }
        }
      }

      function outlineWidget(widget) {
        const manager = self.apos.area.getWidgetManager(widget.type);
        const schema = self.getAiSchemaOf(req, manager);
        const areas = [];
        collectAreas(schema, widget, `@${widget._id}`, areas);
        const preview = getPreview(schema, widget);
        const fields = widgetIds.includes(widget._id)
          ? getFields(schema, widget, preview?.field)
          : [];
        return {
          _id: widget._id,
          type: widget.type,
          ...(preview && { preview: preview.text }),
          chars: getSize(widget),
          ...(fields.length && { fields }),
          ...(areas.length && { areas })
        };
      }

      // The widget's first text, else the titles of its first relationship,
      // with the field it comes from
      function getPreview(schema, widget) {
        const textField = schema.find(field => [ 'string', 'richText' ].includes(field.type) &&
          (typeof widget[field.name] === 'string') && widget[field.name].trim());
        const relatedField = schema.find(field => (field.type === 'relationship') &&
          widget[field.name]?.some?.(item => item.title));
        const field = textField || relatedField;
        const preview = textField
          ? self.apos.util.htmlToPlaintext(widget[textField.name])
          : widget[relatedField?.name]?.map(item => item.title).filter(Boolean).join(', ');
        if (!preview) {
          return null;
        }
        const flat = preview.replace(/\s+/g, ' ').trim();
        return {
          text: (flat.length > PREVIEW_CHARS) ? `${flat.slice(0, PREVIEW_CHARS)}…` : flat,
          field: field.name
        };
      }
    },

    async listTypes(req) {
      const piecePages = await getPiecePages();
      const pages = [];
      const pieces = [];
      for (const name of self.getDocTypeNames()) {
        const manager = self.apos.doc.getManager(name);
        const isPage = self.apos.instanceOf(manager, '@apostrophecms/page-type');
        if (!isPage && !self.apos.instanceOf(manager, '@apostrophecms/piece-type')) {
          continue;
        }
        const type = {
          name,
          label: self.translate(req, manager.options.label || name),
          publishing: self.getPublishing(name)
        };
        if (isPage) {
          pages.push(type);
        } else {
          pieces.push({
            ...type,
            pages: piecePages.get(name) || []
          });
        }
      }
      return {
        pages,
        pieces,
        widgets: self.getWidgetTypeNames().map(name => ({
          name,
          label: self.translate(
            req,
            self.apos.area.getWidgetManager(name).options.label || name
          )
        }))
      };

      // The slugs of the pages that give each piece type its URLs
      async function getPiecePages() {
        const pieceTypes = new Map();
        for (const [ name, manager ] of Object.entries(self.apos.doc.managers)) {
          if (self.apos.instanceOf(manager, '@apostrophecms/piece-page-type') &&
            manager.pieces) {
            pieceTypes.set(name, manager.pieces.name);
          }
        }
        const slugs = new Map();
        if (!pieceTypes.size) {
          return slugs;
        }
        const found = await self.apos.page
          .find(req.clone({ mode: 'draft' }), { type: { $in: [ ...pieceTypes.keys() ] } })
          .areas(false)
          .relationships(false)
          .project({
            type: 1,
            slug: 1
          })
          .toArray();
        for (const page of found) {
          const type = pieceTypes.get(page.type);
          slugs.set(type, [ ...(slugs.get(type) || []), page.slug ]);
        }
        return slugs;
      }
    },

    async getSchema(req, { types, fields }) {
      if (fields && (types.length > 1)) {
        throw self.apos.error('aiToolError', 'Read "fields" of one type at a time.');
      }
      const legend = new Set();
      const markup = new Map();
      const fieldTypes = new Set();
      const lines = [];
      for (const type of types) {
        for (const { kind, manager } of self.getTypeKinds(type)) {
          lines.push(`# ${type} (${kind})`, ...await self.renderSchema(req, manager, {
            legend,
            markup,
            fieldTypes,
            fields
          }));
        }
      }
      return {
        legend: self.getSchemaLegend(legend, markup, fieldTypes),
        schema: lines.join('\n')
      };
    },

    async getGuidance(req, { types }) {
      const door = self.getDoor(req)?.door;
      return {
        guidance: types.flatMap(name => {
          const { type, kind: named } = self.splitTypeName(name);
          const kinds = self.getTypeKinds(type);
          // A name a doc type and a widget type share: each kind's own, or
          // the one kind named
          return (kinds.length > 1)
            ? kinds.filter(({ kind }) => !named || (kind === named)).map(({ kind }) => ({
              type,
              kind,
              aiHow: self.getTypeGuidance(type, door, kind)
            }))
            : [ {
              type,
              aiHow: self.getTypeGuidance(type, door)
            } ];
        })
      };
    },

    async getPageTree(req, {
      root, depth, locale, offset = 0
    }) {
      // Only a truncated depth 1 tree is read on
      if (offset && (depth !== 1)) {
        throw self.apos.error('aiToolError', '"offset" reads on from a truncated tree, ' +
          'which is always depth 1: give "depth" 1 with it.');
      }
      // A root named by id is read in its own locale
      const named = root && !root.startsWith('/') && await self.findReadable(req, root);
      const readReq = named
        ? named.draftReq
        : req.clone({
          mode: 'draft',
          ...(locale && { locale })
        });
      const start = named
        ? { _id: named.doc._id }
        : (root ? { slug: root } : { level: 0 });
      const top = await self.apos.page.find(readReq, start)
        .areas(false)
        .relationships(false)
        .children({
          depth: depth + 1,
          // Pages kept out of navigation are still pages
          orphan: null,
          areas: false,
          relationships: false
        })
        .toObject();
      if (!top) {
        throw self.apos.error('aiToolError', root
          ? `No page "${root}" the user can read in the locale ${readReq.locale}.`
          : `No home page the user can read in the locale ${readReq.locale}.`);
      }
      const allowed = self.getDocTypeNames();
      // A type AI may not read takes its branch with it
      if (!allowed.includes(top.type)) {
        return {
          locale: readReq.locale,
          pages: []
        };
      }
      const room = self.apos.ai.getTool('get_page_tree').maxResultChars - TREE_HEADROOM;
      // The requested depth, then one level less at a time, until every child
      // of the start page fits with its descendants. At depth 1 the children
      // that fit are listed, and `next` says where to read on
      for (let tryDepth = depth; tryDepth >= 1; tryDepth--) {
        const { pages, next } = list(tryDepth);
        if ((next === null) || (tryDepth === 1)) {
          return {
            locale: readReq.locale,
            pages,
            ...((tryDepth < depth) && { reducedDepth: tryDepth }),
            ...((next !== null) && {
              truncated: true,
              next
            })
          };
        }
      }

      // The start page, then its children from `offset` with their
      // descendants down to `levels` below it, while they fit. `next` is the
      // index of the first child left out, or null
      function list(levels) {
        const first = row(top, null);
        const pages = [ first ];
        let size = getSize(first) + 1;
        const children = top._children || [];
        for (let i = offset; i < children.length; i++) {
          const rows = [];
          collect(children[i], top._id, levels, rows);
          const rowsSize = rows.reduce((total, row) => total + getSize(row) + 1, 0);
          if (size + rowsSize > room) {
            return {
              pages,
              next: i
            };
          }
          pages.push(...rows);
          size += rowsSize;
        }
        return {
          pages,
          next: null
        };
      }

      // `page` and its descendants, down to `levels` levels counting itself
      function collect(page, parentId, levels, rows) {
        if (!allowed.includes(page.type)) {
          return;
        }
        rows.push(row(page, parentId));
        if (levels > 1) {
          for (const child of page._children || []) {
            collect(child, page._id, levels - 1, rows);
          }
        }
      }

      function row(page, parentId) {
        return {
          _id: page._id,
          title: page.title,
          slug: page.slug,
          type: page.type,
          level: page.level,
          parentId,
          children: (page._children || []).length
        };
      }
    },

    async findReferences(req, {
      _id, limit, offset
    }) {
      const { doc, draftReq } = await self.findReadable(req, _id);
      const ids = doc.relatedReverseIds || [];
      const referrers = () => self.apos.doc.find(draftReq, {
        aposDocId: { $in: ids },
        type: { $in: self.getDocTypeNames() }
      })
        .areas(false)
        .relationships(false);
      const total = ids.length ? await referrers().toCount() : 0;
      const found = total
        ? await referrers().sort({ _id: 1 }).skip(offset).limit(limit).toArray()
        : [];
      return {
        ...await self.getReadHeader(draftReq, doc),
        total,
        references: found.map(referrer => ({
          _id: referrer._id,
          type: referrer.type,
          title: referrer.title,
          paths: getPaths(referrer)
        })),
        ...((offset + found.length < total) && { next: offset + found.length })
      };

      // Where `referrer` holds the document, as `update_document` keys
      function getPaths(referrer) {
        const paths = [];
        const manager = self.apos.doc.getManager(referrer.type);
        walk(self.getAiSchemaOf(draftReq, manager), referrer, '');
        return paths;

        function walk(schema, value, base) {
          for (const field of schema) {
            const path = base ? `${base}.${field.name}` : field.name;
            const given = value?.[field.name];
            if (field.type === 'relationship') {
              if ((value?.[field.idsStorage] || []).includes(doc.aposDocId)) {
                paths.push(path);
              }
            } else if (field.type === 'area') {
              for (const widget of given?.items || []) {
                const widgetManager = self.apos.area.getWidgetManager(widget?.type);
                if (widgetManager) {
                  walk(self.getAiSchemaOf(draftReq, widgetManager), widget, `@${widget._id}`);
                }
              }
            } else if ((field.type === 'array') && Array.isArray(given)) {
              for (const item of given) {
                walk(field.schema, item, `@${item._id}`);
              }
            } else if ((field.type === 'object') && given) {
              walk(field.schema, given, path);
            }
          }
        }
      }
    },

    // The draft `findDraft` finds, when AI may read it; a tool error the
    // model can act on otherwise
    async findReadable(req, _id) {
      try {
        const found = await self.findDraft(req, _id);
        if (self.apos.ai.can(found.draftReq, 'view', found.doc)) {
          return found;
        }
      } catch (e) {
        if (e.name !== 'notfound') {
          throw e;
        }
      }
      throw self.apos.error(
        'aiToolError',
        `No document "${_id}" the user can read. Ids come from search_content, ` +
          'get_page_tree or an earlier read.'
      );
    },

    // Whether a draft is live: `lastPublishedAt` (`null` when never
    // published) and `modified` (changes not yet published) for a type with
    // drafts, `lastPublishedAt` alone for a type published on save, nothing
    // for a type without drafts, which is always live
    getPublication(doc) {
      const publishing = self.getPublishing(doc.type);
      if (publishing === 'noDrafts') {
        return {};
      }
      return {
        lastPublishedAt: doc.lastPublishedAt || null,
        ...((publishing === 'drafts') && { modified: Boolean(doc.modified) })
      };
    },

    // What every document read starts with: `_id`, `type`, `title`, the
    // `locale` read, `locales`, every locale the document exists in, and
    // whether the draft is live (`getPublication`)
    async getReadHeader(req, doc) {
      const locale = self.getLocaleOf(doc);
      const locales = locale && (Object.keys(self.apos.i18n.locales).length > 1)
        ? await self.apos.doc.find(req, {
          aposDocId: doc.aposDocId,
          aposMode: 'draft'
        })
          .locale(null)
          .areas(false)
          .relationships(false)
          .project({ aposLocale: 1 })
          .toArray()
        : [];
      return {
        _id: doc._id,
        type: doc.type,
        title: doc.title,
        locale,
        ...(locales.length && {
          locales: locales.map(self.getLocaleOf).sort()
        }),
        ...self.getPublication(doc)
      };
    },

    // The options of a doc or widget type
    getTypeOptions(type) {
      return (self.apos.doc.getManager(type) || self.apos.area.getWidgetManager(type))
        ?.options || {};
    },

    // A type as the instructions name it: `article`, or `article (widget)`
    // for one kind of a name a doc type and a widget type share
    splitTypeName(name) {
      const [ , type, kind ] = name.match(/^(\S+) \((page|piece|widget)\)$/) || [];
      return type
        ? {
          type,
          kind
        }
        : {
          type: name,
          kind: null
        };
    },

    // The kinds a type name stands for, `page`, `piece` or `widget`, each
    // with its module: a doc type and a widget type can share a name
    // (`article`, `@apostrophecms/image`). The doc type first.
    getTypeKinds(type) {
      const doc = self.apos.doc.getManager(type);
      const widget = self.apos.area.getWidgetManager(type);
      return [
        doc && {
          kind: self.apos.instanceOf(doc, '@apostrophecms/page-type') ? 'page' : 'piece',
          manager: doc
        },
        widget && {
          kind: 'widget',
          manager: widget
        }
      ].filter(Boolean);
    },

    // `text` as the model reads it: an i18n key or plain text, translated
    // into the language the admin UI shows `req`, never through `req.t`
    translate(req, text) {
      return self.apos.i18n.i18next.t(text, {
        lng: self.apos.i18n.getAdminLocale(req)
      });
    }
  };

  // Refuses a properties read that names nothing
  function checkPaths(view, paths) {
    if ((view === 'properties') && !paths) {
      throw self.apos.error('aiToolError', 'Name the "paths" to read; the outline lists the fields and areas.');
    }
  }

  // The `outline` or `properties` read of a projected root, its fields
  // those of `schema`. With `rootId`, paths through the root by
  // `@<rootId>` name its own fields
  function readView(req, schema, projected, {
    view, paths, rootId = null
  }) {
    if (view === 'properties') {
      return {
        properties: paths.map(path => {
          const value = get(relative(path));
          if (value !== undefined) {
            return {
              path,
              value
            };
          }
          const fields = getFieldsAt(relative(path));
          return {
            path,
            missing: true,
            ...(fields && { fields })
          };
        })
      };
    }
    // A widget named by path lists its own fields too
    const widgetIds = (paths || [])
      .filter(path => /^@[^.]+$/.test(path))
      .map(path => path.slice(1));
    const outline = self.getOutline(req, schema, projected, widgetIds);
    if (!paths) {
      return outline;
    }
    return {
      parts: paths.map(path => findPart(outline.areas, relative(path)) || {
        path,
        missing: true
      })
    };

    function relative(path) {
      if (!rootId || !path.startsWith(`@${rootId}`)) {
        return path;
      }
      const rest = path.slice(rootId.length + 1);
      if (!rest) {
        return '';
      }
      return rest.startsWith('.') ? rest.slice(1) : path;
    }

    function get(path) {
      if (!path) {
        return projected;
      }
      return self.apos.util.get(projected, path, {
        ignoreDynamicProperties: true
      });
    }

    // The names of the fields where a missing path was looked for: the
    // root's, a widget's, an item's or an object's, never an area's or an
    // array's
    function getFieldsAt(path) {
      const dot = path.lastIndexOf('.');
      const parent = (dot === -1) ? projected : get(path.slice(0, dot));
      if (!parent || (typeof parent !== 'object') || Array.isArray(parent)) {
        return null;
      }
      const names = Object.keys(parent).filter(name => ![ '_id', 'type' ].includes(name));
      const area = (names.length === 1) && (names[0] === 'items') &&
        Array.isArray(parent.items);
      return area ? null : names;
    }

    // The area at `path`, or the widget `@<_id>` with the areas below it
    function findPart(areas, path) {
      for (const area of areas) {
        if (area.path === path) {
          return area;
        }
        for (const widget of area.widgets) {
          if (`@${widget._id}` === path) {
            return {
              path,
              widget
            };
          }
          const found = findPart(widget.areas || [], path);
          if (found) {
            return found;
          }
        }
      }
      return null;
    }
  }
};

// The size of a value as the model reads it, in characters
function getSize(value) {
  return JSON.stringify(value)?.length || 0;
}
