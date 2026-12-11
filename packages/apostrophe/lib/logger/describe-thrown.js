// Turns whatever was thrown into something a log line can carry: `msg`, plus
// `stack` and `errors` when there are any.
//
// Not everything thrown is an Error. Schema conversion throws an array of field
// errors, and some older code throws strings. Logging `e.message` and `e.stack`
// of those logs nothing at all, which hides exactly the failures that most need
// explaining, such as a migration refused by validation.

const util = require('util');

module.exports = function describeThrown(thrown) {
  if (Array.isArray(thrown)) {
    const errors = flatten(thrown);
    const description = {
      msg: `Validation failed: ${summarize(errors)}`,
      errors
    };
    // A field error's stack still shows what was converting the document
    const first = thrown.find(item => typeof item?.stack === 'string');
    if (first) {
      description.stack = first.stack;
    }
    return description;
  }
  if (typeof thrown === 'string') {
    return { msg: thrown };
  }
  if (typeof thrown?.message === 'string') {
    const nested = thrown.data?.errors;
    return {
      msg: Array.isArray(nested)
        ? `${thrown.message}: ${summarize(flatten(nested))}`
        : thrown.message,
      stack: thrown.stack
    };
  }
  return {
    msg: util.inspect(thrown, {
      depth: 4,
      breakLength: Infinity
    })
  };
};

// One entry per field that actually failed, with the full path to it
function flatten(list, prefix) {
  const entries = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') {
      entries.push({
        path: prefix,
        message: String(item)
      });
      continue;
    }
    const path = [ prefix, item.path ].filter(Boolean).join('.') || undefined;
    if (Array.isArray(item.data?.errors) && item.data.errors.length) {
      entries.push(...flatten(item.data.errors, path));
      continue;
    }
    const entry = {};
    if (path !== undefined) {
      entry.path = path;
    }
    if (item.name !== undefined) {
      entry.name = item.name;
    }
    // apos.error() uses the name as the message when there is none
    if (typeof item.message === 'string' && item.message !== item.name) {
      entry.message = item.message;
    }
    entries.push(entry);
  }
  return entries;
}

function summarize(entries) {
  return entries.map(({
    path, name, message
  }) => {
    const what = [ name, message && (name ? `(${message})` : message) ]
      .filter(Boolean).join(' ');
    return path ? `${path}: ${what}` : what;
  }).join('; ');
}
