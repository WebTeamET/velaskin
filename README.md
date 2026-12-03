# Vela Skin

Shopify theme for velaskin, built on a customised fork of Shopify's Dawn theme. Custom sections are prefixed `custom-` / `ctm-`, and utility styling is generated with Tailwind CSS v4.

## Requirements

- Node.js and npm
- [Shopify CLI](https://shopify.dev/docs/api/shopify-cli) (`shopify`)
- Access to the store's Shopify admin

## Setup

```bash
npm install
```

This also installs the Husky git hooks. The pre-commit hook runs `lint-staged` (ESLint and Prettier on staged files) and then `shopify theme check`.

## Development

```bash
# Preview the theme against the store with live reload
shopify theme dev

# Build Tailwind (css/application.css -> assets/application.css.liquid).
# Note: this script runs in watch mode (-w) and keeps running until stopped.
npm run build
```

`assets/application.css.liquid` is generated output. Edit the sources in `css/` and rebuild instead of editing it by hand.

## Development workflow

This project was built with [Claude](https://claude.com/claude-code) (Anthropic's AI coding assistant) using a Claude skill that converts Figma designs into Shopify theme sections, and every section was then quality-checked by Claude before delivery.

1. **Analyse the design.** Claude reads the whole Figma file and records the design details (layout, spacing, typography, colours, breakpoints) in a project brief.
2. **Build sections.** Sections are generated from that brief, following the theme's conventions: Dawn base, `custom-` / `ctm-` section prefixes, and Tailwind CSS for styling.
3. **QA with Claude.** When a section is finished, Claude compares the built section with its live Figma design at desktop, tablet and mobile widths. It checks layout, spacing, typography, colours, media, content, interactions, accessibility and performance, and logs each real mismatch as one issue in the team's QA sheet.
4. **Fix and re-check.** Each logged issue is fixed in the code, verified, and marked fixed in the sheet. QA is then re-run from scratch on the whole section and repeated until a full pass finds no differences from the design.
5. **Automated checks.** Before delivery the code is checked with ESLint, Prettier, `npm audit` and `shopify theme check` (see [Quality checks](#quality-checks) and [Continuous integration](#continuous-integration)).
6. **Deliver.** The reviewed theme is pushed to an unpublished theme for final human review and then published (see [Deployment](#deployment)).

QA is a separate, deliberate step. It runs only when requested and never as part of development itself. A developer still reviews and approves all AI-assisted changes before they go live.

## Quality checks

```bash
shopify theme check   # Liquid / theme linting (rules in .theme-check.yml)
npm run lint          # ESLint
npm run format        # Prettier
```

## Project structure

| Folder       | Contents                                         |
| ------------ | ------------------------------------------------ |
| `layout/`    | `theme.liquid` and `password.liquid`             |
| `sections/`  | Page sections, including the `custom-*` sections |
| `snippets/`  | Reusable Liquid partials                         |
| `templates/` | JSON templates and customer account templates    |
| `assets/`    | Theme JavaScript, CSS, fonts and icons           |
| `css/`       | Tailwind source files                            |
| `config/`    | Theme settings schema and saved settings         |
| `locales/`   | Translations                                     |

## Third-party scripts and security notes

| Script                    | Where                                | Purpose                  | Notes                                                                                 |
| ------------------------- | ------------------------------------ | ------------------------ | ------------------------------------------------------------------------------------- |
| Swiper 11.2.10            | `layout/theme.liquid` (jsDelivr CDN) | Sliders                  | Version pinned; JS is loaded with a Subresource Integrity hash.                       |
| ShopMy affiliate tracking | `layout/theme.liquid` (end of body)  | Affiliate click tracking | Unversioned third-party script, so it cannot carry an integrity hash. Loaded `async`. |
| Shopify standard events   | `layout/theme.liquid` (Shopify CDN)  | Shopify analytics        | Provided by Shopify.                                                                  |

Conventions:

- Escape any merchant- or customer-supplied value printed into HTML with `| escape` (names, emails, authors, form values).
- Links using `target="_blank"` must include `rel="noopener noreferrer"`.
- Do not commit credentials or API keys; use Shopify CLI authentication and git-ignored `.env` files.
- `theme-check-disable` is only used for font preloads in `layout/` (a font preload needs `crossorigin`, which `preload_tag` does not support). Do not add new disables without a comment explaining why.

Known theme-check warnings: two `LiquidComplexity` warnings (`sections/main-product.liquid`, `snippets/facets.liquid`) and four `RemoteAsset` warnings (the third-party scripts above).

## Continuous integration

`.github/workflows/ci.yml` runs ESLint, Prettier, `npm audit` and `shopify theme check` on every pull request.

## Deployment

The theme is synced with Shopify (commits such as "Update from Shopify for theme Vela Skin" come from the theme editor / GitHub integration). Push changes with `shopify theme push` to a development or unpublished theme and test them before publishing to the live theme.
