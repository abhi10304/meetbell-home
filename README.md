# Meetbell home (meetbell.accessisight.com)

Meetbell's website: the SEO home, the address in the privacy policy Google holds. GitHub Pages publishes the
repository root as it is (branch `main`, folder `/`, Jekyll; folders starting with `_` are never served).

The old copy at <https://abhi10304.github.io/meetbell-site/> (repository meetbell-site) stays online for the app's
version check (`version.json`) and Microsoft's admin approval (`approved.html`); its pages name their twins here as
canonical. New pages go here only. The privacy policy's text must stay the same in both repositories.

| Where | What |
| --- | --- |
| `_src/` | The page sources. `site.config.json` is the one place the site's address, the store links, the versions on each store and the dates live. `_layout/` holds the head, header and footer every page shares. |
| `_tools/build-site.js` | Writes the pages, `robots.txt`, `sitemap.xml`, `llms.txt` and `llms-full.txt` at the root from `_src/` (tokens like `%SITE_URL%` filled in; social tags, breadcrumb and article JSON-LD made from what each page shows). |
| `_tools/site-audit.js` | The quality gate in real headless Chrome: speed, contrast, focus, headings, landmarks, reflow at 320 px, links. |
| `_tools/shoot-pages.js` | Full-page screenshots at any widths. |
| `_tools/make-og.js` | Each page's sharing picture, `img/og-<page>.jpg` (1200 x 630): its h1 on the site's own sky and plane, or the home's own first screen (`og` in `site.config.json`: a sky, `page`, or `own` for a page that keeps its app scene). Run after the build when a headline changes, then build again. |
| `_tools/indexnow.js` | Tells Bing and the other IndexNow engines about the pages. Sends nothing without `--send`. |
| `_tools/test/` | `node --test _tools/test/*.test.js`: the build, the published files, the audit's own logic, IndexNow (offline), and the github.io copy if it is checked out beside this one (`../site-gh`). |
| Inner pages' layout | The build lays every inner page out (WEB-11, `articleLayout`): from 1100 px the article (720 px at most) and a side card that stays in view (the plane, three facts, both stores, "On this page" from the page's `<h2 id>`s); narrower, the card after the first section (a fix guide's after its last section's words, where Meetbell comes in, before its Sources; from 1100 px beside that section). `pictures` in `site.config.json` gives a guide or comparison page its picture of the app at the end of that first section. Pages keep their own files; nothing to add to a new page. |
| `video/` | The flight clips (WEB-10): real flights recorded in the app's snap mode (the app repository's tools/testing/store/video.py), WebM and MP4, each under 1.2 MB. `clips` in `site.config.json` names each one's files, poster (`img/clip-<id>.webp`), size, words and length; a page shows one with `%CLIP_<ID>%` and describes it with `%VIDEO_<ID>%` (its VideoObject). They load only when played (`preload="none"`); the home plays them while in view, never with reduced motion. To replace a clip, drop its new files in under the same names (re-encode an MP4 over 1.2 MB: `ffmpeg -i in.mp4 -an -c:v libx264 -preset slow -b:v 950k -pass 1/2 -movflags +faststart`), make the poster from its first frame, build, test. |
| `style.css`, `img/`, `CNAME`, `<key>.txt` | Published as they are; the build does not touch them. Every page links `style.css` except the home, which links `home.css` (its scroll world, look C; `stylesheets` in `site.config.json` names a page's own). `home.css` is built from `_src/home.css` without its comments (`styles` in `site.config.json`): edit the source, then build. `home-nojs.css` (the same way) is linked only inside `<noscript>`: without script it turns on what `js/home.js` would (the world's layers and pictures, the drift); keep its pictures in step with home.css's `.ready` / `.art` rules (a test checks). The home's pictures: `img/sky/` (the first screen and the plane's lit pictures), `img/world/` (what it flies through, `-desktop` / `-phone` where they differ). |
| `_src/js/` | The home's scripts, joined into `js/` by the build (`bundles` in `site.config.json`). The page itself loads only `js/boot.js`, which after load adds `js/home.js` (the world's pictures in two steps, the card's swing, the scroll animations where CSS scroll-driven animations are missing: `?fallback` forces that path), `js/try-card.js` and, where painting is cheap, `js/live-sky.js` (`?at=golden` keeps the painted sky, `?t=<ISO time>` paints another moment). |

## Change a page

1. Edit `_src/<page>.html` (or the layout), then `node _tools/build-site.js`. A page whose text (title, description,
   main) changed is dated today in `_src/lastmod.json`: that date is its sitemap `lastmod` and its dateline; the other
   pages keep theirs (`--check` names a page whose text changed but was not built). Commit `lastmod.json` with it.
2. `node --test _tools/test/*.test.js` (fails if a published file differs from a fresh build, a title is 60 characters
   or more, a description 155 or more, a link is broken, a picture has no size, JSON-LD doesn't parse…).
3. Look at it: `node _tools/shoot-pages.js . all --widths 320,390,1440 --pattern "{page}-{width}.png" --serve --out <dir>`,
   and run `node _tools/site-audit.js`.
4. When facts change (a new version on a store, a re-checked competitor), change `_src/site.config.json`
   (`winVersion`, `macVersion`, `updated`, `competitorsChecked`). Each store's next version waits behind a switch:
   `winNext` / `macNext` (`{ "version": "1.2.0", "live": false }`) make every page say "1.2.0 coming soon" beside that
   store's live version; flip `winNext.live` and `macNext.live` in the same build, only once both stores show the version (a pre-1.2.0 Mac store would otherwise be described by 1.2.0's Mac sentences; until then the pages say "coming soon", which is true; `"splitRelease": true` in the config allows one on purpose). Set its `live` to true (and `winNext.date`, the day, for the
   changelog's heading) and build (then, at leisure, `winVersion` / `macVersion` to it). A version's new features are
   written ahead between `<!--next-->` and `<!--/next-->` (what they replace between `<!--now-->` and `<!--/now-->`),
   shown once `winNext.live` is true; the Mac pages' own between `<!--mac-next-->` / `<!--mac-now-->` (`macNext.live`).
   The count of meeting services follows the Windows version on the store (`services`: the names per version).
   A page whose rivals were re-checked on its own day gets that date in `competitorsCheckedOn` (the others keep
   `competitorsChecked`). Also there: `sentence` (the one sentence that says what Meetbell is: llms.txt, About, the
   Organization data), `profiles` (the brand's own LinkedIn, Instagram, X and YouTube pages: the Organization's sameAs)
   and `msStoreCampaign` (every visible Microsoft Store link carries `?cid=` it; the data keeps the plain address). Claims about other products come only from their own
   pages, checked on the day, with the date shown and the page linked under "Sources".

A literal percent word in a page (like `%APPDATA%`) is written `&#37;APPDATA&#37;`, since the build refuses unknown
tokens.

## After publishing

- Search Console and Bing Webmaster Tools: submit `https://meetbell.accessisight.com/sitemap.xml`.
- `node _tools/indexnow.js` prints what it would send; `node _tools/indexnow.js --send` sends it (only after the owner
  says the site may go live).

## Response headers

The pages carry their own Content-Security-Policy and referrer policy as `<meta>` tags (no script runs except
`approved.html`'s own, allowed by its hash). GitHub Pages can't send other headers; tick **Enforce HTTPS** in the
repository's Pages settings so plain http redirects and HSTS is sent.
