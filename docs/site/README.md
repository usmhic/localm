# The project website

The site published to GitHub Pages, in two parts:

- **The pitch**, at `/fr/`, `/en/`, `/ar/` and `/es/`: what the project is for, who it serves, how it
  can earn and what comes next. This is the page to share; the root address sends each visitor to
  their language.
- **The technical pages**, in English only and linked from the end of the pitch: `/tech/`,
  `/contribute/`, `/ai/` (getting started with an AI coding assistant), `/docs/` (every guide of this
  repository) and the API reference.

It is static HTML made by a small Node script, with no framework.

```sh
npm ci
npm run dev      # http://localhost:4321, rebuilds when a file changes
npm run build    # writes dist/ and checks every link, picture and translation
```

`.github/workflows/pages.yml` builds it on each pull request that touches the documentation, and
publishes it when the change reaches `main`.

## What to change where

| To change                                | Edit                                              |
| ---------------------------------------- | ------------------------------------------------- |
| A guide                                  | The Markdown file in `docs/`, as usual            |
| Words of the pitch                       | `content/fr.mjs`, `en.mjs`, `ar.mjs` and `es.mjs` |
| Words of the technical pages             | `content/tech.mjs`                                |
| Layout of the pitch                      | `pitch.mjs`, `pitch.css`                          |
| Guides in the menu, commands, tech names | `site.mjs`                                        |
| API reference                            | The OpenAPI file named in `site.mjs`, if any      |
| Contact link, sources of the figures     | `site.mjs`                                        |
| Colours, typefaces, opening animation    | `theme.css`, `theme.mjs`, `theme.js`              |
| Screenshots                              | `shots.mjs`, then `npm run screenshots`           |
| Pictures of shared links                 | `npm run build && npm run share`                  |
| The address                              | See below                                         |

The build fails when a language lacks a text of the pitch that another one has. Every figure of the
market section names its source: update both together.

The other files (`build.mjs`, `check.mjs`, `pages.mjs`, `parts.mjs`, `ui.mjs`, `base.css`, `base.js`,
`screenshots.mjs`, `share.mjs`) are the site's engine: they hold no words or colours of this project.

## Screenshots

They are taken from the running app with its demo data, in the four languages. Start the app as
`shots.mjs` says, then:

```sh
npx playwright install chromium
npm run screenshots
```

## The address

The site is published at GitHub's own address, `https://usmhic.github.io/<repository>/`, which needs
no setting beyond **Settings → Pages → Source: GitHub Actions**.

To use a custom domain one day:

1. Put it in a file named `CNAME` at the root of the repository, not in this folder. The build copies
   it into the site and uses it for canonical links and the sitemap.
2. At your DNS provider, add a `CNAME` record from the domain to `usmhic.github.io`.
3. In **Settings → Pages**, enter it under **Custom domain** and, once the certificate is ready, tick
   **Enforce HTTPS**. Sites published by a workflow need this step: GitHub does not read the file.
