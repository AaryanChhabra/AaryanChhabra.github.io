# Aaryan Chhabra: personal website redesign

## Who this is for
Personal academic website for Aaryan Chhabra, PhD candidate in the School of
Biological Sciences, Monash University. Research: gene regulation and RNA splicing.
Audience: other researchers, potential PIs and collaborators, recruiters, friends.
It should feel like a scientist made it with care: editorial, calm, a little playful,
never gimmicky.

## Current site (do not break it)
The live site is plain HTML/CSS in `docs/`, published by GitHub Pages from the
`main` branch, `/docs` folder.
- docs/index.html, docs/style.css: main page
- docs/gallery/index.html and docs/gallery/photos/: photography page
- docs/assets/profile.jpg: profile photo
- docs/Images/: icons (LinkedIn, Google Scholar, X) and one photo
- `_config.yml` and `README.md` in the repo root are left over from an older Jekyll
  version. Leave them alone unless I ask.
- Do NOT edit, move or delete anything in `docs/` until the switch-over (see Deployment).
  Copy from it; never change it.

## Content
- docs/index.html and docs/gallery/index.html are the source of truth for all text,
  links and images: About, Education, Research Experience, Publications, contact links.
- Do NOT invent or rewrite facts, dates, titles, publications or affiliations.
  If content is missing, leave a clearly marked placeholder and tell me.
- You may tighten wording for the web, but show me before/after for any bio text.
- Exception: the "Current PhD work" description in Research is new text I wrote
  (it is not in docs/). Keep it word for word as it is in index.html.
- Reuse my real images (gallery photos, and the Photography link photo once I
  provide it), not stock placeholders.
- No profile photo anywhere on the new site.

## Site map
1. Hero: name, one-line description, the 3D centrepiece, scroll cue
2. About
3. Research (current PhD work + past positions, presented as projects, not a CV list)
4. Publications
5. Education / timeline
6. Photography link: a single link to /gallery/ with one photo as its visual
   (a misty, cloudy mountain forest photo I will provide; a clearly marked
   placeholder until then)
7. Contact: email, LinkedIn, Google Scholar, X (take links from the current site)
Separate page: /gallery/ (photography)

## Design direction
- References: designercrops.org [TODO: add the sections I liked from other sites]
- Mood: editorial and scientific; numbered sections (01, 02, ...); generous whitespace
- Typography: serif display font for headings + clean sans for body [TODO: confirm]
- Colours: [TODO: light paper theme / dark theme / both]
- Use the frontend-design skill for all visual work. Avoid generic AI-site looks
  (purple gradients, glassmorphism cards everywhere, default Inter).

## 3D concept: splicing animation (the centrepiece)
This is my PhD topic, so scientific accuracy matters; I will check it.
Storyboard, driven by scroll:
1. Pre-mRNA: a strand of particles drifts in; exons bright, introns dimmer.
2. Recognition: particle clusters gather at the 5' splice site, branch point and
   3' splice site (the spliceosome assembling).
3. Lariat: the intron loops out and is released.
4. Ligation: the exons join and the mature mRNA glides away.
5. Interactive: clicking an exon skips it and a different mRNA forms
   (alternative splicing / splice-site choice).
The animation supports the content; text stays readable at all times.

## Mock-ups (important)
I want many options before committing to anything.
- Build a design lab page at /lab/ (local preview only, never deployed) with a
  floating "Mock options" panel to switch between variants live, like
  designercrops.org.
- Round 1: 6 to 8 rough variants of the splicing hero in clearly different visual
  styles, for example: particles, glossy 3D ribbon, hand-drawn line art, minimal
  2D lines, molecular surface, dots/halftone. Rough is fine; speed over polish.
- Round 2: I pick 2 or 3; refine those with variations in colour and motion.
- Also make 3 to 4 page-style variants (font pairings and colour palettes, e.g.
  light paper, warm, dark) switchable in the same panel.
- Once I choose, delete the lab page and all unused variants.

## Project layout (new site)
- New Vite project in the repo root: index.html, gallery/index.html, src/, public/,
  package.json, vite.config.js (multi-page build: main page + gallery).
- Photo originals live in photos-src/ (not deployed): the gallery photos in
  photos-src/gallery/ (copied from docs/gallery/photos/), and the Photography link
  photo, also in photos-src/, once I provide it.
- `npm run images` (scripts/optimise-images.mjs) generates optimised versions into
  public/gallery/photos/ (git-ignored) and writes their sizes to src/photos.json.
  It runs automatically before `npm run dev` and `npm run build`.
- .gitignore must include: node_modules/, dist/, .DS_Store

## Tech stack
- Vite, vanilla JavaScript, no React
- three.js for 3D, GSAP + ScrollTrigger for scroll animation, Lenis for smooth scroll
- Ask before adding any other dependency.

## Constraints
- Mobile first. On phones and low-power devices, use a lighter 3D scene or a static
  fallback image. Cap device pixel ratio at 2.
- Respect prefers-reduced-motion: no scroll-jacking or heavy animation when set.
- Fast: lazy-load 3D and images; target a Lighthouse performance score of 90+.
- Accessible: semantic HTML, alt text on all images, keyboard navigable, good contrast.
- No analytics, trackers or cookies.

## Photography page (/gallery/)
- For now, keep it as the current plain, unstyled page. I will design it separately
  later, so do not style it or change it as part of the main-site steps.
- When I design it: images are the focus: no 3D, minimal chrome, same fonts and colours as the main site.
- Masonry or editorial grid, lightbox on click, keyboard arrows to navigate.
- Optimised images: AVIF/WebP in several sizes with srcset, plus width/height
  attributes to avoid layout shift.

## Deployment
- All work happens on the `redesign` branch. Never push to or merge into `main`
  without asking me. I commit and push using GitHub Desktop; you may commit on
  `redesign` but do not push.
- Add a GitHub Actions workflow (.github/workflows/deploy.yml) that runs the Vite
  build and deploys dist/ to GitHub Pages. Trigger: push to main, plus manual run
  (workflow_dispatch).
- Switch-over, only when I say the new site is ready. Walk me through it in this order:
  1. Merge `redesign` into `main` via a pull request. The live site stays on the old
     version because Pages still serves /docs. A failed first workflow run is expected.
  2. I change Settings > Pages > Source to "GitHub Actions".
  3. I re-run the deploy workflow from the Actions tab.
  4. Once I confirm the new live site works, remove docs/ and _config.yml in a
     separate commit.

## How to work with me
- Plan before coding for anything bigger than a small fix; wait for my OK.
- Build in small steps and commit after each working step with a clear message.
- After visual changes, check the page with the Playwright screenshot tool
  (desktop and phone widths) before telling me it is done.
- Explain choices briefly in plain language; I am a biologist, not a web developer.

## Commands
- npm install      (install dependencies)
- npm run dev      (local preview at http://localhost:5173)
- npm run build    (production build into /dist)
- npm run preview  (preview the production build)