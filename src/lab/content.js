// The real site content, read from /index.html (the source of truth), so every
// lab concept shows the same, current text without copying it.
//
//   import { content } from '../../content.js';
//   content.name, content.tagline, content.about (HTML), content.phd, content.positions,
//   content.publications, content.education, content.contact, content.gallery
//
// HTML fields contain only inline markup from index.html (<em>, <strong>).
import pageHtml from '../../index.html?raw';
import photos from '../photos.json';

const doc = new DOMParser().parseFromString(pageHtml, 'text/html');
const $ = (sel, root = doc) => root.querySelector(sel);
const $$ = (sel, root = doc) => [...root.querySelectorAll(sel)];
const text = (el) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const html = (el) => (el?.innerHTML ?? '').replace(/\s+/g, ' ').trim();

function readArticle(article) {
  const desc = $$('p', article).find((p) => !p.querySelector('time'));
  return {
    role: text($('.role', article)),
    lab: text($('.lab', article)),
    org: text($('.org', article)),
    title: text($('h4', article)), // "Role · Lab (Org)", as on the page
    dates: text($('time', article)),
    description: html(desc), // may contain <em>
  };
}

const articles = $$('#research article');

export const content = {
  name: text($('#hero-name')),
  tagline: text($('#hero > h1 + p')),
  about: html($('#about p')),
  phd: readArticle(articles[0]),
  positions: articles.slice(1).map(readArticle),
  publications: $$('#publications li').map((li) => ({
    html: html(li), // authors (with <strong>Chhabra, A.</strong>), year, title, <em>journal</em>
    text: text(li),
    year: (text(li).match(/\((\d{4})\)/) || [])[1] ?? '',
    journal: text($$('em', li).at(-1)),
  })),
  education: $$('#education li').map((li) => ({
    title: text($('h3', li)),
    place: text($$('p', li).find((p) => !p.querySelector('time'))),
    dates: text($('time', li)),
  })),
  contact: $$('#contact li a').map((a) => ({
    label: text(a),
    href: a.getAttribute('href'),
    // the visible address for email, otherwise the label
    display: a.getAttribute('href').startsWith('mailto:') ? a.getAttribute('href').slice(7) : text(a),
  })),
  gallery: { href: '/gallery/', label: 'Photography' },
};

// The forest photo (photos-src/forest.jpeg) for the photography section,
// as responsive sources. Use with <picture> or as a CSS background.
const forest = photos.photographyLink[0];
const set = (ext) => forest.sizes.map((w) => `${forest.path}${forest.name}-${w}.${ext} ${w}w`).join(', ');
export const forestPhoto = {
  width: forest.width,
  height: forest.height,
  avif: set('avif'),
  webp: set('webp'),
  jpg: set('jpg'),
  src: `${forest.path}${forest.name}-1600.jpg`,
  largest: `${forest.path}${forest.name}-2400.jpg`,
  // <picture> markup; alt="" because the section's link text names the link
  picture({ sizes = '100vw', className = '', loading = 'lazy' } = {}) {
    return `<picture class="${className}">
      <source type="image/avif" srcset="${this.avif}" sizes="${sizes}" />
      <source type="image/webp" srcset="${this.webp}" sizes="${sizes}" />
      <img src="${this.src}" srcset="${this.jpg}" sizes="${sizes}" width="${this.width}" height="${this.height}" alt="" loading="${loading}" decoding="async" />
    </picture>`;
  },
};
