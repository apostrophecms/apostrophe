const assert = require('assert').strict;
const t = require('../test-lib/test.js');

// `fetchRelationships: false` lets trusted code patch in relationships to
// documents that do not exist yet, leaving it to address them later. A patch
// must honor it for pieces and pages alike.

describe('Patch with fetchRelationships: false', function() {

  let apos;

  this.timeout(t.timeout);

  after(function() {
    return t.destroy(apos);
  });

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        story: {
          extend: '@apostrophecms/piece-type',
          options: {
            alias: 'story'
          },
          fields: {
            add: {
              _related: {
                type: 'relationship',
                withType: 'story'
              }
            }
          }
        },
        'default-page': {
          fields: {
            add: {
              _related: {
                type: 'relationship',
                withType: 'story'
              }
            }
          }
        }
      }
    });
  });

  function req(body) {
    return apos.task.getReq({ body });
  }

  async function storedIds(_id) {
    const doc = await apos.doc.db.findOne({ _id });
    return doc.relatedIds;
  }

  it('keeps a relationship to a missing piece when patching a piece', async function() {
    const story = await apos.story.insert(req(), {
      ...apos.story.newInstance(),
      title: 'Story'
    });
    await apos.story.convertPatchAndRefresh(req(), {
      _related: [ { _id: 'missing' } ]
    }, story._id, { fetchRelationships: false });
    assert.deepEqual(await storedIds(story._id), [ 'missing' ]);
  });

  it('keeps a relationship to a missing piece when patching a page', async function() {
    const page = await apos.page.insert(req(), '_home', 'lastChild', {
      title: 'Page',
      type: 'default-page'
    });
    await apos.page.patch(req({
      _related: [ { _id: 'missing' } ]
    }), page._id, { fetchRelationships: false });
    assert.deepEqual(await storedIds(page._id), [ 'missing' ]);
  });
});
