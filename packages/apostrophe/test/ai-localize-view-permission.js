const t = require('../test-lib/test.js');
const assert = require('assert/strict');

// The tools of an AI localization pass read the document as the editor who
// started it may view it: fields hidden from that editor by `viewPermission`
// never reach the model, while saves keep their stored values
describe('AI localization and viewPermission', function() {
  this.timeout(t.timeout);

  const SECRET = 'AI-LOCALIZE-HIDDEN-SENTINEL';
  const HIDDEN_WIDGET = 'AI-LOCALIZE-HIDDEN-WIDGET-SENTINEL';
  let apos;
  let source;
  let target;
  let hiddenWidgetId;

  after(function() {
    return t.destroy(apos);
  });

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        '@apostrophecms/i18n': {
          options: {
            locales: {
              en: {},
              fr: { prefix: '/fr' }
            }
          }
        },
        'secret-page': {
          extend: '@apostrophecms/page-type',
          fields: {
            add: {
              visible: {
                type: 'string',
                label: 'Visible'
              },
              secret: {
                type: 'string',
                label: 'Secret',
                viewPermission: {
                  action: 'edit',
                  type: '@apostrophecms/user'
                }
              },
              privateNotes: {
                type: 'area',
                label: 'Private notes',
                options: {
                  widgets: {
                    '@apostrophecms/rich-text': {}
                  }
                },
                viewPermission: {
                  action: 'edit',
                  type: '@apostrophecms/user'
                }
              },
              main: {
                type: 'area',
                options: {
                  widgets: {
                    '@apostrophecms/rich-text': {}
                  }
                }
              }
            }
          }
        }
      }
    });
    const req = apos.task.getReq({ mode: 'draft' });
    source = await apos.page.insert(req, '_home', 'lastChild', {
      title: 'Secret page',
      type: 'secret-page',
      visible: 'Visible text',
      secret: SECRET,
      privateNotes: {
        metaType: 'area',
        items: [ {
          metaType: 'widget',
          type: '@apostrophecms/rich-text',
          content: `<p>${HIDDEN_WIDGET}</p>`
        } ]
      },
      main: {
        metaType: 'area',
        items: [ {
          metaType: 'widget',
          type: '@apostrophecms/rich-text',
          content: '<p>Public text</p>'
        } ]
      }
    });
    hiddenWidgetId = source.privateNotes.items[0]._id;
    target = await apos.page.localize(req, source, 'fr');
  });

  function passReq(role) {
    return apos.task.getReq({
      role,
      mode: 'draft',
      aposAiLocalize: {
        sourceId: source._id,
        targetId: target._id,
        sourceLocale: 'en',
        targetLocale: 'fr',
        writes: 0
      }
    });
  }

  it('leaves hidden fields out of localize_read_text', async function() {
    for (const copy of [ 'source', 'target' ]) {
      const page = await apos.aiLocalize.readText(passReq('editor'), { copy });
      const json = JSON.stringify(page);
      assert(json.includes('Visible text'));
      assert(json.includes('Public text'));
      assert(!json.includes(SECRET), `${copy} text includes the hidden field`);
      assert(!json.includes(HIDDEN_WIDGET), `${copy} text includes the hidden area`);
    }
  });

  it('leaves hidden fields out of localize_read', async function() {
    for (const copy of [ 'source', 'target' ]) {
      const result = await apos.aiLocalize.readPaths(passReq('editor'), {
        copy,
        paths: [ 'secret', 'privateNotes', `@${hiddenWidgetId}`, 'visible' ]
      });
      const json = JSON.stringify(result);
      assert(!json.includes(SECRET), `${copy} read includes the hidden field`);
      assert(!json.includes(HIDDEN_WIDGET), `${copy} read includes the hidden area`);
      assert.deepEqual(result.values.at(-1), {
        path: 'visible',
        found: true,
        value: 'Visible text'
      });
    }
  });

  it('leaves hidden areas out of localize_read_outline', async function() {
    const outline = await apos.aiLocalize.readOutline(passReq('editor'), {
      copy: 'source'
    });
    const json = JSON.stringify(outline);
    assert(!json.includes(HIDDEN_WIDGET));
    assert(!outline.areas.some((area) => area.path === 'privateNotes'));
  });

  it('does not copy a widget of a hidden area into the target', async function() {
    await assert.rejects(
      apos.aiLocalize.addWidget(passReq('editor'), {
        area: 'main',
        copyOf: hiddenWidgetId
      }),
      (e) => e.name === 'aiToolError'
    );
    const saved = await apos.doc.db.findOne({ _id: target._id });
    assert(!JSON.stringify(saved.main).includes(HIDDEN_WIDGET));
  });

  it('keeps the stored values of hidden fields when the editor\'s pass writes', async function() {
    await apos.aiLocalize.update(passReq('editor'), {
      values: { visible: 'Texte visible' }
    });
    const saved = await apos.doc.db.findOne({ _id: target._id });
    assert.equal(saved.visible, 'Texte visible');
    assert.equal(saved.secret, SECRET);
    assert(JSON.stringify(saved.privateNotes).includes(HIDDEN_WIDGET));
  });

  it('reads hidden fields for a user who may view them', async function() {
    const result = await apos.aiLocalize.readPaths(passReq('admin'), {
      copy: 'source',
      paths: [ 'secret' ]
    });
    assert.deepEqual(result.values, [ {
      path: 'secret',
      found: true,
      value: SECRET
    } ]);
    const page = await apos.aiLocalize.readText(passReq('admin'), { copy: 'source' });
    assert(JSON.stringify(page).includes(HIDDEN_WIDGET));
  });
});
