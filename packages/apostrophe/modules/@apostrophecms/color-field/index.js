const { TinyColor } = require('@ctrl/tinycolor');
const _ = require('lodash');
const { dropPathOf } = require('../schema/lib/drops.js');

// TinyColor finds functional notations like rgb() anywhere in the string,
// so the whole value must also have the shape of a color. Trailing whitespace
// is matched only after a closing paren, never by two adjacent patterns that
// both accept whitespace, to keep matching time linear
const colorShape = /^\s*(?:(?:#?[0-9a-f]{3,8}|[a-z]+)\s*|(?:rgba?|hsla?|hsva?|cmyk)[\s(][-+0-9.%,\s/]*(?:\)\s*)?)$/i;

module.exports = {
  options: {
    name: 'color',
    alias: 'colorFields'
  },
  init(self) {
    self.name = self.options.name;
    self.addFieldType();
    self.enableBrowserData();
    self.defaultOptions = {
      format: 'hex8',
      disableAlpha: false,
      disableFields: false,
      disableSpectrum: false,
      presetColors: [ '#f9c80e', '#f86624', '#ea3546', '#662e9b', '#43bccd' ]
    };
  },
  methods(self) {
    return {
      addFieldType() {
        // The colors of a field limited to its presets, lowercased: no
        // spectrum and no fields to type another, else `null`. Options as
        // the picker reads them, `pickerOptions` the older form
        const getPresets = (field) => {
          const options = {
            ...self.defaultOptions,
            ...field.options?.pickerOptions,
            ...field.options
          };
          const presets = Array.isArray(options.presetColors)
            ? options.presetColors
            : ((options.presetColors === false) ? [] : self.defaultOptions.presetColors);
          return (options.disableSpectrum && options.disableFields && presets.length)
            ? presets.map(color => String(color).toLowerCase())
            : null;
        };
        self.apos.schema.addFieldType({
          name: 'color',
          async convert(req, field, data, destination, { drops, dropPath } = {}) {
            destination[field.name] = self.apos.launder.string(data[field.name]);
            const given = destination[field.name];

            const isUndefined = _.isUndefined(destination[field.name]) ||
              !destination[field.name].toString().length;
            if (field.required && isUndefined) {
              throw self.apos.error('required');
            }

            const isVariable = destination[field.name].startsWith('--');
            const test = new TinyColor(destination[field.name]);
            const isColor = test.isValid && colorShape.test(destination[field.name]);
            if (!isColor && !isVariable) {
              destination[field.name] = null;
            } else if (isVariable) {
              // CSS custom property names: only allow alphanumeric, hyphens, underscores
              if (!/^--[a-zA-Z0-9_-]+$/.test(destination[field.name])) {
                destination[field.name] = null;
              }
            }
            // A lossless save hears of a value it gave that is no color, or
            // outside the presets of a field limited to them
            if (!drops || !given.length) {
              return;
            }
            const presets = getPresets(field);
            const message = (destination[field.name] === null)
              ? 'Not a color or a CSS variable ("--name").'
              : (presets && !presets.includes(given.toLowerCase())) &&
                `Only these colors: ${presets.join(', ')}.`;
            if (message) {
              drops.push({
                path: dropPathOf(dropPath, field.name),
                reason: 'invalid',
                message
              });
            }
          },
          isEmpty: function (field, value) {
            return (value == null) || (value === '');
          }
        });
      },
      getBrowserData(req) {
        return {
          name: self.name,
          action: self.action,
          defaultOptions: self.defaultOptions
        };
      }
    };
  }
};
