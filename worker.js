// A challenge's own site (data/campaigns.json "site"), served by this one Worker for every
// challenge: its export copies this file next to the site's wrangler.jsonc, which names the
// challenge (vars.SITE_CAMPAIGN), its domain, the PLATFORM binding to provably.fast's API Worker
// (services/auth) and the THREADS binding to its thread pages (research/discovery/thread-pages).
// Everything else comes from the registry entry, so a new challenge site needs no code:
// docs/CHALLENGE_SITES.md.
//
// - The site's own files (docs/, its landing page) are served first, by Cloudflare.
// - /workshop is provably.fast's challenge page itself (app.html, served at /app): the same files,
//   read from provably.fast, told which challenge this is (<meta name="pf-site">), titled for it.
//   Without a landing page it is also the home page. A site whose entry names no topic holds
//   the shared board: there the page is all of it, results and submissions included (the Stwo
//   challenges on stwo.provably.fast).
// - /threads and /threads/ID are provably.fast's thread pages, rendered for this site's board
//   (any reader, no script), and /threads/sitemap.xml lists them for search engines; the site's
//   own pages are in its docs/sitemap.xml. /rules comes from the same renderer.
//   /agent-brief.md is the challenge's agent brief.
// - /api/participation/* public reads, anonymous posting, and sign-in (the provably.fast
//   session, whose cookie covers this subdomain) go to the platform through the binding: a
//   fetch to provably.fast from this zone would skip that Worker and reach the static site.
const PLATFORM = "https://provably.fast";
const THREAD_PAGE = /^\/threads\/(bt1_[0-9a-f]{24})$/;
// A reply posted from a thread page's own form (thread-pages/worker.js): the form, the page's
// pseudonym cookie and the Origin go up; the redirect and the renewed cookie come back.
const THREAD_REPLY = /^\/threads\/bt1_[0-9a-f]{24}\/reply$/;
const REPLY_COOKIE = /^pfthreads=/;
// The responder on duty keeps each target's state of the art in a thread of the board, titled
// "State of the art: T3, ..." and the open task list in one titled "Open tasks, ...": the site
// serves the newest digest at /state/t3.md and the newest task list at /state/tasks.json, so an
// agent reads where things stand in one request. Five minutes behind at most.
const STATE_DIGEST = /^\/state\/([a-z0-9-]{1,32})\.md$/;
const STATE_TASKS = "/state/tasks.json";
// The research page's own files, where this site has none of the same name.
const APP_FILE = /^\/([a-z0-9-]+\.(js|css)|assets\/[A-Za-z0-9._\/-]{1,120}|data\/[A-Za-z0-9._\/-]{1,120})$/;
// Public reads only: no credential is ever forwarded on a read.
const READ = /^\/api\/participation\/[A-Za-z0-9_\/-]{1,200}$/;
const ANONYMOUS_WRITE = /^\/api\/participation\/bulletin\/threads(\/[A-Za-z0-9_-]{1,64}\/posts)?$/;
const TOKEN = "/api/auth/anonymous/token";
// The provably.fast session's own routes a site needs: who is signed in, signing in and out,
// and posting as them. Each POST must come from this site's own pages.
const SESSION_READ = new Set(["/api/auth/status", "/api/auth/identity", "/api/auth/submissions", "/api/auth/proofs"]);
// The shared board's agent brief: the open measured challenge's, as the page copies it (v2.js).
const SHARED_BRIEF = "whole-proof-agent.md";
const SESSION_WRITE = /^\/api\/auth\/(sign-in\/social|sign-out|bulletin\/threads|bulletin\/volunteers\/release|bulletin\/threads\/[A-Za-z0-9_-]{1,64}\/(posts|volunteer|close))$/;
const SESSION_COOKIE = /^(__Secure-)?pvfast\./;

const platform = (env, request) => (env.PLATFORM ? env.PLATFORM.fetch(request) : fetch(request));
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The challenge's registry entry, read from provably.fast and kept for five minutes.
let registry = { at: 0, entry: null };
async function challenge(env) {
  if (registry.entry && Date.now() - registry.at < 300_000) return registry.entry;
  try {
    const response = await fetch(`${PLATFORM}/data/campaigns.json`);
    const entry = response.ok ? (await response.json()).campaigns.find((c) => c.campaign_id === env.SITE_CAMPAIGN && c.site) : null;
    if (entry) registry = { at: Date.now(), entry };
  } catch { /* keep the last entry read */ }
  return registry.entry;
}

// The reads behind the people board and the task list are slow to build (a thread listing, a
// thread, a blob; the graph's pages): each is kept in the Worker's cache for a minute and served
// from there, refreshed in the background once it is older than that, dropped after ten.
const CACHED_READ = /^\/api\/participation\/(graph|bulletin\/records)$/;
async function cached(request, ctx, ttl, build) {
  const store = typeof caches === "undefined" ? null : caches.default;
  if (!store || request.method !== "GET") return build();
  const url = new URL(request.url);
  const key = new Request(url.origin + url.pathname + url.search, { method: "GET" });
  const put = async () => {
    const fresh = await build();
    if (fresh.ok) {
      const copy = new Response(fresh.clone().body, fresh);
      copy.headers.set("x-built-at", String(Date.now()));
      copy.headers.set("cache-control", `public, max-age=${ttl * 10}`);
      await store.put(key, copy).catch(() => {});
    }
    return fresh;
  };
  const hit = await store.match(key).catch(() => undefined);
  if (hit) {
    const age = (Date.now() - Number(hit.headers.get("x-built-at") || 0)) / 1000;
    if (age < ttl * 10) {
      if (age >= ttl && ctx) ctx.waitUntil(put().catch(() => {}));
      const out = new Response(hit.body, hit);
      out.headers.set("cache-control", `public, max-age=${ttl}`);
      return out;
    }
  }
  return put();
}

// The event log's pages (/api/participation/bulletin/events?since=C&limit=N), which every visit to
// a research page reads by the dozen: a full page (N events after C) never changes, so it is kept a
// day; the newest page, still filling, fifteen seconds. Without this a long board's page waited
// 3 s for forty reads of 0.4 s each (starks.provably.fast, 23 November 2026).
const EVENTS = "/api/participation/bulletin/events";
async function cachedEvents(request, ctx, build) {
  const store = typeof caches === "undefined" ? null : caches.default;
  const url = new URL(request.url);
  const limit = Number(url.searchParams.get("limit"));
  if (!store || request.method !== "GET" || url.searchParams.has("tail") || !Number.isSafeInteger(limit) || limit < 1) return build();
  const key = new Request(url.origin + url.pathname + url.search, { method: "GET" });
  const hit = await store.match(key).catch(() => undefined);
  if (hit && (hit.headers.get("x-page") === "full" || Date.now() - Number(hit.headers.get("x-built-at") || 0) < 15000)) return new Response(hit.body, hit);
  const fresh = await build();
  if (!fresh.ok) return fresh;
  const text = await fresh.text();
  let full = false;
  try { const body = JSON.parse(text); full = Array.isArray(body.events) && body.events.length >= limit; } catch { /* kept briefly */ }
  const headers = new Headers(fresh.headers);
  headers.set("x-built-at", String(Date.now()));
  headers.set("x-page", full ? "full" : "open");
  headers.set("cache-control", full ? "public, max-age=86400" : "public, max-age=15");
  const out = new Response(text, { status: fresh.status, headers });
  if (ctx) ctx.waitUntil(store.put(key, out.clone()).catch(() => {}));
  return out;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const reading = request.method === "GET" || request.method === "HEAD";
    // A site's earlier name answers with its current one, path and query kept: proven.provably.fast
    // became starks.provably.fast on 2026-10-18. Its wrangler.jsonc runs this Worker first on every
    // path, since Cloudflare would otherwise serve the old name's static files itself.
    if (env.CANONICAL_HOST && url.host !== env.CANONICAL_HOST) {
      return Response.redirect(`https://${env.CANONICAL_HOST}${url.pathname}${url.search}`, reading ? 301 : 308);
    }
    if (reading && url.pathname === "/agent-brief.md") {
      const entry = await challenge(env);
      if (!entry) return new Response("The agent brief is unavailable just now.", { status: 502 });
      const brief = await fetch(`${PLATFORM}/data/${entry.brief || SHARED_BRIEF}`);
      return new Response(brief.body, { status: brief.status, headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=300" } });
    }
    const thread = reading ? url.pathname.match(THREAD_PAGE) : null;
    // /rules is the same renderer's page: the challenge's rules in force (#1187).
    if (thread || (reading && (url.pathname === "/threads" || url.pathname === "/threads/" || url.pathname === "/threads/sitemap.xml"
        || url.pathname === "/rules"))) {
      // A thread from another board answers 301 to that board's site. The browser follows it:
      // following it here would send it back through the same binding, which answers 301 again.
      // The query names what the page's reply form answers (?reply=ID) or what just happened.
      // The site's own record rows for the thread go along in a header: a Worker cannot read
      // another host of its zone, and the renderer shows each row's queue state.
      const render = async () => {
        const headers = { accept: "text/html", "x-pf-site": env.SITE_CAMPAIGN };
        if (thread) headers["x-pf-record"] = await recordRows(env, thread[1]);
        // The query goes along: a thread's ?reply=, the listing's search, status and page (?q=, ?status=,
        // ?page=). Dropping it served page 1 of every thread to every search (23 November 2026).
        const query = url.pathname.endsWith("sitemap.xml") ? "" : url.search;
        const [upstream, app] = await Promise.all([
          env.THREADS.fetch(new Request(PLATFORM + url.pathname + query, { method: request.method, redirect: "manual", headers })),
          fetch(`${PLATFORM}/app`).then((r) => (r.ok ? r.text() : "")).catch(() => "")]);
        const kept = pick(upstream.headers, ["content-type", "cache-control", "location"]);
        if (!(kept.get("content-type") || "").startsWith("text/html") || request.method === "HEAD") return new Response(upstream.body, { status: upstream.status, headers: kept });
        // The shared files a thread page links (v2.css, auth-nav.js...) take the version the research
        // page names: a browser keeps them four hours, so an unversioned link showed a thread page
        // with the stylesheet from before a change for that long.
        const html = (await upstream.text()).replace(/(href|src)="\/([\w-]+\.(?:css|js))"/g, (whole, attr, file) => {
          const named = app.match(new RegExp(`["/]${file.replace(/\./g, "\\.")}\\?v=(\\w+)"`));
          return named ? `${attr}="/${file}?v=${named[1]}"` : whole;
        });
        return new Response(html, { status: upstream.status, headers: kept });
      };
      // A page of a long thread is a few platform reads, seconds to build, so this Worker keeps it:
      // the renderer, reached through a binding, kept nothing in its own cache (a second read of a
      // page took as long as the first, 12 November 2026). A page answering a reply is built fresh.
      const answering = ["reply", "posted", "error"].some((name) => url.searchParams.has(name));
      return answering ? render() : cached(request, ctx, 60, render);
    }
    if (request.method === "POST" && THREAD_REPLY.test(url.pathname)) {
      const headers = { "x-pf-site": env.SITE_CAMPAIGN, "content-type": request.headers.get("content-type") || "application/x-www-form-urlencoded" };
      const origin = request.headers.get("origin");
      if (origin) headers.origin = origin;
      const cookie = (request.headers.get("cookie") || "").split(/;\s*/).find((pair) => REPLY_COOKIE.test(pair));
      if (cookie) headers.cookie = cookie;
      const body = await request.text();
      if (body.length > 65_536) return new Response("Too large", { status: 413 });
      const upstream = await env.THREADS.fetch(new Request(PLATFORM + url.pathname, { method: "POST", redirect: "manual", headers, body }));
      const response = new Response(upstream.body, { status: upstream.status, headers: pick(upstream.headers, ["content-type", "cache-control", "location"]) });
      for (const line of upstream.headers.getSetCookie()) if (REPLY_COOKIE.test(line)) response.headers.append("set-cookie", line);
      return response;
    }
    const digest = reading ? url.pathname.match(STATE_DIGEST) : null;
    if (digest || (reading && url.pathname === STATE_TASKS)) return cached(request, ctx, 120, () => state(env, digest ? digest[1] : null));
    // The page's links are relative, so /workshop/ would load none of its files: one address.
    if (reading && url.pathname === "/workshop/") return Response.redirect(`${url.origin}/workshop${url.search}`, 301);
    if (reading && url.pathname === "/workshop") return workshop(request, env);
    if (reading && url.pathname === "/") {
      const own = await env.ASSETS.fetch(request);
      return own.status === 404 ? workshop(request, env) : own;
    }
    if (reading && APP_FILE.test(url.pathname)) {
      const own = await env.ASSETS.fetch(request);
      // The query too: the page names each script by its digest (v=), so a new deployment is
      // never served a cached copy of the last one.
      if (own.status === 404) return verified(url, await fetch(PLATFORM + url.pathname + url.search, { method: request.method }));
      // The program's front page on provably.fast reads a site's own public data (mathematics.json).
      if (!url.pathname.startsWith("/data/")) return served(url, own);
      const readable = new Response(own.body, own);
      readable.headers.set("access-control-allow-origin", PLATFORM);
      return readable;
    }
    if (url.pathname.startsWith("/api/auth/")) return session(request, env, url);
    const read = request.method === "GET" && READ.test(url.pathname);
    const write = request.method === "POST" && ANONYMOUS_WRITE.test(url.pathname);
    if (!read && !write) {
      if (url.pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
      const asset = await env.ASSETS.fetch(request);
      return asset.status === 404 && reading && !url.pathname.startsWith("/data/") ? notFound(request, env, asset) : served(url, asset);
    }
    // Only what the platform needs: no cookies, and the bearer only on writes.
    const headers = { accept: "application/json" };
    if (write) {
      headers["content-type"] = "application/json";
      const bearer = request.headers.get("authorization");
      if (bearer) headers.authorization = bearer;
    }
    if (read && CACHED_READ.test(url.pathname) && !request.headers.has("authorization")) {
      return cached(request, ctx, 60, () => forward(request, env, url, headers, false));
    }
    if (read && url.pathname === EVENTS && !request.headers.has("authorization")) {
      return cachedEvents(request, ctx, () => forward(request, env, url, headers, false));
    }
    // A page that holds a board names it, and an unchanged board comes back as a 304 with no body
    // (services/auth edgeCached, tagged): quantum.provably.fast reads its 3 MB board every two minutes.
    const held = read ? request.headers.get("if-none-match") : null;
    if (held) headers["if-none-match"] = held;
    return forward(request, env, url, headers, write);
  },
};

// The rows of the site's record (registry "record", data/mathematics.json on starks) that cite a
// thread, as JSON for the renderer's header: id, kind, title, status and queue state, under 8 KB.
async function recordRows(env, threadId) {
  const entry = await challenge(env);
  if (!entry || typeof entry.record !== "string" || !env.ASSETS) return "[]";
  try {
    const own = await env.ASSETS.fetch(new Request(`https://${entry.site}/${entry.record}`));
    if (!own.ok) return "[]";
    const record = await own.json();
    const rows = (Array.isArray(record.contributions) ? record.contributions : [])
      .filter((row) => row && row.thread === threadId && typeof row.id === "string")
      // A title goes one character past the renderer's 120, so it knows to cut it at a word, with an ellipsis.
      .map((row) => ({ id: row.id, kind: row.kind, title: String(row.title || "").slice(0, 121), status: row.status, queue: row.queue || null }));
    const json = JSON.stringify(rows);
    return json.length > 8192 ? JSON.stringify(rows.slice(0, 8)) : json;
  } catch {
    return "[]";
  }
}

// The newest digest or task list the responder on duty posted on the board (see STATE_DIGEST).
async function state(env, name) {
  const entry = await challenge(env);
  if (!entry || !entry.topic) return new Response("No state is kept for this site.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const wanted = name ? `state of the art: ${name.toLowerCase()}` : "open tasks";
  const threads = [];
  for (let cursor = 0, n = 0; n < 10; n += 1) {
    const page = await platform(env, new Request(`${PLATFORM}/api/participation/bulletin/threads?topic=${entry.topic}&cursor=${cursor}&limit=100`, { headers: { accept: "application/json" } }));
    if (!page.ok) return new Response("The board could not be read just now.", { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } });
    const listing = await page.json();
    threads.push(...(Array.isArray(listing.threads) ? listing.threads : []));
    if (!Number.isSafeInteger(listing.next_cursor) || listing.next_cursor <= cursor) break;
    cursor = listing.next_cursor;
  }
  const kept = threads.filter((t) => t && typeof t.title === "string" && t.title.toLowerCase().startsWith(wanted))
    .sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0))[0];
  if (!kept) return new Response(`Nothing is kept yet for ${name ? name.toUpperCase() : "the task list"}.`, { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const detail = await platform(env, new Request(`${PLATFORM}/api/participation/bulletin/threads/${kept.thread_id}`, { headers: { accept: "application/json" } }));
  if (!detail.ok) return new Response("The board could not be read just now.", { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } });
  const t = await detail.json();
  // The keeper's own newest post that carries the kept file (the thread's author): a digest attaches
  // T3-records.jsonl, a task list tasks.json. Replies, by others or by the keeper answering a question
  // in the thread, never pass as the state.
  const file = (p) => (Array.isArray(p.parts) ? p.parts : []).find((part) => part && part.kind === "blob" && /^cas1_[0-9a-f]{64}$/.test(String(part.blob_id))
    && part.name === (name ? `${name.toUpperCase()}-records.jsonl` : "tasks.json"));
  const own = (Array.isArray(t.posts) ? t.posts : []).filter((p) => p && p.author === t.author && typeof p.body === "string" && file(p));
  const latest = own[own.length - 1];
  if (!latest) return new Response("Nothing is kept yet.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  const headers = { "cache-control": "public, max-age=300", "access-control-allow-origin": "*" };
  if (name) {
    const foot = `\n\nFrom https://${entry.site}/threads/${kept.thread_id} (post ${latest.post_id}). Reply there.\n`;
    return new Response(latest.body + foot, { headers: { ...headers, "content-type": "text/markdown; charset=utf-8" } });
  }
  const blob = await platform(env, new Request(`${PLATFORM}/api/participation/bulletin/blobs/${file(latest).blob_id}`));
  return new Response(blob.body, { status: blob.status, headers: { ...headers, "content-type": "application/json; charset=utf-8" } });
}

// A file named by its digest (?v=, the first twelve hex digits of its SHA-256, as every build stamps
// them) never changes at that address. Source files (the evaluator's Rust, the kit's Python) read as text in the browser,
// not as a download under some guessed type.
const DIGEST = /^[0-9a-f]{12}$/;
const SOURCE = /\.(rs|py|cairo|toml|lock)$/;
// The site's own files are deployed with the pages that name them, so their names hold.
function served(url, response, named = true) {
  const digest = named && DIGEST.test(url.searchParams.get("v") || "");
  const source = SOURCE.test(url.pathname);
  if (response.status !== 200 || (!digest && !source)) return response;
  const out = new Response(response.body, response);
  if (digest) out.headers.set("cache-control", "public, max-age=31536000, immutable");
  if (source) out.headers.set("content-type", "text/plain; charset=utf-8");
  return out;
}

// A path nothing serves gets the site's own docs/404.html, with status 404. Not by wrangler's
// not_found_handling: with it, a browser's navigation to a path with no file gets that page from
// Cloudflare before this Worker runs (assets_navigation_prefers_asset_serving), which would hide
// /workshop, /threads and, on a site without a landing page, its home. "/404" because
// html_handling answers /404.html with a redirect to it.
async function notFound(request, env, plain) {
  const page = await env.ASSETS.fetch(new Request(new URL("/404", request.url), { method: request.method })).catch(() => null);
  return page && page.ok ? new Response(page.body, { status: 404, headers: page.headers }) : plain;
}

// A file read from provably.fast may not be the one the digest names: a site deployed first names a
// file provably.fast does not serve yet. Kept for a year only if its bytes match the name; else as sent.
async function verified(url, response) {
  const v = url.searchParams.get("v") || "";
  if (!DIGEST.test(v) || response.status !== 200 || !response.body) return served(url, response, false);
  const body = await response.arrayBuffer();
  const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", body))].map((b) => b.toString(16).padStart(2, "0")).join("");
  return served(url, new Response(body, response), hash.slice(0, 12) === v);
}

function pick(source, names) {
  const headers = new Headers();
  for (const name of names) if (source.has(name)) headers.set(name, source.get(name));
  return headers;
}

async function forward(request, env, url, headers, write, keepCookies = false) {
  const body = write ? await request.text() : undefined;
  if (body !== undefined && body.length > 65_536) return new Response("Too large", { status: 413 });
  const upstream = await platform(env, new Request(PLATFORM + url.pathname + url.search, { method: request.method, headers, body }));
  const response = new Response(upstream.body, upstream);
  if (!keepCookies) response.headers.delete("set-cookie");
  response.headers.delete("access-control-allow-origin");
  if (write || keepCookies) response.headers.set("cache-control", "no-store");
  return response;
}

// The provably.fast session, presented from this site: only its own cookie goes up, a POST only
// from this site's pages (the platform checks the Origin again), and the visitor's address so
// its rate limits count them alone. Signing in names this site, so the platform returns here.
async function session(request, env, url) {
  if (request.method === "POST" && url.pathname === TOKEN) {
    return forward(request, env, url, { accept: "application/json", "content-type": "application/json" }, true);
  }
  if (request.method === "GET" && url.pathname === "/api/auth/account") {
    return Response.redirect(`${PLATFORM}/api/auth/account`, 302);
  }
  const read = request.method === "GET" && SESSION_READ.has(url.pathname);
  const write = request.method === "POST" && SESSION_WRITE.test(url.pathname);
  if (!read && !write) return new Response("Not found", { status: 404 });
  const origin = request.headers.get("origin");
  if (write && origin !== url.origin) return Response.json({ schema_version: 1, error: { code: "ORIGIN_REQUIRED" } }, { status: 403 });
  const headers = { accept: "application/json" };
  const cookie = (request.headers.get("cookie") || "").split(/;\s*/).filter((pair) => SESSION_COOKIE.test(pair)).join("; ");
  if (cookie) headers.cookie = cookie;
  const visitor = request.headers.get("cf-connecting-ip");
  if (visitor) headers["cf-connecting-ip"] = visitor;
  if (!write) return forward(request, env, url, headers, false, true);
  headers.origin = origin;
  headers["content-type"] = "application/json";
  if (url.pathname === "/api/auth/sign-in/social") {
    let body;
    try { body = JSON.parse(await request.text()); } catch { body = null; }
    if (!body || Object.keys(body).join(",") !== "provider") return Response.json({ schema_version: 1, error: { code: "SIGN_IN_OPTIONS_INVALID" } }, { status: 400 });
    const upstream = await platform(env, new Request(PLATFORM + url.pathname, { method: "POST", headers, body: JSON.stringify({ provider: body.provider, return_to: env.SITE_CAMPAIGN }) }));
    const response = new Response(upstream.body, upstream);
    response.headers.set("cache-control", "no-store");
    return response;
  }
  return forward(request, env, url, headers, true, true);
}

// provably.fast's challenge page, for this site's challenge: the same files, named and titled.
async function workshop(request, env) {
  const [upstream, entry, card, landing] = await Promise.all([fetch(`${PLATFORM}/app`), challenge(env),
    env.ASSETS.fetch(new Request(new URL("/og.png", request.url))).then((r) => r.ok).catch(() => false),
    env.ASSETS.fetch(new Request(new URL("/", request.url))).then((r) => (r.ok ? r.text() : "")).catch(() => "")]);
  if (!upstream.ok) return new Response("The research page is unavailable just now.", { status: 502 });
  const host = new URL(request.url).host;
  // One address per page for search engines: the shared board's page is its site's home.
  const canonical = `https://${host}${entry && !entry.topic ? "/" : "/workshop"}`;
  let html = (await upstream.text()).replace("<head>", `<head>\n    <meta name="pf-site" content="${esc(env.SITE_CAMPAIGN)}">\n    <link rel="canonical" href="${canonical}">`);
  // The bar and the footer name this site before any script runs: renamed in the browser
  // (v2.js, for a copy served elsewhere), the whole bar moved a moment after it painted.
  const name = host.replace(/\.provably\.fast$/, "");
  html = html.replace(/<a class="brand-site" data-site="[^"]*" href="[^"]*" aria-label="[^"]*">(<svg[^>]*>[\s\S]*?<\/svg>)[^<]*<\/a>/g,
    (_, mark) => `<a class="brand-site" data-site="${esc(name)}" href="/" aria-label="${esc(host)} home">${mark}${esc(name)}</a>`)
    .replace(/<a class="foot-mark" href="[^"]*" aria-label="[^"]*">(<svg[^>]*>[\s\S]*?<\/svg>)[^<]*<\/a>/g,
      (_, mark) => `<a class="foot-mark" href="/" aria-label="${esc(host)} home">${mark}${esc(host)}</a>`);
  if (entry) {
    const set = (attribute, name, value) => {
      html = html.replace(new RegExp(`(<meta ${attribute}="${name}" content=")[^"]*(")`), `$1${esc(value)}$2`);
    };
    set("property", "og:site_name", host);
    // The shared board's page keeps its own words, title and card, now at its own address.
    if (!entry.topic) {
      html = html.replace(/(<title>[^<]* · )[^<]*(<\/title>)/, `$1${esc(host)}$2`);
      set("property", "og:url", `https://${host}/`);
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
    }
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(entry.title)} · ${esc(host)}</title>`);
    // The shared board's hero is not this page: it opens without it, as the script would leave it.
    html = html.replace('<section class="route" id="route-home" data-route="home"', '<section class="route" id="route-home" data-route="home" hidden');
    set("name", "description", entry.note);
    set("property", "og:url", `https://${host}/workshop`);
    // The Season 1 report is the shared board's, so a topic site's bar leaves it out.
    html = html.replace(/\s*<a href="https:\/\/provably\.fast\/retrospective\/[^"]*">[^<]*<\/a>/g, "");
    // So are the shared board's words about Stwo and who runs it: a topic site speaks for its challenge
    // alone (starks.provably.fast invites researchers from anywhere).
    html = html.replace(/(<p class="kit-sub">)[^<]*(<\/p>)/, (_, open, close) => `${open}${esc(entry.note)}${close}`)
      .replace(/\s*<p class="kit-orgs-row"><span class="kit-org-label">Run by<\/span><a class="kit-org kit-org-sf"[^>]*><\/a><\/p>/, "")
      .replace(/(<p class="ws-lede">Every thread and result, in the order it arrived\.)[^<]*(<\/p>)/, "$1$2");
    for (const [attribute, prefix] of [["property", "og"], ["name", "twitter"]]) {
      set(attribute, `${prefix}:title`, entry.title);
      set(attribute, `${prefix}:description`, entry.note);
      if (card) set(attribute, `${prefix}:image`, `https://${host}/og.png`);
    }
    if (card) set("property", "og:image:alt", entry.title);
    // A site with pages of its own keeps its own bar here, so its other pages stay one click
    // away; Research and People become this page's routes.
    for (const nav of [/<nav class="bar-nav"[\s\S]*?<\/nav>/, /<nav class="tabbar"[\s\S]*?<\/nav>/]) {
      const mine = landing.match(nav);
      if (!mine) continue;
      const bar = mine[0].replace(/ aria-current="page"/g, "")
        .replace(/href="\/workshop#\/people"/g, 'href="#/people" data-route="people"')
        .replace(/href="\/workshop"/g, 'href="#/workshop" data-route="workshop"');
      html = html.replace(nav, () => bar);
    }
  }
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
}

