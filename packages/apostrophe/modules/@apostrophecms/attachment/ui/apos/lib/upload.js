import scale from '@apostrophecms/scale';

// Images that are never scaled in the browser, as a canvas would flatten them: a
// GIF may be animated, which browsers offer no widely supported way to detect,
// and an SVG is a vector image, which the server doesn't scale either
const exemptExtensions = [ 'gif', 'svg' ];

// The types a browser can export a canvas to. For any other type it
// exports a PNG
const exportExtensions = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

// Upload `file`, an HTML5 `File` object, to the attachment module and
// return the new attachment. If the `scaleInBrowser` option of the attachment
// module is set, images are scaled down first, see `scaleImage`.
//
// All other options are passed on to `apos.http.post`, for instance `busy`.
export async function uploadAttachment(file, options = {}) {
  const body = new window.FormData();
  body.append('file', await scaleImage(file));
  return apos.http.post('/api/v1/@apostrophecms/attachment/upload', {
    ...options,
    body
  });
}

// If the `scaleInBrowser` option of the attachment module is set and `file`
// belongs to the "images" file group, return a version of it that fits within
// the largest configured image size. A file that already fits, isn't an image,
// is a GIF, an SVG or an animated WebP, or can't be scaled by the browser is
// returned as it is.
//
// Browsers can only write JPEG, PNG and WebP. An image of another type a project
// adds to the group, such as AVIF, becomes a PNG when it is scaled, and is
// renamed to match.
export async function scaleImage(file) {
  const {
    scaleInBrowser, fileGroups, imageSizes
  } = apos.attachment;
  if (!scaleInBrowser || !isScalable(file, fileGroups)) {
    return file;
  }
  const size = getLargestSize(imageSizes);
  if (!size || await isAnimatedWebp(file)) {
    return file;
  }
  const scaled = await scale(file, {
    maxWidth: size.width,
    maxHeight: size.height,
    // The server has the last word on a file the browser can't handle
    fallback: true
  });
  if (scaled === file) {
    return file;
  }
  // `scale` returns a `Blob`, which has no name
  return new File([ scaled ], getName(file, scaled.type), { type: scaled.type });
}

function isScalable(file, fileGroups) {
  const group = fileGroups.find(({ name }) => name === 'images');
  if (!group) {
    return false;
  }
  const extension = file.name.split('.').pop().toLowerCase();
  const canonical = group.extensionMaps?.[extension] || extension;
  return group.extensions.includes(canonical) && !exemptExtensions.includes(canonical);
}

// An animated WebP starts with an extended header, `VP8X`, that has its
// animation flag set. Goes by the content, as the extension may be wrong
async function isAnimatedWebp(file) {
  const header = new Uint8Array(await file.slice(0, 21).arrayBuffer());
  const text = String.fromCharCode(...header);
  return text.startsWith('RIFF') &&
    text.slice(8, 16) === 'WEBPVP8X' &&
    (header[20] & 0x02) !== 0;
}

// As on the server side, the largest size is the widest
function getLargestSize(imageSizes) {
  return imageSizes.reduce(
    (largest, size) => (!largest || size.width > largest.width) ? size : largest,
    null
  );
}

function getName(file, type) {
  if (type === file.type || !exportExtensions[type]) {
    return file.name;
  }
  return file.name.replace(/\.[^.]*$/, `.${exportExtensions[type]}`);
}
