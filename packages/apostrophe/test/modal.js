const assert = require('node:assert/strict');
const t = require('../test-lib/test.js');

describe('Modal', function () {
  this.timeout(t.timeout);

  let apos;

  before(async function () {
    apos = await t.create({
      root: module,
      modules: {
        'trigger-test': {
          handlers(self) {
            return {
              'apostrophe:modulesRegistered': {
                addTriggers() {
                  self.apos.modal.addTrigger('everyone', {
                    componentName: 'AposEveryone'
                  });
                  self.apos.modal.addTrigger('publishers', {
                    componentName: 'AposPublishers',
                    corner: 'top-left',
                    permission: {
                      action: 'publish',
                      type: 'article'
                    }
                  });
                }
              }
            };
          }
        },
        article: {
          extend: '@apostrophecms/piece-type'
        }
      }
    });
  });

  after(async function () {
    await t.destroy(apos);
  });

  describe('window triggers', function () {
    it('sends none without a user, even in the apos scene of the login page', async function () {
      const req = apos.task.getAnonReq();
      req.scene = 'apos';
      const data = await apos.template.getBodyData(req);
      assert.deepEqual(data.modules['@apostrophecms/modal'].triggers, []);
    });

    it('sends those the user\'s permissions allow', async function () {
      const names = async (role) => {
        const data = await apos.template.getBodyData(apos.task.getReq({ role }));
        return data.modules['@apostrophecms/modal'].triggers.map(({ name }) => name);
      };
      assert.deepEqual(await names('guest'), [ 'everyone' ]);
      assert.deepEqual(await names('contributor'), [ 'everyone' ]);
      assert.deepEqual(await names('editor'), [ 'everyone', 'publishers' ]);
    });
  });
});
