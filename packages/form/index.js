const fs = require('fs');
const path = require('path');
const os = require('os');
const multer = require('multer');
const fields = require('./lib/fields');
const recaptcha = require('./lib/recaptcha');
const processor = require('./lib/processor');

module.exports = {
  extend: '@apostrophecms/piece-type',
  options: {
    label: 'aposForm:form',
    pluralLabel: 'aposForm:forms',
    quickCreate: true,
    seoFields: false,
    openGraph: false,
    // Lowest reCAPTCHA v3 score accepted, from 0.0 (bot) to 1.0 (human)
    recaptchaMinScore: 0.5,
    i18n: {
      ns: 'aposForm',
      browser: true
    },
    shortcut: 'G,O'
  },
  bundle: {
    directory: 'modules',
    modules: getBundleModuleNames()
  },
  fields(self) {
    let add = fields.initial(self.options);

    if (self.options.emailSubmissions !== false) {
      add = {
        ...add,
        ...fields.emailFields
      };
    }

    const group = {
      basics: {
        label: 'aposForm:groupForm',
        fields: [ 'contents' ]
      },
      afterSubmit: {
        label: 'aposForm:groupAfterSubmission',
        fields: [
          'thankYouHeading',
          'thankYouBody',
          'sendConfirmationEmail',
          'emailConfirmationField'
        ]
          .concat(
            self.options.emailSubmissions !== false
              ? [
                'emails',
                'email'
              ]
              : []
          )
      },
      advanced: {
        label: 'aposForm:groupAdvanced',
        fields: [
          'submitLabel',
          'enableRecaptcha',
          'enableQueryParams',
          'queryParamList'
        ]
      }
    };

    return {
      add,
      group
    };
  },
  init(self) {
    self.ensureCollection();

    self.cleanOptions(self.options);
  },
  methods(self) {
    return {
      ...recaptcha(self),
      ...processor(self),
      async ensureCollection() {
        self.db = self.apos.db.collection('aposFormSubmissions');
        await self.db.ensureIndex({
          formId: 1,
          createdAt: 1
        });
        await self.db.ensureIndex({
          formId: 1,
          createdAt: -1
        });
      },
      processQueryParams(form, input, output, fieldNames) {
        if (!input.queryParams ||
          (typeof input.queryParams !== 'object')) {
          output.queryParams = null;
          return;
        }

        if (Array.isArray(form.queryParamList) && form.queryParamList.length > 0) {
          form.queryParamList.forEach(param => {
            // Skip if this is an existing field submitted by the form. This value
            // capture will be done by populating the form inputs client-side.
            if (fieldNames.includes(param.key)) {
              return;
            }
            const value = input.queryParams[param.key];

            if (value) {
              output[param.key] = self.tidyParamValue(param, value);
            } else {
              output[param.key] = null;
            }
          });
        }
      },
      tidyParamValue(param, value) {
        value = self.apos.launder.string(value);

        if (param.lengthLimit && param.lengthLimit > 0) {
          value = value.substring(0, (param.lengthLimit));
        }

        return value;
      },
      async sendEmailSubmissions(req, form, data) {
        if (self.options.emailSubmissions === false ||
          !form.emails || form.emails.length === 0) {
          return;
        }

        let emails = [];

        form.emails.forEach(mailRule => {
          if (!mailRule.conditions || mailRule.conditions.length === 0) {
            emails.push(mailRule.email);
            return;
          }

          let passed = true;

          mailRule.conditions.forEach(condition => {
            if (!condition.value) {
              return;
            }

            let answer = data[condition.field];

            if (!answer) {
              passed = false;
            } else {
              // Regex for comma-separation from https://stackoverflow.com/questions/11456850/split-a-string-by-commas-but-ignore-commas-within-double-quotes-using-javascript/11457952#comment56094979_11457952
              const regex = /(".*?"|[^",]+)(?=\s*,|\s*$)/g;
              let acceptable = condition.value.match(regex);

              acceptable = acceptable.map(value => {
                // Remove leading/trailing white space and bounding double-quotes.
                value = value.trim();

                if (value[0] === '"' && value[value.length - 1] === '"') {
                  value = value.slice(1, -1);
                }

                return value.trim();
              });

              // If the value is stored as a string, convert to an array for checking.
              if (!Array.isArray(answer)) {
                answer = [ answer ];
              }

              if (!(answer.some(val => acceptable.includes(val)))) {
                passed = false;
              }
            }
          });

          if (passed === true) {
            emails.push(mailRule.email);
          }
        });
        // Get array of email addresses without duplicates.
        emails = [ ...new Set(emails) ];

        if (self.options.testing) {
          return emails;
        }

        if (emails.length === 0) {
          return null;
        }

        for (const key in data) {
          // Add some space to array lists.
          if (Array.isArray(data[key])) {
            data[key] = data[key].join(', ');
          }
        }

        try {
          const emailOptions = {
            form,
            data,
            to: emails.join(',')
          };

          await self.sendEmail(req, 'emailSubmission', emailOptions);

          return null;
        } catch (err) {
          self.logError('notification-email-failed', err.message, { stack: err.stack });

          return null;
        }
      },
      // Should be handled async. Options are: form, data, from, to and subject
      async sendEmail(req, emailTemplate, options) {
        const form = options.form;
        const data = options.data;
        return self.email(
          req,
          emailTemplate,
          {
            form,
            input: data
          },
          {
            from: options.from || form.email,
            to: options.to,
            subject: options.subject || form.title
          }
        );
      },
      // Limits applied to multipart form submissions. Configurable via the
      // `uploadLimits` option, which is merged with these defaults. `fileSize`
      // defaults to the `maxSize` option of `@apostrophecms/attachment` if
      // set, otherwise 20MB.
      getUploadLimits() {
        return {
          fileSize: self.apos.attachment.options.maxSize || 20 * 1024 * 1024,
          files: 20,
          fields: 50,
          fieldSize: 1024 * 1024,
          ...self.options.uploadLimits
        };
      },
      // Returns the `fieldName` of every file field in the form, including
      // those nested in groups, conditionals, etc.
      getFileFieldNames(form) {
        const names = [];
        self.apos.area.walk({
          contents: form.contents
        }, function(area) {
          for (const widget of (area.items || [])) {
            const manager = self.apos.area.getWidgetManager(widget.type);
            if (
              manager &&
              self.apos.instanceOf(manager, '@apostrophecms/form-file-field-widget')
            ) {
              names.push(widget.fieldName);
            }
          }
        });
        return names;
      },
      // multer `fileFilter`. A file is accepted only if the `data` field,
      // which identifies the form, arrived before it, the form exists and
      // the file belongs to one of its file fields. This way nothing is
      // written to disk for any other request.
      async checkUploadedFile(req, file) {
        if (!req.aposFormFileFieldNames) {
          // Look the form up only once per request
          req.aposFormFileFieldNames = (async () => {
            let input;
            try {
              input = JSON.parse(req.body?.data);
            } catch (e) {
              return [];
            }
            if ((typeof input?._id) !== 'string') {
              return [];
            }
            const formId = self.inferIdLocaleAndMode(req, input._id);
            const form = await self.find(req, {
              _id: self.apos.launder.id(formId)
            }).toObject();
            return form ? self.getFileFieldNames(form) : [];
          })();
        }
        const names = await req.aposFormFileFieldNames;
        const matches = file.fieldname.match(/^(.+)-\d+$/);
        return Boolean(matches && names.includes(matches[1]));
      },
      // Normalize Multer's `req.files` (array) to the historical multiparty shape
      // expected by submit handlers (object keyed by field name with name/path/etc.).
      normalizeFiles(req, _res, next) {
        const files = Array.isArray(req.files) ? req.files : [];
        // No prototype, since field names come from the request
        const mapped = Object.create(null);
        const counters = Object.create(null);

        for (const f of files) {
          const base = f.fieldname.replace(/-\d+$/, '');
          counters[base] = (counters[base] || 0) + 1;
          const key = `${base}-${counters[base]}`;

          mapped[key] = {
            path: f.path,
            name: f.originalname,
            type: f.mimetype,
            size: f.size
          };
        }

        req.files = mapped;
        next();
      }
    };
  },
  helpers(self) {
    return {
      prependIfPrefix(str) {
        if (self.options.classPrefix) {
          return `${self.options.classPrefix}${str}`;
        }

        return '';
      }
    };
  },
  apiRoutes(self) {
    const upload = multer({
      dest: os.tmpdir(),
      // Browsers send file and field names as UTF-8, multer assumes latin1
      defParamCharset: 'utf8',
      limits: self.getUploadLimits(),
      fileFilter(req, file, cb) {
        self.checkUploadedFile(req, file).then(ok => {
          return ok
            ? cb(null, true)
            : cb(self.apos.error('invalid', 'Unexpected file'));
        }).catch(cb);
      }
    }).any();

    function uploadError(req, err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        // Report it on the field, like other form errors
        return self.apos.error('invalid', {
          formErrors: [ {
            field: (err.field || '').replace(/-\d+$/, ''),
            error: 'invalid',
            message: req.t('aposForm:fileUploadError')
          } ]
        });
      }
      if (err.name === 'invalid') {
        return err;
      }
      return self.apos.error('invalid', err.message);
    }

    return {
      post: {
        // Route to accept the submitted form.
        submit: [
          (req, res, next) => upload(req, res, (err) => {
            if (err) {
              // multer has already removed any files it staged
              return self.routeSendError(req, uploadError(req, err));
            }
            return next();
          }),
          self.normalizeFiles,
          async function (req) {
            try {
              await self.submitForm(req);
            } finally {
              // Cleanup temp files (same behavior as before)
              for (const file of (Object.values(req.files || {}))) {
                try {
                  fs.unlinkSync(file.path);
                } catch (e) {
                  self.apos.util.warn(req.t('aposForm:fileMissingEarly', {
                    path: file
                  }));
                }
              }
            }
          }
        ]
      }
    };
  },
  handlers(self) {
    return {
      submission: {
        async saveSubmission(req, form, data) {
          if (self.options.saveSubmissions === false) {
            return;
          }
          const submission = {
            createdAt: new Date(),
            formId: form._id,
            data
          };
          await self.emit('beforeSaveSubmission', req, {
            form,
            data,
            submission
          });
          return self.db.insertOne(submission);
        },
        async emailSubmission(req, form, data) {
          await self.sendEmailSubmissions(req, form, data);
        },
        async emailConfirmation(req, form, data) {
          if (form.sendConfirmationEmail !== true || !form.emailConfirmationField) {
            return;
          }

          // Email validation (Regex reference: https://stackoverflow.com/questions/46155/how-to-validate-an-email-address-in-javascript).
          // A quoted local part may not contain quotes or backslashes, so the
          // address can't be read as a list of several recipients
          const re = /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|("[^"\\\r\n]+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

          if (
            data[form.emailConfirmationField] &&
            (typeof data[form.emailConfirmationField] !== 'string' ||
              !re.test(data[form.emailConfirmationField]))
          ) {
            if (req.user) {
              await self.apos.notify(req, 'aposForm:errorEmailConfirm', {
                type: 'warning',
                icon: 'alert-circle-icon',
                interpolate: {
                  field: form.emailConfirmationField
                }
              });
            } else {
              self.logWarn(
                req,
                'confirmation-email-invalid',
                req.t('aposForm:errorEmailConfirm', {
                  field: form.emailConfirmationField
                }),
                { formId: form._id }
              );
            }
            return null;
          }

          try {
            const emailOptions = {
              form,
              data,
              to: data[form.emailConfirmationField]
            };
            await self.sendEmail(req, 'emailConfirmation', emailOptions);

            return null;
          } catch (err) {
            self.logError('confirmation-email-failed', err.message, { stack: err.stack });

            return null;
          }
        }
      }
    };
  }
};

function getBundleModuleNames() {
  const source = path.join(__dirname, './modules/@apostrophecms');
  return fs
    .readdirSync(source, { withFileTypes: true })
    .filter(dirent => dirent.isDirectory())
    .map(dirent => `@apostrophecms/${dirent.name}`);
}
