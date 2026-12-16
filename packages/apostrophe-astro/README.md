<div align="center">
  <img src="https://raw.githubusercontent.com/apostrophecms/apostrophe/main/logo.svg" alt="ApostropheCMS logo" width="80" height="80">

  <h1>@apostrophecms/apostrophe-astro</h1>
  <p>
    <a aria-label="Apostrophe logo" href="https://apostrophecms.com/docs/">
      <img src="https://img.shields.io/badge/MADE%20FOR%20ApostropheCMS-000000.svg?style=for-the-badge&logo=Apostrophe&labelColor=6516dd">
    </a>
    <a aria-label="Join the community on Discord" href="http://chat.apostrophecms.org">
      <img alt="" src="https://img.shields.io/discord/517772094482677790?color=5865f2&label=Join%20the%20Discord&logo=discord&logoColor=fff&labelColor=000&style=for-the-badge&logoWidth=20">
    </a>
  </p>
</div>

- [Astro integration for ApostropheCMS](#astro-integration-for-apostrophecms)
  - [About Astro](#about-astro)
  - [Bringing ApostropheCMS and Astro together](#bringing-apostrophecms-and-astro-together)
  - [Installation](#installation)
  - [Security](#security)
  - [Configuration (Astro)](#configuration-astro)
  - [Options](#options)
    - [`aposHost` (mandatory)](#aposhost-mandatory)
    - [`widgetsMapping` (mandatory)](#widgetsmapping-mandatory)
    - [`templatesMapping` (mandatory)](#templatesmapping-mandatory)
    - [`onBeforeWidgetRender` (optional)](#onbeforewidgetrender-optional)
    - [`viewTransitionWorkaround` (optional)](#viewtransitionworkaround-optional)
    - [`includeResponseHeaders`](#includeresponseheaders)
    - [`excludeRequestHeaders`](#excluderequestheaders)
    - [`forwardHeaders` (deprecated)](#forwardheaders-deprecated)
    - [`proxyRoutes` (optional)](#proxyroutes-optional)
    - [`aposPrefix` (optional)](#aposprefix-optional)
    - [`staticBuild` (optional)](#staticbuild-optional)
  - [Mapping Apostrophe templates to Astro components](#mapping-apostrophe-templates-to-astro-components)
    - [How Apostrophe template names work](#how-apostrophe-template-names-work)
    - [Special template names](#special-template-names)
  - [Mapping Apostrophe widgets to Astro components](#mapping-apostrophe-widgets-to-astro-components)
  - [Creating the `[...slug.astro]` component and fetching Apostrophe data](#creating-the-slugastro-component-and-fetching-apostrophe-data)
    - [Understanding `AposLayout`](#understanding-aposlayout)
    - [Understanding `AposTemplate`](#understanding-apostemplate)
  - [Creating Astro page components](#creating-astro-page-components)
    - [Understanding the `AposArea` component](#understanding-the-aposarea-component)
    - [Understanding the `AposField` component](#understanding-the-aposfield-component)
      - [Telling Apostrophe which fields you render](#telling-apostrophe-which-fields-you-render)
      - [Why the opt in](#why-the-opt-in)
      - [Props](#props)
  - [Creating Astro widget components](#creating-astro-widget-components)
    - [Placeholders are important in widgets that use them](#placeholders-are-important-in-widgets-that-use-them)
    - [Remember, relationship properties might not be populated](#remember-relationship-properties-might-not-be-populated)
  - [Accessing image and URLs](#accessing-image-and-urls)
  - [What to change in your Apostrophe project](#what-to-change-in-your-apostrophe-project)
  - [Starting up your combined project](#starting-up-your-combined-project)
  - [Logging in](#logging-in)
  - [Redirections](#redirections)
  - [404 Not Found](#404-not-found)
  - [Reserved routes](#reserved-routes)
  - [What about widget players?](#what-about-widget-players)
  - [`aposSetQueryParameter`: working with query parameters](#apossetqueryparameter-working-with-query-parameters)
  - [Other helper functions](#other-helper-functions)
  - [Calling Apostrophe APIs from components and widgets](#calling-apostrophe-apis-from-components-and-widgets)
  - [What about Vue, React, SvelteJS, etc.?](#what-about-vue-react-sveltejs-etc)
  - [A note on production use](#a-note-on-production-use)
  - [Static builds](#static-builds)
  - [Output and logging](#output-and-logging)
  - [Debugging](#debugging)
    - [Widget Render Hook](#widget-render-hook)
      - [1. Configure the Integration](#1-configure-the-integration)
      - [2. Create the Hook File](#2-create-the-hook-file)
      - [Notes](#notes)
  - [Enabling the `render-area` option to ApostropheCMS REST APIs](#enabling-the-render-area-option-to-apostrophecms-rest-apis)
  - [Enabling the `@apostrophecms/layout-widget` in an existing project](#enabling-the-apostrophecmslayout-widget-in-an-existing-project)
    - [Backend updates](#backend-updates)
    - [Frontend updates](#frontend-updates)
  - [Conclusion](#conclusion)
  - [Acknowledgements](#acknowledgements)

# Astro integration for ApostropheCMS

This module integrates ApostropheCMS into your [Astro](https://astro.build/) application.

## About Astro

Astro provides a "universal bridge" to run modern frontend frameworks like React, Vue,
and SvelteJS on the server side, as well as a straightforward, JSX-like template
language of its own to meld everything together.

## Bringing ApostropheCMS and Astro together

The intent of this integration is to let Apostrophe manage content, handle routing of URLs and fetch content,
and let Astro take the responsibility for the rendering of pages
and any associated logic using your framework(s) of choice like React, Vue.js,
Svelte, etc. (see the [Astro integrations page](https://docs.astro.build/en/guides/integrations-guide/) for more).

**This module also brings the ApostropheCMS Admin UI in your Astro application**, so you can manage your site exactly as if you were in a "normal" Apostrophe instance.

When you use this module, you will have **two** projects:

1. An Astro project. This is where you write your templates and frontend code.

2. An Apostrophe project. This is where you define your page types, widget types
and other content types with their schemas and other customizations.

This kind of dual-project CMS integration is typical for Astro.

The best way to keep everything consistent is to build these in `frontend` and `backend` subdirectories of the same git repository.

To get you started quickly, we recommend one of our official Astro starter kits:

* [apostrophecms/starter-kit-astro-essentials](https://github.com/apostrophecms/starter-kit-astro-essentials) is best for a clean start with as little extra code as possible.
* [apostrophecms/astro-public-demo](https://github.com/apostrophecms/astro-public-demo) is a full-fledged project with a blog, custom widgets, and other nice touches. It can also be loaded with the same data as found in our online [public demo](https://demo.apostrophecms.com/?utm_source=github&utm_medium=readme&utm_campaign=apostrophe-astro)

> 💡 These combined Astro + Apostrophe projects can be launched by using npm create apostrophe@latest and selecting either "Barebones" or "Demo" from the available options.

You can also adapt your own existing ApostropheCMS project as explained below.

> Note that this module, `@apostrophecms/apostrophe-astro`, is meant to be installed as a dependency of your *Astro project*,
> not your Apostrophe project.

This module is primarily designed for use with Astro's `output: 'server'` setting (SSR mode), so that you can edit your content directly on the page. It also supports `output: 'static'` for publishing a fully static build of your site — see [Static builds](#static-builds) below. Content editing always requires a running Apostrophe backend, so a static build is a publishing target, not a replacement for the SSR development workflow.

## Installation

If you are not starting from one of the projects above, you will need to install this
module into your Astro project. Install this module in your
**Astro project**, not your ApostropheCMS project:

```shell
cd my-astro-project
npm install @apostrophecms/apostrophe-astro
```

*Astro 5.x, 6.x and 7.x are supported (`astro >=5.0.0 <8.0.0`). Node.js 22.19 or newer is required.*

> If you are upgrading from an earlier release of this integration, see the [upgrade guide](https://apostrophecms.com/docs/guide/migration/upgrading-apostrophe-astro.html) for
> the Astro v6/v7 notes, the deprecated `lib/` import paths, and the removal of the private Vite virtual modules.

## Security

You **must** set the `APOS_EXTERNAL_FRONT_KEY` environment variable to a secret
value when running your Astro project, and also set the same variable to the same value when running your Apostrophe application.
This ensures that other sites on the web cannot fetch excessive amounts of
information from ApostropheCMS without your permission.

### Cross-site form submissions

Astro refuses cross-site form submissions to on-demand routes (`security.checkOrigin`); Astro 5 and 6 also refuse ones
with no `Origin`. That check would also refuse the requests AI tools such as ChatGPT and Cursor send when they connect
to Apostrophe's MCP server: OAuth requires their token requests to be form posts, and they come from another origin, or
from a server with none. Astro can't leave out a single route, so in SSR mode this integration turns Astro's check off
and runs the same check itself, first, for every on-demand route, Astro Actions included, except Apostrophe's OAuth
`token`, `revoke` and `register` endpoints. Those endpoints take no identity from a session or a cookie, so a
cross-site request has nothing to borrow.

The check follows Astro 7's rules on every Astro version: `Sec-Fetch-Site` decides when the browser sends it, then
`Origin` must be the site's own, and a request with neither header passes, since no browser sent it.

If your project sets `security: { checkOrigin: false }`, the integration leaves it that way and adds no check.

## Configuration (Astro)

Since this is an Astro integration, you will need to add it to your Astro project's `astro.config.mjs` file.
Here is a working `astro.config.mjs` file for a project with an Apostrophe CMS backend.

```js
import { defineConfig } from 'astro/config';
import apostrophe from '@apostrophecms/apostrophe-astro';

// For production. You can use other adapters that support
// `output: 'server'`
import node from '@astrojs/node';

export default defineConfig({
  output: 'server',
  adapter: node({
    mode: 'standalone'
  }),
  integrations: [
    apostrophe({
      aposHost: 'http://localhost:3000',
      widgetsMapping: './src/widgets',
      templatesMapping: './src/templates',
      onBeforeWidgetRender: './src/hooks/before-widget-render.js', // Optional
      viewTransitionWorkaround: false,
      includeResponseHeaders: [
        'content-security-policy',
        'strict-transport-security',
        'x-frame-options',
        'referrer-policy',
        'cache-control'
      ],
      excludeRequestHeaders: [
        // For single-site setups or hosting on multiple servers, block the host header
        'host'
      ],
      proxyRoutes: [
        // Custom URLs that should be proxied to Apostrophe.
        // Note that all of `/api/v1` is already proxied, and literal
        // content files declared by Apostrophe modules (robots.txt,
        // sitemap.xml, llms.txt, ...) are routed automatically, so
        // this is usually unnecessary
      ]
    })
  ]
});
```

> Earlier versions of this document asked you to add a `vite.ssr.noExternal` entry for
> `@apostrophecms/apostrophe-astro` to your own config. The integration now applies that itself
> (for both the SSR and prerender Vite environments), so you no longer need it. Leaving an existing
> entry in place is harmless.

## Options

### `aposHost` (mandatory)

This option is the base URL of your Apostrophe instance. It must contain the
port number if testing locally and/or communicating directly with another instance
on the same server in a small production deployment. This option can be overridden
at build time with the `APOS_HOST` environment variable. The integration reads the
variable once, when `astro build` runs, and writes the resolved value into the build
output. Set it in the environment that runs the build, not only on the server that
runs the built site: changing it later has no effect until you rebuild.

During development it defaults automatically to: `http://localhost:3000`

### `widgetsMapping` (mandatory)

The file in your project that contains the mapping between Apostrophe widget types and your Astro components (see below).

### `templatesMapping` (mandatory)

The file in your project that contains the mapping between Apostrophe templates and your Astro templates (see below).

### `onBeforeWidgetRender` (optional)

Path to a hook function that runs before rendering widgets in edit mode. See [Widget Render Hook](#widget-render-hook) for details.

### `viewTransitionWorkaround` (optional)

If set to `true`, Apostrophe will refresh its admin UI JavaScript on
every page transition, to ensure compatibility with Astro
[view transitions](https://docs.astro.build/en/guides/view-transitions/).
If you are not using this feature of Astro, you can omit this flag to
improve performance for editors. Ordinary website visitors are
not impacted in any case. We are seeking an alternative solution to
eliminate this option.

### `includeResponseHeaders`

An array of HTTP headers that you want to include from Apostrophe to the final response sent to the browser - useful if you want to use an Apostrophe module like `@apostrophecms/security-headers` and want to keep those headers as configured in Apostrophe and to preserve Apostrophe's caching headers.

At the present time, Astro is not compatible with the `nonce` property of `content-security-policy` `script-src` value. So this is automatically removed with that integration. The rest of the CSP header remains unchanged.

### `excludeRequestHeaders`

An array of HTTP headers that you want to prevent from being forwarded from the browser to Apostrophe. This is particularly useful in single-site setups where you want to block the `host` header to allow Astro and Apostrophe to run on different hostnames.

By default, all headers are forwarded except those specified in this array.

Do not exclude `host` in a multisite project. Multisite selects the site by the `host` header, so pages and literal content files would no longer reach the right site.

### `forwardHeaders` (deprecated)

This option has been replaced by `includeResponseHeaders` which provides clearer naming for its purpose. If both options are provided, `includeResponseHeaders` takes precedence. `forwardHeaders` will be removed in a future version.

### `proxyRoutes` (optional)

An array of additional Astro route patterns that should be proxied straight through to Apostrophe rather than
rendered as Astro pages. All of `/api/v1` is proxied already (see [Reserved routes](#reserved-routes)), and since
v1.14.0 literal content files declared by your Apostrophe modules — `robots.txt`, `sitemap.xml`, `llms.txt` and
friends — are routed automatically, so this option is usually unnecessary. It remains available for any other URL
you want Apostrophe to answer directly.

This option has no effect in a static build, where there is no server to proxy through.

### `aposPrefix` (optional)

A URL path prefix matching the `prefix` option of your Apostrophe backend, for example `'/my-repo'`. When omitted it
is inferred from Astro's own `base` config, with any trailing slashes removed. This option can be overridden at
build time with the `APOS_PREFIX` environment variable, which takes precedence over both the option and `base`. As
with `APOS_HOST`, the value is written into the build output, so set it in the environment that runs `astro build`
and rebuild after changing it.

### `staticBuild` (optional)

Options controlling a static build, used when your Astro config sets `output: 'static'`. They are ignored in SSR mode.
Every one of them can be overridden by an environment variable, so that a CI or deployment pipeline can change the
behaviour without editing code — the environment variable always wins.

| Option | Default | Environment variable | Purpose |
|---|---|---|---|
| `attachments` | `true` | `APOS_SKIP_ATTACHMENTS` (`1` disables, `0` enables) | Copy attachments into the build output. |
| `attachmentSizes` | all sizes | `APOS_ATTACHMENT_SIZES` (comma-separated, e.g. `max,full`) | Restrict output to specific image sizes. |
| `attachmentSkipSizes` | `['original']` | `APOS_ATTACHMENT_SKIP_SIZES` (comma-separated) | Image sizes to exclude. |
| `attachmentFilter` | `'all'` | `APOS_ATTACHMENT_FILTER` | `'all'` writes both uploadfs attachments and pretty URL files; `'prettyOnly'` skips the uploadfs attachments, which is what you want when those are served by a CDN. Pretty URL files are always written because they are backend-served. No effect when `attachments` is `false`. |
| `attachmentScope` | `'used'` | `APOS_ATTACHMENT_SCOPE` | `'used'` limits output to attachments referenced by the pages actually built; `'all'` includes every attachment in the database. |

```js
apostrophe({
  aposHost: 'http://localhost:3000',
  widgetsMapping: './src/widgets',
  templatesMapping: './src/templates',
  staticBuild: {
    attachmentFilter: 'prettyOnly',
    attachmentSizes: [ 'max', 'full' ]
  }
})
```

A static build still talks to Apostrophe at build time: `APOS_HOST` (or `aposHost`) and `APOS_EXTERNAL_FRONT_KEY`
must both be set, or the attachment and literal-content steps are skipped silently.

## Mapping Apostrophe templates to Astro components

Since the front end of our project is entirely Astro, we'll need to create Astro components corresponding to each
template that Apostrophe would normally render with JSX or Nunjucks.

Create your template mapping in `src/templates/index.js` file.
As shown above, this file path must then be added to your `astro.config.mjs` file,
in the `templatesMapping` option of the `apostrophe` integration.

```js
// src/templates/index.js
import HomePage from './HomePage.astro';
import DefaultPage from './DefaultPage.astro';
import BlogIndexPage from './BlogIndexPage.astro';
import BlogShowPage from './BlogShowPage.astro';
import NotFoundPage from './NotFoundPage.astro';

const templateComponents = {
  '@apostrophecms/home-page': HomePage,
  'default-page': DefaultPage,
  '@apostrophecms/blog-page:index': BlogIndexPage,
  '@apostrophecms/blog-page:show': BlogShowPage,
  '@apostrophecms/page:notFound': NotFoundPage
};

export default templateComponents;
```

### How Apostrophe template names work

For ordinary page templates, like the home page or a typical "default" page type
in an Apostrophe project, you can just specify the Apostrophe module name.

For special templates like `notFound`, and for modules that serve more than one
template, you'll need to specify the complete name. For instance, Apostrophe's
`@apostrophecms/blog` module contains an `@apostrophecms/blog-page` page type
that renders an `index` template when viewing the main page of the blog, and
a `show` template when viewing a single blog post (a "permalink" page).

If you don't specify the template name, `:page` is assumed, which is just right
for ordinary page types.

For the "404 Not Found" page, use `@apostrophecms/page:notFound`, which is
the standard name for this template in ApostropheCMS.

### Special template names

The integration comes with three additional special template names that can be mapped to Astro templates.
You should not add a module name to these special names:

* `apos-fetch-error`: served when Apostrophe generates a 500-class error. The integration will set Astro's response status to 500.
* `apos-forbidden`: served when Apostrophe refuses the request, for instance a logged-out visitor asking for the draft of a page with `?aposMode=draft`. The integration will set Astro's response status to 403. If you don't map it, your `@apostrophecms/page:notFound` template is used.
* `apos-no-template`: served when there is no mapping corresponding to the Apostrophe page type for this page.

See below for an example Astro template for the `@apostrophe-cms/home-page` type. But first,
let's look at widgets.

## Mapping Apostrophe widgets to Astro components

Similar to Astro page components, Astro widget components replace Apostrophe's usual
widget rendering.

Create your template mapping in a file in your application, for example in a
`src/widgets/index.js` file. This file path must then be added to your `astro.config.mjs` file,
in the `widgetsMapping` option of the `apostrophe` integration, as seen above.

```js
// src/widgets/index.js

import RichTextWidget from './RichTextWidget.astro';
import ImageWidget from './ImageWidget.astro';
import VideoWidget from './VideoWidget.astro';
import LayoutWidget from '@apostrophecms/apostrophe-astro/widgets/LayoutWidget.astro';
import LayoutColumnWidget from '@apostrophecms/apostrophe-astro/widgets/LayoutColumnWidget.astro';

const widgetComponents = {
  // Standard widgets, but we must provide our own Astro components for them
  '@apostrophecms/rich-text': RichTextWidget,
  '@apostrophecms/image': ImageWidget,
  '@apostrophecms/video': VideoWidget,
  '@apostrophecms/layout': LayoutWidget,
  '@apostrophecms/layout-column': LayoutColumnWidget
};

export default widgetComponents;
```

> Note that even basic widget types like `@apostrophecms/image` do need an Astro
template in your project. This integration does not currently ship with built-in
Astro templates for all of the common Apostrophe widgets. However, all of the starter kits referenced in this document include all the necessary code for the most common core widgets.

Note that the Apostrophe widget name (on the left) is the name of your widget module **without**
the `-widget` part.

> [!TIP]
> The `@apostrophecms/layout-widget` needs some extra configuration and addition to areas in your ApostropheCMS project. You can read more in the [documentation](https://apostrophecms.com/docs/guide/core-widgets.html#layout-widget).

The naming of your Astro widget templates is up to you. The above convention is just
a suggestion.

## Creating the `[...slug.astro]` component and fetching Apostrophe data

Since Apostrophe is responsible for managing URLs to content, including creating new content and pages
on the fly, you will only need one top-level Astro page component: the `[...slug].astro` route.

The integration comes with an `aposPageFetch` method that can be used to automatically
fetch the relevant data for the current URL.

Your `[...slug].astro` component should look like this:

```js
---
import aposPageFetch from '@apostrophecms/apostrophe-astro/lib/aposPageFetch.js';
import AposLayout from '@apostrophecms/apostrophe-astro/components/layouts/AposLayout.astro';
import AposTemplate from '@apostrophecms/apostrophe-astro/components/AposTemplate.astro';

const aposData = await aposPageFetch(Astro.request);
const bodyClass = `myclass`;

if (aposData.redirect) {
  return Astro.redirect(aposData.url, aposData.status);
}
if (aposData.notFound) {
  Astro.response.status = 404;
}
---
<AposLayout title={aposData.page?.title} {aposData} {bodyClass}>
    <Fragment slot="standardHead">
      <meta name="description" content={aposData.page?.seoDescription} />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <meta charset="UTF-8" />
    </Fragment>
    <AposTemplate {aposData} slot="main" />
</AposLayout>
```

Thanks to the `aposPageFetch` call, the `aposData` object will then contain all of
the information normally provided by `data` in an ApostropheCMS Nunjucks template.
This includes, but is not limited to:

* `page`: the page document for the current URL, if any
* `piece`: the piece document when on a "show page" for a piece page type
* `pieces`: an array of pieces when on an "index page" for a piece page type
* `user`: information about the currently logged-in user
* `global`: the ApostropheCMS global document e.g. global settings, editable global
headers and footers, etc.
* `query`: the `req.query` object, giving access to query parameters in the URL.

Any other data that your custom Apostrophe code attaches to `req.data` is also
available here.

### Understanding `AposLayout`

This integration comes with a full managed global layout, replacing the `outerLayout.html`
used in Nunjucks page templates.

In your `[...slug].astro` file, use the `AposLayout` component built into this
integration to leverage the global layout.

To override any aspect of the global layout, take advantage of the following Astro slots,
which are closely related to what ApostropheCMS offers in Nunjucks:

* `startHead`: slot in the very beginning of the `<head>`
* `standardHead`: slot in the middle of `<head>`, just after `<title>`
* `extraHead`: still in the HTML `<head>`, at the very end
* `startBody`: at the very beginning of the `<body>` - this is not part of the refresh zone in edit mode
* `beforeMain`: at the very beginning of the main body zone - part of the refresh zone in edit mode
* `main`: the inner part of the main body zone - part of the refresh zone in edit mode
* `afterMain`: at the very end of the main body zone - part of the refresh zone in edit mode
* `endBody`: at the very end of the `<body>` - this is not part of the refresh zone in edit mode

In addition, the `AposLayout` component expects four props:

* `aposData`: the data fetched from Apostrophe
* `title`: this will go in the `<title>` HTML tag
* `lang` which will be set in the `<html>` `lang` attribute
* `bodyClass`: this will be added in the `class` attribute of the `<body>` element

This layout component will automatically manage the switch between support for
the editing UI if a user is logged in and a simpler "Run Layout" for all other
page requests.

### Understanding `AposTemplate`

The role of `AposTemplate` is to automatically find the right Astro component
to render based on the template mapping you created earlier. It accepts one
prop, the full `aposData` object.

## Creating Astro page components

Next we'll look at how to write Astro page components, such as the
`src/templates/HomePage.astro` file mentioned above.

> We do not recommend placing these in `src/pages` because their names are not
> routes and Astro should not try to compile them as routes. Place them in
> `src/templates` instead. `src/pages` should only contain the `[...slug.astro]` file.

As an example, let's take a look at a simple home page template:

```js
---
// src/templates/HomePage.astro
import AposArea from '@apostrophecms/apostrophe-astro/components/AposArea.astro';
const { page } = Astro.props.aposData;
const { main } = page;
---

<section>
  <h1>{ page.title }</h>
  <AposArea area={main} />
</section>
```

Notice that we receive the `page` object from Apostrophe, which gives us
access to `page.title`. This is similar to `data.page` in a Nunjucks template.

### Understanding the `AposArea` component

This component allows Astro to render Apostrophe areas, and provides a
standard Apostrophe editing experience when doing so. Astro will automatically
call our widget components once content exists in the area. All we have to do is
pass on the area object, in this case the `main` schema field of `page`.

Note that we can also pass area objects that are schema fields of widgets.
This allows for nested widgets, such as multiple-column widgets often used
for page layout.

Note that additional props can be passed to the `AposArea` component and will be made
accessible to widget components.

### Understanding the `AposField` component

In the template above, `{ page.title }` displays the title but cannot be
edited on the page: to change it the user has to open the editor modal. The
`AposField` component displays a schema field *and* lets the user edit it
right where it appears, the way an area is edited in place. It is the Astro
equivalent of Apostrophe's `{% field %}` tag.

```js
---
// src/templates/HomePage.astro
import AposArea from '@apostrophecms/apostrophe-astro/components/AposArea.astro';
import AposField from '@apostrophecms/apostrophe-astro/components/AposField.astro';
const { page } = Astro.props.aposData;
---

<section>
  <AposField doc={page} name="title" tag="h1" />
  <AposArea area={page.main} />
</section>
```

For areas, keep using `AposArea`: an area is editable in place already, and
its own component knows all about widgets.

#### Telling Apostrophe which fields you render

Apostrophe sends your data before your templates run, so it cannot tell which
fields you display in place. You have to say so, or the field will be
displayed but not editable. There are two ways, and they do the same thing:

```js
// backend/modules/article/index.js
export default {
  extend: '@apostrophecms/piece-type',
  options: {
    // For fields you did not declare here, like the inherited `title`
    wysiwygFields: [ 'title' ]
  },
  fields: {
    add: {
      subhead: {
        type: 'string',
        label: 'Subhead',
        // For fields you did declare
        wysiwyg: true
      },
      body: {
        type: 'richText',
        label: 'Body',
        wysiwyg: true
      }
    }
  }
};
```

Use the `wysiwygFields` option for fields that come from a base type, such as
`title`. Adding `title` again just to set `wysiwyg: true` would replace the
whole inherited definition, `required` and all. A name in `wysiwygFields` that
is not in the schema is an error at startup, so a typo says so rather than
leaving a field mysteriously uneditable.

Only field types with an in-place editor can be opted in. Today those are
`string` and `richText`; setting `wysiwyg: true` on any other type does
nothing. Fields inside arrays and objects work the same way — put `wysiwyg:
true` on the subfield.

While developing, `AposField` writes a note to the terminal when it displays a
field Apostrophe sent no editing information for, naming the field and the
option to set.

#### Why the opt in

Editing a field in place costs a few hundred bytes of the page's JSON, and a
real page has dozens of fields no template renders — every SEO field, every
Open Graph field, every slug, on the page, its ancestors, its children and any
pieces alongside them. On a demo site, annotating all of them added 70% to the
response. Opting in keeps the cost to the fields you actually use, and an
anonymous visitor, who cannot edit anything, is only sent what it takes to
display them.

Each field is named by its id rather than carrying its own copy of its
definition, so a page with fifty fields of the same type does not repeat that
definition fifty times: the schema it already carries is looked up in the
browser.

#### Props

| Prop | Description |
| --- | --- |
| `doc` | The document, widget, array item or object the field belongs to. Required. |
| `name` | The name of the field in that object's schema. Required. |
| `tag` | The HTML tag to render. Defaults to what the field type asks for: `div` for rich text, `span` for a single line string, so a string sits on the line the template put it on. |
| `class` | Added to the classes the field type asks for, never replacing them. |
| `style`, `attrs` | Passed through to the tag. `attrs` is an object of additional attributes. |
| `edit` | `false` never offers editing, even to a user who could. |

Any other props are passed to the editor as its options, exactly as the `with`
clause of the `{% field %}` tag does.

Fields of the *context* document, the one the page is about, are editable.
Fields of any other document are displayed and not edited, just as areas are:
edit them on their own page. Documents your templates fetched straight from
the REST API carry this information only when the request asked for
`render-areas`; without it their fields are displayed but never editable.
Fields of `global` are displayed and not edited.

## Creating Astro widget components

Earlier we created a mapping from Apostrophe widget names to Astro components.
Let's take a look at how to implement these.

You Astro widget will receive a `widget` property, in addition to any custom props
you passed to the `AposArea` component. This `widget` property contains the
the schema fields of your Apostrophe widget.  

As an example, here is a simple Astro component to render `@apostrophecms/image` widgets:

```js
---
const { widget } = Astro.props;
const placeholder = widget?.aposPlaceholder;
const src = placeholder ?
  '/images/image-widget-placeholder.jpg' :
  widget?._image[0]?.attachment?._urls['full'];
---
<style>
  .img-widget {
    width: 100%;
  }
</style>
<img class="img-widget" {src} />
```

### Placeholders are important in widgets that use them

Why are we checking for `aposPlaceholder`? Apostrophe's `@apostrophecms/image`
widget displays a placeholder image until the user clicks the edit pencil to
select their image of choice. When rendered by Astro, Apostrophe still expects
this to be the case. So we need to provide our own placeholder rendering.

In this case, a suitably named file must exist in `public/images` in our Astro project.

### Remember, relationship properties might not be populated

It is always possible that the image associated with an image widget has
been archived. The `?.` syntax is a simple way to avoid a 500 error
in such a situation. You may wish to add a more sophisticated fallback.

## Accessing image and URLs

Properties like `.attachment._urls['full']` exist on all image pieces,
while properties like `.attachment._url` exist on non-image attachments
such as PDFs. For more information, see
the [attachment field format](https://apostrophecms.com/docs/reference/api/field-formats.html#attachment).

## What to change in your Apostrophe project

Nothing! Well, almost.

* Your project must be using Apostrophe 4.x.
* You'll need to `npm update` your project to the latest version of `apostrophe`.
* You'll need to set the `APOS_EXTERNAL_FRONT_KEY` environment variable to a secret
value of your choosing when running Apostrophe.
* Make sure you set that **same value** when running your Astro project.
* To avoid developer confusion, we recommend changing any page templates in your
Apostrophe project to provide a link to your Astro frontend site and
remove all other output. Everyone, editors included, should go straight to Astro.

## Starting up your combined project

To start your Astro project, follow the usual practice:

```bash
cd my-astro-project
npm install
export APOS_EXTERNAL_FRONT_KEY=your-secret-goes-here
npm run dev
```

In an adjacent terminal, start your Apostrophe project:

```bash
cd my-apostrophe-project
npm install
export APOS_EXTERNAL_FRONT_KEY=your-secret-goes-here
npm run dev
```

For convenience, Astro generally defaults to port `4321`, while
Apostrophe defaults to port `3000`.

## Logging in

Once your integration is complete, you will be able to reach the login page in
the usual way at `http://localhost:4321/login`. Astro proxies this route directly
to Apostrophe. Therefore any additional extensions you have added such as
Apostrophe's hCaptcha and TOTP modules will work as expected.

## Redirections

When Apostrophe sends a response as a redirection, you will receive a specially
formatted `aposData` object containing `redirect: true`, a `url` property for the url
to redirect to, and a `status` for the redirection HTTP status code. This is handled
in the earlier example, repeated here for convenience:

```js
const aposData = await aposPageFetch(Astro.request)
// Redirect
if (aposData.redirect) {
  return Astro.redirect(aposData.url, aposData.status);
}
```

## 404 Not Found

Much like the redirect case, when Apostrophe determines that the page was not
found, `aposData.notFound` will be set to true. The example `[...slug].astro`
file provided above includes logic to set Astro's status code to 404 in this
situation.

## 403 Forbidden

When Apostrophe refuses the request, for instance a logged-out visitor asking
for the draft of a page with `?aposMode=draft`, `aposData.forbidden` is set to
true and the `apos-forbidden` template is rendered (see "Special template
names"). The integration sets Astro's status code to 403 for you. If your
project sets its own caching headers, treat this response like a 404 and do not
let it be cached.

## Reserved routes

As this integration proxies certain Apostrophe endpoints, there are some routes that are taken by those endpoints:

* `/apos-frontend/[...slug]` for serving Apostrophe assets
* `/uploads/[...slug]` for serving Apostrophe uploaded assets
* `/api/v1/[...slug]` and `/[locale]/api/v1/[...slug]` for Apostrophe API endpoints
* `/login` and `/[locale]/login` for the login page

In addition, literal content files declared by your Apostrophe modules — `robots.txt`, `sitemap.xml`, `llms.txt`
and any others — are recognised at request time by a middleware and sent to the raw proxy instead of the page
renderer. Since v1.14.0 you no longer need to list these individually in `proxyRoutes`.

In a multisite project each site has its own list of literal content files, recognised by the request's `host`. This requires most recent versions of `apostrophe`, multisite and this integration. With an older `apostrophe` or multisite, all sites share the list of the first site that is requested.

These routes exist in SSR mode only. A static build injects none of them.

As all Apostrophe API endpoints are proxied, you can expose new api routes as usual in your Apostrophe modules, and be able to request them through your Astro application.
Those proxies are forwarding all of the original request headers, such as cookies, so that Apostrophe login works normally.

## What about widget players?

ApostropheCMS is very unopinionated on the front end, but it does include one
important front end feature: widget players. These provide a way for developers
to provide special behavior to widgets, calling each widget's player exactly
once at page load and when new widgets are inserted or replaced with new values.
Users appreciate this and expect interactive widget features to work normally
without a page refresh, even if the widget was just added to the page.

In Astro, web components are a recommended strategy to achieve the same thing.
Defining and using a web component in an Astro widget component has much
the same effect as defining a widget player in a standalone Apostrophe project.

Here is a simple outline of such a web component. For a complete example of
the same widget, check out the source code of `VideoWidget.astro` in our
[Astro Essentials Starter Kit](https://github.com/apostrophecms/starter-kit-astro-essentials/blob/main/frontend/src/widgets/VideoWidget.astro) project.

```js
---
// src/widgets/VideoWidget.astro
const { widget } = Astro.props;
const placeholder = widget?.aposPlaceholder ? 'true' : '';
const url = widget?.video?.url;
---
<style>
  video-widget {
    width: 100%;
  }
</style>
<video-widget
  url={placeholder ? 'https://youtu.be/Q5UX9yexEyM' : url }
>
</video-widget>
<script>
  class VideoWidget extends HTMLElement {
    constructor() {
      super();
      this.init();
    }
    async init() {
      const videoUrl = this.getAttribute('url');
      // Your logic here!
      //
      // Fetch details about the video URL,
      // create an iframe to embed it, append it
      // to the component's HTML element with this.append(),
      // etc.
    }
  }
  customElements.define('video-widget', VideoWidget);
</script>
```

> Note that Astro script tags aren't really plain vanilla HTML script tags.
> They are efficiently compiled, support TypeScript and are only executed
> once even if the component appears may times on the page. Defining a
> web component allows us to leverage that code more than once by using
> the newly defined element as often as we wish.

## `aposSetQueryParameter`: working with query parameters

One last thing: query parameters. Sometimes we want to create pagination
links with page numbers, add filters to a URL's query string, and so on.
But, working with query parameters coming from Apostrophe can
be a little bit tricky because there are often special query parameters
present during editing that should not be part of a visible URL.

As a convenience, Apostrophe provides `aposSetQueryParameter` to abstract
all that away.

Here is how the `BlogIndexPage.astro` component of the
[Starter Kit Astro Essentials](https://github.com/apostrophecms/starter-kit-astro-essentials/blob/main/frontend/src/templates/BlogIndexPage.astro) project generates
links to each page of blog posts:

```js
---
import { aposSetQueryParameter as setParameter } from '@apostrophecms/apostrophe-astro/helpers/universal';

const {
  page,
  pieces,
  currentPage,
  totalPages
} = Astro.props.aposData;

const pages = [];
for (let i = 1; (i <= totalPages); i++) {
  pages.push({
    number: i,
    current: i === currentPage,
    url: setParameter(Astro.url, 'page', i)
  });
}
---

<section class="bp-content">
  <h1>{ page.title }</h1>

  <h2>Blog Posts</h2>

  {pieces.map(piece => (
    <h3>
      <a href={ piece._url }>{ piece.title }</a>
    </h3>
  ))}

  {pages.map(page => (
    <a
      class={page.current ? 'current' : ''}
      href={page.url}>{page.number}
    </a>
  ))}
</section>
```

Imported here as `setParameter`, `aposSetQueryParameter` allows
us to do two things:

1. Take a URL and return a new URL with a certain query parameter set
to a new value.
2. Remove a query parameter completely by passing the empty string as
a value, or by passing `null` or `undefined`.

While you can get the same result by manipulating `Astro.url` yourself,
you'll be able to avoid the confusing presence of query parameters
like `aposMode` by using this convenient feature.

## Other helper functions

`aposSetQueryParameter` is one of a number of helpers this package exports. They are split into two entry points
according to where they can safely run.

`@apostrophecms/apostrophe-astro/helpers/universal` — pure functions, usable in both server code and browser
scripts:

* `aposSetQueryParameter`, `buildPageUrl`, `getFilterBaseUrl` — URL and query string construction
* `slugify` — the same slug rules Apostrophe uses
* `stylesAttributes`, `stylesElements` — render the styles system's output for a document or widget
* `getAttachmentUrl`, `getAttachmentSrcset`, `getFocalPoint`, `getWidth`, `getHeight` — attachment and image helpers

`@apostrophecms/apostrophe-astro/helpers/server` — server only, for Astro frontmatter, endpoints and prerendering.
These depend on the generated integration config and on Node internals, so do not import them from client-side
scripts:

* `aposFetch` — a fetch against the configured Apostrophe backend (`aposHost` plus `aposPrefix`). It does not send
  the current request's cookies or `host`, so it is not logged in and, in a multisite project, does not reach the
  current site. Use it where there is no request, such as `getStaticPaths`; in components and widgets use
  [`Astro.locals.aposFetch`](#calling-apostrophe-apis-from-components-and-widgets) instead
* `createAposFetch` — creates a fetch scoped to a given request, like `Astro.locals.aposFetch`, e.g. for your own
  endpoints or middleware
* `getAposHost`, `isStaticBuild` — resolved integration state
* `getAllStaticPaths`, `getAllUrlMetadata`, `getLocales` — see [Static builds](#static-builds)

Importing these from their old `lib/` paths still works but is deprecated; see the [upgrade guide](https://apostrophecms.com/docs/guide/migration/upgrading-apostrophe-astro.html) for
the mapping.

## Calling Apostrophe APIs from components and widgets

Every Astro component, including your widget components, can call Apostrophe's APIs through `Astro.locals.aposFetch`.
It takes the same arguments as `fetch` and is scoped to the current request:

```astro
---
const response = await Astro.locals.aposFetch('/api/v1/article?perPage=5');
const { results } = await response.json();
---
<ul>
  {results.map((article) => <li>{article.title}</li>)}
</ul>
```

The request reaches Apostrophe the same way the page itself does:

* It carries the current request's `host`, so in a multisite project it talks to the site being viewed.
* It carries the current request's cookies, so a logged-in editor sees what their permissions allow.
* A path starting with `/` is prefixed with `aposPrefix` if you configured one. Only the path and query string of
  the URL are used; the request always goes to Apostrophe.
* `method`, `body` and `headers` passed in the second argument work as they do with `fetch`, and your headers
  take precedence.

In a static build there is no visitor request, and `Astro.locals.aposFetch` behaves like the
[`aposFetch`](#other-helper-functions) helper.

## What about Vue, React, SvelteJS, etc.?

While not shown directly in the examples above, **Astro can import components
written in any of these frameworks.** Just use `astro add` to install
the appropriate integration, then `import` your components freely in your
`.astro` files. For complete documentation and examples, see the
[`@astrojs/react` integration](https://docs.astro.build/en/guides/integrations-guide/react/).

In this way, Astro acts as a **universal bridge** to essentially all modern
frontend frameworks.

## A note on production use

For production use, any Astro hosting adapter that supports `mode: 'server'` should
be acceptable. In particular, our [Starter Kit Astro Essentials](https://github.com/apostrophecms/starter-kit-astro-essentials) project comes pre-configured
for the `node` adapter, and includes `npm run build` and `npm run serve`
support to take advantage of that. In `server` mode there is not a great
deal of difference between these and `npm run dev`, but there is less
overhead and less information exposed to the public, so we recommend following
this best practice.

## Static builds

Setting `output: 'static'` in your Astro config switches the integration into static mode. Instead of proxying
requests to Apostrophe at runtime, it fetches everything at build time and writes a plain directory of files you
can host anywhere.

In static mode the integration does not inject the proxy routes at all — there is no server to proxy through — so
`/login` and the admin UI are not available in the published output. Editing continues to happen against your SSR
development site; the static build is what you publish.

Your `[...slug].astro` supplies the list of pages through Astro's `getStaticPaths`:

```js
---
import { getAllStaticPaths } from '@apostrophecms/apostrophe-astro/helpers/server';

export async function getStaticPaths() {
  return getAllStaticPaths({
    aposHost: process.env.APOS_HOST,
    aposExternalFrontKey: process.env.APOS_EXTERNAL_FRONT_KEY
  });
}
---
```

`getAllStaticPaths` fetches the supported locales from Apostrophe, collects URL metadata for each non-private
locale, and returns a flat array of `{ params, props }` entries ready for Astro. Two lower-level helpers are
exported alongside it from the same entry point: `getLocales`, and `getAllUrlMetadata` for a single locale.

If a component needs to behave differently depending on the mode, import `isStaticBuild` from
`@apostrophecms/apostrophe-astro/helpers/server`.

After Astro finishes writing pages, the integration's `astro:build:done` hook writes two more things into the
output directory: literal content declared by your Apostrophe modules (`robots.txt`, `sitemap.xml`, `llms.txt`
and so on) and the attachment files your pages reference. What gets copied is controlled by the
[`staticBuild`](#staticbuild-optional) option and its environment variables. Both steps need `APOS_HOST` and
`APOS_EXTERNAL_FRONT_KEY` to be set at build time and are skipped silently if either is missing.

> [!TIP]
> If your project sets `security.allowedDomains` in `astro.config.mjs`, restrict it to SSR. Astro v6 and v7 read
> request headers during prerendering, which produces a spurious warning for every page built. See
> the [upgrade guide](https://apostrophecms.com/docs/guide/migration/upgrading-apostrophe-astro.html) for the details.

## Output and logging

Everything this integration prints is Astro's output, not Apostrophe's: it runs in the Astro process, so it never travels through the Apostrophe log pipeline and is not affected by the `log` option of your Apostrophe project. Warnings and errors are written to the console with a consistent `[apostrophe-astro]` prefix and are colored only when the terminal accepts color, honoring `NO_COLOR`, `FORCE_COLOR` and `--no-color` like Astro itself.

## Debugging

In most cases, Astro prints helpful error messages directly in the browser
when in a development environment.

The integration writes its resolved configuration to real files under
`node_modules/.apostrophe-astro-config/` (`config.js` and `doctypes.js`) during `astro:config:setup`, and
registers Vite aliases for them. Static builds additionally cache data in `node_modules/.apostrophe-astro-static/`.

If you see an import of `apostrophe-astro-config/config` or `apostrophe-astro-config/doctypes` fail to resolve,
those generated files are missing or stale — most often after switching branches or removing `node_modules`
partially. Reinstall or clear the two directories above and restart the dev server so `astro:config:setup` runs again.

> Earlier versions of this package used private Vite virtual modules named `virtual:apostrophe-config` and
> `virtual:apostrophe-doctypes`. They have been removed. If your project imported either of them directly, see
> the [upgrade guide](https://apostrophecms.com/docs/guide/migration/upgrading-apostrophe-astro.html).

### Widget Render Hook

When using patterns that require per-request initialization (like `AsyncLocalStorage` for request-scoped state), normal page rendering works fine because the page component can run setup code before rendering widgets. However, in edit mode, the widget render endpoint renders widgets directly without any extension point for initialization.

The `onBeforeWidgetRender` hook solves this by providing a function that runs before each widget renders in edit mode.

**Setup**

Using this hook requires two steps: configuring the path in your integration options and creating the hook file.

#### 1. Configure the Integration

Add the `onBeforeWidgetRender` option to your `astro.config.mjs`:
```javascript
// astro.config.mjs
export default defineConfig({
  integrations: [
    apostrophe({
      widgetsMapping: './src/widgets',
      templatesMapping: './src/templates',
      onBeforeWidgetRender: './src/hooks/before-widget-render.js'
    })
  ]
});
```

#### 2. Create the Hook File
```javascript
// src/hooks/before-widget-render.js
/**
 * Runs before rendering each widget in edit mode
 * @param {Object} context.widget - The widget being rendered
 * @param {Object} context.props - Props including global data
 * @param {Object} context.Astro - Astro global object
 */
export default function({ widget, props, Astro }) {
  // Your initialization logic
  console.log('Rendering widget:', widget.type);
}
```
#### Notes

- The hook **only runs in edit mode** (when rendering via `/api/v1/@apostrophecms/area/render-widget`)
- The hook can be synchronous or asynchronous (return a Promise)
- Errors in the hook are logged but don't prevent widget rendering
- The hook receives the same `props` that would be passed to the widget component

## Enabling the `render-area` option to ApostropheCMS REST APIs

In order to enable section template library previews, and also unlock the `?render-area=1` and `?render-area=inline` query parameters to ApostropheCMS REST APIs in general, you'll need to add the following route:

```markup
---
// Place this file in: src/pages/api/apos-external-front/render-area.astro

import AposRenderAreaForApi from '@apostrophecms/apostrophe-astro/components/AposRenderAreaForApi.astro';
---
<AposRenderAreaForApi />
```

This file provides a "bridge" between ApostropheCMS and Astro, allowing ApostropheCMS to "call back" to the Astro project to render the content for a particular area.

Our recently updated starter kits already include this file.

## Enabling the `@apostrophecms/layout-widget` in an existing project
If you are using any of our starter kits, or you are following the integration steps outlined above, you will have the core layout-widget installed. For existing projects you will have a few steps to activate it.

### Backend updates
1. Add `@apostrophecms/layout` to any areas where you will want to add the widget.

By default, the layout widget columns will include the core rich-text, image, and video widgets. If you want any additional widget types, you will have to follow several additional steps:

1. Create a `backend/modules/@apostrophecms/layout-column-widget/index.js` file.
2. Add the following code:
```javascript
export default {
  fields(self, options) {
    return {
      add: {
        content: {
          type: 'area',
          label: 'Main Content',
          options: {
            widgets: {
              // add any project-specific content widgets
              // nesting layout widgets can lead to poor performance
              // or rendering issues
              '@apostrophecms/rich-text': {},
              '@apostrophecms/image': {},
              '@apostrophecms/video': {}
            }
          }
        }
      }
    };
  }
};
```

This file extends the default column widget to define which content widgets editors can add inside each column. Avoid nesting layout widgets inside other layouts to prevent excessive DOM complexity and performance issues.

> [!TIP]
> You can read more about configuring and using the layout-widget in the [documentation](https://apostrophecms.com/docs/guide/core-widgets.html#layout-widget).

### Frontend updates
The `@apostrophecms/apostrophe-astro` package contains templates for the layout widget and column, but like the other widgets, they have to be mapped to the corresponding Apostrophe widgets.

1. Open the `frontend/src/widgets/index.js` file.
2. Import the `layout` and `layout-column` widgets
  ``` javascript
    import LayoutWidget from '@apostrophecms/apostrophe-astro/widgets/LayoutWidget.astro';
    import LayoutColumnWidget from '@apostrophecms/apostrophe-astro/widgets/LayoutColumnWidget.astro';
  ```
3. Map the components in the `widgetComponents` object
  ``` javascript
    export const widgetComponents = {
    ...widgetComponents,
    '@apostrophecms/layout': LayoutWidget,
    '@apostrophecms/layout-column': LayoutColumnWidget
  };
  ```
Once you’ve added these mappings, restart your Apostrophe server and refresh the editor. The layout widget should now appear as an option in any area that includes @apostrophecms/layout.

## Conclusion

This module provides a new way to use ApostropheCMS: as a back end
for modern front end development in Astro. But more than that, it
provides a future-proof bridge to many different front-end frameworks.

Also important, Apostrophe fully maintains the on-page, in-context editing
experience when integrated with Astro, going beyond "side-by-side"
editing experiences to achieve integration close enough that we often
have to look at the address bar to know whether we are looking at
Astro or Apostrophe.

That being said, this integration is also new, and we encourage you
to share your feedback.

## Acknowledgements

Development of this module began with Stéphane Maccari and Clément Ravier of
Michelin. We are grateful for their generous support of ApostropheCMS.
