// Regression tests for GHSA-3h26-j5j5-wgww: the `render-widget` route must
// render the widget from related documents that no longer include the fields
// the user may not view (`viewPermission`), like `render-areas` does.

const t = require('../test-lib/test.js');
const assert = require('assert/strict');

describe('render-widget: viewPermission fields of related documents (GHSA-3h26-j5j5-wgww)', function() {
  let apos;
  let note;
  let areaFieldId;
  const jars = {};

  this.timeout(t.timeout);

  const notesField = {
    type: 'relationship',
    label: 'Notes',
    withType: 'note-piece'
  };

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/page': {
          options: {
            park: [],
            types: [
              {
                name: '@apostrophecms/home-page',
                label: 'Home'
              },
              {
                name: 'test-page',
                label: 'Test Page'
              }
            ]
          }
        },
        'test-page': {
          extend: '@apostrophecms/page-type',
          fields: {
            add: {
              body: {
                type: 'area',
                options: {
                  widgets: {
                    'render-note': {},
                    'render-older-note': {}
                  }
                }
              }
            }
          }
        },
        'note-piece': {
          extend: '@apostrophecms/piece-type',
          fields: {
            add: {
              noteSecret: {
                type: 'string',
                label: 'Note Secret',
                viewPermission: {
                  action: 'publish',
                  type: 'note-piece'
                }
              }
            }
          }
        },
        // Its template outputs the related notes' `noteSecret`
        'render-note-widget': {
          extend: '@apostrophecms/widget-type',
          fields: {
            add: {
              _notes: notesField
            }
          }
        },
        // Its template outputs the `noteSecret` of the notes related to the
        // older version of the widget
        'render-older-note-widget': {
          extend: '@apostrophecms/widget-type',
          options: {
            versionsRender: true
          },
          fields: {
            add: {
              _notes: notesField
            }
          }
        }
      }
    });

    for (const role of [ 'admin', 'contributor' ]) {
      await t.createUser(apos, role);
      jars[role] = await t.loginAs(apos, role);
    }
    jars.anonymous = apos.http.jar();
    for (const jar of Object.values(jars)) {
      // The CSRF cookie
      await apos.http.get('/', { jar });
    }

    const req = apos.task.getReq({ mode: 'draft' });
    note = await apos.modules['note-piece'].insert(req, {
      ...apos.modules['note-piece'].newInstance(),
      title: 'Related Note',
      noteSecret: 'NOTE-SECRET-VALUE'
    });
    await apos.modules['note-piece'].publish(req, note);
    areaFieldId = apos.modules['test-page'].schema
      .find(field => field.name === 'body')._id;
  });

  after(async function() {
    return t.destroy(apos);
  });

  function renderWidget(role, type, widget) {
    return apos.http.post('/api/v1/@apostrophecms/area/render-widget', {
      jar: jars[role],
      qs: {
        aposEdit: '1',
        aposMode: 'published'
      },
      body: {
        _docId: 'nonexistent',
        areaFieldId,
        type,
        widget: {
          _id: apos.util.generateId(),
          metaType: 'widget',
          type,
          ...widget
        }
      }
    });
  }

  // Logged out visitors may also be refused the route outright, which
  // discloses nothing either. Resolves to null in that case.
  async function renderOrRefused(role, type, widget) {
    try {
      return await renderWidget(role, type, widget);
    } catch (e) {
      if ((role === 'anonymous') && (e.status === 403)) {
        return null;
      }
      throw e;
    }
  }

  function relation() {
    return {
      _id: `${note.aposDocId}:en:published`,
      title: note.title
    };
  }

  for (const role of [ 'anonymous', 'contributor' ]) {
    it(`does not render a related document's protected field for ${role}`, async function() {
      const html = await renderOrRefused(role, 'render-note', {
        _notes: [ relation() ]
      });
      if (html === null) {
        return;
      }
      assert.match(html, /class="note-secret"/);
      assert.ok(!html.includes('NOTE-SECRET-VALUE'));
    });

    it(`does not render it from the older version of the widget for ${role}`, async function() {
      const html = await renderOrRefused(role, 'render-older-note', {
        _notes: [],
        _olderVersion: {
          _id: apos.util.generateId(),
          metaType: 'widget',
          type: 'render-older-note',
          _notes: [ relation() ]
        }
      });
      if (html === null) {
        return;
      }
      assert.match(html, /class="older-note-secret"/);
      assert.ok(!html.includes('NOTE-SECRET-VALUE'));
    });
  }

  it('renders the protected field for a user who may view it', async function() {
    const html = await renderWidget('admin', 'render-note', {
      _notes: [ relation() ]
    });
    assert.ok(html.includes('NOTE-SECRET-VALUE'));
    const older = await renderWidget('admin', 'render-older-note', {
      _notes: [],
      _olderVersion: {
        _id: apos.util.generateId(),
        metaType: 'widget',
        type: 'render-older-note',
        _notes: [ relation() ]
      }
    });
    assert.ok(older.includes('NOTE-SECRET-VALUE'));
  });
});
