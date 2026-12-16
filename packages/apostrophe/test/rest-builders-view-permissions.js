// Regression tests for GHSA-8wp5-gpc5-r7f4: query builders and sort keys
// supplied by the caller (REST API query parameters) must not operate on
// schema fields the caller may not view (`viewPermission`), otherwise
// filters, ranges, `count` and `sort` reveal the values of those fields.

const t = require('../test-lib/test.js');
const assert = require('assert/strict');

describe('REST query builders and sort honor viewPermission (GHSA-8wp5-gpc5-r7f4)', function() {
  let apos;
  const jars = {};

  this.timeout(t.timeout);

  const viewPermission = {
    action: 'publish',
    type: 'secret-piece'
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
                name: 'secret-page',
                label: 'Secret Page'
              }
            ]
          }
        },
        'secret-page': {
          extend: '@apostrophecms/page-type',
          fields: {
            add: {
              privateRank: {
                type: 'integer',
                label: 'Private Rank',
                viewPermission: {
                  action: 'publish',
                  type: '@apostrophecms/any-page-type'
                }
              }
            }
          }
        },
        topic: {
          extend: '@apostrophecms/piece-type'
        },
        'secret-piece': {
          extend: '@apostrophecms/piece-type',
          options: {
            publicApiProjection: {
              title: 1,
              slug: 1
            }
          },
          fields: {
            add: {
              publicNote: {
                type: 'string',
                label: 'Public note'
              },
              privateSalary: {
                type: 'integer',
                label: 'Private salary',
                viewPermission,
                editPermission: viewPermission
              },
              privateStatus: {
                type: 'select',
                label: 'Private status',
                choices: [
                  {
                    label: 'Active',
                    value: 'active'
                  },
                  {
                    label: 'On leave',
                    value: 'leave'
                  },
                  {
                    label: 'Terminated',
                    value: 'terminated'
                  }
                ],
                viewPermission
              },
              privateInfo: {
                type: 'object',
                label: 'Private info',
                viewPermission,
                fields: {
                  add: {
                    level: {
                      type: 'integer',
                      label: 'Level'
                    }
                  }
                }
              },
              _secretTopics: {
                type: 'relationship',
                label: 'Secret topics',
                withType: 'topic',
                viewPermission
              }
            }
          }
        }
      }
    });

    for (const role of [ 'admin', 'editor', 'contributor' ]) {
      await t.createUser(apos, role);
      jars[role] = await t.loginAs(apos, role);
    }

    const req = apos.task.getReq();
    const topic = await apos.modules.topic.insert(req, {
      ...apos.modules.topic.newInstance(),
      title: 'Layoffs'
    });
    await apos.modules.topic.publish(req, topic);
    const seeds = [
      {
        title: 'Alpha',
        privateSalary: 92500,
        privateStatus: 'active',
        privateInfo: { level: 2 }
      },
      {
        title: 'Beta',
        privateSalary: 75000,
        privateStatus: 'terminated',
        privateInfo: { level: 1 },
        _secretTopics: [ topic ]
      },
      {
        title: 'Gamma',
        privateSalary: 120000,
        privateStatus: 'leave',
        privateInfo: { level: 3 }
      }
    ];
    for (const seed of seeds) {
      const piece = await apos.modules['secret-piece'].insert(req, {
        ...apos.modules['secret-piece'].newInstance(),
        ...seed
      });
      await apos.modules['secret-piece'].publish(req, piece);
    }
    const ranks = {
      'Page A': 2,
      'Page B': 1,
      'Page C': 3
    };
    for (const [ title, privateRank ] of Object.entries(ranks)) {
      const page = await apos.page.insert(req, '_home', 'lastChild', {
        title,
        type: 'secret-page',
        privateRank
      });
      await apos.page.publish(req, page);
    }
  });

  after(async function() {
    return t.destroy(apos);
  });

  function get(role, qs, url = '/api/v1/secret-piece') {
    return apos.http.get(url, {
      ...(role && { jar: jars[role] }),
      qs
    });
  }

  async function count(role, qs) {
    return (await get(role, {
      ...qs,
      count: 1
    })).count;
  }

  async function titles(role, qs, url) {
    return (await get(role, qs, url)).results.map(doc => doc.title);
  }

  describe('contributor (may not view the protected fields)', function() {
    it('ignores an equality filter on a protected integer field', async function() {
      assert.equal(await count('contributor', { privateSalary: 92500 }), 3);
      assert.equal(await count('contributor', { privateSalary: 92501 }), 3);
    });

    it('ignores a range filter on a protected integer field', async function() {
      assert.equal(await count('contributor', { privateSalary: [ 90000, 95000 ] }), 3);
      assert.deepEqual(
        (await titles('contributor', { privateSalary: [ 90000, 95000 ] })).sort(),
        [ 'Alpha', 'Beta', 'Gamma' ]
      );
    });

    it('ignores a filter on a protected select field', async function() {
      assert.equal(await count('contributor', { privateStatus: 'terminated' }), 3);
    });

    it('ignores the relationship alias builders of a protected relationship', async function() {
      assert.equal(await count('contributor', { secretTopics: 'layoffs' }), 3);
      assert.equal(await count('contributor', { secretTopicsAnd: 'layoffs' }), 3);
    });

    it('ignores sort keys on protected fields', async function() {
      for (const key of [ 'privateSalary', 'privateStatus', 'privateInfo.level' ]) {
        const ascending = await titles('contributor', { sort: { [key]: 1 } });
        const descending = await titles('contributor', { sort: { [key]: -1 } });
        assert.deepEqual(ascending, descending, key);
      }
    });

    it('still honors sort keys on fields it may view', async function() {
      assert.deepEqual(
        await titles('contributor', { sort: { title: 1 } }),
        [ 'Alpha', 'Beta', 'Gamma' ]
      );
      assert.deepEqual(
        await titles('contributor', {
          sort: {
            privateSalary: 1,
            title: -1
          }
        }),
        [ 'Gamma', 'Beta', 'Alpha' ]
      );
    });

    it('ignores sort keys on protected fields of a page type', async function() {
      const url = '/api/v1/@apostrophecms/page';
      const ascending = await titles('contributor', {
        type: 'secret-page',
        sort: { privateRank: 1 }
      }, url);
      const descending = await titles('contributor', {
        type: 'secret-page',
        sort: { privateRank: -1 }
      }, url);
      assert.equal(ascending.length, 3);
      assert.deepEqual(ascending, descending);
    });
  });

  for (const role of [ 'editor', 'admin' ]) {
    describe(`${role} (may view the protected fields)`, function() {
      it('honors filters on protected fields', async function() {
        assert.equal(await count(role, { privateSalary: 92500 }), 1);
        assert.equal(await count(role, { privateSalary: [ 90000, 95000 ] }), 1);
        assert.equal(await count(role, { privateStatus: 'terminated' }), 1);
        assert.equal(await count(role, { secretTopics: 'layoffs' }), 1);
      });

      it('honors sort keys on protected fields', async function() {
        assert.deepEqual(
          await titles(role, { sort: { privateSalary: 1 } }),
          [ 'Beta', 'Alpha', 'Gamma' ]
        );
        assert.deepEqual(
          await titles(role, { sort: { 'privateInfo.level': -1 } }),
          [ 'Gamma', 'Alpha', 'Beta' ]
        );
        assert.deepEqual(
          await titles(role, {
            type: 'secret-page',
            sort: { privateRank: 1 }
          }, '/api/v1/@apostrophecms/page'),
          [ 'Page B', 'Page A', 'Page C' ]
        );
      });
    });
  }
});
