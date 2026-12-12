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
  (it is not in docs/). Keep it word for word. It is not on the Reel page for now;
  the exact text is in the git history of index.html (before commit dcbb627).
- The Reel page's wording comes from Claude Design's Idea 14 and I approved it
  as is (including the shortened "Also worked on" lines and author lists).
- Reuse my real images (gallery photos, the landscape photos in photos-src/),
  not stock placeholders.
- No profile photo anywhere on the new site.

## Site map
Chosen design: "Reel", an exact copy of the Claude Design page
"Noodle website/Aaryan's interactive portfolio redesign-project/Idea14-ReelPrimer.dc.html"
(my reference; do not edit that folder), now the main page (index.html).
Basic, fun to play with, for a general audience; plain language.
1. Hero: big name, tagline, short about, LinkedIn and Email links, and the 3D
   film strip running across the screen (cursor runs it, click flicks it)
2. A sticky scroll story in five steps: recipe book -> working copy (a copier
   light sweeps the strip) -> the copy comes with filler (introns) -> splicing
   cuts the filler out (the filler frames tumble away, scenes taped together) ->
   six letters tell the cell where to cut (gold "✂ GUAAGU" tags), then four key
   numbers from the paper and its link
3. Education
4. Also worked on (research experience, one line each)
5. Publications, all
6. Footer: a slowly moving strip of my landscape photos as film frames, a big
   "Photography ↗" link to my Unsplash (https://unsplash.com/@aaryanchhabra),
   and LinkedIn, Google Scholar and Email links
No other pages: the /gallery/ page was removed (photography lives on Unsplash).

## Design direction
- References: designercrops.org [TODO: add the sections I liked from other sites]
- "Mock-ups" means completely different websites, not one page recoloured. Each
  concept differs in: page structure and layout, navigation, hero, how the
  splicing appears, how the CV sections are presented (not just a list),
  typography and colour, and motion.
- Mood: made by a scientist with care. Concepts range from calm and editorial to
  bold and experimental, but never gimmicky. Typography, colour and section
  numbering are chosen per concept; the final choice comes from the lab.
- Text is always readable. On the Reel page the film strip may run behind the
  hero name (as in the original), but in the story it sits in the gap between
  the step text and the numbers and never runs through them.
- The Reel page keeps its frame labels ("EXON 1", "INTRON", "✂ CUT") and the
  "✂ GUAAGU" tags (RNA letters: U, never T). Earlier rounds had a no-annotation
  rule; I chose the labelled original.
- Photography: my photos are part of the design (the footer film strip), not a
  plain link.
- Use the frontend-design skill for all visual work. Avoid generic AI-site looks
  (purple gradients, glassmorphism cards everywhere, default Inter).

## 3D concept (the centrepiece)
This is my PhD topic, so scientific accuracy matters; I will check it.
Chosen (Reel): src/reel.js draws the RNA as a reel of film (exon frames are
painted scenes, introns are grey filler frames), driven by the scroll progress
that src/main.js computes. It is loaded after the page is up, is lighter on
phones, stands still under reduced motion, and the page works without it.
The rounds below are archived; their code was removed (see git history).
Strings round: the hero and story are one "string" (the RNA) that
reacts to the cursor; each mock draws the string differently (not a noodle).
src/lab/strings/story.js holds the biology (the round 1-2 storyboard below,
simplified: one intron, one generic spliceosome cluster on the open arch,
lariat still attached to the downstream exon after step 1, exons joined and
lariat released at the same instant), then two competing cut points where the
better six letters win. Text and numbers in src/lab/strings/copy.js (numbers from
the paper). No annotation in the 3D.
Round 3: every mock opens with an interactive DNA helix (drag to turn,
reacts to the cursor, hover highlights), each mock in a different helix style.
On scroll the helix unwinds into a strand and the page tells the story of my paper
"A basic framework to explain splice-site choice in eukaryotes" (Dent et al.
2025, Nature Communications, doi:10.1038/s41467-025-63622-9) as 3D schematics:
many candidate sites -> measuring every site's usage (767,199 sites, 39,734 genes,
Arabidopsis, Drosophila, humans) -> >130,000 GWAS -> mostly cis (78-91%) ->
the hexamer ranking rule (~71% of donor, ~60% of acceptor choices) -> 60-85%
across 25 eukaryotes -> swapping hexamers rewrites splicing (reporter).
The text lives in src/lab/framework/copy.js and the scenes in
src/lab/framework/story.js; numbers must come from the paper, and scene values
are illustrative shapes, not data.
Round 1-2 splicing animation (concepts A-E):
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
- The design lab lived at /lab/ (local preview only, never deployed: it was not in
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
- Round 3: I liked concept A most. Mocks F-I at /lab/f/ to /lab/i/ all
  start with the helix in different styles (F porcelain ribbon, G particles,
  H molecular model, I line engraving), share one page shell and story
  (src/lab/framework/), and differ in helix style, how the story scenes are
  drawn, layout, type and colour.
- Strings round (current): I liked the Claude Design "Lariat" page (Noodle
  website/). Mocks J-O at /lab/j/ to /lab/o/ keep its layout, look and copy
  exactly (shared shell in src/lab/strings/) and differ only in the string:
  J light particles, K beads, L ribbon, M rope, N chalk, O chain.
- Chosen: Claude Design Idea 14 "Reel · Primer" (mock P), copied exactly and
  made the main page. The lab and all mocks were then deleted (git history has them).

## Project layout (new site)
- Vite project in the repo root: index.html, src/, public/, package.json,
  vite.config.js (one page).
- Photo originals live in photos-src/ (not deployed): the landscape photos for
  the footer film strip (photos-src/DSCF*). photos-src/gallery/ and forest.jpeg
  are no longer used.
- index.html holds all the text; src/main.js (story steps), src/reel.js (3D),
  src/styles.css, src/fonts/ (self-hosted Bebas Neue, Courier Prime, Inter Tight).
- `npm run images` (scripts/optimise-images.mjs) generates optimised versions into
  public/photos/ (git-ignored) and writes their sizes to src/photos.json.
  It runs automatically before `npm run dev` and `npm run build`.
- .gitignore must include: node_modules/, dist/, .DS_Store

## Tech stack
- Vite, vanilla JavaScript, no React
- three.js for 3D (GSAP and Lenis were removed; the Reel page does not use them)
- Ask before adding any other dependency.

## Constraints
- Mobile first. On phones and low-power devices, use a lighter 3D scene or a static
  fallback image. Cap device pixel ratio at 2.
- Respect prefers-reduced-motion: no scroll-jacking or heavy animation when set.
- Fast: lazy-load 3D and images; target a Lighthouse performance score of 90+.
- Accessible: semantic HTML, alt text on all images, keyboard navigable, good contrast.
- No analytics, trackers or cookies.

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