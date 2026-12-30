/* global Image */

export default async (file, {
  maxWidth, maxHeight, fallback, type
}) => {
  const newType = resolveType(type, file.type);
  try {
    return await scale(file, {
      maxWidth,
      maxHeight,
      newType
    });
  } catch (e) {
    if (!fallback) {
      throw e;
    }
    // Fall back to the original, possibly too large or
    // unsuitably typed file
    return file;
  }
};

async function scale(file, {
  maxWidth, maxHeight, newType
}) {
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url);
    if (
      (newType === file.type) &&
      (!maxWidth || (img.width <= maxWidth)) &&
      (!maxHeight || (img.height <= maxHeight))
    ) {
      return file;
    }
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: true });
    let newWidth = img.width;
    let newHeight = img.height;
    if (maxWidth && (newWidth > maxWidth)) {
      newWidth = maxWidth;
      newHeight = img.height * maxWidth / img.width;
    }
    if (maxHeight && (newHeight > maxHeight)) {
      newHeight = maxHeight;
      newWidth = img.width * maxHeight / img.height;
    }
    // A canvas has whole pixel dimensions, and can't be exported if
    // either of them is 0
    newWidth = Math.max(1, Math.round(newWidth));
    newHeight = Math.max(1, Math.round(newHeight));
    canvas.width = newWidth;
    canvas.height = newHeight;
    context.drawImage(img, 0, 0, newWidth, newHeight);
    return await toBlob(canvas, newType);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function load(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.addEventListener('load', () => resolve(img));
    img.addEventListener('error', () => reject(new Error('Could not load the file as an image')));
    img.setAttribute('src', url);
  });
}

function toBlob(canvas, type) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) {
        return resolve(blob);
      }
      return reject(new Error('Could not convert canvas to blob'));
    }, type);
  });
}

function resolveType(resolver, type) {
  if (!resolver) {
    return type;
  }
  if ((typeof resolver) === 'string') {
    return resolver;
  }
  let newType;
  if ((typeof resolver) === 'object') {
    newType = Object.hasOwn(resolver, type) && resolver[type];
  } else if ((typeof resolver) === 'function') {
    newType = resolver(type);
  } else {
    throw new Error('If specified, "type" must be a string, an object or a function');
  }
  if (!newType) {
    throw new Error(`The type ${type} cannot be resolved to a new type`);
  }
  return newType;
}
