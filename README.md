# 3D print studio website

A website for a 3D printing service: an instant quote tool that reads a 3D file in the browser, a colour lab with
every colour and finish shown on a turning 3D part, a colour mixer, and pages for pricing, materials, design advice,
example work, business customers and contact.

It is a static site with no dependencies. One script builds it from two settings files. It sets no cookies and loads
nothing from third parties.

**Status: preview.** The business name, contact details and prices are examples, and the privacy and terms pages are
drafts. The hosted copy says so at the top of every page and asks search engines to leave it out of their results.

Hosted preview: https://lcollinsuk-tech.github.io/3d-print-website/

## Change the content

| File | What it holds |
| --- | --- |
| `site.config.mjs` | Business name and contact details, prices, materials, delivery, lead times, offers, example work |
| `colours.config.mjs` | Every colour and finish, one row per colour |
| `build.mjs` | The page text and layout |
| `src/` | Styles and the scripts that run in the browser: 3D drawing, quote tool, colour lab, motion |

Values marked `PLACEHOLDER` in the settings files are examples. Replace them before launch.

## Build and preview

Needs a current version of [Node.js](https://nodejs.org) (built and tested on version 26). There is nothing else
to install.

```
node build.mjs
node serve.mjs
```

The first command writes the finished site to `dist/`. The second serves it at http://localhost:4173, to this
computer only.

```
node tests/colour.test.js
```

runs the checks on the colour maths.

## Hosting

Every push to `main` builds the site and puts it on GitHub Pages. The steps are in `.github/workflows/pages.yml`.
In a copy of this repository, first choose "GitHub Actions" as the source under Settings, Pages.

`dist/` is plain files, so it can go on any web host instead. Two settings change what the build writes:

- `SITE_URL` builds for another address without editing the settings file. Canonical links, the sitemap and the
  links on the "page not found" page use it.
- `DRAFT=1` marks the copy as a draft: every page shows a notice that the details are examples and asks search
  engines to leave it out of their results.

In PowerShell:

```
$env:SITE_URL = "https://www.your-address.co.uk"; $env:DRAFT = "1"; node build.mjs
$env:SITE_URL = $null; $env:DRAFT = $null
```

The second line clears the settings again. Without it, later builds in the same window keep using them.

In Git Bash, macOS or Linux:

```
SITE_URL=https://www.your-address.co.uk DRAFT=1 node build.mjs
```

## Before launch

1. Replace every `PLACEHOLDER` in `site.config.mjs`, and check the colours and stock in `colours.config.mjs`.
2. Check that every promise listed at the top of `site.config.mjs` is true for the business. The pages state them
   as fact.
3. Replace the draft privacy and terms pages with real text.
4. Add reviews and case studies only if they are real. Empty lists hide those sections.
5. Remove the `DRAFT` line from `.github/workflows/pages.yml`. That takes the preview notice off the pages and
   lets search engines list the site.
