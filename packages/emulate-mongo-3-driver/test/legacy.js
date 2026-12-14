const assert = require('assert/strict');
const path = require('path');
const mongodb = require('mongodb');
const legacy = require('../legacy/index.js');

// The legacy layer wraps driver methods by name. A driver release that drops
// or renames one of them would only fail when that method is called.
describe('legacy', function() {
  const wrapped = Object.keys(legacy).filter(name => legacy[name] !== mongodb[name]);

  it('wraps driver classes', function() {
    assert.ok(wrapped.includes('MongoClient'));
    assert.ok(wrapped.includes('Collection'));
  });

  for (const name of wrapped) {
    it(`${name} wraps only methods the driver has`, function() {
      const missing = [
        ...Object.getOwnPropertyNames(legacy[name].prototype)
          .filter(method => method !== 'constructor')
          .filter(method => !(method in mongodb[name].prototype)),
        ...Object.getOwnPropertyNames(legacy[name])
          .filter(method => typeof legacy[name][method] === 'function')
          .filter(method => !(method in mongodb[name]))
      ];
      assert.deepEqual(missing, []);
    });
  }

  it('loads a second copy against the same driver', function() {
    const folder = path.join(__dirname, '..', 'legacy') + path.sep;
    const cached = Object.keys(require.cache).filter(file => file.startsWith(folder));
    const saved = cached.map(file => [ file, require.cache[file] ]);
    for (const file of cached) {
      delete require.cache[file];
    }
    try {
      const second = require('../legacy/index.js');
      assert.notEqual(second.Collection, legacy.Collection);
    } finally {
      for (const file of Object.keys(require.cache)) {
        if (file.startsWith(folder)) {
          delete require.cache[file];
        }
      }
      for (const [ file, mod ] of saved) {
        require.cache[file] = mod;
      }
    }
  });
});
