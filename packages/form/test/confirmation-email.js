const assert = require('assert').strict;
const FormData = require('form-data');
const testUtil = require('apostrophe/test-lib/test');

// The confirmation email goes to an address chosen by an anonymous
// submitter. It must always reach exactly one recipient (GHSA-gm6p-g9rx-9v5j).

describe('Forms module: confirmation email recipient', function () {
  let apos;
  let forms;
  let sent;

  this.timeout(25000);

  const form = {
    _id: 'confirmationEmailForm:en:published',
    aposDocId: 'confirmationEmailForm',
    aposLocale: 'en:published',
    aposMode: 'published',
    visibility: 'public',
    archived: false,
    type: '@apostrophecms/form',
    title: 'Confirmation email form',
    slug: 'confirmation-email-form',
    email: 'site@example.com',
    sendConfirmationEmail: true,
    emailConfirmationField: 'Email',
    contents: {
      _id: 'confirmationEmailFormArea',
      metaType: 'area',
      items: [
        {
          _id: 'confirmationEmailFieldId',
          fieldLabel: 'Email',
          fieldName: 'Email',
          required: false,
          type: '@apostrophecms/form-text-field'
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
              secret: 'test-the-form-confirmation-email'
            }
          }
        },
        '@apostrophecms/email': {
          options: {
            // Builds the message without sending it, reporting the envelope
            nodemailer: {
              jsonTransport: true
            }
          }
        },
        '@apostrophecms/form': {
          options: {
            formWidgets: {
              '@apostrophecms/form-text-field': {}
            }
          }
        },
        '@apostrophecms/form-widget': {},
        '@apostrophecms/form-text-field-widget': {}
      }
    });
    forms = apos.modules['@apostrophecms/form'];
    await apos.doc.db.insertOne(form);
    const sendEmail = forms.sendEmail;
    forms.sendEmail = async (...args) => {
      const info = await sendEmail(...args);
      sent.push({
        template: args[1],
        recipients: info.envelope.to
      });
      return info;
    };
  });

  after(async function () {
    await testUtil.destroy(apos);
  });

  beforeEach(function () {
    sent = [];
  });

  async function submit(email) {
    const jar = apos.http.jar();
    jar.setCookieSync(`${apos.csrfCookieName}=csrf`, apos.http.getBase());
    const formData = new FormData();
    formData.append('data', JSON.stringify({
      _id: form._id,
      Email: email
    }));
    await apos.http.post('/api/v1/@apostrophecms/form/submit', {
      body: formData,
      jar
    });
  }

  it('sends the confirmation email to a single ordinary address', async function () {
    await submit('person@example.com');
    assert.deepEqual(sent, [ {
      template: 'emailConfirmation',
      recipients: [ 'person@example.com' ]
    } ]);
  });

  it('does not expand a quoted local part into several recipients', async function () {
    await submit('"x",victim@target.example,"y"@attacker.example');
    for (const message of sent) {
      assert.equal(message.recipients.length, 1, `sent to ${message.recipients.join(', ')}`);
    }
    assert(!sent.some(message => message.recipients.includes('victim@target.example')));
  });

  it('does not expand other separators into several recipients', async function () {
    const attempts = [
      '"x";victim@target.example;"y"@attacker.example',
      '"x" victim@target.example, "y"@attacker.example',
      '"x<victim@target.example>,"@attacker.example'
    ];
    for (const attempt of attempts) {
      await submit(attempt);
    }
    for (const message of sent) {
      assert.equal(message.recipients.length, 1, `sent to ${message.recipients.join(', ')}`);
      assert(!message.recipients.includes('victim@target.example'));
    }
  });
});
