// Sanitizes the SVG markup in `workerData` and posts the result back.
// Runs in a worker thread so that the memory and time it takes can be
// limited without affecting the rest of the process (see `sanitizeSvg`).

const { parentPort, workerData } = require('node:worker_threads');
const createDOMPurify = require('dompurify');
const { JSDOM } = require('jsdom');

const window = new JSDOM('').window;
const DOMPurify = createDOMPurify(window);
DOMPurify.addHook('afterSanitizeAttributes', node => {
  if (!node.hasAttribute('xlink:href')) {
    return;
  }
  const href = node.getAttribute('xlink:href');
  if (href.startsWith('#')) {
    return;
  }
  // Design tools embed bitmaps as <image xlink:href="data:...">.
  // Raster image data cannot run script, so keep it (#4006)
  if (
    (node.nodeName.toLowerCase() === 'image') &&
    /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]*$/i.test(href)
  ) {
    return;
  }
  node.remove();
});
parentPort.postMessage(DOMPurify.sanitize(workerData, {
  ADD_TAGS: [ 'use' ]
}));
