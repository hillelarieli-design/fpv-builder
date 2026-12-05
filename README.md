# FPV Builder

Pick the parts for an FPV drone and know they fit together. Two ways to build:

- **Step by step**: answer a few questions, then pick one part per step. Every list only shows
  parts that work with what you already picked.
- **Describe it**: write (or say) the drone you want, like "a 3 inch DJI cinewhoop", and get a
  complete parts list.

Every price shows the shop it was seen at. There are no buy links and no accounts.

It's a static site: no server, no API keys. Everything runs in your browser.

## Run it locally

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

## Build

```bash
npm run build
```

This writes the whole site to `out/`. Pushing to `main` publishes it on GitHub Pages through
`.github/workflows/pages.yml`.
