#!/usr/bin/env node
// Tells the search engines that share IndexNow (Bing, Yandex, Naver, Seznam and
// others; not Google) that the site's pages are new or changed, so they need not
// wait for a crawl. https://www.indexnow.org/documentation
//
// This sends NOTHING unless you pass --send. It is never part of the build or
// the tests: the lead runs it by hand, once, after the owner has allowed the
// push and the site is live (the key file must already be served).
//
//   node _tools/indexnow.js                 prints what it would send (a dry run) and sends nothing
//   node _tools/indexnow.js --dry-run       the same, spelled out (also wins over --send)
//   node _tools/indexnow.js --send          POSTs the sitemap's addresses to api.indexnow.org
//   node _tools/indexnow.js --send --url https://meetbell.accessisight.com/faq.html   only the addresses named
//
// Options:
//   --site <dir>      the published site to read sitemap.xml and the key file from (default: the repository root)
//   --endpoint <url>  default https://api.indexnow.org/indexnow
//   --url <address>   send only this address (repeat for several); it must be on the site's host
//
// The key is a file of the site (site/<key>.txt, containing the key), which the
// build publishes at the site's root: the proof that this site's owner is asking.
// A key is not a secret; it is meant to be public.
//
// Zero dependencies (Node 18+ for fetch).
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DEFAULT_ENDPOINT = 'https://api.indexnow.org/indexnow';
const MAX_URLS = 10000; // per request, by the protocol
// The protocol: 8-128 characters, letters, digits and dashes.
const KEY_FORMAT = /^[A-Za-z0-9-]{8,128}$/;

// The site's key: the one file in `siteDir` named <key>.txt whose content is
// the key itself. More than one, or none, is refused, so nobody sends with a
// key the site does not serve.
function findKey(siteDir) {
  const found = [];
  for (const name of fs.readdirSync(siteDir)) {
    const m = name.match(/^(.+)\.txt$/);
    if (!m || !KEY_FORMAT.test(m[1])) continue;
    if (fs.readFileSync(path.join(siteDir, name), 'utf8').trim() === m[1]) found.push(m[1]);
  }
  if (found.length !== 1) throw new Error(`indexnow: expected one key file <key>.txt in ${siteDir} (a file whose name and content are the same 8-128 character key), found ${found.length}.`);
  return found[0];
}

// The addresses in a sitemap.xml.
function parseSitemap(xml) {
  return [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, '&'));
}

// The JSON IndexNow wants. Every address must be on the site's own host: the
// protocol answers 422 otherwise, and a mistake here would ask engines to
// trust the key for pages it does not cover.
function buildPayload({ siteUrl, key, urls }) {
  if (!KEY_FORMAT.test(key)) throw new Error('indexnow: the key must be 8-128 letters, digits or dashes.');
  const site = new URL(siteUrl);
  if (site.protocol !== 'https:' || !siteUrl.endsWith('/')) throw new Error(`indexnow: siteUrl must be an https address ending in "/": ${siteUrl}`);
  if (!urls.length) throw new Error('indexnow: no addresses to send.');
  if (urls.length > MAX_URLS) throw new Error(`indexnow: ${urls.length} addresses; one request takes at most ${MAX_URLS}.`);
  for (const u of urls) {
    let parsed;
    try {
      parsed = new URL(u);
    } catch (e) {
      throw new Error(`indexnow: "${u}" is not an address.`);
    }
    if (parsed.host !== site.host || parsed.protocol !== 'https:') throw new Error(`indexnow: ${u} is not on ${site.host}; IndexNow takes only the key's own host.`);
  }
  return { host: site.host, key, keyLocation: `${siteUrl}${key}.txt`, urlList: [...new Set(urls)] };
}

// What each answer means (indexnow.org/documentation).
const ANSWERS = {
  200: 'accepted',
  202: 'received; the key is checked later (it must be live at the key location)',
  400: 'invalid format',
  403: 'key not valid: the key file is not live at the key location, or does not hold the key',
  422: 'the addresses are not on the key\'s host, or the key does not match the protocol',
  429: 'too many requests; wait before trying again'
};

function parseArgs(argv) {
  const opts = { send: false, dryRun: false, site: ROOT, endpoint: DEFAULT_ENDPOINT, urls: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--send') opts.send = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--site') opts.site = path.resolve(argv[++i] || '');
    else if (a === '--endpoint') opts.endpoint = argv[++i] || '';
    else if (a === '--url') opts.urls.push(argv[++i] || '');
    else throw new Error(`indexnow: unknown option ${a}`);
  }
  return opts;
}

// `deps` lets a test run it with no network: { fetch, log }.
async function run(argv, deps = {}) {
  const log = deps.log || ((s) => console.log(s));
  const doFetch = deps.fetch || globalThis.fetch;
  const opts = parseArgs(argv);
  const config = JSON.parse(fs.readFileSync(path.join(ROOT, '_src', 'site.config.json'), 'utf8'));
  const key = findKey(ROOT);
  const sitemap = path.join(opts.site, 'sitemap.xml');
  if (!opts.urls.length && !fs.existsSync(sitemap)) throw new Error(`indexnow: ${sitemap} is missing; build the site first (node _tools/build-site.js), or name addresses with --url.`);
  const urls = opts.urls.length ? opts.urls : parseSitemap(fs.readFileSync(sitemap, 'utf8'));
  const payload = buildPayload({ siteUrl: config.siteUrl, key, urls });
  const sending = opts.send && !opts.dryRun;
  log(`${sending ? 'Sending' : 'Dry run, nothing is sent. Would send'} ${payload.urlList.length} addresses for ${payload.host} to ${opts.endpoint}`);
  log(JSON.stringify(payload, null, 2));
  if (!sending) {
    log(opts.send ? '--dry-run is on, so nothing was sent.' : 'To send for real: add --send, once the site and its key file are live.');
    return { sent: false, payload };
  }
  if (typeof doFetch !== 'function') throw new Error('indexnow: this Node has no fetch (needs Node 18+).');
  const res = await doFetch(opts.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(payload) });
  const meaning = ANSWERS[res.status] || 'unexpected answer';
  log(`Answer: HTTP ${res.status} (${meaning})`);
  return { sent: true, status: res.status, ok: res.status === 200 || res.status === 202, payload };
}

module.exports = { findKey, parseSitemap, buildPayload, parseArgs, run, ANSWERS, KEY_FORMAT, MAX_URLS, DEFAULT_ENDPOINT };

if (require.main === module) {
  run(process.argv.slice(2)).then(
    (r) => process.exit(r.sent && !r.ok ? 1 : 0),
    (e) => {
      console.error(e.message);
      process.exit(1);
    }
  );
}
