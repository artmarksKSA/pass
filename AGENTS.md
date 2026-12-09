# Agent notes

## Design skill

This project adopts `design-taste-frontend` from [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) as its design reference.

- Restore it with `npm run skills:install`. The skill files are not committed; `skills-lock.json` pins the source and commit, and the CLI restores them into `.agents/skills/` (agent folders are git-ignored).
- Before UI work read `.agents/skills/design-taste-frontend/SKILL.md` and the references it names for the task (`references/system.md`, `layout-v4.md`, `motion.md`, `copy.md`).
- Apply its house rules where they fit this product: the hero alone on the first screen, equal content edges, a one-time hero entrance, hover and press micro-interactions, real SVG icons, body text at 7:1 contrast.
- Check UI changes with its checker (Chrome or Chromium required; set `CHROME_PATH` when it is not in a standard location):

  ```bash
  node .agents/skills/design-taste-frontend/scripts/consistency.mjs http://localhost:4173/ --widths 1440,390 --quick --profile .taste-skill/chrome-check
  ```

- This app is Arabic/RTL and multi-page. The checker assumes LTR container edges and the skill's own page kit, so `container-edges`, `row-lines`, `one-section`, `section-height` and similar kit-specific FAILs are expected. Fix the real faults it reports (contrast, keyboard focus, overflow, tap size, hero fill) and note the rest.

## Product rules that override the skill

- No horizontal rules anywhere: not in CSS, not in the demo SVG assets.
- Arabic/English switching on the application form, the admin dashboard and the public profile.
- The scanned profile opens with the artist photo or logo and then the bio; it never shows private contact data and carries no join-artist call to action.
