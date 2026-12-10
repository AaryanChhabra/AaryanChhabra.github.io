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
- "Mock-ups" means completely different websites, not one page recoloured. Each
  concept differs in: page structure and layout, navigation, hero, how the
  splicing appears, how the CV sections are presented (not just a list),
  typography and colour, and motion.
- Mood: made by a scientist with care. Concepts range from calm and editorial to
  bold and experimental, but never gimmicky. Typography, colour and section
  numbering are chosen per concept; the final choice comes from the lab.
- Text is always readable: the animation never covers text. The splicing model
  stays inside its BOUNDS box (src/hero/model.js); layouts keep text off that area.
- Photography (all concepts): blend it into the design. Use the forest photo
  (photos-src/forest.jpeg) as a faded, atmospheric background section with a soft
  fade into the page and subtle motion, with a "Photography" link to /gallery/ on
  top. It must feel like part of the design, not a plain link.
- Use the frontend-design skill for all visual work. Avoid generic AI-site looks
  (purple gradients, glassmorphism cards everywhere, default Inter).

## 3D concept: splicing animation (the centrepiece)
This is my PhD topic, so scientific accuracy matters; I will check it.
src/hero/model.js is the single source of truth for the biology; every variant
and concept draws its state and never changes the science. Storyboard, driven by
scroll:
1. Pre-mRNA: exon 1 – intron 1 – exon 2 – intron 2 – exon 3 drifts in; exons
   bright, introns dimmer.
2. Recognition: ONE spliceosome cluster per intron (generic, no individual
   snRNPs, no activation step) gathers on the 5' splice site, branch point and
   3' splice site. The intron stands up as an OPEN arch, not yet a loop.
3. Branching (chemical step 1): the branch point attacks the 5' splice site; the
   5' exon is cut free but held nearby; the intron curls shut into a lariat
   (loop + tail) that is still attached to the 3' exon.
4. Exon ligation (chemical step 2): the exons are joined AND the lariat is
   released at the same instant; the lariat then drifts off and fades.
5. Mature mRNA glides on. Interactive: only the middle (cassette) exon is
   clickable; it toggles exon skipping (one lariat removes intron 1 + exon 2 +
   intron 2, giving exon 1 – exon 3).
Sequence rules: exons in CAPITALS, introns in lowercase; each intron is
gu…ag with the branch-point a 18–40 nt upstream of the 3' end and a pyrimidine
tract of 10+ nt before the ag; exon 2 is a multiple of 3 nt.
Labels use plain terms only (exon, intron, splice site, branch point, lariat);
captions are short and readable by a non-biologist.
Concept A (my own idea) extends the story before splicing: an interactive 3D DNA
double helix (drag to rotate, reacts to the cursor, hover highlights bases)
unwinds, a pre-mRNA is made from it, then the splicing plays out step by step,
with the CV sections appearing alongside each stage.

## Mock-ups (important)
I want many options before committing to anything.
- The design lab lives at /lab/ (local preview only, never deployed: it is not in
  vite.config.js's build inputs).
- Round 1 (done, rejected): 7 hero variants + 4 page styles on one shared layout.
  It missed the point: every option was the same page recoloured. The variants in
  src/hero/variants/ may be reused inside concepts.
- Round 2: 5 complete site concepts, each a full page at /lab/a/ to /lab/e/ with
  a small switcher between them. Concept A is mine (see 3D concept). B to E are
  Claude's: as different from A and from each other as possible, all fitting a
  splicing / gene-regulation researcher; at least one bold and experimental, one
  calm and editorial, and one using 3D very differently from A. Speed over
  polish, but each must feel like a real finished website, not a wireframe.
  Real content only.
- Round 3: I pick 1 or 2 concepts; refine those.
- Once I choose, delete the lab page and all unused concepts and variants.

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