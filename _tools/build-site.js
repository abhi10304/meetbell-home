#!/usr/bin/env node
// Builds Meetbell's website: the pages in _src/ are written, filled in, to the repository root, which GitHub Pages
// publishes as it is (Jekyll skips folders starting with "_", so _src/ and _tools/ are never served).
//
// Why a build at all: every absolute address the site needs (canonical links, og:url, the sitemap, robots.txt,
// llms.txt, JSON-LD) comes from ONE value, `siteUrl` in _src/site.config.json, so the home domain is the only
// address search engines are told about. Sources write tokens instead of facts:
//   %SITE_URL%       the site's address (ends in "/")
//   %MS_STORE% %MAC_STORE% %WINGET%   the two store pages and the winget line (the plain addresses: structured data,
//                                     llms.txt)
//   %SEND_HREF%      the phone's "Send the link to my computer": an e-mail with the site's address (phoneSend below)
//   %MS_STORE_LINK%   the Microsoft Store page with the site's campaign ID (?cid=site, config.msStoreCampaign), for every
//                     link a visitor clicks, so Partner Center counts the site's page views and installs; the Mac's link
//                     stays plain (Apple's campaign links are made in App Store Connect)
//   %WIN_VERSION% %MAC_VERSION%       what each store has today (config.winVersion / macVersion, or winNext / macNext's
//                                     version once its live is true: the switch to flip when the store publishes it)
//   %WIN_SOON% %WIN_SOON_NOTE%        as %MAC_SOON% %MAC_SOON_NOTE% below, for the Microsoft Store (config.winNext)
//   %MAC_SOON% %MAC_SOON_NOTE% %MAC_NEXT% %MAC_NEXT_STATUS%   while macNext.live is false: " (1.1.4 coming soon)",
//                                     "; 1.1.4 is coming soon", "1.1.4", "coming soon to the Mac App Store"; once it is
//                                     true: "", "", "1.1.4", "on the Mac App Store"
//   %STORES_LINE%                     What's new's first line: "Both stores have Meetbell 1.1.4; 1.2.0 is coming soon.", or
//                                     one sentence a store when their versions differ (storesLine)
//   %LANG_COUNT% %LANGUAGES_JSON%     the app's languages (count, and a JSON list of codes for inLanguage)
//   %FESTIVALS%      how many festivals the app dresses up for (config.festivals; app/backend/logic/themes.js, New Year's
//                    Eve and Day counted once, Makar Sankranti, Pongal and Lohri one): a number, or one per version
//                    like services ({ "1.1.4": 25, "1.2.0": 40 }), the Windows version the site names
//   %SERVICES% %SERVICE_NAMES%        the meeting services the app recognises besides Teams, Zoom, Meet, Webex and
//                                     Slack, in the Windows version the site names (config.services[version]: the
//                                     names from app/backend/logic/platforms.js; their count, and the names in a line)
//   %UPDATED% %UPDATED_LONG%          when the site was last updated (ISO, and in words): config.updated, or the
//                                     newest page date if that is later
//   %MODIFIED% %MODIFIED_LONG%        when THIS page's text last changed (its dateline, its sitemap lastmod)
//   %CHECKED% %CHECKED_LONG%          when other products' facts were last checked on their own pages: this page's
//                                     date in config.competitorsCheckedOn, else config.competitorsChecked
//   %COMPARE_YEAR%   the year in the comparisons' titles and h1 (config.compareYear): change it after re-checking the
//                    rivals in January
//   %SENTENCE%       the one sentence that says what Meetbell is (llms.txt, About, the Organization data, listings)
//   %RIVAL_<ID>_<FIELD>%   other products' facts, typed once (config.rivals: name, price, platforms, calendars, any
//                    other text, the page they come from and the day it was read; CHECKED_LONG in words), so a price
//                    that changes is changed in one place for every comparison page
//   %CLIP_<ID>% %VIDEO_<ID>%   a flight clip's figure and its VideoObject (config.clips, clipVars below)
//   %MAC_SHARE%      what a Mac's screen shares show of the planes (config.macShare): one wording for every page, since
//                    macOS 15's sharing apps show them whatever the app asks
//   %ORG_JSONLD%     the Organization (Meetbell, #org): its logo, that sentence, the maker as founder, and sameAs the
//                    brand's own profiles (config.profiles) and both store pages; the app's and every article's publisher
// A version's new features are written ahead, between <!--next--> and <!--/next--> (shown once winNext.live is true; what
// they replace between <!--now--> and <!--/now-->), and the Mac's between <!--mac-next--> / <!--mac-now--> (macNext.live),
// so the day a store publishes a version, one config change makes every page say it.
// The parts every page shares, or that must equal what the page shows, are made, never typed twice:
//   %HEAD% %HEADER% %FOOTER%   _src/_layout/{head,header,footer}.html (the header marks the page you are on)
//   %STYLESHEET%               the page's one stylesheet: style.css, or the file config.stylesheets names for it
//                              (the home's scroll world is home.css, so no other page carries it)
//   %SOCIAL%                   Open Graph and Twitter tags from the page's own title, description and canonical,
//                              with img/og-<page>.jpg (img/og.jpg when a page has none), described by the page's
//                              og-alt, or for a card _tools/make-og.js made (config "og"), by its own headline
//   %BREADCRUMB_JSONLD%        BreadcrumbList from the page's visible breadcrumb
//   %ARTICLE_JSONLD%           Article from the page's h1, description and visible "Updated" date
//   %FAQ_JSONLD%               FAQPage from the questions the page shows (<details class="qa">) and their answers
//   %LLMS_PAGES%               (llms.txt) one line per indexable page
// Each indexable page's date is kept in _src/lastmod.json with a fingerprint of the text it shows (title, description,
// main): a page whose text is the same keeps its date, a page whose text changed gets today's, so the sitemap's
// lastmod (and the dateline) moves only for pages that really changed. `node _tools/build-site.js` writes the record;
// --check names a page whose text changed since it was dated.
// It also writes sitemap.xml (every indexable page) and llms-full.txt (every indexable page's text), the scripts
// config.bundles joins, and the stylesheets config.styles lists, from _src without their comments (the home's
// home.css: its comments were a third of the bytes its first paint waits for).
// style.css, img/, CNAME and the search engines' key file live at the root and are not touched.
//
// Zero dependencies.
//   node _tools/build-site.js            write the pages at the root
//   node _tools/build-site.js --check    exit 1 when a published file differs from a fresh build
//   node _tools/build-site.js --out <dir>
const fs = require('fs');
const os = require('os');
const path = require('path');
const OG = require('./make-og.js');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, '_src');
const LAYOUT_DIR = '_layout';
const LASTMOD = 'lastmod.json';
const NOT_PUBLISHED = new Set(['site.config.json', 'README.md', LASTMOD]);
const TEXT_EXT = new Set(['.txt', '.xml']);
const GENERATED = new Set(['SOCIAL', 'BREADCRUMB_JSONLD', 'ARTICLE_JSONLD', 'FAQ_JSONLD', 'LLMS_PAGES']);
const TOKEN = /%[A-Z][A-Z0-9_]*%/g;
const AUTHOR = 'Abhishek Johri';

const toLf = (text) => text.replace(/\r\n/g, '\n');

function readConfig(srcDir = SRC) {
  return JSON.parse(fs.readFileSync(path.join(srcDir, 'site.config.json'), 'utf8'));
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function longDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const VERSION = /^\d+\.\d+\.\d+$/;
function checkConfig(config) {
  const { siteUrl } = config;
  let u;
  try {
    u = new URL(siteUrl);
  } catch (e) {
    throw new Error(`build-site: siteUrl "${siteUrl}" is not an address.`);
  }
  if (u.protocol !== 'https:') throw new Error(`build-site: siteUrl must use https: ${siteUrl}`);
  if (u.search || u.hash) throw new Error(`build-site: siteUrl must not have a query or #fragment: ${siteUrl}`);
  if (!siteUrl.endsWith('/')) throw new Error(`build-site: siteUrl must end with "/": ${siteUrl}`);
  for (const k of ['msStoreUrl', 'macStoreUrl']) {
    if (!/^https:\/\/[^\s"<>]+$/.test(config[k] || '')) throw new Error(`build-site: ${k} must be an https address.`);
  }
  if (config.msStoreCampaign !== undefined && !/^[A-Za-z0-9_-]{1,100}$/.test(config.msStoreCampaign)) throw new Error('build-site: msStoreCampaign must be a campaign ID of up to 100 letters, digits, - or _.');
  if (!/^winget install \S+/.test(config.winget || '')) throw new Error('build-site: winget must be a "winget install …" line.');
  for (const k of ['updated', 'competitorsChecked']) {
    if (!ISO_DATE.test(config[k] || '')) throw new Error(`build-site: ${k} must be a YYYY-MM-DD date.`);
  }
  for (const [page, d] of Object.entries(config.competitorsCheckedOn || {})) {
    if (!/^[a-z0-9-]+\.html$/.test(page) || !ISO_DATE.test(d || '')) throw new Error(`build-site: competitorsCheckedOn: "${page}" needs a YYYY-MM-DD date.`);
  }
  for (const [id, c] of Object.entries(config.clips || {})) {
    if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error(`build-site: clips: "${id}" must be a lower-case name.`);
    for (const [k, re] of [['webm', /^video\/[\w-]+\.webm$/], ['mp4', /^video\/[\w-]+\.mp4$/], ['poster', /^img\/[\w-]+\.(webp|jpg)$/], ['uploadDate', ISO_DATE], ['duration', /^PT\d+S$/]]) {
      if (!re.test(c[k] || '')) throw new Error(`build-site: clips.${id}.${k} is missing or not in its form.`);
    }
    for (const k of ['label', 'caption', 'name']) if (!c[k] || /["<>]/.test(c[k])) throw new Error(`build-site: clips.${id}.${k} must be plain words.`);
    // where the app ran when it was recorded (SW2-3: a Mac look recorded on Windows must never say "on a Mac")
    if (!['windows', 'mac'].includes(c.recordedOn)) throw new Error(`build-site: clips.${id}.recordedOn must be "windows" or "mac".`);
    if (!(c.width > 0 && c.height > 0)) throw new Error(`build-site: clips.${id} needs its width and height.`);
  }
  for (const k of ['winVersion', 'macVersion']) {
    if (!VERSION.test(config[k] || '')) throw new Error(`build-site: ${k} must be a version like 1.2.3.`);
  }
  for (const k of ['winNext', 'macNext']) {
    if (config[k] === undefined) continue;
    const n = config[k];
    if (!n || !VERSION.test(n.version || '') || typeof n.live !== 'boolean') throw new Error(`build-site: ${k} must be { "version": "1.2.3", "live": true | false }.`);
    if (n.date !== undefined && !ISO_DATE.test(n.date)) throw new Error(`build-site: ${k}.date must be a YYYY-MM-DD date.`);
  }
  // Features, What's new, the FAQ and llms.txt describe a Mac in the same words as a PC: flip both stores' switches in
  // one build, once both stores show the version (until then the pages say "coming soon", which is true).
  if (config.winNext && config.macNext && config.winNext.live !== config.macNext.live && !config.splitRelease) {
    throw new Error('build-site: winNext.live and macNext.live must change together (both stores show the version), or set "splitRelease": true on purpose.');
  }
  for (const [id, r] of Object.entries(config.rivals || {})) {
    if (!/^[a-z0-9]+$/.test(id)) throw new Error(`build-site: rivals: "${id}" must be lower-case letters and digits.`);
    for (const f of ['name', 'price', 'platforms', 'calendars']) if (typeof r[f] !== 'string' || !r[f].trim() || /[<>%]/.test(r[f])) throw new Error(`build-site: rivals.${id}.${f} must be plain text.`);
    if (!/^https:\/\/[^\s"<>]+$/.test(r.source || '')) throw new Error(`build-site: rivals.${id}.source must be the https page its facts come from.`);
    if (!ISO_DATE.test(r.checked || '')) throw new Error(`build-site: rivals.${id}.checked must be the YYYY-MM-DD it was read.`);
  }
  const counts = typeof config.festivals === 'number' ? { any: config.festivals } : config.festivals || {};
  if (!Object.keys(counts).length || Object.entries(counts).some(([v, n]) => (v !== 'any' && !VERSION.test(v)) || !Number.isInteger(n) || n < 1)) throw new Error('build-site: festivals must be how many festivals the app has (a number, or one per version).');
  if (!('any' in counts)) {
    for (const v of [config.winVersion, config.winNext && config.winNext.version].filter(Boolean)) {
      if (!counts[v]) throw new Error(`build-site: festivals has no count for ${v}.`);
    }
  }
  const services = config.services || {};
  if (!Object.keys(services).length || Object.entries(services).some(([v, names]) => !VERSION.test(v) || !Array.isArray(names) || !names.length || names.some((n) => typeof n !== 'string' || !n.trim()))) throw new Error('build-site: services must map each version to the names of the meeting services it recognises.');
  for (const v of [config.winVersion, config.winNext && config.winNext.version].filter(Boolean)) {
    if (!services[v]) throw new Error(`build-site: services has no list for ${v}.`);
  }
  if (!Array.isArray(config.languages) || !config.languages.length) throw new Error('build-site: languages must list the app\'s language codes.');
  if (typeof config.sentence !== 'string' || !/^Meetbell is .{20,}\.$/.test(config.sentence)) throw new Error('build-site: sentence must be the one sentence "Meetbell is …." that says what it is.');
  if (typeof config.macShare !== 'string' || !/^On a Mac, .{20,}\.$/.test(config.macShare)) throw new Error('build-site: macShare must be the sentence "On a Mac, …." about what screen shares show.');
  const profiles = config.profiles || {};
  if (!Object.keys(profiles).length) throw new Error('build-site: profiles must name the brand\'s own pages (LinkedIn, Instagram, X…).');
  for (const [k, v] of Object.entries(profiles)) {
    if (!/^https:\/\/[^\s"<>?#]+$/.test(v || '')) throw new Error(`build-site: profiles.${k} must be a plain https address.`);
  }
}

// Meetbell as an organization: the publisher of the app, the site and every article. One definition, here, so the
// home's data and each article's publisher can't drift apart. Its sameAs are the brand's own profiles and the two
// store pages (never a directory listing or the maker's personal profile).
const LOGO = (site) => ({ '@type': 'ImageObject', url: `${site}img/icon.png`, width: 256, height: 256 });
function organization(config) {
  const site = config.siteUrl;
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${site}#org`,
    name: 'Meetbell',
    url: site,
    logo: LOGO(site),
    description: config.sentence,
    founder: { '@id': `${site}about.html#abhishek` },
    sameAs: [...Object.values(config.profiles), config.msStoreUrl, config.macStoreUrl]
  };
}
// How an article names its publisher: the organization's id, with enough to stand on its own on a page without it.
const publisherRef = (site) => ({ '@type': 'Organization', '@id': `${site}#org`, name: 'Meetbell', url: site, logo: LOGO(site) });

const ENTITIES = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ', '&rsquo;': '’', '&lsquo;': '‘', '&ldquo;': '“', '&rdquo;': '”', '&mdash;': '—', '&ndash;': '–', '&hellip;': '…', '&rarr;': '→', '&times;': '×', '&middot;': '·', '&rsaquo;': '›' };
const decode = (s) => s.replace(/&[a-z#0-9]+;/gi, (e) => ENTITIES[e] ?? e);
// A block's edge is a word break ("</li><li>" must not join two items into one sentence); an inline tag is not.
const BLOCK_EDGE = /<\/?(?:p|li|ul|ol|dl|dt|dd|h[1-6]|div|section|article|header|footer|nav|main|aside|details|summary|table|tr|td|th|blockquote|pre|figure|figcaption)\b[^>]*>|<br\s*\/?>/gi;
function htmlToText(html) {
  return decode(html.replace(BLOCK_EDGE, ' ').replace(/<[^>]+>/g, ''))
    .replace(/\s+/g, ' ')
    .trim();
}
// "</" can't appear inside a <script> block; JSON allows "<\/".
const jsonLd = (data) => JSON.stringify(data, null, 2).replace(/<\//g, '<\\/');
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// The visible breadcrumb: <nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="./">Home</a></li>…
// <li><span aria-current="page">This page</span></li></ol></nav>
function extractCrumbs(html) {
  const nav = html.match(/<nav class="crumbs" aria-label="Breadcrumb">([\s\S]*?)<\/nav>/);
  if (!nav) return [];
  return [...nav[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => {
    const a = m[1].match(/<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    return a ? { name: htmlToText(a[2]), href: a[1] } : { name: htmlToText(m[1]), href: null };
  });
}

function breadcrumbJsonLd(html, siteUrl) {
  const crumbs = extractCrumbs(html);
  if (crumbs.length < 2) throw new Error('build-site: %BREADCRUMB_JSONLD% on a page with no visible breadcrumb');
  const canonical = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
  return jsonLd({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: c.href ? (c.href === './' ? siteUrl : siteUrl + c.href) : canonical }))
  });
}

// A questions page's FAQPage data, from what it shows: each <details class="qa"><summary>question</summary>
// <div>answer</div></details>, in order, the answer as its visible text (so the data never says what the page doesn't).
function faqJsonLd(html) {
  const qas = [...html.matchAll(/<details class="qa"[^>]*>\s*<summary>([\s\S]*?)<\/summary>\s*<div>([\s\S]*?)<\/div>\s*<\/details>/g)];
  if (!qas.length) throw new Error('build-site: %FAQ_JSONLD% on a page with no visible questions');
  const canonical = (html.match(/<link rel="canonical" href="([^"]+)"/) || [])[1];
  return jsonLd({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    ...(canonical ? { url: canonical } : {}),
    mainEntity: qas.map((m) => ({ '@type': 'Question', name: htmlToText(m[1]), acceptedAnswer: { '@type': 'Answer', text: htmlToText(m[2]) } }))
  });
}

// An article's two dates: published (its <meta name="article:published">: the day it first went live, never moved)
// and modified (the date in its visible dateline, <p class="dateline">Updated <time datetime="…">…</time></p>). No
// fallback from one to the other: the dateline moves with every text change, so a page without its own published
// date would tell search engines it first appeared on its last edit (SW3-1).
function articleDates(html) {
  const pick = (re) => (html.match(re) || [])[1];
  const modified = pick(/<p class="dateline">[\s\S]*?<time datetime="(\d{4}-\d{2}-\d{2})"/);
  if (!modified) throw new Error('build-site: %ARTICLE_JSONLD% on a page with no visible dateline');
  const published = pick(/<meta name="article:published" content="(\d{4}-\d{2}-\d{2})"/);
  if (!published) throw new Error('build-site: an Article page needs <meta name="article:published" content="YYYY-MM-DD"> (the day it first went live)');
  // (the build's first pass dates every page 1970-01-01 to see which text changed: no order to check there)
  if (modified !== PLACEHOLDER_DATE.MODIFIED && published > modified) throw new Error(`build-site: an Article page's published date (${published}) is after its dateline (${modified})`);
  return { published, modified };
}

// An article page's data, from what it shows: its h1, its description, its canonical address, its dates and its
// sharing picture (img/og-<page>.jpg, 1200 x 630).
function articleJsonLd(html, vars, ogImage = 'img/og.jpg') {
  const pick = (re) => (html.match(re) || [])[1];
  const { published, modified: date } = articleDates(html);
  const person = { '@type': 'Person', '@id': `${vars.SITE_URL}about.html#abhishek`, name: AUTHOR, url: `${vars.SITE_URL}about.html` };
  return jsonLd({
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: htmlToText(pick(/<h1[^>]*>([\s\S]*?)<\/h1>/) || ''),
    description: decode(pick(/<meta name="description" content="([^"]*)"/) || ''),
    mainEntityOfPage: pick(/<link rel="canonical" href="([^"]+)"/),
    datePublished: published,
    dateModified: date,
    image: { '@type': 'ImageObject', url: `${vars.SITE_URL}${ogImage}`, width: 1200, height: 630 },
    inLanguage: 'en',
    author: person,
    publisher: publisherRef(vars.SITE_URL),
    about: { '@id': `${vars.SITE_URL}#app` }
  });
}

// The header's links: the page itself gets aria-current="page"; a link with data-nav="a b" also lights up on the
// pages whose names start with "a-" or "b-" (its section).
function markCurrent(html, page) {
  return html.replace(/<nav class="site-nav"[\s\S]*?<\/nav>/, (nav) =>
    nav.replace(/<a href="([^"]+)"( data-nav="([^"]+)")?/g, (a, href, _d, section) => {
      const target = href === './' ? 'index.html' : href;
      if (target === page) return `${a} aria-current="page"`;
      if (section && section.split(/\s+/).some((s) => page.startsWith(s + '-'))) return `${a} aria-current="true"`;
      return a;
    })
  );
}

// A page that needs a script of its own gets exactly that allowed instead of script-src 'none': an inline one
// (approved.html reads Microsoft's answer from its address) by its SHA-256, a file of this site (the home's live sky)
// by 'self'. A script from another site is refused. JSON-LD blocks are data, not code, and need nothing.
function allowInlineScripts(html) {
  const allow = [];
  for (const m of html.matchAll(/<script(?![^>]*type="application\/ld\+json")([^>]*)>([\s\S]*?)<\/script>/g)) {
    const src = (m[1].match(/\ssrc="([^"]+)"/) || [])[1];
    if (src) {
      if (/^([a-z]+:)?\/\//i.test(src)) throw new Error(`build-site: a script from another site (${src}); the pages load only their own`);
      if (!allow.includes("'self'")) allow.push("'self'");
    } else {
      allow.push(`'sha256-${require('crypto').createHash('sha256').update(m[2], 'utf8').digest('base64')}'`);
    }
  }
  if (!allow.length) return html;
  return html.replace(/(<meta http-equiv="Content-Security-Policy" content="[^"]*?)script-src 'none'/, `$1script-src ${allow.join(' ')}`);
}

// The article layout (WEB-11): every inner page reads as part of the product, not a document. From 1100 px the article
// (at most 720 px) has a side card that stays in view: the plane, three facts, both store buttons with the same weight
// (no script on inner pages; a phone gets its own button, phoneSend), and "On this page" (the page's own h2 links).
// Under 1100 px it is one column and the card comes after the first section (everything before the first h2), where a
// reader who came for the answer has read it. A guide or comparison page also gets one real picture from the app at the
// end of that first section (config.pictures). Added after the page's text is dated, and kept out of llms.txt.
// Not on download (it is the store buttons), approved and 404, nor on privacy and for-it: their words are pinned to
// the github.io copy, which the stores, Google's verification and Microsoft's admin approval read (legacy.test.js).
const NO_SIDE = new Set(['404.html', 'approved.html', 'download.html', 'privacy.html', 'for-it.html']);
function tocLinks(rest) {
  const out = [];
  for (const m of rest.matchAll(/<h2 id="([\w-]+)"[^>]*>([\s\S]*?)<\/h2>/g)) {
    if (m[1] === 'sources') continue;
    out.push(`<li><a href="#${m[1]}">${m[2].replace(/<[^>]+>/g, '').trim()}</a></li>`);
  }
  return out;
}
function sideCard(body, vars, withToc = true) {
  const toc = tocLinks(body);
  const nav = withToc && toc.length >= 3 ? `<nav class="side-toc" aria-label="On this page"><p class="side-toc-h">On this page</p><ol>${toc.join('')}</ol></nav>` : '';
  return `<!--llms-skip--><aside class="side" aria-label="Get Meetbell"><div class="side-card"><div class="side-sky"><img src="img/sky/plane-golden-725.webp" width="725" height="363" alt="" loading="lazy" decoding="async" /></div><p class="side-title">Meetbell</p><p class="side-line">A plane flies across your screen before every meeting, with Join in one click.</p><ul class="side-facts"><li>Free</li><li>No account</li><li>Windows and Mac</li></ul><div class="cta"><a class="pill" href="${vars.MS_STORE_LINK}" rel="noopener">Microsoft Store</a><a class="pill" href="${vars.MAC_STORE}" rel="noopener">Mac App Store</a></div>${nav}</div></aside><!--/llms-skip-->`;
}
// A fix guide's own card from 1100 px, beside its fixes: the page's sections alone (its product card waits for the last).
function pagesCard(body) {
  const toc = tocLinks(body);
  return toc.length >= 3 ? `<!--llms-skip--><nav class="side side-pages" aria-label="On this page"><div class="side-card"><div class="side-toc"><p class="side-toc-h">On this page</p><ol>${toc.join('')}</ol></div></div></nav><!--/llms-skip-->` : '';
}
function pagePicture(p) {
  if (!p) return '';
  const set = p.srcset ? ` srcset="${p.srcset}" sizes="(max-width: 752px) calc(100vw - 32px), 720px"` : '';
  // a small picture keeps its own width (w-<px>, sized in style.css): with "width: auto" it had no box before it loaded,
  // and the article moved down when it came (layout shift on four guides, SL-3)
  return `<figure class="figure lead-pic${p.srcset ? '' : ` small w-${p.width}`}"><img src="${p.src}"${set} width="${p.width}" height="${p.height}" alt="${p.alt}" loading="lazy" decoding="async" /></figure>`;
}
function articleLayout(html, vars, page, pictures = {}, compare = false) {
  if (NO_SIDE.has(page)) return html;
  const m = html.match(/<main id="main" class="doc">([\s\S]*?)<\/main>/);
  if (!m) return html;
  const body = m[1];
  // A fix guide (its lead is a "Short answer:") gives the fixes first and names Meetbell only in its last section, so
  // its card and picture wait for that section: the cut is there, and from 1100 px the card stands beside it.
  const fix = /<p class="lead">\s*<strong>Short answer:<\/strong>/.test(body);
  const heads = [...body.matchAll(/\n\s*<h2(?: id="([\w-]+)")?[\s>]/g)].filter((h) => h[1] !== 'sources');
  if (!heads.length) return html;
  const lastHead = heads[heads.length - 1].index;
  let cut = fix ? body.indexOf('</h2>', lastHead) + 5 : heads[0].index;
  // an h2 that opens a wrapper (the changelog's <section class="release"> per version) moves the cut before the wrapper,
  // so the card never closes the article inside it (it left the 1.1.4 section empty and its h2 and list outside it)
  if (!fix) {
    for (let w; (w = body.slice(0, cut).match(/\n?\s*<(section|article|div)\b[^>]*>\s*$/)); ) cut -= w[0].length;
  }
  const first = body.slice(0, cut).replace(/\s+$/, '');
  const rest = body.slice(cut);
  const pic = pagePicture(pictures[page]);
  const card = sideCard(body, vars, !fix);
  // A fix guide's card comes after its last section's words, before the Sources and the buttons (SL-22: on a phone it
  // stood between that section's picture and its words, and the page's own "Send the link" came two screens later);
  // from 1100 px it still stands beside that section (style.css: it spans both rows)
  const end = fix ? rest.search(/\n\s*<h2 id="sources"|\n\s*<div class="cta/) : -1;
  // A comparison page (S-11) leads with its evidence: under 1100 px the picture and the card come after the section that
  // holds the table (a phone met the maker's ad, then a 13-line list, 3.3 screens before the first row); from 1100 px
  // nothing moves (the picture ends the first section, the card stands beside the article, which is cut in rows).
  const tableAt = !fix && compare ? rest.search(/<table[\s>]/) : -1;
  if (tableAt >= 0) {
    const nextH2 = rest.slice(tableAt).search(/\n\s*<h2[\s>]/);
    const split = nextH2 >= 0 ? tableAt + nextH2 : rest.length;
    const toc = tocLinks(body);
    const tocBox = toc.length >= 3 ? `<!--llms-skip--><details class="toc"><summary>On this page</summary><ol>${toc.join('')}</ol></details><!--/llms-skip-->` : '';
    const narrowPic = pic ? `<div class="article narrow-pic">${pic}</div>` : '';
    const wideFirst = `${first}${pic ? '\n        ' + pic.replace('class="figure lead-pic', 'class="figure wide-pic lead-pic') : ''}`;
    const cardCmp = card.replace('<aside class="side"', '<aside class="side cmp"').replace('<nav class="side-toc"', `${tocBox}<nav class="side-toc"`);
    const main = `<main id="main" class="doc has-side cmp-side"><div class="article">${wideFirst}\n        </div><div class="article rest">${rest.slice(0, split)}</div>${narrowPic}${cardCmp}<div class="article rest">${rest.slice(split)}</div></main>`;
    return html.replace(m[0], () => main);
  }
  const after = end > 0 ? `<div class="article rest">${rest.slice(0, end)}\n        </div>${card}<div class="article rest">${rest.slice(end)}</div>` : `${card}<div class="article rest">${rest}</div>`;
  // A fix guide's "On this page" comes before its first fix in the reading order (a screen reader met it after the
  // last one): its intro, the list, then the fixes; from 1100 px the list still stands beside the intro and the fixes
  // (style.css: rows 1 and 2), and narrower it isn't shown (the guide has its own list of problems).
  const start = fix ? heads[0].index : 0;
  const intro = fix ? `<div class="article intro">${body.slice(0, start).replace(/\s+$/, '')}\n        </div>${pagesCard(body)}` : '';
  const main = `<main id="main" class="doc has-side${fix ? ' late-side' : ''}">${intro}<div class="article">${first.slice(start)}${pic ? '\n        ' + pic : ''}\n        </div>${after}</main>`;
  return html.replace(m[0], () => main);
}

// The right button for a phone (WEB-7): a phone cannot install a desktop app, so wherever a page's buttons lead to a
// store or to the download page, a phone (a narrow screen with a touch pointer, in CSS alone: style.css / home.css
// .has-send) sees "Send the link to my computer" instead: an e-mail to themselves with the site's address, and the
// store pages as plain links under it. The pills it stands in for get the class "get" (hidden on a phone); other
// pills ("More guides") stay. Added after the page's text is dated and kept out of llms.txt (it is the same on every
// page and says nothing about Meetbell).
const SEND_SUBJECT = 'Meetbell: try this on your computer';
// the e-mail says what the link is, not only the bare address
const SEND_BODY = 'Meetbell, a free meeting reminder for Windows and Mac: ';
function sendHref(siteUrl) {
  return `mailto:?subject=${encodeURIComponent(SEND_SUBJECT)}&amp;body=${encodeURIComponent(`${SEND_BODY}${siteUrl}`)}`;
}
function storeKinds(href, vars) {
  if (href === vars.MS_STORE_LINK || href === vars.MS_STORE) return ['ms'];
  if (href === vars.MAC_STORE) return ['mac'];
  if (href === 'download.html') return ['ms', 'mac'];
  return null;
}
function sendBlock(kinds, vars) {
  const link = { ms: `<a href="${vars.MS_STORE_LINK}" rel="noopener">Microsoft Store</a>`, mac: `<a href="${vars.MAC_STORE}" rel="noopener">Mac App Store</a>` };
  const stores = kinds.map((k) => `the ${link[k]}`).join(' or ');
  return `<!--llms-skip--><p class="send"><a class="pill" href="${sendHref(vars.SITE_URL)}">Send the link to my computer</a><span class="send-stores">Or open ${stores}.</span></p><!--/llms-skip-->`;
}
function phoneSend(html, vars) {
  return html.replace(/<div class="cta">([\s\S]*?)<\/div>/g, (whole, inner) => {
    if (/<div[\s>]/.test(inner)) throw new Error('build-site: a .cta block holds a <div>; keep its buttons flat');
    const kinds = new Set();
    const marked = inner.replace(/<a class="pill( ghost)?" href="([^"]+)"/g, (a, ghost, href) => {
      const k = storeKinds(href, vars);
      if (!k) return a;
      k.forEach((x) => kinds.add(x));
      return `<a class="pill${ghost || ''} get" href="${href}"`;
    });
    if (!kinds.size) return whole;
    return `<div class="cta has-send">${sendBlock(['ms', 'mac'].filter((k) => kinds.has(k)), vars)}${marked}</div>`;
  });
}

// The flight clips (WEB-10): real flights recorded in the app's snap mode, self-hosted (config.clips: each one's WebM
// and MP4, a poster, its size, words and length). %CLIP_<ID>% is its figure: muted, looping, with the browser's own
// controls, and preload="none", so nothing but the poster loads before a visitor gets to it; inner pages have no
// script, so there it waits for its play button, and the home (js/home.js) plays it while it is in view unless the
// visitor asked for reduced motion. %VIDEO_<ID>% is its VideoObject for the page's structured data.
function clipId(id) {
  return id.toUpperCase().replace(/-/g, '_');
}
function clipFigure(c, { near = false } = {}) {
  // (its poster attribute: a picture stacked under a video with controls never showed, as the player paints its own grey
  // box over it until it plays, SL-1; every clip sits below a phone's first screen, so the poster is never its LCP)
  return `<figure class="clip"><div class="clip-box"><video class="flight-clip" controls muted loop playsinline preload="none" ${near ? 'data-poster' : 'poster'}="${c.poster}" width="${c.width}" height="${c.height}" aria-label="${c.label}"><source src="${c.webm}" type="video/webm" /><source src="${c.mp4}" type="video/mp4" /></video></div><figcaption>${c.caption}</figcaption></figure>`;
}
function videoObject(c, siteUrl) {
  return { '@context': 'https://schema.org', '@type': 'VideoObject', name: c.name, description: c.label, thumbnailUrl: [siteUrl + c.poster], uploadDate: c.uploadDate, duration: c.duration, contentUrl: siteUrl + c.mp4, width: c.width, height: c.height, isFamilyFriendly: true, inLanguage: 'en', publisher: { '@id': siteUrl + '#org' } };
}
// %CLIP_<ID>_NEAR% is the home's: its poster waits in data-poster until js/home.js sees the clip a screen away (the
// poster attribute is fetched with the page, and it took the home over its 400 KB budget)
function clipVars(config) {
  const out = {};
  for (const [id, c] of Object.entries(config.clips || {})) {
    out[`CLIP_${clipId(id)}`] = clipFigure(c);
    out[`CLIP_${clipId(id)}_NEAR`] = clipFigure(c, { near: true });
    out[`VIDEO_${clipId(id)}`] = jsonLd(videoObject(c, config.siteUrl));
  }
  return out;
}

// Scripts published as one file, joined from their sources in _src (config.bundles: { "js/x.js": ["js/a.js", …] }),
// so a page makes one request for them.
function bundleText(srcDir, parts) {
  return `// Built by _tools/build-site.js from ${parts.join(', ')}: edit those, not this file.\n` + parts.map((p) => toLf(fs.readFileSync(path.join(srcDir, p), 'utf8')).replace(/\n*$/, '\n')).join('\n');
}

// A stylesheet as published (config.styles: ["home.css"], from _src/home.css): its comments left out, its rules exactly
// as written. A comment on a line of its own goes with its line; one after a rule leaves the rule. Quoted strings and
// an unquoted url(…) are copied as they are, so "/*" inside them is not a comment.
function cssText(text, name) {
  const src = toLf(text);
  const MARK = '\u0000';
  let out = '';
  for (let i = 0; i < src.length; ) {
    const c = src[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j + 1;
    } else if (/^url\(\s*[^\s"')]/i.test(src.slice(i, i + 6))) {
      const j = src.indexOf(')', i);
      const end = j < 0 ? src.length : j + 1;
      out += src.slice(i, end);
      i = end;
    } else if (c === '/' && src[i + 1] === '*') {
      const j = src.indexOf('*/', i + 2);
      if (j < 0) throw new Error(`build-site: ${name} has a comment that is never closed`);
      out += MARK;
      i = j + 2;
    } else {
      out += c;
      i++;
    }
  }
  const lines = out
    .split('\n')
    .filter((l) => !(l.includes(MARK) && !l.split(MARK).join('').trim()))
    .map((l) => (l.includes(MARK) ? l.split(MARK).join('').replace(/\s+$/, '') : l));
  return `/* Built by _tools/build-site.js from _src/${name}, its comments left out: edit that, not this file. */\n` + lines.join('\n');
}

// The 404 page is served at any missing address, however deep, so its links and files are full addresses.
function absoluteAddresses(html, siteUrl) {
  return html.replace(/(href|src)="(?![a-z]+:|#|\/\/)([^"]*)"/g, (m, a, v) => `${a}="${siteUrl}${v === './' ? '' : v}"`);
}

function socialTags(meta, siteUrl, ogImage, article) {
  return [
    // a big picture in results and Discover for every page that may be indexed (a noindex page keeps its own meta alone)
    ...(meta.noindex ? [] : ['<meta name="robots" content="max-image-preview:large" />']),
    `<meta property="og:type" content="${article ? 'article' : 'website'}" />`,
    ...(article ? [`<meta property="article:published_time" content="${article.published}" />`, `<meta property="article:modified_time" content="${article.modified}" />`] : []),
    '<meta property="og:site_name" content="Meetbell" />',
    '<meta property="og:locale" content="en_US" />',
    `<meta property="og:title" content="${attr(meta.title)}" />`,
    `<meta property="og:description" content="${attr(meta.description)}" />`,
    `<meta property="og:url" content="${meta.canonical || siteUrl}" />`,
    `<meta property="og:image" content="${siteUrl}${ogImage}" />`,
    '<meta property="og:image:type" content="image/jpeg" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    `<meta property="og:image:alt" content="${attr(meta.ogAlt || meta.title)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    `<meta name="twitter:title" content="${attr(meta.title)}" />`,
    `<meta name="twitter:description" content="${attr(meta.description)}" />`,
    `<meta name="twitter:image" content="${siteUrl}${ogImage}" />`
  ].join('\n');
}

// What a built page says about itself.
function pageMeta(html, file, updated) {
  const pick = (re) => (html.match(re) || [])[1];
  return {
    file,
    title: htmlToText(pick(/<title>([\s\S]*?)<\/title>/) || ''),
    description: decode(pick(/<meta name="description" content="([^"]*)"/) || ''),
    canonical: pick(/<link rel="canonical" href="([^"]+)"/),
    noindex: /<meta name="robots" content="[^"]*noindex/.test(html),
    h1: htmlToText(pick(/<h1[^>]*>([\s\S]*?)<\/h1>/) || ''),
    ogAlt: decode(pick(/<meta name="og-alt" content="([^"]*)"/) || ''),
    lastmod: pick(/<p class="dateline">[\s\S]*?<time datetime="(\d{4}-\d{2}-\d{2})"/) || updated,
    main: pick(/<main[^>]*>([\s\S]*?)<\/main>/) || ''
  };
}

// A page's main content as plain text with its structure kept: what llms-full.txt carries. What a page wraps in
// <!--llms-skip--> ... <!--/llms-skip--> is decoration and left out (the hero's demo card: its "Design review at 4:30 PM"
// is not a fact about Meetbell; a pattern on aria-hidden alone would stop at the first nested </div>).
function htmlToMarkdown(html) {
  return decode(
    html
      .replace(/<!--llms-skip-->[\s\S]*?<!--\/llms-skip-->/g, '')
      .replace(/<(script|style|svg|picture|nav)[\s\S]*?<\/\1>/gi, '')
      .replace(/<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, t) => `\n\n${'#'.repeat(Number(n))} ${t.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()}\n\n`)
      .replace(/<summary[^>]*>([\s\S]*?)<\/summary>/gi, (_, t) => `\n\n**${t.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()}**\n`)
      .replace(/(<li[^>]*>)\s*<p[^>]*>/gi, '$1')
      .replace(/<\/p>\s*(<\/li>)/gi, '$1')
      .replace(/<li[^>]*>/gi, '\n- ')
      .replace(/<(dt)[^>]*>/gi, '\n- ')
      .replace(/<\/dt>\s*<dd[^>]*>/gi, ': ')
      .replace(/<\/?(p|div|section|article|ul|ol|dl|table|tr|figure|figcaption|details|blockquote|pre|header|footer|aside)[^>]*>/gi, '\n\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<(td|th)[^>]*>/gi, ' | ')
      .replace(/<img[^>]*alt="([^"]+)"[^>]*>/gi, '[Picture: $1]')
      .replace(/<[^>]+>/g, '')
  )
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/^-\n+(?=#)/gm, '\n')
    .replace(/^-\n+(?=[^-\s])/gm, '- ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// llms.txt's page list, grouped by what a reader wants, most useful first ("Optional" is the llms.txt convention
// for what can be skipped).
const LLMS_GROUPS = [
  ['Product', /^(index|features|meeting-reminder-app-windows|meeting-reminder-app-mac|download|faq|changelog|about|festivals)\.html$/],
  ['Guides and fixes', /^(guides|guide-|outlook-|new-outlook-|google-|never-|adhd-|windows-|need-)/],
  ['Comparisons', /^(best-|compare-|meetingbar-|full-screen-|meetbell-vs-)/],
  ['Optional', /./]
];
function llmsPages(pages) {
  const left = pages.filter((p) => !p.noindex);
  const sections = [];
  for (const [name, re] of LLMS_GROUPS) {
    const mine = left.filter((p) => re.test(p.file));
    for (const p of mine) left.splice(left.indexOf(p), 1);
    if (mine.length) sections.push(`## ${name}\n\n${mine.map((p) => `- [${p.title}](${p.canonical}): ${p.description}`).join('\n')}`);
  }
  return sections.join('\n\n');
}

// llms-full.txt reads in the order llms.txt lists the pages, the changelog last; each page's title once.
function llmsFull(pages, vars, order) {
  const rank = (p) => (p.file === 'changelog.html' ? 2e9 : order.indexOf(`](${p.canonical})`) >= 0 ? order.indexOf(`](${p.canonical})`) : 1e9);
  const list = pages.filter((p) => !p.noindex).map((p, i) => [p, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([p]) => p);
  const head = `# Meetbell: the full text of every page\n\nWindows ${vars.WIN_VERSION}${vars.WIN_SOON || ''}, Mac ${vars.MAC_VERSION}${vars.MAC_SOON || ''}; site updated ${vars.UPDATED}. The short guide is ${vars.SITE_URL}llms.txt.\n`;
  return head + list.map((p) => `\n---\n\n# ${p.h1}\n\nAddress: ${p.canonical}\n\n${htmlToMarkdown(p.main.replace(/<h1[\s>][\s\S]*?<\/h1>/i, ''))}\n`).join('');
}

function sitemapXml(pages) {
  const urls = pages.filter((p) => !p.noindex).map((p) => `  <url>\n    <loc>${p.canonical}</loc>\n    <lastmod>${p.lastmod}</lastmod>\n  </url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

// A page's one stylesheet: style.css unless config.stylesheets names another for it (a plain file of this site).
function stylesheetFor(config, page) {
  const sheet = (config.stylesheets || {})[page] || 'style.css';
  if (!/^[a-z0-9-]+\.css$/.test(sheet)) throw new Error(`build-site: stylesheet "${sheet}" for ${page} must be a .css file at the root`);
  return sheet;
}

// What the Mac App Store has, and the version on its way there (config.macNext). Flipping macNext.live to true when
// Apple publishes it is the one change: every page then names that version as the Mac's.
function macFacts(config) {
  const next = config.macNext;
  const live = !!(next && next.live);
  return {
    MAC_VERSION: live ? next.version : config.macVersion,
    MAC_NEXT: next ? next.version : config.macVersion,
    MAC_SOON: next && !live ? ` (${next.version} coming soon)` : '',
    MAC_SOON_NOTE: next && !live ? `; ${next.version} is coming soon` : '',
    MAC_NEXT_STATUS: live || !next ? 'on the Mac App Store' : 'coming soon to the Mac App Store'
  };
}

// Other products' facts as tokens: every text field of config.rivals.<id>, upper-cased (RIVAL_AHEM_PRICE), and the day
// it was read in words (RIVAL_AHEM_CHECKED_LONG). Entities for the text, since it goes into pages as it is.
function rivalVars(config) {
  const out = {};
  for (const [id, r] of Object.entries(config.rivals || {})) {
    for (const [f, v] of Object.entries(r)) if (typeof v === 'string') out[`RIVAL_${id.toUpperCase()}_${f.toUpperCase()}`] = f === 'source' ? v : v.replace(/&/g, '&amp;');
    out[`RIVAL_${id.toUpperCase()}_CHECKED_LONG`] = longDate(r.checked);
  }
  return out;
}

// The Microsoft Store's version and the one on its way there (config.winNext), as macFacts.
function winFacts(config) {
  const next = config.winNext;
  const live = !!(next && next.live);
  return {
    WIN_VERSION: live ? next.version : config.winVersion,
    WIN_SOON: next && !live ? ` (${next.version} coming soon)` : '',
    WIN_SOON_NOTE: next && !live ? `; ${next.version} is coming soon` : '',
    // the changelog's heading for it: the day the store published it (winNext.date, set on that day), else nothing
    WIN_NEXT_DATE: next && next.date ? ` <span class="muted">· <time datetime="${next.date}">${longDate(next.date)}</time></span>` : ''
  };
}

// What's new's first line: one sentence when both stores have the same version and the same one coming, else one a
// store (%STORES_LINE%).
function storesLine(config) {
  const win = winFacts(config).WIN_VERSION;
  const mac = macFacts(config).MAC_VERSION;
  const soon = (next) => (next && !next.live ? next.version : null);
  const [winSoon, macSoon] = [soon(config.winNext), soon(config.macNext)];
  if (win === mac && winSoon === macSoon) return `Both stores have Meetbell ${win}${winSoon ? `; ${winSoon} is coming soon` : ''}.`;
  const part = (v, next) => `${v}${next ? ` (${next} coming soon)` : ''}`;
  return `The Microsoft Store has Meetbell ${part(win, winSoon)}. The Mac App Store has ${part(mac, macSoon)}.`;
}

// Which written-ahead words show: a version's features once its store has it (winNext.live, macNext.live). Without a
// next version the words of today show.
function releaseFlags(config) {
  return { win: !!(config.winNext && config.winNext.live), mac: !!(config.macNext && config.macNext.live) };
}
const RELEASE_BLOCK = /<!--(next|now|mac-next|mac-now)-->([\s\S]*?)<!--\/\1-->/g;
function releaseBlocks(text, flags) {
  const out = text.replace(RELEASE_BLOCK, (m, kind, body) => {
    const live = kind.startsWith('mac') ? flags.mac : flags.win;
    return (kind.endsWith('next') ? live : !live) ? body : '';
  });
  const left = out.match(/<!--\/?(next|now|mac-next|mac-now)-->/);
  if (left) throw new Error(`build-site: ${left[0]} has no partner (release blocks are closed and never nested)`);
  return out;
}

// The Microsoft Store page with a campaign ID: Microsoft's documented form is the listing's https address followed by
// ?cid=<campaign> (learn.microsoft.com/en-us/windows/apps/publish/create-a-custom-app-promotion-campaign, read 23 Nov 2026).
function msStoreLink(config) {
  if (!config.msStoreCampaign) return config.msStoreUrl;
  return `${config.msStoreUrl}${config.msStoreUrl.includes('?') ? '&' : '?'}cid=${encodeURIComponent(config.msStoreCampaign)}`;
}

// When a page's facts about other products were checked: a page re-checked on its own day says so; the others share
// competitorsChecked (so re-checking one page never dates the others' facts).
function checkedFor(config, page) {
  return (config.competitorsCheckedOn || {})[page] || config.competitorsChecked;
}

// The facts every page may use.
function siteVars(config) {
  return {
    SITE_URL: config.siteUrl,
    MS_STORE: config.msStoreUrl,
    MS_STORE_LINK: msStoreLink(config),
    MAC_STORE: config.macStoreUrl,
    SEND_HREF: sendHref(config.siteUrl),
    WINGET: config.winget,
    // The command with each word kept whole (a phone would otherwise break "-s" after its hyphen).
    WINGET_HTML: config.winget.split(' ').map((w) => `<span class="nw">${w}</span>`).join(' '),
    ...winFacts(config),
    ...macFacts(config),
    STORES_LINE: storesLine(config),
    LANG_COUNT: String(config.languages.length),
    LANGUAGES_JSON: JSON.stringify(config.languages),
    FESTIVALS: String(typeof config.festivals === 'number' ? config.festivals : config.festivals[winFacts(config).WIN_VERSION]),
    SERVICES: String(config.services[winFacts(config).WIN_VERSION].length),
    SERVICE_NAMES: config.services[winFacts(config).WIN_VERSION].join(', '),
    UPDATED: config.updated,
    UPDATED_LONG: longDate(config.updated),
    CHECKED: config.competitorsChecked,
    CHECKED_LONG: longDate(config.competitorsChecked),
    // the year in the comparisons' titles: change it after re-checking the rivals in January
    COMPARE_YEAR: config.compareYear || String(new Date(config.updated).getUTCFullYear()),
    SENTENCE: config.sentence,
    MAC_SHARE: config.macShare,
    ORG_JSONLD: jsonLd(organization(config)),
    // each of the brand's own pages: %PROFILE_LINKEDIN%, %PROFILE_INSTAGRAM%, %PROFILE_X%, %PROFILE_YOUTUBE%
    ...Object.fromEntries(Object.entries(config.profiles || {}).map(([k, v]) => [`PROFILE_${k.toUpperCase()}`, v])),
    // not a token: which written-ahead words show (releaseBlocks)
    ...rivalVars(config),
    ...clipVars(config),
    RELEASE: releaseFlags(config)
  };
}

// Fills the plain facts and the shared parts, then what is made from the page itself.
function render(text, vars, ctx = {}) {
  let out = text;
  if (ctx.partials) out = out.replace(/%(HEAD|HEADER|FOOTER)%/g, (t, name) => ctx.partials[name] ?? t);
  if (vars.RELEASE) out = releaseBlocks(out, vars.RELEASE);
  out = out.replace(TOKEN, (t) => {
    const name = t.slice(1, -1);
    if (GENERATED.has(name)) return t;
    return name in vars ? vars[name] : t;
  });
  if (out.includes('%LLMS_PAGES%')) {
    if (!ctx.pages) throw new Error('build-site: %LLMS_PAGES% needs the page list');
    out = out.replace('%LLMS_PAGES%', () => llmsPages(ctx.pages));
  }
  if (out.includes('%SOCIAL%')) {
    const meta = pageMeta(out, ctx.page || '', vars.UPDATED);
    // a card made by _tools/make-og.js (config "og": a sky) is described by what it shows: the page's own headline
    if (!meta.ogAlt && OG.ART[ctx.ogArt]) meta.ogAlt = OG.ogAlt(OG.ogHeadline((out.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || ''), ctx.ogArt);
    const article = out.includes('%ARTICLE_JSONLD%') ? articleDates(out) : null;
    out = out.replace('%SOCIAL%', () => socialTags(meta, vars.SITE_URL, ctx.ogImage || 'img/og.jpg', article));
    // (the build's own input: its words are og:image:alt now)
    out = out.replace(/^[ \t]*<meta name="og-alt"[^>]*>\r?\n/m, '');
  }
  if (out.includes('%BREADCRUMB_JSONLD%')) out = out.replace('%BREADCRUMB_JSONLD%', () => breadcrumbJsonLd(out, vars.SITE_URL));
  if (out.includes('%ARTICLE_JSONLD%')) out = out.replace('%ARTICLE_JSONLD%', () => articleJsonLd(out, vars, ctx.ogImage || 'img/og.jpg'));
  if (out.includes('%FAQ_JSONLD%')) out = out.replace('%FAQ_JSONLD%', () => faqJsonLd(out));
  return out;
}

// Today in the builder's own time zone (SITE_TODAY=YYYY-MM-DD pins it), the date a changed page gets.
function localToday() {
  if (ISO_DATE.test(process.env.SITE_TODAY || '')) return process.env.SITE_TODAY;
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// The fingerprint of what a page says to a reader: its title, description and the words of its main content, so a new
// link address or class name is not a new date and a changed sentence is (the dateline's own date is a placeholder
// when this is taken, so dating a page never changes it).
function textKey(html) {
  const m = pageMeta(html, '', '');
  return require('crypto').createHash('sha256').update(`${m.title}\n${m.description}\n${htmlToText(m.main)}`, 'utf8').digest('hex').slice(0, 16);
}

function readLastmod(srcDir) {
  const f = path.join(srcDir, LASTMOD);
  if (!fs.existsSync(f)) return {};
  const data = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const [page, r] of Object.entries(data)) {
    if (!r || !ISO_DATE.test(r.date || '') || !/^[0-9a-f]{16}$/.test(r.text || '')) throw new Error(`build-site: ${LASTMOD}: ${page} needs { "date": "YYYY-MM-DD", "text": "<16 hex>" }`);
  }
  return data;
}

// A page's date: the recorded one while its text is the same, else today.
function pageDate(record, name, key, today) {
  const r = record[name];
  return r && r.text === key ? { date: r.date, stale: false } : { date: today, stale: true };
}

const PLACEHOLDER_DATE = { MODIFIED: '1970-01-01', MODIFIED_LONG: '1 January 1970' };

function buildSite({ srcDir = SRC, outDir = ROOT, imgDir = path.join(ROOT, 'img'), config, record: keepRecord = false, today = localToday() } = {}) {
  config = config || readConfig(srcDir);
  checkConfig(config);
  const vars = siteVars(config);
  const record = readLastmod(srcDir);
  const partials = {};
  for (const name of ['HEAD', 'HEADER', 'FOOTER']) {
    const f = path.join(srcDir, LAYOUT_DIR, name.toLowerCase() + '.html');
    if (fs.existsSync(f)) partials[name] = toLf(fs.readFileSync(f, 'utf8')).replace(/\n$/, '');
  }
  fs.mkdirSync(outDir, { recursive: true });
  const written = [];
  const later = [];
  const pages = [];
  const write = (name, text) => {
    const left = text.match(TOKEN);
    if (left) throw new Error(`build-site: ${name} has unknown placeholders: ${[...new Set(left)].join(', ')}`);
    fs.writeFileSync(path.join(outDir, name), text);
    written.push(name);
  };
  // First the pages' text with a placeholder date, to know which changed; then the site's date is the newest of them.
  const drafts = [];
  for (const name of fs.readdirSync(srcDir).sort()) {
    const src = path.join(srcDir, name);
    if (NOT_PUBLISHED.has(name) || !fs.statSync(src).isFile()) continue;
    const ext = path.extname(name);
    if (ext === '.html') {
      const base = path.basename(name, '.html');
      const ogImage = fs.existsSync(path.join(imgDir, `og-${base}.jpg`)) ? `img/og-${base}.jpg` : 'img/og.jpg';
      const source = toLf(fs.readFileSync(src, 'utf8'));
      const ctx = { partials, page: name, ogImage, ogArt: (config.og || {})[name] };
      const checked = checkedFor(config, name);
      const pageVars = { ...vars, STYLESHEET: stylesheetFor(config, name), CHECKED: checked, CHECKED_LONG: longDate(checked) };
      const draft = render(source, { ...pageVars, ...PLACEHOLDER_DATE }, ctx);
      const noindex = pageMeta(draft, name, vars.UPDATED).noindex;
      const dated = noindex ? { date: null, stale: false } : pageDate(record, name, textKey(draft), today);
      drafts.push({ name, source, ctx, pageVars, noindex, key: noindex ? null : textKey(draft), ...dated });
    } else if (TEXT_EXT.has(ext)) {
      later.push(name);
    }
  }
  const newest = drafts.map((d) => d.date).filter(Boolean).sort().pop();
  if (newest && newest > vars.UPDATED) Object.assign(vars, { UPDATED: newest, UPDATED_LONG: longDate(newest) });
  const stale = [];
  const nextRecord = {};
  for (const d of drafts) {
    const date = d.date || vars.UPDATED;
    let html = markCurrent(render(d.source, { ...d.pageVars, UPDATED: vars.UPDATED, UPDATED_LONG: vars.UPDATED_LONG, MODIFIED: date, MODIFIED_LONG: longDate(date) }, d.ctx), d.name);
    if (d.name === '404.html') html = absoluteAddresses(html, vars.SITE_URL);
    html = allowInlineScripts(phoneSend(articleLayout(html, d.pageVars, d.name, config.pictures, !!(config.competitorsCheckedOn || {})[d.name]), d.pageVars));
    write(d.name, html);
    pages.push({ ...pageMeta(html, d.name, vars.UPDATED), lastmod: date });
    if (d.stale) stale.push(d.name);
    if (!d.noindex) nextRecord[d.name] = { date, text: d.key };
  }
  if (keepRecord && JSON.stringify(nextRecord) !== JSON.stringify(record)) {
    fs.writeFileSync(path.join(srcDir, LASTMOD), JSON.stringify(nextRecord, null, 2) + '\n');
  }
  // The home page first, then the rest by name: the order of the sitemap and the llms files.
  pages.sort((a, b) => (a.file === 'index.html' ? -1 : b.file === 'index.html' ? 1 : a.file.localeCompare(b.file)));
  let llmsTxt = '';
  for (const name of later) {
    const text = render(toLf(fs.readFileSync(path.join(srcDir, name), 'utf8')), vars, { pages });
    if (name === 'llms.txt') llmsTxt = text;
    write(name, text);
  }
  write('sitemap.xml', sitemapXml(pages));
  for (const [name, parts] of Object.entries(config.bundles || {})) {
    fs.mkdirSync(path.dirname(path.join(outDir, name)), { recursive: true });
    fs.writeFileSync(path.join(outDir, name), bundleText(srcDir, parts));
    written.push(name);
  }
  for (const name of config.styles || []) {
    if (!/^[a-z0-9-]+\.css$/.test(name)) throw new Error(`build-site: styles: "${name}" must be a .css file in _src, published at the root`);
    fs.writeFileSync(path.join(outDir, name), cssText(fs.readFileSync(path.join(srcDir, name), 'utf8'), name));
    written.push(name);
  }
  write('llms-full.txt', llmsFull(pages, vars, llmsTxt));
  return { outDir, files: written.sort(), vars, pages, config, stale };
}

// What differs between the published files at `root` and a fresh build of `srcDir`: a generated file changed by
// hand, or a page at the root with no source (config.keepHtml lists pages that live only at the root on purpose,
// such as a search engine's verification file).
function checkBuilt({ srcDir = SRC, root = ROOT } = {}) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'meetbell-check-'));
  try {
    const built = buildSite({ srcDir, outDir: out, imgDir: path.join(root, 'img') });
    const problems = built.stale.map((f) => `${f}: its text changed since its date in _src/${LASTMOD}; run node _tools/build-site.js`);
    for (const f of built.files) {
      const mine = path.join(root, f);
      if (!fs.existsSync(mine)) problems.push(`${f} is missing; run node _tools/build-site.js`);
      else if (toLf(fs.readFileSync(mine, 'utf8')) !== fs.readFileSync(path.join(out, f), 'utf8')) problems.push(`${f} differs from a fresh build`);
    }
    const keep = new Set(built.config.keepHtml || []);
    for (const f of fs.readdirSync(root).filter((n) => n.endsWith('.html'))) {
      if (!built.files.includes(f) && !keep.has(f)) problems.push(`${f} has no source in _src`);
    }
    return problems;
  } finally {
    fs.rmSync(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

module.exports = {
  buildSite,
  checkBuilt,
  checkConfig,
  readConfig,
  organization,
  macFacts,
  rivalVars,
  winFacts,
  storesLine,
  releaseFlags,
  releaseBlocks,
  msStoreLink,
  checkedFor,
  siteVars,
  stylesheetFor,
  cssText,
  render,
  markCurrent,
  socialTags,
  breadcrumbJsonLd,
  articleJsonLd,
  articleDates,
  faqJsonLd,
  extractCrumbs,
  absoluteAddresses,
  allowInlineScripts,
  phoneSend,
  articleLayout,
  clipFigure,
  videoObject,
  sendHref,
  sitemapXml,
  llmsPages,
  llmsFull,
  pageMeta,
  htmlToText,
  htmlToMarkdown,
  longDate,
  textKey,
  pageDate,
  ROOT,
  SRC,
  TOKEN
};

if (require.main === module) {
  const args = process.argv.slice(2);
  try {
    if (args.includes('--check')) {
      const problems = checkBuilt();
      for (const p of problems) console.error(p);
      console.log(problems.length ? `${problems.length} published file(s) out of step with _src.` : 'The published files match a fresh build of _src.');
      process.exit(problems.length ? 1 : 0);
    }
    const outIdx = args.indexOf('--out');
    const r = buildSite(outIdx >= 0 ? { outDir: path.resolve(args[outIdx + 1]) } : { record: true });
    if (r.stale.length) console.log(`Dated today (their text changed): ${r.stale.join(', ')}`);
    console.log(`Built ${r.files.length} files (${r.pages.length} pages) in ${r.outDir} for ${r.vars.SITE_URL}`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
