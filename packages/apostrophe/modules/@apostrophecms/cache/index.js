// A general purpose cache implementation for improved performance in all areas
// where results can be retained and reused temporarily. Any number of distinct
// cache objects can be created, identified by distinct names. The standard
// implementation is powered by a MongoDB collection, however it is
// straightforward to extend this module with a different implementation for
// some or all caches by overriding its `get` method.
//
// **Read the documentation for the `get` method before proceeding.**
// The `get` method gives you a cache to store your data in.
// Then you call the methods **of that object** to actually
// store data.

module.exports = {
  options: { alias: 'cache' },
  async init(self) {
    await self.enableCollection();
  },
  methods(self) {
    return {

      // Get the cached value associated with the specified key from the
      // specified namespace. Returns undefined if not found. Be sure to use
      // `await`.

      async get(namespace, key) {
        const item = await self.cacheCollection.findOne({
          namespace,
          key
        });
        if (!item) {
          return undefined;
        }
        // MongoDB's expireAfterSeconds mechanism isn't instantaneous, so we
        // should still enforce this at get() time
        if (item.expires && item.expires < new Date()) {
          return undefined;
        }
        return item.value;
      },

      // Cache a value under with the given key in the given namespace.
      // `value` may be any JSON-friendly value, including an object.
      // `lifetime` is in seconds. If zero or unspecified, there is no
      // time limit, however you must always assume the cache could be
      // cleared at some point. It is not for primary storage.
      //
      // Be sure to use `await`.
      //
      // The data you store should be JSON-friendly.
      // You DO NOT have to stringify it yourself.

      set: async function (namespace, key, value, lifetime) {
        if (arguments.length === 2) {
          lifetime = 0;
        }
        const action = {};
        const set = {
          namespace,
          key,
          value
        };
        action.$set = set;
        const unset = {};
        if (lifetime) {
          set.expires = new Date(new Date().getTime() + lifetime * 1000);
        } else {
          unset.expires = 1;
          action.$unset = unset;
        }
        await self.cacheCollection.updateOne({
          namespace,
          key
        }, action, { upsert: true });
      },

      // Atomically add 1 to the number cached under the given key in the
      // given namespace and return the result. If there is no such number,
      // or it has expired, it starts over at 1, expiring after `lifetime`
      // seconds if `lifetime` is given. Incrementing an existing number does
      // not change when it expires. Simultaneous calls each count, and each
      // returns its own count, so this is suitable for counting attempts
      // against a limit.
      //
      // Be sure to use `await`.

      async incr(namespace, key, lifetime = 0) {
        if (!self.cacheCollection) {
          // An alternative cache implementation that predates this method.
          // A lock makes its get and set atomic, and the lifetime starts
          // over with each increment
          return self.apos.lock.withLock(
            `@apostrophecms/cache:incr:${namespace}:${key}`,
            async () => {
              const value = ((await self.get(namespace, key)) || 0) + 1;
              await self.set(namespace, key, value, lifetime);
              return value;
            }
          );
        }
        while (true) {
          const unexpired = {
            namespace,
            key,
            $or: [
              { expires: { $exists: false } },
              { expires: { $gt: new Date() } }
            ]
          };
          const item = await self.cacheCollection.findOne(unexpired);
          if (item) {
            // Increment only the value just read, a single statement on
            // every database, so that the result is this call's own count.
            // A simultaneous call that got there first makes it match
            // nothing, and this call tries again
            const { matchedCount } = await self.cacheCollection.updateOne({
              ...unexpired,
              value: item.value
            }, {
              $inc: {
                value: 1
              }
            });
            if (matchedCount) {
              return item.value + 1;
            }
            continue;
          }
          // Make way for a new number in place of an expired one
          await self.cacheCollection.deleteOne({
            namespace,
            key,
            expires: { $lte: new Date() }
          });
          try {
            await self.cacheCollection.insertOne({
              namespace,
              key,
              value: 1,
              ...(lifetime && {
                expires: new Date(Date.now() + lifetime * 1000)
              })
            });
            return 1;
          } catch (e) {
            if (!self.apos.doc.isUniqueError(e)) {
              throw e;
            }
            // A simultaneous call started the number first. Go around
            // again, which finds and increments it
            continue;
          }
        }
      },

      // Clear the cache of all keys and values in the given namespace.
      // Be sure to use `await`.

      async clear(namespace) {
        return self.cacheCollection.removeMany({ namespace });
      },

      // Delete a single key and value from the cache. Resolves to the
      // number of entries removed: `1` if the key was present, `0` if not.

      async delete(namespace, key) {
        const { deletedCount } = await self.cacheCollection.deleteOne({
          namespace,
          key
        });
        return deletedCount;
      },

      // Establish the collection that will store all of the caches and
      // set up its indexes.

      async enableCollection() {
        self.cacheCollection = await self.apos.db.collection('aposCache');
        await self.cacheCollection.createIndex({
          namespace: 1,
          key: 1
        }, { unique: true });
        await self.cacheCollection.createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
      }

    };
  },

  tasks(self) {
    return {
      'clear-cache': {
        usage: 'usage: node app @apostrophecms/cache:clear-cache namespace1 namespace2...\n\nClears all values stored in a given namespace or namespaces. If you are using apos.cache in your own code you will\nknow the namespace name. Standard caches include "@apostrophecms/oembed". Normally it is not necessary to clear them.',
        task: async (argv) => {
          const namespaces = argv._.slice(1);
          if (!namespaces.length) {
            throw new Error('A namespace or namespaces must be given.');
          }
          for (const namespace of namespaces) {
            await self.clear(namespace);
          }
        }
      }
    };
  }
};
