# Burrito landing page

The homepage: a single page for the root domain, <https://burritolang.org>. It introduces Burrito and links to the interactive
playground (<https://play.burritolang.org>) and the source repository (<https://github.com/burritolang/burrito>). It is independent of
[`../playground/`](../playground) (the playground): different Worker, different directory, no shared code, and it loads no interpreter,
WebAssembly, Pyodide or CodeMirror. Burrito's own code is MIT-licensed (see [`LICENSE`](../../LICENSE)).

| Resource | Address | Status |
|---|---|---|
| Official homepage (this directory) | <https://burritolang.org> | prepared, **not deployed yet** |
| Interactive playground (`../playground/`) | <https://play.burritolang.org> | deployed |
| Source repository | <https://github.com/burritolang/burrito> | public |

## Layout

```
website/landing/
├── public/            the only directory that is uploaded (assets.directory)
│   ├── index.html     semantic HTML; metadata; the highlighted example is plain markup
│   ├── styles.css     light/dark via prefers-color-scheme; tokens copied from the playground's theme
│   ├── script.js      optional "Copy code" button (progressive enhancement, no dependencies)
│   ├── robots.txt     allows crawling
│   └── _headers       response headers (configuration for Cloudflare; not served)
├── wrangler.jsonc     Worker "burrito-landing", static assets only, no Worker code; declares burritolang.org as its Custom Domain
├── examples/          the example shown on the page and its expected output (not served)
└── scripts/           check.mjs, browser-check.mjs (not served)
```

There is no build step, no package manager and no dependency. Edit `public/` and deploy it as it is. Not in `public/`, so never
served: this README, `wrangler.jsonc`, `examples/`, `scripts/`, and any local Wrangler state (`.wrangler/`, `.dev.vars*`, both
git-ignored).

The code example is hand-highlighted markup with the playground's syntax colours. Its text must equal
`examples/showcase.brt`, and `scripts/check.mjs` runs that file with the real interpreter and compares the output with the
page. If you change the example, change `showcase.brt` and `showcase.expected.txt` first.

## Cache policy

Every file in `public/` has a stable, unversioned name, so nothing is cached as `immutable`. Cloudflare's default for static
assets applies (`Cache-Control: public, max-age=0, must-revalidate` plus an `ETag`): browsers revalidate on each visit, and a new
deployment is visible at once. `_headers` only adds security headers (`Content-Security-Policy` with `default-src 'none'` and
same-origin styles and scripts, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`). The page makes no requests
outside its own origin, sets no cookies and uses no analytics.

## Check locally

```bash
node website/landing/scripts/check.mjs    # files, links, metadata, headings, cache policy, runs the example on the interpreter
cd website/landing && npx wrangler@4.171.0 dev    # serves public/ at http://127.0.0.1:8787 with the _headers applied
node website/landing/scripts/browser-check.mjs chrome webkit   # real browsers, three widths, light and dark (needs `npm ci` in website/playground/)
```

`check.mjs` needs only Node 22+ and a Python that can run Burrito (`.venv/bin/python` at the repository root, or
`BURRITO_PYTHON`). `browser-check.mjs` reuses the Playwright that `website/playground/` installs and expects the preview above to be running;
`--shots=<directory>` also writes full-page screenshots. Firefox is not covered.

## Deploying

**Status: not deployed.** `wrangler.jsonc` declares the intended production domain explicitly:
`"routes": [{"pattern": "burritolang.org", "custom_domain": true}]`. That has a consequence you must plan for: **the first
`wrangler deploy` itself attaches `burritolang.org` to this Worker** (Cloudflare creates the DNS record and the certificate for that
name). There is no separate "preview on workers.dev first" step, because with a route declared `workers_dev` defaults to `false`.
Test locally instead (below), and take the DNS backup before the deploy, not after.

Prerequisites: a Cloudflare account that owns the `burritolang.org` zone as an active zone, Node 22.12+ for Wrangler (not a
dependency of this repository), and Wrangler `4.171.0` (the version the configuration was checked with). Changing Custom Domains
during a deploy needs Editor access to the Worker and Workers Routes Write on the zone.

The playground is a separate Worker (`burrito-playground`, <https://play.burritolang.org>, declared in
`../playground/wrangler.jsonc`). Nothing here touches it: deploy this Worker from this directory only.

### 1. Check locally (changes nothing)

```bash
node website/landing/scripts/check.mjs
cd website/landing
npx wrangler@4.171.0 dev                          # http://127.0.0.1:8787 with the _headers applied; stop it afterwards
node scripts/browser-check.mjs chrome webkit      # optional; needs `npm ci` in ../playground and the preview above running
npx wrangler@4.171.0 deploy --dry-run             # lists what would be uploaded; deploys nothing
```

### 2. Back up DNS and record the mail records (before deploying)

1. In the Cloudflare dashboard open the zone's DNS records and export them (DNS > Records > Export) or screenshot the whole list.
   Keep the export outside the repository.
2. Record what the world currently sees, so it can be compared after the deploy. These are public lookups; the names below are
   Proton Mail's usual ones, so check them against the records actually in your zone and add any others (for example the Proton
   verification `TXT`):

   ```bash
   mkdir -p ~/burrito-dns && cd ~/burrito-dns
   for q in "MX burritolang.org" "TXT burritolang.org" "A burritolang.org" "AAAA burritolang.org" "CNAME protonmail._domainkey.burritolang.org" \
            "CNAME protonmail2._domainkey.burritolang.org" "CNAME protonmail3._domainkey.burritolang.org" "TXT _dmarc.burritolang.org" "A play.burritolang.org"; do
     echo "## $q"; dig +short $q @1.1.1.1
   done > before.txt
   ```
3. Note which of those records exist today: `MX`, the SPF `TXT`, the Proton verification `TXT`, the DKIM `CNAME`s, the DMARC `TXT`, and
   the record for `play`.

Do not continue if the zone has an `A`, `AAAA` or `CNAME` record on the bare name `burritolang.org` that you do not recognise.
Cloudflare documents that it refuses a Custom Domain on a hostname that has a `CNAME`; its documentation does not say what happens to
an existing `A`/`AAAA` record on the same name, nor does it mention mail records, so this was **not verified**. If the deploy
reports a conflict, remove only the conflicting address record for the bare name (for example a registrar parking record), after
the backup, and never an `MX`, `TXT` or DKIM record or the record for `play`.

### 3. Deploy (this attaches the domain)

```bash
cd website/landing
npx wrangler@4.171.0 login                        # opens a browser; do not paste tokens anywhere
npx wrangler@4.171.0 deploy                       # uploads public/ to the Worker "burrito-landing" and attaches burritolang.org
```

### 4. Verify (after deploying)

1. Repeat the lookups into `after.txt` (same loop, `> after.txt`) and `diff before.txt after.txt`. Every `MX`, `TXT`, DKIM `CNAME`,
   DMARC and `play` result must be unchanged; the only expected difference is the answer for `A`/`AAAA burritolang.org`, which is now
   Cloudflare's. Also compare the dashboard DNS list with the export from step 2.
2. Mail: send a test message to `contact@burritolang.org` and one to `security@burritolang.org` from an outside address and confirm both
   arrive; send one from the Proton account and confirm it is delivered and not marked as spoofed. Proton's domain settings page
   should still show every record as verified.
3. Playground: <https://play.burritolang.org> still loads and runs a program.
4. Page: <https://burritolang.org> renders in light and dark, the example and Copy button work, and the four links go where they
   say. `curl -sI https://burritolang.org/` shows the security headers (`content-security-policy` and others) and no `immutable`;
   `curl -s https://burritolang.org/robots.txt` allows crawling.
5. After the first real deployment, update the root README ("prepared but not deployed yet") and the status table above.

### Rolling back

`npx wrangler@4.171.0 rollback` returns the Worker to its previous version (there is none before the first deploy). It does not
detach the domain: to do that, remove the Custom Domain from the Worker in the dashboard (Settings > Domains & Routes), and remove the
`routes` entry from `wrangler.jsonc` so that a later deploy does not attach it again. If a record was changed by mistake, restore it
from the step 2 export.

### Why the domain is declared in `wrangler.jsonc`

Cloudflare's documentation says routes declared in the Wrangler configuration override routes changed in the dashboard on the next
deploy, and recommends omitting `route`/`routes` when the dashboard manages them; it does not state explicitly what a deploy does to
a dashboard-attached Custom Domain when the configuration has none. A configuration that declares the domain removes that
uncertainty: every deploy states the same domain it already has. How Wrangler behaves when a deploy declares a Custom Domain that
is already attached is **not verified** either; after any deploy, confirm the Worker's Domains & Routes list still shows
`burritolang.org`.

`www.burritolang.org` is not configured and no redirect is prepared; decide that separately if it is wanted.
