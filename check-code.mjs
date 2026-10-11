#!/usr/bin/env node
// Code-example checker for the real-router wiki (#2706).
//
//   node check-code.mjs            # check every page, exit 1 on findings
//   node check-code.mjs --quiet    # only print the summary
//   node check-code.mjs --update   # rewrite the backlog to what this run finds
//
// Type-checks every TypeScript fence of every page against the monorepo's
// packages, with the monorepo's own engine — `scripts/doc-code.mjs`, the one
// `pnpm lint:doc-code` runs over the READMEs. How a page is read (one program
// per page, how a name a fence leaves undeclared is looked up, which fences
// need a `<!-- doc-code: skip — <reason> -->` marker) is written there, once.
//
// The wiki started with findings, so they are a BACKLOG
// (`check-code.backlog.json`), keyed by page and by the text of the fence: a
// fence the backlog names may keep the findings it holds, by TypeScript code
// and count, and gain none. Editing a fence changes its text, so whoever edits
// one answers for all of it. A backlog entry the run no longer finds — the
// fence is gone, or reads cleaner — is a finding too: `--update` shrinks the
// backlog, and slack is how a finding comes back in silence.
//
// Needs the monorepo AND its installed workspace: the fences compile against
// the frameworks' types. Looked up at $REAL_ROUTER_ROOT, then at ../real-router
// next to this checkout; when either is missing, or the engine reads its two
// control pages wrong, the run SAYS no checks ran rather than passing
// silently.

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const WIKI = path.dirname(fileURLToPath(import.meta.url));
const BACKLOG = path.join(WIKI, "check-code.backlog.json");
const QUIET = process.argv.includes("--quiet");
const UPDATE = process.argv.includes("--update");

/**
 * Names the pages use for the reader's own factories, hooks and plugins. The
 * engine reads an undeclared name shaped like library API (`use…`, `create…`,
 * `…Plugin`, `…Factory`) as a finding, so a renamed export cannot pass for the
 * reader's own; these are the reader's own by the page's prose.
 */
const PLACEHOLDERS = [
  "authGuardFactory",
  "confirmGuardFactory",
  "createBaseRouter",
  "dataLoaderPluginFactory",
  "guardFactory",
  "myPlugin",
  "newGuardFactory",
  "newPlugin",
  "unsavedChangesGuardFactory",
  "useFeatureFlag",
  "useFetch",
  "useHeroMorph",
  "useListFlip",
  "usePageAnimator",
  "useRouteAnimation",
];

function findMonorepo() {
  const candidates = [
    process.env.REAL_ROUTER_ROOT,
    path.join(WIKI, "..", "real-router"),
  ].filter(Boolean);

  return candidates.find((p) => fs.existsSync(path.join(p, "package.json")));
}

/** Two pages whose verdict is known: a finding and a clean one. */
const CONTROLS = {
  "control-finding.md":
    '```ts\nimport { createRouter } from "@real-router/core";\ncreateRouter(42);\n```\n',
  "control-clean.md":
    '```ts\nimport { createRouter } from "@real-router/core";\ncreateRouter([{ name: "home", path: "/" }]);\n```\n',
};

function refuse(why) {
  console.log(`no checks run — ${why}`);
  process.exit(1);
}

const ROOT = findMonorepo();

if (ROOT === undefined) {
  refuse(
    "monorepo not found (set REAL_ROUTER_ROOT or clone next to this wiki)",
  );
}

const engine = path.join(ROOT, "scripts", "doc-code.mjs");

if (!fs.existsSync(engine)) {
  refuse(`the monorepo has no scripts/doc-code.mjs (${ROOT})`);
}

const { checkDocCode } = await import(pathToFileURL(engine).href);
const pages = fs
  .readdirSync(WIKI)
  .filter((f) => f.endsWith(".md"))
  .sort();
const controlDir = fs.mkdtempSync(path.join(os.tmpdir(), "check-code-"));

for (const [name, text] of Object.entries(CONTROLS)) {
  fs.writeFileSync(path.join(controlDir, name), text);
}

let run;

try {
  run = checkDocCode({
    root: ROOT,
    files: [
      ...Object.keys(CONTROLS).map((name) => path.join(controlDir, name)),
      ...pages.map((page) => path.join(WIKI, page)),
    ],
    readerValues: Object.fromEntries(
      PLACEHOLDERS.map((name) => [name, `declare let ${name}: any;`]),
    ),
  });
} catch (error) {
  refuse(
    error?.code === "MODULE_NOT_FOUND"
      ? "the monorepo has no node_modules/typescript (run `pnpm install` there)"
      : `the engine threw: ${error?.message ?? error}`,
  );
} finally {
  fs.rmSync(controlDir, { recursive: true, force: true });
}

const [findingControl, cleanControl, ...results] = run.pages;
const verdict = (page) => page.blocks.map((b) => b.status).join(",");

if (
  verdict(findingControl) !== "finding" ||
  verdict(cleanControl) !== "clean"
) {
  refuse(
    `the engine read its control pages wrong (${verdict(findingControl)} / ${verdict(cleanControl)}, expected finding / clean)`,
  );
}

/** A fence by its text: what the backlog keys on, so a move up or down the page keeps the key. */
const keyOf = (block) =>
  block.source === undefined
    ? `line:${block.line}`
    : createHash("sha256").update(block.source).digest("hex").slice(0, 12);

const found = {}; // page → key → { line, codes }

for (const page of results) {
  for (const block of page.blocks) {
    if (block.status !== "finding") continue;

    const codes = {};

    for (const d of block.diagnostics) codes[d.code] = (codes[d.code] ?? 0) + 1;
    (found[page.rel] ??= {})[keyOf(block)] = { line: block.line, codes };
  }
}

const count = (status) =>
  results.reduce(
    (n, page) => n + page.blocks.filter((b) => b.status === status).length,
    0,
  );
const scopeOf = (backlog) => {
  const fences = Object.values(backlog).reduce(
    (n, entries) => n + Object.keys(entries).length,
    0,
  );

  return (
    `${results.length} pages, ${count("clean")} fences compile, ` +
    `${count("skipped")} skipped by a marker, ${fences} fences in the backlog`
  );
};

if (UPDATE) {
  const sorted = Object.fromEntries(
    Object.keys(found)
      .sort()
      .map((page) => [
        page,
        Object.fromEntries(
          Object.entries(found[page]).sort(([, a], [, b]) => a.line - b.line),
        ),
      ]),
  );

  fs.writeFileSync(BACKLOG, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`backlog written — ${scopeOf(sorted)}`);
  process.exit(0);
}

const backlog = fs.existsSync(BACKLOG)
  ? JSON.parse(fs.readFileSync(BACKLOG, "utf8"))
  : {};
const fresh = [];
const stale = [];

for (const page of results) {
  for (const block of page.blocks) {
    if (block.status !== "finding") continue;

    const allowed = { ...backlog[page.rel]?.[keyOf(block)]?.codes };

    for (const d of block.diagnostics) {
      if (allowed[d.code] > 0) {
        allowed[d.code]--;
      } else {
        fresh.push(
          `${page.rel}:${d.line}  ${d.code ? `TS${d.code}` : "doc-code"}  ${d.message}`,
        );
      }
    }
  }
}

for (const [page, entries] of Object.entries(backlog)) {
  for (const [key, entry] of Object.entries(entries)) {
    const now = found[page]?.[key]?.codes ?? {};

    for (const [code, n] of Object.entries(entry.codes)) {
      if ((now[code] ?? 0) < n) {
        stale.push(
          `${page}:${entry.line}  ${code === "0" ? "doc-code" : `TS${code}`} × ${n}, found ${now[code] ?? 0} — run \`node check-code.mjs --update\``,
        );
      }
    }
  }
}

if (!QUIET) {
  for (const [title, group] of [
    ["fences that do not compile and are not in the backlog", fresh],
    ["backlog entries the run no longer finds", stale],
  ]) {
    if (group.length === 0) continue;

    console.log(`\n${title} (${group.length}):`);
    for (const line of group) console.log(`  ${line}`);
  }
}

const findings = fresh.length + stale.length;

console.log(
  findings
    ? `\n${findings} finding(s) — ${scopeOf(backlog)}`
    : `no findings — ${scopeOf(backlog)}`,
);

process.exit(findings ? 1 : 0);
