// _tools/indexnow.js tells Bing, Yandex and the other IndexNow engines which pages are new.
// What these pin, and why:
// - it sends NOTHING unless asked with --send (and never with --dry-run): a submission is a public act the owner
//   allows first. Every test runs offline: a fake fetch records the call, and the real one fails the test;
// - the key is a file at the site's root whose content is its own name (the protocol's proof of ownership), and
//   only the home domain's own addresses are ever sent;
// - the build and the tests never run it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { findKey, parseSitemap, buildPayload, parseArgs, run, DEFAULT_ENDPOINT, MAX_URLS } = require('../indexnow.js');
const { readConfig, ROOT } = require('../build-site.js');

const CONFIG = readConfig();
const tmpDirs = [];
const realFetch = globalThis.fetch;
test.before(() => {
  globalThis.fetch = () => {
    throw new Error('the test reached the real network');
  };
});
test.after(() => {
  globalThis.fetch = realFetch;
  for (const d of tmpDirs) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
function tmp() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'meetbell-indexnow-'));
  tmpDirs.push(d);
  return d;
}
const KEY = 'abc12345-KEY';
const logs = () => {
  const lines = [];
  return { lines, log: (s) => lines.push(s) };
};

test('findKey: the one <key>.txt whose content is its own name; none or two is refused', () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'robots.txt'), 'User-agent: *');
  fs.writeFileSync(path.join(d, 'llms.txt'), '# x');
  assert.throws(() => findKey(d), /found 0/);
  fs.writeFileSync(path.join(d, `${KEY}.txt`), KEY + '\n');
  assert.equal(findKey(d), KEY, 'a trailing newline in the file is fine');
  fs.writeFileSync(path.join(d, 'second-key-1234.txt'), 'second-key-1234');
  assert.throws(() => findKey(d), /found 2/);
});

test('parseSitemap reads every <loc>, entities decoded', () => {
  const xml = '<urlset><url><loc>https://x.org/</loc></url><url><loc>\n https://x.org/a.html?b=1&amp;c=2 </loc></url></urlset>';
  assert.deepEqual(parseSitemap(xml), ['https://x.org/', 'https://x.org/a.html?b=1&c=2']);
});

test('buildPayload: only the site\'s own host, https, no duplicates, a valid key', () => {
  const p = buildPayload({ siteUrl: 'https://x.org/', key: KEY, urls: ['https://x.org/', 'https://x.org/a.html', 'https://x.org/a.html'] });
  assert.deepEqual(p, { host: 'x.org', key: KEY, keyLocation: `https://x.org/${KEY}.txt`, urlList: ['https://x.org/', 'https://x.org/a.html'] });
  const bad = (urls, re, site = 'https://x.org/', key = KEY) => assert.throws(() => buildPayload({ siteUrl: site, key, urls }), re);
  bad(['https://abhi10304.github.io/meetbell-site/'], /not on x\.org/);
  bad(['http://x.org/a.html'], /not on x\.org/);
  bad([], /no addresses/);
  bad(['https://x.org/'], /key must be/, 'https://x.org/', 'short');
  bad(Array.from({ length: MAX_URLS + 1 }, (_, i) => `https://x.org/p${i}`), /at most/);
});

test('the real site: one key at the root, the home domain\'s sitemap, never the github.io copy', () => {
  const key = findKey(ROOT);
  const urls = parseSitemap(fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8'));
  const p = buildPayload({ siteUrl: CONFIG.siteUrl, key, urls });
  assert.equal(p.host, 'meetbell.accessisight.com');
  assert.equal(p.keyLocation, `https://meetbell.accessisight.com/${key}.txt`);
  assert.ok(p.urlList.every((u) => u.startsWith('https://meetbell.accessisight.com/')));
});

test('no flag: a dry run that prints what it would send and never reaches the network', async () => {
  const out = logs();
  const r = await run([], { log: out.log });
  assert.equal(r.sent, false);
  assert.match(out.lines[0], /^Dry run, nothing is sent\. Would send \d+ addresses for meetbell\.accessisight\.com to https:\/\/api\.indexnow\.org\/indexnow$/);
  assert.match(out.lines.at(-1), /add --send/);
});

test('--dry-run wins over --send', async () => {
  const out = logs();
  const r = await run(['--send', '--dry-run'], { log: out.log, fetch: () => assert.fail('--dry-run must not send') });
  assert.equal(r.sent, false);
  assert.match(out.lines.at(-1), /--dry-run is on/);
});

test('--send: one POST of the JSON; 200 and 202 are ok, 403 is not', async () => {
  for (const [status, ok] of [[200, true], [202, true], [403, false]]) {
    const calls = [];
    const r = await run(['--send'], { log: () => {}, fetch: async (url, init) => (calls.push({ url, init }), { status }) });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, DEFAULT_ENDPOINT);
    assert.equal(calls[0].init.method, 'POST');
    assert.deepEqual(JSON.parse(calls[0].init.body), r.payload);
    assert.equal(r.ok, ok, `HTTP ${status}`);
  }
});

test('a missing sitemap, another host or an unknown option is an error, and nothing is sent', async () => {
  await assert.rejects(() => run(['--send', '--site', tmp()], { log: () => {}, fetch: () => assert.fail('must not send') }), /build the site first/);
  await assert.rejects(() => run(['--send', '--url', 'https://abhi10304.github.io/meetbell-site/'], { log: () => {}, fetch: () => assert.fail('must not send') }), /not on meetbell\.accessisight\.com/);
  assert.throws(() => parseArgs(['--sned']), /unknown option --sned/);
});

test('the command line: with no flag it prints the dry run, exits 0, sends nothing', () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, '_tools', 'indexnow.js')], { encoding: 'utf8', timeout: 30000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Dry run, nothing is sent/);
});

test('the build and the other tests never run it', () => {
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, '_tools', 'build-site.js'), 'utf8'), /indexnow/i);
  for (const f of fs.readdirSync(__dirname).filter((n) => n.endsWith('.test.js') && n !== 'indexnow.test.js')) {
    assert.doesNotMatch(fs.readFileSync(path.join(__dirname, f), 'utf8'), /require\([^)]*indexnow/, `${f} does not load the submitter`);
  }
});
