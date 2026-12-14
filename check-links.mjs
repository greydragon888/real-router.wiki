#!/usr/bin/env node
// Link checker for the real-router wiki.
//
//   node check-links.mjs            # check everything, exit 1 on findings
//   node check-links.mjs --quiet    # only print the summary
//
// Checks, in order:
//   1. internal page links      — ](Page) / ](./Page) / ](Page#anchor)
//   2. in-page anchors          — against the real headings of the target page
//   3. monorepo paths           — tree/master/<path> and blob/master/<path>
//   4. prose paths              — examples/... written outside a link (shell commands)
//   5. internal-doc links       — CLAUDE.md / ARCHITECTURE.md / .claude/ are unreachable
//                                 for a reader and must not be linked
//   6. README links into here   — the page and the heading of each wiki URL in the
//                                 monorepo's README.md and packages/*/README.md
//   7. tracker references       — a page references no issue, pull request or
//                                 project RFC, linked or bare
//
// Checks 3, 4 and 6 need the monorepo. It is looked up at $REAL_ROUTER_ROOT, then
// at ../real-router next to this checkout; if neither exists they are skipped and
// said so, rather than silently passing.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { blankCode, blankFences } from "./markdown.mjs";

const WIKI = path.dirname(fileURLToPath(import.meta.url));
const QUIET = process.argv.includes("--quiet");

function findMonorepo() {
  const candidates = [
    process.env.REAL_ROUTER_ROOT,
    path.join(WIKI, "..", "real-router"),
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(path.join(p, "package.json")));
}

const ROOT = findMonorepo();
const pages = fs
  .readdirSync(WIKI)
  .filter((f) => f.endsWith(".md"))
  .sort();
const pageNames = new Set(pages.map((f) => f.slice(0, -3)));

// `blankFences` and `blankCode` come from `markdown.mjs`, which blanks rather
// than drops, so line numbers stay honest. A fenced block is sample text: a `#`
// inside it is a shell comment, not a heading. Inline spans go too when hunting
// for links — `['subscribe'](listener)` inside backticks is a snippet, and
// reading it as a link is a false positive that never goes away. Headings must
// NOT be blanked that way: half of them carry backticked identifiers, and
// slug() already strips the backticks itself.

// GitHub's heading slug: strip everything that is not word/space/hyphen, lowercase,
// then turn each remaining space into one hyphen. Spaces are NOT collapsed — a heading
// like "`defer()` — critical + streamed" keeps the runs of hyphens that the removed
// punctuation leaves behind. Repeated headings get -1, -2, ... appended.
function slug(heading) {
  return heading
    .replace(/`/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s/g, "-");
}

function headingSlugs(text) {
  const slugs = new Set();
  const seen = new Map();
  for (const m of blankFences(text).matchAll(/^#{1,6}\s+(.+?)\s*$/gm)) {
    const base = slug(m[1]);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    slugs.add(n === 0 ? base : `${base}-${n}`);
  }
  return slugs;
}

const sources = new Map(); // page -> raw text
const slugsOf = new Map(); // page -> Set<slug>
for (const file of pages) {
  const text = fs.readFileSync(path.join(WIKI, file), "utf8");
  sources.set(file, text);
  slugsOf.set(file.slice(0, -3), headingSlugs(text));
}

const findings = [];
const report = (kind, file, line, message) =>
  findings.push({ kind, file, line, message });

const lineOf = (text, index) => text.slice(0, index).split("\n").length;

// ---- 1 & 2: internal links and anchors --------------------------------------
const LINK = /\]\((\.\/)?([A-Za-z0-9][A-Za-z0-9._-]*)?(#[^)\s]*)?\)/g;

for (const file of pages) {
  const text = blankCode(sources.get(file));
  for (const m of text.matchAll(LINK)) {
    const [, , target, hash] = m;
    const line = lineOf(text, m.index);

    if (target && !/\.md$/.test(target) && !/^https?/.test(target)) {
      if (!pageNames.has(target)) {
        report("link", file, line, `no such page: ${target}`);
        continue;
      }
    }
    if (!hash) continue;

    const page = (target ?? file.slice(0, -3)).replace(/\.md$/, "");
    const known = slugsOf.get(page);
    if (known && !known.has(hash.slice(1).toLowerCase())) {
      report("anchor", file, line, `no such heading: ${target ?? ""}${hash}`);
    }
  }
}

// ---- 3 & 4: paths into the monorepo -----------------------------------------
if (ROOT) {
  const REPO_LINK = /(?:tree|blob)\/(?:master|main)\/([^)#\s]+)/g;
  // A path written in prose or a shell command. The lookbehind keeps the match from
  // starting mid-word: "ssr-examples/ssr" must not read as an "examples/ssr" path.
  const PROSE_PATH = /(?<![\w-])examples\/[A-Za-z0-9._/-]+/g;

  for (const file of pages) {
    const text = sources.get(file);
    for (const m of text.matchAll(REPO_LINK)) {
      if (!fs.existsSync(path.join(ROOT, m[1]))) {
        report("repo-path", file, lineOf(text, m.index), `gone: ${m[1]}`);
      }
    }
    for (const m of text.matchAll(PROSE_PATH)) {
      const p = m[0].replace(/[./]+$/, "");
      if (p.includes("<") || !fs.existsSync(path.join(ROOT, p))) {
        if (p.includes("<")) continue; // examples/web/<adapter>/... is a template
        report("prose-path", file, lineOf(text, m.index), `gone: ${m[0]}`);
      }
    }
  }
}

// ---- 5: links into documents a reader cannot open ---------------------------
const INTERNAL_DOC =
  /(CLAUDE\.md|ARCHITECTURE\.md|INVARIANTS\.md|IMPLEMENTATION_NOTES\.md|\.claude\/)/g;

for (const file of pages) {
  const text = sources.get(file);
  for (const m of text.matchAll(INTERNAL_DOC)) {
    report("internal-doc", file, lineOf(text, m.index), `refers to ${m[1]}`);
  }
}

// ---- 6: the monorepo's READMEs, linking here ----------------------------------
// The monorepo's READMEs send their readers to the pages and headings of this
// wiki, so a heading renamed here breaks a link with no edit there. GitHub opens
// a wiki page whatever the case of the name in the URL (`wiki/navigation-plugin`
// is `Navigation-Plugin`), so the name is matched without case; the heading is
// matched as check 2 matches it. A URL is read anywhere in the file, a fenced
// block included: a reader copies it from there as well.
const WIKI_URL =
  /github\.com\/greydragon888\/real-router\/wiki(?:\/([^\s)#"'<>]+))?(#[^\s)"'<>]*)?/g;
const pageOfName = new Map(
  [...pageNames].map((name) => [name.toLowerCase(), name]),
);
const readmes =
  ROOT && fs.existsSync(path.join(ROOT, "packages"))
    ? [
        "README.md",
        ...fs
          .readdirSync(path.join(ROOT, "packages"))
          .sort()
          .map((pkg) => `packages/${pkg}/README.md`),
      ].filter((file) => fs.existsSync(path.join(ROOT, file)))
    : [];

for (const file of readmes) {
  const text = fs.readFileSync(path.join(ROOT, file), "utf8");
  for (const m of text.matchAll(WIKI_URL)) {
    const [, target = "Home", hash] = m;
    const line = lineOf(text, m.index);
    const page = pageOfName.get(target.toLowerCase());

    if (page === undefined) {
      report("readme", file, line, `no such page: ${target}`);
    } else if (hash && !slugsOf.get(page).has(hash.slice(1).toLowerCase())) {
      report("readme", file, line, `no such heading: ${target}${hash}`);
    }
  }
}

// ---- 7: references to issues, pull requests and the project's RFCs ----------
// A page documents the API as it is, and a limitation as what holds today. A
// reference to the tracker is not part of that: an issue's number is the
// tracker's state, and it goes stale on the tracker's schedule. So a link to an
// issue, open or closed, is a finding, and so are a link to a pull request, a
// bare `#123`, `RFC-4` and an RFC with no number (a standard such as `RFC 3986`
// keeps its number). The code of the examples is read too — a comment that
// cites an issue is the same reference.
const REPO_ISSUE =
  /https:\/\/github\.com\/greydragon888\/real-router\/(issues|pull)\/(\d+)/g;
const ISSUE_LINK =
  /\[[^\]]*\]\(https:\/\/github\.com\/greydragon888\/real-router\/(?:issues|pull)\/\d+[^)]*\)/g;
const BARE_REF = /(?<![\w/&#[])#(\d{3,5})\b/g;
// In code `#666` is a CSS colour, so a bare number there counts from four digits.
const BARE_REF_IN_CODE = /(?<![\w/&#[])#(\d{4,5})\b/g;
const PROJECT_RFC = /\bRFC-(\d{1,2})\b/g;
const UNNUMBERED_RFC = /\bRFC\b(?![ -]?\d)/g;

for (const file of pages) {
  const raw = sources.get(file);
  const text = blankCode(raw);
  // The page's code at its own offsets: what `blankCode` blanked, prose blanked.
  let code = "";
  for (let i = 0; i < raw.length; i++) {
    code += text[i] === raw[i] && raw[i] !== "\n" ? " " : raw[i];
  }
  for (const m of raw.matchAll(REPO_ISSUE)) {
    const what = m[1] === "pull" ? "pull request" : "issue";
    report("issue-ref", file, lineOf(raw, m.index), `links ${what} #${m[2]}`);
  }
  const prose = text.replaceAll(ISSUE_LINK, (link) => " ".repeat(link.length));
  for (const m of prose.matchAll(BARE_REF)) {
    report("issue-ref", file, lineOf(raw, m.index), `bare #${m[1]}`);
  }
  for (const m of code.matchAll(BARE_REF_IN_CODE)) {
    report("issue-ref", file, lineOf(raw, m.index), `bare #${m[1]} in code`);
  }
  for (const m of raw.matchAll(PROJECT_RFC)) {
    report("issue-ref", file, lineOf(raw, m.index), `cites RFC-${m[1]}`);
  }
  for (const m of raw.matchAll(UNNUMBERED_RFC)) {
    report(
      "issue-ref",
      file,
      lineOf(raw, m.index),
      "cites an RFC with no number",
    );
  }
}

// ---- output ------------------------------------------------------------------
const KINDS = {
  link: "broken page links",
  anchor: "broken anchors",
  "repo-path": "monorepo paths that no longer exist",
  "prose-path": "paths in prose/commands that no longer exist",
  "internal-doc": "links into internal repo docs",
  readme: "README links into the wiki that resolve nowhere",
  "issue-ref":
    "references to the tracker — a page names no issue, pull request or project RFC",
};

if (!QUIET) {
  for (const [kind, title] of Object.entries(KINDS)) {
    const group = findings
      .filter((f) => f.kind === kind)
      .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
    if (!group.length) continue;
    console.log(`\n${title} (${group.length}):`);
    for (const f of group) console.log(`  ${f.file}:${f.line}  ${f.message}`);
  }
}

const scope =
  (ROOT
    ? `${pages.length} pages, ${readmes.length} READMEs, monorepo at ${path.relative(WIKI, ROOT) || ROOT}`
    : `${pages.length} pages; monorepo not found — path and README checks SKIPPED ` +
      `(set REAL_ROUTER_ROOT or clone next to this wiki)`);

console.log(
  findings.length
    ? `\n${findings.length} finding(s) — ${scope}`
    : `no findings — ${scope}`,
);

process.exit(findings.length ? 1 : 0);
