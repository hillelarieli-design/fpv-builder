# FPV Builder

**Pick the parts for an FPV drone and know they fit together.**

Building an FPV drone means matching a frame, motors, props, a flight controller, a camera, a
video transmitter, a receiver, a battery, a radio and goggles. Get one size, voltage, plug or
video system wrong and the drone won't fly. FPV Builder checks every part against every other
part for you.

👉 **Use it here:** the site link is in this repository's "About" box, on the right.

It's free. There's no sign-up, nothing to install, and no buy links. Everything runs in your browser.

## How to use it

There are two ways to build. Both use the same list of checked parts.

### Step by step

1. Open **Build** (Step by step).
2. Answer a few quick questions: what matters most to you (price, performance, durability or
   ease), what gear you already have, which video system you want (DJI, Walksnail, HDZero or
   analog), the drone's size, and the battery cells.
3. Pick one part per step. Each list only shows parts that fit what you've already picked, and
   the best match for you is marked **Recommended**.
4. The **Summary** shows your whole parts list, the total price and the fit checks. Parts that
   are already built into another part (like a receiver on a whoop board) are listed as
   **Built in**, so nothing is missing.
5. Use **Copy** to save the list, or share the link to your build.

### Describe it

1. Open **Describe it**.
2. Type or say the drone you want, in your own words. For example:
   - `a 5 inch DJI freestyle drone`
   - `cheap 3 inch toothpick, analog`
   - `an analog whoop. I already have a RadioMaster Pocket`
3. Press **Build it**. You get a complete parts list with every fit check. Typos are fine (it
   reads `5 inhc freestlye` as `5 inch freestyle`). If it can't tell what you mean, it asks.
4. Press **Open in step by step** to change any part.

## About

Each part's facts (sizes, mounting holes, voltages, plugs, video system) come from the shop's or
maker's own listing. The site checks every pair of parts in a build against those facts.

Prices are what each shop showed when the part was checked, so they may have changed since.
Only shops that say they ship worldwide are used.

## Please note

FPV Builder is careful, but it isn't perfect. Before you buy, check each part's own specs, or ask
the shop. We aren't responsible for parts that don't fit, prices that have changed, or anything
you buy from a shop. FPV Builder sells nothing and isn't linked to any shop or brand. Product
names and photos belong to their owners.

Found a part that doesn't fit, or a wrong fact? Please open an
[issue](../../issues) and say which parts.

## For developers

It's a static [Next.js](https://nextjs.org) site: no server and no API keys.

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # writes the whole site to out/
```

Pushing to `main` publishes the site on GitHub Pages through `.github/workflows/pages.yml`.
