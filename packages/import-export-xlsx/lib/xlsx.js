// Required on first use: the xlsx library costs ~12MB of heap to load, which
// processes that never import or export, like the asset build, should not pay
let XLSX;
function getXLSX() {
  XLSX ||= require('@e965/xlsx');
  return XLSX;
}

// `logDebug`, `logInfo`, `logWarn` and `logError` are not declared here:
// `registerFormats` in `@apostrophecms/import-export` stamps them onto every
// format it registers, so a format reports through the module that owns it
// without carrying an apos context. They are absent when a format object is
// used outside the module, hence the optional calls.
module.exports = {
  label: 'XLSX',
  extension: '.xlsx',
  allowedExtension: '.xlsx',
  allowedTypes: [ 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ],
  async input(filepath) {
    const XLSX = getXLSX();
    const workbook = XLSX.readFile(filepath);

    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const docs = XLSX.utils.sheet_to_json(sheet);

    return { docs: docs.map(parse) };
  },
  async output(filepath, { docs }) {
    const XLSX = getXLSX();
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(
      docs.map(stringify)
    );

    XLSX.utils.book_append_sheet(workbook, worksheet);
    XLSX.writeFile(workbook, filepath, { compression: true });

    this.logInfo?.('xlsx-written', `docs and attachments written to ${filepath}`, {
      filepath
    });
  }
};

function stringify(doc) {
  const object = {};
  for (const key in doc) {
    object[key] = typeof doc[key] === 'object'
      ? JSON.stringify(doc[key])
      : doc[key];
  }
  return object;
}

function parse(doc) {
  const object = {};
  for (const key in doc) {
    if (!doc[key]) {
      // Avoid setting empty values as empty strings
      continue;
    }
    try {
      object[key] = JSON.parse(doc[key]);
    } catch {
      object[key] = doc[key];
    }
  }
  return object;
}
