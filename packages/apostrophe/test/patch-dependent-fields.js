const assert = require('assert').strict;
const t = require('../test-lib/test.js');

// A PATCH converts only the fields it names. Fields it does not name must
// still be checked when their `if`, `requiredIf` or dynamic choices read a
// field the patch changes, so that a PATCH cannot save a document a PUT of
// the same values would refuse. Fields that depend on nothing the patch
// changes are left alone, as before.

describe('Patch dependent fields', function() {

  let apos;
  // `true` or `false` for each time the widget shortcut was consulted
  let shortcut;

  this.timeout(t.timeout);

  after(function() {
    return t.destroy(apos);
  });

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        'callout-widget': {
          extend: '@apostrophecms/widget-type',
          fields: {
            add: {
              text: {
                type: 'string'
              }
            }
          }
        },
        story: {
          extend: '@apostrophecms/piece-type',
          options: {
            alias: 'story'
          },
          fields: {
            add: {
              flag: {
                type: 'boolean'
              },
              note: {
                type: 'string',
                requiredIf: {
                  flag: true
                }
              },
              mode: {
                type: 'select',
                choices: [
                  {
                    label: 'A',
                    value: 'a'
                  },
                  {
                    label: 'B',
                    value: 'b'
                  }
                ]
              },
              detail: {
                type: 'string',
                required: true,
                if: {
                  mode: 'b'
                }
              },
              left: {
                type: 'boolean'
              },
              right: {
                type: 'boolean'
              },
              combo: {
                type: 'string',
                requiredIf: {
                  $or: [
                    {
                      $and: [
                        { left: true },
                        { right: true }
                      ]
                    }
                  ]
                }
              },
              stats: {
                type: 'object',
                fields: {
                  add: {
                    count: {
                      type: 'integer'
                    }
                  }
                }
              },
              bonus: {
                type: 'string',
                requiredIf: {
                  'stats.count': { $gte: 10 }
                }
              },
              outer: {
                type: 'boolean'
              },
              toggle: {
                type: 'boolean',
                if: {
                  outer: true
                }
              },
              deep: {
                type: 'string',
                required: true,
                if: {
                  toggle: true
                }
              },
              showRows: {
                type: 'boolean'
              },
              rows: {
                type: 'array',
                fields: {
                  add: {
                    label: {
                      type: 'string',
                      required: true,
                      following: [ '<showRows' ],
                      if: {
                        '<showRows': true
                      }
                    }
                  }
                }
              },
              category: {
                type: 'select',
                choices: [
                  {
                    label: 'Fruit',
                    value: 'fruit'
                  },
                  {
                    label: 'Vegetable',
                    value: 'vegetable'
                  }
                ]
              },
              pick: {
                type: 'select',
                following: [ 'category' ],
                choices: 'getPicks'
              },
              legacy: {
                type: 'string',
                required: true
              },
              main: {
                type: 'area',
                options: {
                  widgets: {
                    '@apostrophecms/rich-text': {},
                    callout: {}
                  }
                }
              },
              mainNote: {
                type: 'string',
                requiredIf: {
                  'main.items.type': 'callout'
                }
              },
              side: {
                type: 'area',
                options: {
                  widgets: {
                    '@apostrophecms/rich-text': {}
                  }
                }
              }
            }
          },
          methods(self) {
            return {
              async getPicks(req, { docId }, { category }) {
                return (category === 'vegetable')
                  ? [ {
                    label: 'Carrot',
                    value: 'carrot'
                  } ]
                  : [ {
                    label: 'Apple',
                    value: 'apple'
                  } ];
              }
            };
          }
        },
        'strict-page': {
          extend: '@apostrophecms/page-type',
          fields: {
            add: {
              required: {
                type: 'string',
                required: true
              }
            }
          }
        },
        '@apostrophecms/page': {
          options: {
            types: [
              {
                name: 'default-page',
                label: 'Default'
              },
              {
                name: 'strict-page',
                label: 'Strict'
              }
            ]
          }
        },
        'default-page': {
          fields: {
            add: {
              flag: {
                type: 'boolean'
              },
              note: {
                type: 'string',
                requiredIf: {
                  flag: true
                }
              }
            }
          }
        }
      }
    });

    const superPatchWidgetIfSuitable = apos.schema.patchWidgetIfSuitable;
    apos.schema.patchWidgetIfSuitable = async (...args) => {
      const result = await superPatchWidgetIfSuitable(...args);
      // The name of the area's top level field when it is taken
      shortcut.push(Boolean(result));
      return result;
    };
  });

  beforeEach(function() {
    shortcut = [];
  });

  function req() {
    return apos.task.getReq();
  }

  // `insert` does not convert, so a story may be stored in any state,
  // including one its schema would refuse
  async function story(properties = {}) {
    const piece = apos.story.newInstance();
    Object.assign(piece, {
      title: 'Story',
      legacy: 'Present',
      ...properties
    });
    return apos.story.insert(req(), piece);
  }

  async function stored(_id) {
    return apos.story.findOneForEditing(req(), { _id });
  }

  async function patch(_id, input) {
    return apos.story.convertPatchAndRefresh(req(), input, _id);
  }

  async function refusal(promise) {
    try {
      await promise;
    } catch (e) {
      return e;
    }
    assert.fail('The patch should have been refused');
  }

  function paths(errors) {
    assert(Array.isArray(errors), `expected field errors, got ${errors}`);
    return errors.map(error => error.path);
  }

  function richText(content) {
    return {
      _id: apos.util.generateId(),
      metaType: 'widget',
      type: '@apostrophecms/rich-text',
      content: `<p>${content}</p>`
    };
  }

  it('refuses a patch that makes an unpatched field required by requiredIf', async function() {
    const { _id } = await story({
      flag: false,
      note: ''
    });
    const errors = await refusal(patch(_id, { flag: true }));
    assert.deepEqual(paths(errors), [ 'note' ]);
    assert.equal(errors[0].name, 'required');
    assert.equal((await stored(_id)).flag, false);
  });

  it('accepts a patch that makes an unpatched field no longer required', async function() {
    const { _id } = await story({
      flag: true,
      note: 'Noted'
    });
    await patch(_id, { flag: false });
    assert.equal((await stored(_id)).flag, false);
  });

  it('refuses a patch that reveals an unpatched required field via if', async function() {
    const { _id } = await story({
      mode: 'a',
      detail: ''
    });
    const errors = await refusal(patch(_id, { mode: 'b' }));
    assert.deepEqual(paths(errors), [ 'detail' ]);
    assert.equal((await stored(_id)).mode, 'a');
  });

  it('follows conditions nested in $or and $and', async function() {
    const { _id } = await story({
      left: true,
      right: false,
      combo: ''
    });
    const errors = await refusal(patch(_id, { right: true }));
    assert.deepEqual(paths(errors), [ 'combo' ]);
  });

  it('follows conditions on a dot path into a patched field', async function() {
    const { _id } = await story({
      stats: {
        _id: apos.util.generateId(),
        metaType: 'objectItem',
        count: 1
      },
      bonus: ''
    });
    const errors = await refusal(patch(_id, { stats: { count: 12 } }));
    assert.deepEqual(paths(errors), [ 'bonus' ]);
  });

  it('follows a chain of if conditions through an unpatched field', async function() {
    // Valid as stored: toggle is hidden, so deep is hidden too
    const { _id } = await story({
      outer: false,
      toggle: true,
      deep: ''
    });
    const errors = await refusal(patch(_id, { outer: true }));
    assert.deepEqual(paths(errors), [ 'deep' ]);
  });

  it('does not require a field whose controlling field is itself hidden', async function() {
    // A PUT accepts this: toggle stays hidden while outer is false, so deep
    // stays hidden however toggle is set
    const { _id } = await story({
      outer: false,
      toggle: false,
      deep: ''
    });
    await patch(_id, { toggle: true });
  });

  it('accepts a patched field hidden because the field it depends on is hidden', async function() {
    // A PUT accepts this: toggle is hidden while outer is false, so deep is
    // hidden however toggle is set, and its required rule does not apply
    const { _id } = await story({
      outer: false,
      toggle: true,
      deep: 'Deep'
    });
    await patch(_id, { deep: '' });
  });

  it('checks an array whose subfields depend on a patched field via <', async function() {
    const { _id } = await story({
      showRows: false,
      rows: [
        {
          _id: apos.util.generateId(),
          metaType: 'arrayItem',
          label: ''
        }
      ]
    });
    const errors = await refusal(patch(_id, { showRows: true }));
    assert.deepEqual(paths(errors), [ 'rows' ]);
    assert.equal((await stored(_id)).showRows, false);
  });

  it('rechecks dynamic choices that follow a patched field', async function() {
    const { _id } = await story({
      category: 'fruit',
      pick: 'apple'
    });
    await patch(_id, { category: 'vegetable' });
    const saved = await stored(_id);
    assert.equal(saved.category, 'vegetable');
    // As a PUT of the same values would, the choice that no longer exists
    // is not kept
    assert.notEqual(saved.pick, 'apple');
  });

  it('validates dependent fields against the final result of all _patches', async function() {
    const { _id } = await story({
      flag: false,
      note: ''
    });
    await patch(_id, {
      _patches: [
        { flag: true },
        { note: 'Noted' }
      ]
    });
    const saved = await stored(_id);
    assert.equal(saved.flag, true);
    assert.equal(saved.note, 'Noted');
  });

  it('does not check fields that depend on nothing the patch changes', async function() {
    // Already invalid, as a document can be after a field becomes required
    const { _id } = await story({ legacy: '' });
    await patch(_id, { title: 'Renamed' });
    assert.equal((await stored(_id)).title, 'Renamed');
  });

  it('checks fields that depend on an area patched by the widget shortcut', async function() {
    const widget = richText('first');
    const { _id } = await story({
      main: {
        _id: apos.util.generateId(),
        metaType: 'area',
        items: [ widget ]
      },
      mainNote: ''
    });
    const errors = await refusal(patch(_id, {
      [`@${widget._id}`]: {
        _id: widget._id,
        metaType: 'widget',
        type: 'callout',
        text: 'Callout'
      }
    }));
    assert.deepEqual(paths(errors), [ 'mainNote' ]);
    assert.equal((await stored(_id)).main.items[0].type, '@apostrophecms/rich-text');
  });

  it('still takes the widget shortcut for an area nothing depends on', async function() {
    const widget = richText('first');
    const { _id } = await story({
      side: {
        _id: apos.util.generateId(),
        metaType: 'area',
        items: [ widget ]
      }
    });
    await patch(_id, {
      [`@${widget._id}`]: {
        ...widget,
        content: '<p>changed</p>'
      }
    });
    assert.deepEqual(shortcut, [ true ]);
    assert.equal((await stored(_id)).side.items[0].content, '<p>changed</p>');
  });

  it('refuses a page patch that makes an unpatched field required', async function() {
    const page = await apos.page.insert(req(), '_home', 'lastChild', {
      title: 'Page',
      type: 'default-page',
      flag: false,
      note: ''
    });
    const errors = await refusal(apos.page.patch(req().clone({
      body: { flag: true }
    }), page._id));
    assert.deepEqual(paths(errors), [ 'note' ]);
  });

  it('checks every field of the new type when a page patch changes its type', async function() {
    const page = await apos.page.insert(req(), '_home', 'lastChild', {
      title: 'Typed',
      type: 'default-page'
    });
    const errors = await refusal(apos.page.patch(req().clone({
      body: { type: 'strict-page' }
    }), page._id));
    assert(paths(errors).includes('required'));
    const saved = await apos.page.findOneForEditing(req(), { _id: page._id });
    assert.equal(saved.type, 'default-page');
  });
});
