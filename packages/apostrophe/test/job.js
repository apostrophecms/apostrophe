const { strict: assert } = require('node:assert');
const { mock } = require('node:test');
const t = require('../test-lib/test.js');

const testDbProtocol = process.env.APOS_TEST_DB_PROTOCOL || 'mongodb';

describe('Job module', function() {
  const logged = [];
  let apos;
  let admin;
  let jar;
  let editorJar;
  let jobModule;

  this.timeout(t.timeout);
  this.slow(2000);

  before(async function() {
    apos = await t.create({
      root: module,
      modules: {
        article: {
          extend: '@apostrophecms/piece-type'
        }
      }
    });

    jobModule = apos.modules['@apostrophecms/job'];

    admin = await t.createAdmin(apos);
    jar = await t.getUserJar(apos);
    await t.createUser(apos, 'editor');
    editorJar = await t.loginAs(apos, 'editor');
  });

  after(function() {
    return t.destroy(apos);
  });

  afterEach(async function () {
    await apos.doc.db.deleteMany({ type: 'article' });
    await apos.modules['@apostrophecms/job'].db.deleteMany({});
    await apos.lock.db.deleteMany({});
  });

  it('has a related database collection', function () {
    assert(jobModule.db);
  });

  it('jobOne: should create a new job + end a job and mark it as successful + should access a job via REST API GET request', async function () {
    const jobOne = await jobModule.start({});

    {
      const found = await jobModule.db.findOne({ _id: jobOne._id });

      const actual = found;
      const expected = {
        ...found,
        _id: jobOne._id,
        status: 'running',
        ended: false
      };

      assert.deepEqual(actual, expected, 'should create a new job');
    }

    {
      const result = await jobModule.end(jobOne, 'success', { testing: 'testing' });

      const found = await jobModule.db.findOne({ _id: jobOne._id });

      const actual = {
        count: result.result.nModified,
        job: found
      };
      const expected = {
        count: 1,
        job: {
          ...found,
          status: 'completed',
          ended: true
        }
      };

      assert.deepEqual(actual, expected, 'end a job and mark it as successful');
    }

    {
      const job = await apos.http.get(`/api/v1/@apostrophecms/job/${jobOne._id}`, {
        jar
      });

      const actual = job._id;
      const expected = jobOne._id;

      assert.equal(actual, expected, 'should access a job via REST API GET request');
    }
  });

  it('should add a notification when the job finished with some failures', async function () {
    const articleIds = await insertArticles(500);

    const req = apos.task.getReq({
      body: {
        messages: {
          completed: 'Tested {{ count }} {{ type }}.',
          completedWithFailures: 'Tested {{ count }} {{ type }} ({{ bad }} of {{ total }} failed).',
          failed: 'Testing {{ type }} failed.',
          progress: 'Testing {{ type }}...'
        }
      }
    });
    const { jobId } = await jobModule.runBatch(
      req,
      articleIds,
      async function(_req, id) {
        const article = await apos.doc.db.findOne({ _id: id });
        if (article.title.endsWith('5')) {
          throw new Error('It ends with a 5');
        }

        await apos.doc.db.updateOne(
          {
            _id: id
          },
          {
            $set: {
              checked: true
            }
          }
        );
      }
    );

    await pollJob(
      { route: `${jobModule.action}/${jobId}` },
      { jar }
    );
    const notifications = await waitForNotifications({
      'context._id': jobId,
      message: /^Tested/
    });
    const job = await jobModule.db.findOne({ _id: jobId });

    const actual = {
      job,
      notifications: notifications.map(notification => ({
        interpolate: notification.interpolate,
        message: notification.message,
        type: notification.type
      }))
    };
    const expected = {
      job: {
        _id: job._id,
        bad: 50,
        cancelRequested: false,
        ended: true,
        endedAt: job.endedAt,
        good: 450,
        processed: 500,
        results: job.results,
        startedAt: job.startedAt,
        status: 'completed',
        total: 500,
        when: job.when
      },
      notifications: [
        {
          interpolate: {
            bad: 50,
            count: null,
            good: 450,
            processed: 500,
            total: 500,
            type: 'document'
          },
          message: 'Tested {{ count }} {{ type }} ({{ bad }} of {{ total }} failed).',
          type: 'success'
        }
      ]
    };

    assert.deepEqual(actual, expected);
  });

  it('should add a notification when the job finished with failures only', async function () {
    const articleIds = await insertArticles(50);

    const req = apos.task.getReq({
      body: {
        messages: {
          completed: 'Tested {{ count }} {{ type }}.',
          completedWithFailures: 'Tested {{ count }} {{ type }} ({{ bad }} of {{ total }} failed).',
          failed: 'Testing {{ type }} failed.',
          progress: 'Testing {{ type }}...'
        }
      }
    });
    const { jobId } = await jobModule.runBatch(
      req,
      articleIds,
      function(_req, id) {
        throw new Error('It fails');
      }
    );

    await pollJob(
      { route: `${jobModule.action}/${jobId}` },
      { jar }
    );
    const notifications = await waitForNotifications({
      'context._id': jobId,
      message: /^Testing.*failed\.$/
    });
    const job = await jobModule.db.findOne({ _id: jobId });

    const actual = {
      job,
      notifications: notifications.map(notification => ({
        interpolate: notification.interpolate,
        message: notification.message,
        type: notification.type
      }))
    };
    const expected = {
      job: {
        _id: job._id,
        bad: 50,
        cancelRequested: false,
        ended: true,
        endedAt: job.endedAt,
        good: 0,
        processed: 50,
        results: job.results,
        startedAt: job.startedAt,
        status: 'completed',
        total: 50,
        when: job.when
      },
      notifications: [
        {
          interpolate: {
            bad: 50,
            count: null,
            good: 0,
            processed: 50,
            total: 50,
            type: 'document'
          },
          message: 'Testing {{ type }} failed.',
          type: 'success'
        }
      ]
    };

    assert.deepEqual(actual, expected);
  });

  describe('jobTwo: can run a batch job + ', async function() {
    const articleIds = await insertArticles(500);
    let jobTwo;

    {
      const req = apos.task.getReq();

      jobTwo = await jobModule.runBatch(
        req,
        articleIds,
        async function(_req, id) {
          await apos.doc.db.updateOne({
            _id: id
          }, {
            $set: {
              checked: true
            }
          });
        }
      );

      assert(!!jobTwo.jobId, 'can run a batch job');
    };

    {
      const { completed } = await pollJob({
        route: `${jobModule.action}/${jobTwo.jobId}`
      }, {
        jar
      });

      const index = Math.floor(Math.random() * (articleIds.length - 1));

      const article = await apos.http.get(`/api/v1/article/${articleIds[index]}`, {
        jar
      });

      const actual = {
        checked: article.checked,
        count: completed
      };
      const expected = {
        checked: true,
        count: articleIds.length
      };

      assert.deepEqual(actual, expected, 'can follow the second job as it works');
    };
  });

  it('jobThree: can run a generic job + can follow the third job as it works', async function() {
    const articleIds = await insertArticles(500);
    let jobThree;

    {
      const req = apos.task.getReq();

      jobThree = await jobModule.run(
        req,
        async function(_req, reporters) {
          let count = 1;
          await reporters.setTotal(articleIds.length);

          for (const id of articleIds) {
            await delay(3);
            logged.push(id);
            if (count % 2) {
              reporters.success();
            } else {
              reporters.failure();
            }
            count++;
          }
        }
      );

      assert(!!jobThree.jobId, 'can run a generic job');
    };

    {
      const route = `${jobModule.action}/${jobThree.jobId}`;

      // The total is read from the finished record: reading it right
      // after run() returns races the background setTotal write
      const {
        completed,
        good,
        bad,
        total
      } = await pollJob({
        route
      }, {
        jar
      });

      const actual = {
        total,
        completed,
        good,
        bad
      };
      const expected = {
        total: articleIds.length, // Tests setTotal()
        completed: articleIds.length,
        good: articleIds.length / 2, // Tests success()
        bad: articleIds.length / 2 // Tests failure()
      };

      assert.deepEqual(actual, expected, 'can follow the third job as it works');
    };
  });

  describe('ownership, cancellation, error payload and TTL', function() {
    it('start: stamps startedAt and cancelRequested, records opt-in userId and expireAt', async function() {
      const job = await jobModule.start({
        userId: admin._id,
        expireAfter: 3600
      });
      const found = await jobModule.db.findOne({ _id: job._id });

      const actual = {
        cancelRequested: found.cancelRequested,
        startedAt: found.startedAt,
        userId: found.userId,
        expireAt: found.expireAt
      };
      const expected = {
        cancelRequested: false,
        startedAt: found.when,
        userId: admin._id,
        expireAt: new Date(found.when.getTime() + 3600 * 1000)
      };

      assert.deepEqual(actual, expected);
    });

    it('start: jobs carry no userId or expireAt unless requested', async function() {
      const job = await jobModule.start({});
      const found = await jobModule.db.findOne({ _id: job._id });

      const actual = {
        userId: found.userId,
        expireAt: found.expireAt
      };
      const expected = {
        userId: undefined,
        expireAt: undefined
      };

      assert.deepEqual(actual, expected);
    });

    it('has a sparse TTL index on expireAt', async function() {
      const indexes = await jobModule.db.indexes();
      const index = indexes.find(index => index.key.expireAt === 1);

      assert.equal(index && index.sparse, true);
      // Database-level expiry: only MongoDB honors (and reports) the
      // TTL option; other adapters accept and ignore it
      if (testDbProtocol === 'mongodb') {
        assert.equal(index.expireAfterSeconds, 0);
      }
    });

    it('getOne: a job with userId is visible to its owner only', async function() {
      const job = await jobModule.start({ userId: admin._id });
      const route = `${jobModule.action}/${job._id}`;

      const fetched = await apos.http.get(route, { jar });
      assert.equal(fetched._id, job._id);

      await assert.rejects(
        apos.http.get(route, { jar: editorJar }),
        { status: 404 }
      );
    });

    it('getOne: a job without userId is visible to admins only', async function() {
      const job = await jobModule.start({});
      const route = `${jobModule.action}/${job._id}`;

      const fetched = await apos.http.get(route, { jar });
      assert.equal(fetched._id, job._id);

      await assert.rejects(
        apos.http.get(route, { jar: editorJar }),
        { status: 404 }
      );
    });

    it('cancel route: a job without userId can be canceled by admins only', async function() {
      const job = await jobModule.start({});
      const route = `${jobModule.action}/${job._id}/cancel`;

      await assert.rejects(
        apos.http.post(route, {
          jar: editorJar,
          body: {}
        }),
        { status: 404 }
      );
      const untouched = await jobModule.db.findOne({ _id: job._id });
      assert.equal(untouched.cancelRequested, false);

      await apos.http.post(route, {
        jar,
        body: {}
      });
      const found = await jobModule.db.findOne({ _id: job._id });

      assert.equal(found.cancelRequested, true);
    });

    it('cancel route: the owner can request cancellation, others cannot', async function() {
      const job = await jobModule.start({ userId: admin._id });
      const route = `${jobModule.action}/${job._id}/cancel`;

      await assert.rejects(
        apos.http.post(route, {
          jar: editorJar,
          body: {}
        }),
        { status: 404 }
      );

      await apos.http.post(route, {
        jar,
        body: {}
      });
      const found = await jobModule.db.findOne({ _id: job._id });

      assert.equal(found.cancelRequested, true);
    });

    it('requestCancel: has no effect on an ended job', async function() {
      const job = await jobModule.start({});
      await jobModule.end(job, true);

      await jobModule.requestCancel(job._id);
      const found = await jobModule.db.findOne({ _id: job._id });

      const actual = {
        cancelRequested: found.cancelRequested,
        status: found.status
      };
      const expected = {
        cancelRequested: false,
        status: 'completed'
      };

      assert.deepEqual(actual, expected);
    });

    it('end: stamps endedAt and a canceled status when cancellation was requested', async function() {
      const job = await jobModule.start({});
      await jobModule.requestCancel(job._id);

      await jobModule.end(job, true, { partial: true });
      const found = await jobModule.db.findOne({ _id: job._id });

      const actual = {
        status: found.status,
        ended: found.ended,
        results: found.results,
        endedAt: found.endedAt instanceof Date
      };
      const expected = {
        status: 'canceled',
        ended: true,
        results: { partial: true },
        endedAt: true
      };

      assert.deepEqual(actual, expected);
    });

    it('run: a cooperatively canceled job ends canceled with partial results', async function() {
      const req = apos.task.getReq();

      const { jobId } = await jobModule.run(req, async function(_req, reporting) {
        reporting.setTotal(20);
        for (let i = 0; i < 20; i++) {
          if (await reporting.isCanceling()) {
            reporting.setResults({ stoppedAt: i });
            return;
          }
          reporting.success();
          await delay(25);
        }
        reporting.setResults({ stoppedAt: null });
      });
      await jobModule.requestCancel(jobId);
      const job = await waitForEnded(jobId);

      const actual = {
        status: job.status,
        stoppedEarly: job.results.stoppedAt !== null && job.results.stoppedAt < 20
      };
      const expected = {
        status: 'canceled',
        stoppedEarly: true
      };

      assert.deepEqual(actual, expected);
    });

    it('run: isCanceling reports true once the job record is gone', async function() {
      const req = apos.task.getReq();
      const observed = [];

      const { jobId } = await jobModule.run(req, async function(_req, reporting) {
        observed.push(await reporting.isCanceling());
        await jobModule.db.deleteMany({ _id: jobId });
        observed.push(await reporting.isCanceling());
      });

      // The record is deleted mid-run, so poll the observations instead
      const deadline = Date.now() + 10000;
      while (observed.length < 2) {
        if (Date.now() > deadline) {
          throw new Error('Timed out waiting for the run to observe both states');
        }
        await delay(25);
      }

      assert.deepEqual(observed, [ false, true ]);
    });

    it('run: records a failed status and the error payload when doTheWork throws', async function() {
      const req = apos.task.getReq();
      const originalError = apos.util.error;
      apos.util.error = () => {};

      try {
        const { jobId } = await jobModule.run(req, async function() {
          throw apos.error('invalid', 'boom', { reason: 'testing' });
        });
        const job = await waitForEnded(jobId);

        const actual = {
          status: job.status,
          error: job.error
        };
        const expected = {
          status: 'failed',
          error: {
            name: 'invalid',
            message: 'boom',
            data: { reason: 'testing' }
          }
        };

        assert.deepEqual(actual, expected);
      } finally {
        apos.util.error = originalError;
      }
    });

    it('run: results the database refuses end the job as failed, without them', async function() {
      const req = apos.task.getReq();
      const { updateOne } = jobModule.db;
      // As a document past the database's size limit is refused
      jobModule.db.updateOne = function(criteria, update, ...rest) {
        if (update.$set?.results !== undefined) {
          return Promise.reject(new Error('document too large'));
        }
        return updateOne.call(this, criteria, update, ...rest);
      };

      try {
        const { jobId } = await jobModule.run(req, async function(req, reporting) {
          reporting.setResults({ huge: true });
        });
        const job = await waitForEnded(jobId);

        const actual = {
          status: job.status,
          results: job.results ?? null,
          error: job.error
        };
        const expected = {
          status: 'failed',
          results: null,
          error: {
            name: 'error',
            message: 'The job\'s results could not be stored: document too large'
          }
        };

        assert.deepEqual(actual, expected);
      } finally {
        jobModule.db.updateOne = updateOne;
      }
    });

    it('run: notifications: false skips the legacy messages wiring', async function() {
      const req = apos.task.getReq({
        body: {
          messages: {
            progress: 'Opted out progress...',
            completed: 'Opted out done.'
          }
        }
      });

      const { jobId } = await jobModule.run(req, async function(_req, reporting) {
        reporting.setTotal(1);
        reporting.success();
      }, {
        notifications: false
      });
      await waitForEnded(jobId);

      const notifications = await apos.notification.db
        .find({ message: /^Opted out/ })
        .toArray();

      assert.equal(notifications.length, 0);
    });
  });

  describe('notification messages from the request body', function() {
    it('an object-valued progress message cannot choose the recipient or event', async function() {
      // CSRF cookie
      await apos.http.get('/', { jar: editorJar });
      const { jobId } = await apos.http.post('/api/v1/article/publish', {
        jar: editorJar,
        body: {
          _ids: [],
          type: 'article',
          messages: {
            progress: {
              userId: admin._id,
              bus: true,
              message: 'Injected progress',
              event: {
                name: 'revert-published-to-previous',
                data: {
                  action: '@apostrophecms/page',
                  _id: 'any'
                }
              }
            },
            completed: {
              userId: admin._id,
              message: 'Injected completed',
              event: {
                name: 'injected-event'
              }
            }
          }
        }
      });
      await waitForEnded(jobId);
      await delay(500);

      const toAdmin = await apos.notification.db
        .find({ userId: admin._id })
        .toArray();
      const withEvents = await apos.notification.db
        .find({ event: { $ne: null } })
        .toArray();

      assert.deepEqual({
        toAdmin,
        withEvents
      }, {
        toAdmin: [],
        withEvents: []
      });
    });

    it('non-string icon and resultsEventName are ignored', async function() {
      const req = apos.task.getReq({
        body: {
          messages: {
            progress: 'Icon check...',
            completed: 'Icon check done.',
            icon: { injected: true },
            resultsEventName: { name: 'injected-event' }
          }
        }
      });

      const { jobId } = await jobModule.run(req, async function(_req, reporting) {
        reporting.setTotal(1);
        reporting.success();
        reporting.setResults({ ok: true });
      });
      await waitForEnded(jobId);
      const notifications = await waitForNotifications({
        'context._id': jobId,
        message: 'Icon check done.'
      });

      assert.deepEqual(notifications.map(({ icon, event }) => ({
        icon,
        event
      })), [
        {
          icon: 'database-export-icon',
          event: null
        }
      ]);
    });

    it('string messages and resultsEventName still work', async function() {
      const req = apos.task.getReq({
        body: {
          messages: {
            progress: 'String check...',
            completed: 'String check done.',
            icon: 'check-icon',
            resultsEventName: 'string-check-results'
          }
        }
      });

      const { jobId } = await jobModule.run(req, async function(_req, reporting) {
        reporting.setTotal(1);
        reporting.success();
        reporting.setResults({ ok: true });
      });
      await waitForEnded(jobId);
      const notifications = await waitForNotifications({
        'context._id': jobId,
        message: 'String check done.'
      });

      assert.deepEqual(notifications.map(({ icon, event }) => ({
        icon,
        event
      })), [
        {
          icon: 'check-icon',
          event: {
            name: 'string-check-results',
            data: { ok: true }
          }
        }
      ]);
    });
  });

  describe('jobs started from a request record the initiating user', function() {
    it('runBatch: a batch started by one user is not readable by another', async function() {
      // CSRF cookie
      await apos.http.get('/', { jar: editorJar });
      const { jobId } = await apos.http.post('/api/v1/article/publish', {
        jar: editorJar,
        body: {
          _ids: [],
          type: 'article'
        }
      });
      await waitForEnded(jobId);
      const route = `${jobModule.action}/${jobId}`;

      const own = await apos.http.get(route, { jar: editorJar });
      assert.equal(own._id, jobId);
      await assert.rejects(
        apos.http.get(route, { jar }),
        { status: 404 }
      );
    });

    it('run: a job started by one user is not readable by another', async function() {
      const req = apos.task.getReq({ user: admin });
      const { jobId } = await jobModule.run(req, async function(_req, reporting) {
        reporting.setTotal(1);
        reporting.success();
        reporting.setResults({ url: '/uploads/exports/secret.tar.gz' });
      });
      await waitForEnded(jobId);
      const route = `${jobModule.action}/${jobId}`;

      const own = await apos.http.get(route, { jar });
      assert.equal(own.results.url, '/uploads/exports/secret.tar.gz');
      await assert.rejects(
        apos.http.get(route, { jar: editorJar }),
        { status: 404 }
      );
    });

    it('run: an explicit userId option still wins', async function() {
      const req = apos.task.getReq({ user: admin });
      const editor = await apos.user.find(apos.task.getReq(), {
        username: 'editor'
      }).toObject();
      const { jobId } = await jobModule.run(req, async function(_req, reporting) {
        reporting.setTotal(1);
        reporting.success();
      }, {
        userId: editor._id
      });
      const job = await waitForEnded(jobId);

      assert.equal(job.userId, editor._id);
    });

    it('run: a job started without a user id stays ownerless', async function() {
      const req = apos.task.getReq();
      const { jobId } = await jobModule.run(req, async function(_req, reporting) {
        reporting.setTotal(1);
        reporting.success();
      });
      const job = await waitForEnded(jobId);

      assert.equal(job.userId, undefined);
      const fetched = await apos.http.get(`${jobModule.action}/${jobId}`, {
        jar
      });
      assert.equal(fetched._id, jobId);
    });
  });

  describe('heartbeat and abandonment', function() {
    const longAgo = () => new Date(Date.now() - 3600 * 1000);

    afterEach(function() {
      mock.timers.reset();
    });

    it('start: a heartbeat job is stamped at start and beats every heartbeatInterval', async function() {
      mock.timers.enable({ apis: [ 'setInterval' ] });
      const job = await jobModule.start({ heartbeat: true });
      const started = await jobModule.db.findOne({ _id: job._id });
      await jobModule.db.updateOne({ _id: job._id }, {
        $set: { heartbeatAt: longAgo() }
      });

      mock.timers.tick(jobModule.options.heartbeatInterval - 1);
      await delay(100);
      const before = await jobModule.db.findOne({ _id: job._id });
      mock.timers.tick(1);
      const beaten = await waitForBeat(job._id);

      const actual = {
        stamped: started.heartbeatAt.getTime() === started.startedAt.getTime(),
        interval: jobModule.options.heartbeatInterval,
        beforeInterval: before.heartbeatAt.getTime() < Date.now() - 60000,
        afterInterval: beaten.heartbeatAt.getTime() > Date.now() - 60000
      };
      const expected = {
        stamped: true,
        interval: 10000,
        beforeInterval: true,
        afterInterval: true
      };

      assert.deepEqual(actual, expected);
      await jobModule.end(job, true);
    });

    it('end: the beat stops', async function() {
      mock.timers.enable({ apis: [ 'setInterval' ] });
      const job = await jobModule.start({ heartbeat: true });
      await jobModule.end(job, true);
      // Reopened by hand, so only a live timer could stamp it
      await jobModule.db.updateOne({ _id: job._id }, {
        $set: {
          ended: false,
          heartbeatAt: longAgo()
        }
      });

      mock.timers.tick(jobModule.options.heartbeatInterval * 3);
      await delay(100);
      const found = await jobModule.db.findOne({ _id: job._id });

      assert(found.heartbeatAt.getTime() < Date.now() - 60000);
    });

    it('the beat stops itself once the record is ended or gone without end', async function() {
      mock.timers.enable({ apis: [ 'setInterval' ] });
      const endedJob = await jobModule.start({ heartbeat: true });
      const goneJob = await jobModule.start({ heartbeat: true });
      // What another process or the record's expiry does; `end` is never
      // called here
      await jobModule.db.updateOne({ _id: endedJob._id }, {
        $set: { ended: true }
      });
      await jobModule.db.deleteMany({ _id: goneJob._id });

      mock.timers.tick(jobModule.options.heartbeatInterval);
      const deadline = Date.now() + 10000;
      while (jobModule.heartbeats.has(endedJob.heartbeat) ||
        jobModule.heartbeats.has(goneJob.heartbeat)) {
        if (Date.now() > deadline) {
          throw new Error('Timed out waiting for the beats to stop');
        }
        await delay(25);
      }
      await jobModule.db.updateOne({ _id: endedJob._id }, {
        $set: {
          ended: false,
          heartbeatAt: longAgo()
        }
      });
      mock.timers.tick(jobModule.options.heartbeatInterval * 3);
      await delay(100);
      const found = await jobModule.db.findOne({ _id: endedJob._id });

      assert(found.heartbeatAt.getTime() < Date.now() - 60000);
    });

    it('the beat stops itself once beats have failed for longer than abandonAfter', async function() {
      mock.timers.enable({
        apis: [ 'setInterval', 'Date' ],
        now: Date.now()
      });
      const job = await jobModule.start({ heartbeat: true });
      const realUpdateOne = jobModule.db.updateOne;
      const realError = apos.util.error;
      let failing = true;
      let settled = 0;
      jobModule.db.updateOne = function(filter, update, ...rest) {
        if (!update.$set?.heartbeatAt) {
          return realUpdateOne.call(this, filter, update, ...rest);
        }
        const written = failing
          ? Promise.reject(new Error('database unreachable'))
          : realUpdateOne.call(this, filter, update, ...rest);
        return written.finally(() => {
          settled++;
        });
      };
      apos.util.error = () => {};
      // A beat is over once its write settles, however slow the database.
      // `Date` is mocked: the wait is bounded by polls, not by a deadline
      const beatOnce = async () => {
        const before = settled;
        mock.timers.tick(jobModule.options.heartbeatInterval);
        for (let i = 0; i < 400; i++) {
          if (settled > before) {
            return;
          }
          await delay(5);
        }
      };

      try {
        // Five failures, one success, then six failures: never longer
        // than abandonAfter since the last success
        for (let i = 0; i < 5; i++) {
          await beatOnce();
        }
        failing = false;
        await beatOnce();
        failing = true;
        for (let i = 0; i < 6; i++) {
          await beatOnce();
        }
        const afterSix = jobModule.heartbeats.has(job.heartbeat);
        await beatOnce();
        const afterSeven = jobModule.heartbeats.has(job.heartbeat);

        assert.deepEqual({
          afterSix,
          afterSeven
        }, {
          afterSix: true,
          afterSeven: false
        });
      } finally {
        jobModule.db.updateOne = realUpdateOne;
        apos.util.error = realError;
        await jobModule.end(job, true);
      }
    });

    it('isAbandoned: a running heartbeat job is abandoned after abandonAfter without a beat', async function() {
      const job = await jobModule.start({ heartbeat: true });
      const at = async (ms) => {
        await jobModule.db.updateOne({ _id: job._id }, {
          $set: { heartbeatAt: new Date(Date.now() - ms) }
        });
        return jobModule.isAbandoned(await jobModule.db.findOne({ _id: job._id }));
      };

      const actual = {
        abandonAfter: jobModule.options.abandonAfter,
        fresh: await at(0),
        justInside: await at(55000),
        justPast: await at(65000)
      };
      await jobModule.end(job, true);
      actual.ended = jobModule.isAbandoned(await jobModule.db.findOne({ _id: job._id }));
      const expected = {
        abandonAfter: 60000,
        fresh: false,
        justInside: false,
        justPast: true,
        ended: false
      };

      assert.deepEqual(actual, expected);
    });

    it('getOne: an abandoned job reads as abandoned, a beating one as running', async function() {
      const beating = await jobModule.start({
        userId: admin._id,
        heartbeat: true
      });
      const gone = await jobModule.start({
        userId: admin._id,
        heartbeat: true
      });
      await jobModule.db.updateOne({ _id: gone._id }, {
        $set: { heartbeatAt: longAgo() }
      });

      const read = async (job) => (await apos.http.get(
        `/api/v1/@apostrophecms/job/${job._id}`,
        { jar }
      )).status;
      const actual = {
        beating: await read(beating),
        gone: await read(gone),
        stored: (await jobModule.db.findOne({ _id: gone._id })).status
      };
      const expected = {
        beating: 'running',
        gone: 'abandoned',
        stored: 'running'
      };

      assert.deepEqual(actual, expected);
      await jobModule.end(beating, true);
      await jobModule.end(gone, true);
    });

    it('run: isCanceling reports true once the job reads as abandoned', async function() {
      const req = apos.task.getReq();
      const observed = [];

      const { jobId } = await jobModule.run(req, async function(_req, reporting, info) {
        observed.push(await reporting.isCanceling());
        await jobModule.db.updateOne({ _id: info.jobId }, {
          $set: { heartbeatAt: longAgo() }
        });
        observed.push(await reporting.isCanceling());
      }, {
        notifications: false,
        heartbeat: true
      });
      await waitForEnded(jobId);

      assert.deepEqual(observed, [ false, true ]);
    });

    it('a standard job has no heartbeat and never reads as abandoned', async function() {
      const req = apos.task.getReq();
      const observed = [];

      const { jobId } = await jobModule.run(req, async function(_req, reporting, info) {
        // Long started: a heartbeat job this old without a beat would
        // be abandoned
        await jobModule.db.updateOne({ _id: info.jobId }, {
          $set: {
            when: longAgo(),
            startedAt: longAgo()
          }
        });
        const found = await jobModule.db.findOne({ _id: info.jobId });
        observed.push(found.heartbeatAt, jobModule.isAbandoned(found));
        observed.push(await reporting.isCanceling());
        observed.push((await apos.http.get(
          `/api/v1/@apostrophecms/job/${info.jobId}`,
          { jar }
        )).status);
      }, {
        notifications: false
      });
      const job = await waitForEnded(jobId);

      assert.deepEqual(observed, [ undefined, false, false, 'running' ]);
      assert.equal(job.status, 'completed');
    });
  });

  function padInteger (i, places) {
    let s = i + '';
    while (s.length < places) {
      s = '0' + s;
    }
    return s;
  }

  async function insertArticles(count = 500) {
    const req = apos.task.getReq();
    const promises = [];

    for (let i = 1; i <= count; i++) {
      promises.push(
        apos.modules.article.insert(
          req,
          {
            ...apos.modules.article.newInstance(),
            title: `article #${padInteger(i, 5)}`,
            slug: `article-${padInteger(i, 5)}`
          }
        )
      );
    }

    const inserted = await Promise.all(promises);
    const articleIds = inserted.map(doc => doc._id);

    assert.equal(inserted.length, count);

    return articleIds;
  };

  async function pollJob(job, { jar }) {
    const {
      processed,
      total,
      good,
      bad
    } = await apos.http.get(job.route, { jar });

    // No total yet means the run's setTotal write has not landed:
    // keep polling, or an early poll would read as already done
    if (total === undefined || processed < total) {
      await delay(100);

      return await pollJob(job, { jar });
    } else {
      return {
        completed: processed,
        good,
        bad,
        total
      };
    }
  }

  // The completion notification is written after the run's counters reach the
  // total, so a poll that only waits for the counters can read ahead of it.
  async function waitForNotifications(query, deadline = Date.now() + 10000) {
    const notifications = await apos.notification.db.find(query).toArray();

    if (!notifications.length) {
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for notifications ${JSON.stringify(query)}`);
      }
      await delay(50);

      return waitForNotifications(query, deadline);
    }

    return notifications;
  }

  async function waitForBeat(jobId, deadline = Date.now() + 10000) {
    const job = await jobModule.db.findOne({ _id: jobId });

    if (job.heartbeatAt.getTime() < Date.now() - 60000) {
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for job ${jobId} to beat`);
      }
      await delay(50);

      return waitForBeat(jobId, deadline);
    }

    return job;
  }

  async function waitForEnded(jobId, deadline = Date.now() + 10000) {
    const job = await jobModule.db.findOne({ _id: jobId });

    if (!job || !job.ended) {
      if (Date.now() > deadline) {
        throw new Error(`Timed out waiting for job ${jobId} to end`);
      }
      await delay(50);

      return waitForEnded(jobId, deadline);
    }

    return job;
  }

  function delay(ms) {
    return new Promise(function(resolve, reject) {
      setTimeout(() => resolve(true), ms);
    });
  }
});
