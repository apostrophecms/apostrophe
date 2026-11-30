const fs = require('node:fs');
const { stringify } = require('csv-stringify');
const { parse } = require('csv-parse');

// Spreadsheets evaluate a cell starting with one of these characters as a
// formula. Such text is exported with a leading apostrophe, which spreadsheets
// display as literal text. Text that already starts with apostrophes before one
// of these characters gets one more, so that removing exactly one on import
// always restores the original text.
const formula = /^'*[=+\-@\t\r\uFF1D\uFF0B\uFF0D\uFF20]/;

module.exports = {
  label: 'CSV',
  extension: '.csv',
  allowedExtension: '.csv',
  allowedTypes: [ 'text/csv' ],
  async input(filepath) {
    const reader = fs.createReadStream(filepath);
    const parser = reader
      .pipe(
        parse({
          columns: true,
          bom: true,
          cast(value, context) {
            if (context.header) {
              return value;
            }

            if (value.startsWith('\'') && formula.test(value.slice(1))) {
              return value.slice(1);
            }

            try {
              return JSON.parse(value);
            } catch {
              return value;
            }
          }
        })
      );

    const docs = [];

    parser.on('readable', function() {
      let doc;
      while ((doc = parser.read()) !== null) {
        docs.push(doc);
      }
    });

    return new Promise((resolve, reject) => {
      reader.on('error', reject);
      parser.on('error', reject);
      parser.on('end', () => {
        resolve({ docs });
      });
    });
  },
  async output(filepath, { docs }) {
    const writer = fs.createWriteStream(filepath);
    const stringifier = stringify({
      header: true,
      columns: getColumnsNames(docs),
      cast: {
        string(value, context) {
          return !context.header && formula.test(value) ? `'${value}` : value;
        },
        date(value) {
          return value.toISOString();
        },
        boolean(value) {
          return value ? 'true' : 'false';
        }
      }
    });

    stringifier.pipe(writer);

    // plunge each doc into the stream
    docs.forEach(record => {
      stringifier.write(record);
    });

    stringifier.end();

    return new Promise((resolve, reject) => {
      stringifier.on('error', reject);
      writer.on('error', reject);
      writer.on('finish', () => {
        resolve();
      });
    });
  }
};

function getColumnsNames(docs) {
  const columns = new Set();
  docs.forEach(doc => {
    Object.keys(doc).forEach(key => columns.add(key));
  });
  return Array.from(columns);
}
