// Runs the production `apos` (admin UI) build in a process of its own.
//
// The asset build task runs in a process that has loaded every module of the
// project, and with them every library they require. Building the admin UI
// takes most of the build's memory, so doing it here gives it a heap of its own
// instead of sharing one with all of that. On a small server that is the
// difference between fitting under Node's default heap limit, which is half
// of the memory, and running out of heap. The parent sits idle meanwhile, so
// the system can swap it out cheaply if it needs the room.
//
// The parent sends one message, the plain data `getAposBuildConfig` takes plus
// `forwardLogs`, and receives `log` messages, then `done` or `error`.
const { getAposBuildConfig } = require('./apos-build-config');

// Error properties vite and rollup use to locate a failure, worth passing on
const ERROR_PROPERTIES = [ 'code', 'id', 'plugin', 'pluginCode', 'hook', 'loc', 'frame' ];

// If the parent goes away, nobody is waiting for this build anymore
process.once('disconnect', () => process.exit(1));

process.once('message', async (params) => {
  try {
    const vite = await import('vite');
    const config = await getAposBuildConfig(params);
    if (params.forwardLogs) {
      config.customLogger = createForwardingLogger(vite);
    }
    await vite.build(config);
    send({ type: 'done' }, 0);
  } catch (e) {
    const error = {
      message: e.message,
      stack: e.stack
    };
    for (const name of ERROR_PROPERTIES) {
      if (e[name] !== undefined) {
        error[name] = e[name];
      }
    }
    send({
      type: 'error',
      error
    }, 1);
  }
});

// A vite logger that hands every line to the parent's logger
function createForwardingLogger(vite) {
  const logger = vite.createLogger();
  const forward = (level, warns) => (msg, options = {}) => {
    if (warns) {
      logger.hasWarned = true;
    }
    send({
      type: 'log',
      level,
      msg: String(msg),
      options: {
        timestamp: options.timestamp,
        clear: options.clear
      }
    });
  };
  logger.info = forward('info', false);
  logger.warn = forward('warn', true);
  logger.warnOnce = forward('warnOnce', true);
  logger.error = forward('error', true);
  logger.clearScreen = () => {};
  return logger;
}

// Send a message to the parent; with an exit code, exit once it is sent
function send(message, exitCode) {
  process.send(message, () => {
    if (exitCode !== undefined) {
      process.exit(exitCode);
    }
  });
}
