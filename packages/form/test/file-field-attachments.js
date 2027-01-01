const assert = require('assert').strict;
const fs = require('fs');
const path = require('path');
const FormData = require('form-data');
const testUtil = require('apostrophe/test-lib/test');
const fileUtils = require('./lib/file-utils');

// A file field may only refer to files uploaded with the same submission,
// never to other existing attachments (GHSA-8x55-8674-v467).

describe('Forms module: file field attachments', function () {
  let apos;
  let forms;
  let existing;
  let emailed;

  this.timeout(25000);

  const form = {
    _id: 'fileFieldAttachmentsForm:en:published',
    aposDocId: 'fileFieldAttachmentsForm',
    aposLocale: 'en:published',
    aposMode: 'published',
    visibility: 'public',
    archived: false,
    type: '@apostrophecms/form',
    title: 'File field attachments form',
    slug: 'file-field-attachments-form',
    email: 'site@example.com',
    sendConfirmationEmail: true,
    emailConfirmationField: 'Email',
    contents: {
      _id: 'fileFieldAttachmentsFormArea',
      metaType: 'area',
      items: [
        {
          _id: 'fileFieldAttachmentsEmailId',
          fieldLabel: 'Email',
          fieldName: 'Email',
          required: false,
          type: '@apostrophecms/form-text-field'
        },
        {
          _id: 'fileFieldAttachmentsUploadId',
          fieldLabel: 'Upload',
          fieldName: 'Upload',
          required: false,
          allowMultiple: true,
          type: '@apostrophecms/form-file-field'
        },
        {
          _id: 'fileFieldAttachmentsUnicodeUploadId',
          fieldLabel: 'Résumé 履歴書',
          fieldName: 'résumé-履歴書',
          required: false,
          allowMultiple: true,
          type: '@apostrophecms/form-file-field'
        }
      ]
    }
  };

  before(async function () {
    apos = await testUtil.create({
      testModule: true,
      modules: {
        '@apostrophecms/express': {
          options: {
            session: {
              secret: 'test-the-form-file-field-attachments'
            }
          }
        },
        '@apostrophecms/form': {
          options: {
            formWidgets: {
              '@apostrophecms/form-text-field': {},
              '@apostrophecms/form-file-field': {}
            }
          }
        },
        '@apostrophecms/form-widget': {},
        '@apostrophecms/form-text-field-widget': {},
        '@apostrophecms/form-file-field-widget': {}
      }
    });
    forms = apos.modules['@apostrophecms/form'];
    await apos.doc.db.insertOne(form);
    // An attachment that already exists, uploaded by someone else
    existing = await fileUtils.insert('upload-test.txt', apos);
    forms.sendEmail = async (req, template, options) => {
      emailed.push({
        template,
        data: options.data
      });
    };
  });

  after(async function () {
    await testUtil.destroy(apos);
  });

  beforeEach(function () {
    emailed = [];
  });

  async function submit(
    name, upload, withFile = false, { field = 'Upload', filename } = {}
  ) {
    const jar = apos.http.jar();
    jar.setCookieSync(`${apos.csrfCookieName}=csrf`, apos.http.getBase());
    const formData = new FormData();
    formData.append('data', JSON.stringify({
      _id: form._id,
      Email: `${name}@example.com`,
      [field]: upload
    }));
    if (withFile) {
      formData.append(
        `${field}-1`,
        fs.createReadStream(path.join(__dirname, '/lib/upload_tests/upload-test.txt')),
        filename
      );
    }
    await apos.http.post('/api/v1/@apostrophecms/form/submit', {
      body: formData,
      jar
    });
    return apos.db.collection('aposFormSubmissions').findOne({
      'data.Email': `${name}@example.com`
    });
  }

  function mentionsExisting(value) {
    return JSON.stringify(value).includes(existing._id);
  }

  it('does not turn an existing attachment ID into a URL', async function () {
    const submission = await submit('existing', [ existing._id ]);
    assert.deepEqual(submission.data.Upload, []);
    assert.equal(emailed.length, 1);
    assert.equal(emailed[0].template, 'emailConfirmation');
    assert(!mentionsExisting(emailed[0].data));
  });

  it('does not accept an existing attachment ID as a single string', async function () {
    const submission = await submit('string', existing._id);
    assert.deepEqual(submission.data.Upload, []);
    assert(!mentionsExisting(emailed));
  });

  it('accepts a file uploaded with the submission', async function () {
    const submission = await submit('uploaded', 'files-pending', true);
    assert.equal(submission.data.Upload.length, 1);
    assert.match(submission.data.Upload[0], /^\/uploads\/attachments\/\w+-upload-test\.txt$/);
    assert(!mentionsExisting(submission.data));
  });

  it('preserves UTF-8 file names', async function () {
    const submission = await submit('filename', 'files-pending', true, {
      filename: '履歴書 Резюме.txt'
    });
    assert.equal(submission.data.Upload.length, 1);
    assert.match(submission.data.Upload[0], /^\/uploads\/attachments\/\w+-履歴書-резюме\.txt$/);
  });

  it('accepts a file for a field with a UTF-8 name', async function () {
    const field = 'résumé-履歴書';
    const submission = await submit('fieldname', 'files-pending', true, { field });
    assert.equal(submission.data[field].length, 1);
    assert.match(submission.data[field][0], /-upload-test\.txt$/);
  });
});
