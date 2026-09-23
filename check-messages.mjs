#!/usr/bin/env node
// Error-message checker for the real-router wiki (#2463).
//
//   node check-messages.mjs             # check everything, exit 1 on findings
//   node check-messages.mjs --quiet     # only print the summary
//   node check-messages.mjs --selftest  # prove each check fires, then exit
//
// Compares a message QUOTED in the wiki against the head the code prints. Two
// checks, one per drift that actually shipped:
//
//   1. wrong-door     — a quote prefixed `[router.X]` whose body the code raises
//                       under `[router.Y]`. This is #2399.
//   2. missing-prefix — a quote with NO prefix whose body the code raises WITH
//                       one, and which the code never raises bare. This is
//                       #2458, twelve rows across two pages.
//
// ⚠ **The BODY is not compared, and that is a deliberate limit.** Three rounds
// measured why. The code writes `` [router.${methodName}] Route "${name}" … ``
// and a page writes the resolved `[router.addRoute] Route "{name}" …`, so each
// side holds a literal where the other holds a substitution — in the head AND in
// the body (`` `${slot} must be an object` ``). A quote-side wildcard called 66
// such rows undocumented; a two-sided wildcard over a PREFIX comparison went
// vacuous instead, because a wildcard in the code swallows whatever tail the
// quote has. What survives both is an ANCHOR: one literal run of twelve or more
// characters that the two share. It cannot catch a reworded message, and does
// not claim to.
//
// ⚠ The reverse direction — every message the code raises is documented — is not
// checked either. It would flag hundreds of internal refusals no page should
// carry, and deciding which belong on which door is editorial work (#2460).
//
// Needs the monorepo AND its `node_modules/typescript`. Looked up at
// $REAL_ROUTER_ROOT, then at ../real-router next to this checkout; when either is
// missing the run SAYS no checks ran rather than passing silently.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WIKI = path.dirname(fileURLToPath(import.meta.url));
const QUIET = process.argv.includes("--quiet");
const SELFTEST = process.argv.includes("--selftest");

function findMonorepo() {
  const candidates = [
    process.env.REAL_ROUTER_ROOT,
    path.join(WIKI, "..", "real-router"),
  ].filter(Boolean);

  return candidates.find((p) => fs.existsSync(path.join(p, "package.json")));
}

const ROOT = findMonorepo();

// ---- shapes -----------------------------------------------------------------

/** A prefix the code publishes. Bare `[router]` is admissible (#1845, #2456). */
// ⚠ The hole is IN the class on purpose: the code head is often a template
// (`[router.${methodName}]`), and leaving the sentinel out of the class made
// `split` read such a message as having no prefix at all. Measured — that one
// omission produced 31 of 45 findings, every one of them false.
// ⚠ `[@real-router/<package>]` belongs here too. A plugin that is not the
// validation one prefixes with its own package name (`ERROR_PREFIX` in
// `ssr-data-plugin` and `persistent-params-plugin`), and leaving that family out
// made a correctly-prefixed quote read as having no prefix at all — which then
// matched a `[router.{}]` message and reported the page as dropping one.
const PREFIX =
  /^\[(router(\.[A-Za-z$.{}\u{1}]+)?|RouterError(\.[A-Za-z]+)?|validation-plugin|@real-router\/[a-z-]+)\]/u;

/** Stands in for a substitution, on either side. Never appears in prose. */
const HOLE = "\u{1}";

/**
 * One comparable form for both sides.
 *
 * ⚠ A **double-quoted run is a hole too**: the page writes the concrete example
 * (`Route "x" already exists`) where the code writes the substitution
 * (`` Route "${fullName}" already exists ``), and neither is the message.
 */
const shapeOf = (text) =>
  text
    .replaceAll(/\s+/gu, " ")
    .replaceAll(/[`"'] \+ [`"']/gu, "")
    .replaceAll(/\$\{[^}]*\}/gu, HOLE)
    .replaceAll(/\{[^}]*\}/gu, HOLE)
    // ⚠ Only a VALUE, never a whole message. A page sometimes quotes the
    // message inside double quotes inside the backticks
    // (`` `NOT_STOPPED` — "[router.clear] Cannot clear routes…" ``), and
    // collapsing that run erased the message: the span reduced to
    // `NOT_STOPPED — {}`, carried no prefix and no anchor, and the checker
    // skipped it. Measured — it missed a live `[router.clear]` rename that way.
    // A value is short and holds no prefix; anything else stays.
    .replaceAll(/"([^"]*)"/gu, (run, inner) =>
      inner.length <= 40 && !inner.includes("[") ? HOLE : run,
    )
    .replaceAll(/[`'"]/gu, "")
    .replace(/(?:…|\.\.\.)\s*$/u, "")
    .trim();

/** A shape as a human reads it: the sentinel back to a visible placeholder. */
const readable = (shape) => shape.split(HOLE).join("{}");

/** The head a shape opens with, and the body after it. */
function split(shape) {
  const match = PREFIX.exec(shape);

  return match
    ? { prefix: match[0], body: shape.slice(match[0].length).trim() }
    : { prefix: undefined, body: shape };
}

/**
 * Do two heads name the same door?
 *
 * `[router.${methodName}]` is the convention #1845 records for a raiser several
 * doors reach, so a head holding a substitution answers for any `[router.…]`.
 */
function headMatches(codeHead, quoteHead) {
  if (codeHead === quoteHead) return true;

  return (
    codeHead.includes(HOLE) &&
    codeHead.startsWith("[router.") &&
    quoteHead.startsWith("[router.")
  );
}

/** Literal runs between substitutions, long enough to identify a message. */
const anchorsOf = (body) =>
  body
    .split(HOLE)
    .map((part) => part.trim())
    .filter((part) => part.length >= 12);

/**
 * Do two bodies share an anchor?
 *
 * Containment BOTH ways, because a resolved value glues itself to the literal
 * beside it: the page's `defaultParams must be an object for route` contains the
 * code's ` must be an object for route `, and neither equals the other.
 */
function shareAnchor(codeBody, quoteBody) {
  for (const anchor of anchorsOf(codeBody)) {
    if (quoteBody.includes(anchor)) return anchor;
  }
  for (const anchor of anchorsOf(quoteBody)) {
    if (codeBody.includes(anchor)) return anchor;
  }

  return undefined;
}

// ---- the code side ----------------------------------------------------------

/**
 * Every message-like literal the packages hold, as a shape.
 *
 * ⚠ EVERY literal, not only a `new`/call argument. A message reaches a caller
 * through more shapes than one: `new RouterError(code, { message })` hides it in
 * an object property and a factory (`createRouterError(door, text)`) is handed
 * the body with the head added later. Walking arguments alone missed both —
 * `[router.clear] …` among them.
 *
 * The trade is deliberate: this collects strings that are not messages, which can
 * only make the gate more permissive. A quote it fails to flag is a miss; a quote
 * it flags wrongly wastes a reader's time, and the second is what gets a checker
 * deleted.
 */
async function codeMessages() {
  if (!ROOT) return undefined;

  const tsPath = path.join(ROOT, "node_modules", "typescript", "lib", "typescript.js");

  if (!fs.existsSync(tsPath)) return undefined;

  const ts = (await import(`file://${tsPath}`)).default;
  const shapes = new Set();

  // ⚠ A SYMLINKED directory answers `isDirectory()` with false, and this repo
  // symlinks `shared/*` into each consumer's `src` — so a walk that trusts the
  // dirent skips every shared source. Measured: the ssr loader's
  // `factory for route "…" must return a function` was invisible, and the page
  // quoting it read as naming the wrong door. `statSync` follows the link;
  // `seen` keeps a link back into the tree from looping.
  const seen = new Set();
  const walkDir = (dir, out = []) => {
    const real = fs.realpathSync(dir);

    if (seen.has(real)) return out;
    seen.add(real);

    for (const entry of fs.readdirSync(dir)) {
      const full = path.join(dir, entry);
      let stat;

      try {
        stat = fs.statSync(full);
      } catch {
        continue;
      }

      if (stat.isDirectory()) walkDir(full, out);
      else if (/\.tsx?$/.test(entry) && !entry.endsWith(".d.ts")) out.push(full);
    }

    return out;
  };

  const srcDirs = fs
    .readdirSync(path.join(ROOT, "packages"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(ROOT, "packages", entry.name, "src"))
    .filter((dir) => fs.existsSync(dir));

  for (const dir of srcDirs) {
    for (const file of walkDir(dir)) {
      const source = ts.createSourceFile(
        file,
        fs.readFileSync(file, "utf8"),
        ts.ScriptTarget.Latest,
        /* setParentNodes */ true,
        ts.ScriptKind.TS,
      );

      /** The head one `raiser(...)` call builds. */
      const headOfRaiserCall = (call) => {
        const receiver = call.arguments.at(0);

        if (receiver === undefined || !ts.isStringLiteral(receiver)) {
          return undefined;
        }

        const door = call.arguments.at(1);

        if (door === undefined) {
          return `[${receiver.text}] `;
        }

        return ts.isStringLiteral(door)
          ? `[${receiver.text}.${door.text}] `
          : `[${receiver.text}.${"$"}{door}] `;
      };

      /**
       * The head the binding `name` builds AT `node`, by LEXICAL SCOPE.
       *
       * ⚠ Not a file-wide map keyed by name: `validation-plugin` calls every
       * per-call binding `at`, and a flat map hands the last one to every site.
       */
      const raiserHeadAt = (node, name) => {
        for (let scope = node.parent; scope !== undefined; scope = scope.parent) {
          if (!ts.isBlock(scope) && !ts.isSourceFile(scope)) continue;

          for (const statement of scope.statements) {
            if (!ts.isVariableStatement(statement)) continue;

            for (const d of statement.declarationList.declarations) {
              if (
                ts.isIdentifier(d.name) &&
                d.name.text === name &&
                d.initializer !== undefined &&
                ts.isCallExpression(d.initializer) &&
                d.initializer.expression.getText() === "raiser"
              ) {
                return headOfRaiserCall(d.initializer);
              }
            }
          }
        }

        return undefined;
      };

      const isPlusChain = (n) =>
        n !== undefined &&
        ts.isBinaryExpression(n) &&
        n.operatorToken.kind === ts.SyntaxKind.PlusToken;

      // Sentence-like. `"react-server"` and `"./dist/esm"` are values.
      const keep = (shape) =>
        shape.length >= 12 && /\s/u.test(shape) && /[a-z]{3}/u.test(shape);

      const visit = (node) => {
        const isLiteral =
          ts.isStringLiteral(node) ||
          ts.isNoSubstitutionTemplateLiteral(node) ||
          ts.isTemplateExpression(node);

        // ⚠ A CONCATENATED message is ONE message. Recording each operand on its
        // own split every `+` chain into a prefixed head and a BARE tail, and the
        // bare tail then answered for the whole message: it made the
        // factory exemption fire on any quote sharing the tail's wording, which
        // is how a live `[router.clear]` rename passed unnoticed. The outermost
        // chain is taken whole and its operands are skipped.
        // ⛑ The TEMPLATE OF A RAISER TAG is not a bare message: its head is known,
        // and the branch below records the two together. Recording it here as well
        // put one body in BOTH sets, and the bare-body exemption in `check` then
        // swallowed every wrong door a converted message could have — measured, a
        // page naming `[router.clearRoutes]` for a body the code raises under
        // `[router.clear]` passed green (#2487).
        const isRaiserBody =
          node.parent !== undefined &&
          ts.isTaggedTemplateExpression(node.parent) &&
          node.parent.template === node;

        if (isLiteral && !isPlusChain(node.parent) && !isRaiserBody) {
          const shape = shapeOf(node.getText(source));

          if (keep(shape)) shapes.add(shape);
        }

        if (isPlusChain(node) && !isPlusChain(node.parent)) {
          const shape = shapeOf(node.getText(source));

          if (keep(shape)) shapes.add(shape);
        }

        // ⛑ The raiser keeps the head in its BINDING, so the literal carries only
        // the body (#2487). Read as a literal alone, every converted refusal looked
        // to this checker like a message the code raises bare — which silenced
        // `wrong-door` and made `missing-prefix`'s exemption fire on all of them.
        if (ts.isTaggedTemplateExpression(node)) {
          const member = ts.isCallExpression(node.tag)
            ? node.tag.expression
            : node.tag;

          if (
            ts.isPropertyAccessExpression(member) &&
            ts.isIdentifier(member.expression)
          ) {
            const head = raiserHeadAt(node, member.expression.text);

            if (head !== undefined) {
              const shape = shapeOf(head + node.template.getText(source));

              if (keep(shape)) shapes.add(shape);
            }
          }
        }

        ts.forEachChild(node, visit);
      };

      visit(source);
    }
  }

  return [...shapes];
}

// ---- the wiki side ----------------------------------------------------------

/** Fenced blocks are blanked, not dropped, so line numbers stay honest. */
const blankFences = (text) =>
  text.replaceAll(/```[\s\S]*?```/gu, (m) => m.replaceAll(/[^\n]/gu, " "));

const lineOf = (text, index) => text.slice(0, index).split("\n").length;

/** Backticked spans long enough and sentence-like enough to be a message. */
function quotedSpans(text) {
  const spans = [];

  for (const m of text.matchAll(/`([^`\n]{12,320})`/gu)) {
    const shape = shapeOf(m[1]);
    const sentenceLike = /\s/u.test(shape) && /[a-z]{3}\s/u.test(shape);
    // ⚠ A markdown table puts ` | ` BETWEEN two spans, so the regex pairs one
    // closing delimiter with the next opening one and hands back a slice of the
    // separator or of the prose around it. Measured: of 3005 raw spans only 536
    // survive this line, and the 2469 it drops took 7 findings with them. A slice
    // always begins or ends mid-word, which is the only signature needed —
    // filtering on markup (`**`, `->`) as well was measured to add nothing.
    const proseSlice = /^\s|\s$/u.test(m[1]);
    // ⚠ A CALL, not a quote. A page showing `TypeError("[router.x] …")` is
    // quoting the constructor a reader will see in a stack, not the message the
    // door prints, and reading it as one reported the page for dropping a prefix
    // it never carried.
    const callExpression = /^[A-Za-z][A-Za-z0-9_.]*\(/u.test(m[1]);

    if (!proseSlice && !callExpression && (PREFIX.test(shape) || sentenceLike)) {
      spans.push({ raw: m[1], shape, line: lineOf(text, m.index) });
    }
  }

  return spans;
}

/**
 * Rows the checker found and nobody has resolved yet — a BACKLOG, not an approval.
 *
 * Each needs the source read to learn which head the message ends up with, and
 * several sit under a template head (`[router.${methodName}]`) whose door the page
 * has to choose. Fixing one means deleting its line here; adding a line without
 * reading the source is how a gate stops meaning anything.
 *
 * ⚠ Removing a line also reds this — the same ratchet `table-vacuity-authority`
 * uses in the monorepo, and for the same reason: slack of exactly one row is how a
 * finding disappears in silence.
 */
const KNOWN = new Set([
  // ⚠ Prose, not a quote: the sentence names the error FAMILY in a
  // parenthetical, and the same page's table carries both members with
  // `[router]` three rows above. Prefixing a family name would read as a message
  // that exists in that exact form.
  "updateRoute.md:194",
]);

// ---- the checks -------------------------------------------------------------

function check(pagesText, shapes) {
  const findings = [];
  const parsed = shapes.map((shape) => ({ shape, ...split(shape) }));
  const prefixed = parsed.filter((entry) => entry.prefix !== undefined);
  const bare = parsed.filter((entry) => entry.prefix === undefined);

  let inspected = 0;

  for (const [file, text] of pagesText) {
    for (const span of quotedSpans(text)) {
      const { prefix, body } = split(span.shape);

      inspected++;

      // Every code message whose body this quote is recognisably about.
      const sameBody = prefixed.filter((entry) => shareAnchor(entry.body, body));

      if (sameBody.length === 0) continue;

      if (prefix === undefined) {
        // Legitimate when the code raises it bare too: several refusals exist
        // twice, core without a prefix and the plugin with one, and a row marked
        // "bare core" quotes the copy that fires without the plugin (#2456).
        if (bare.some((entry) => shareAnchor(entry.body, body))) continue;

        findings.push({
          kind: "missing-prefix",
          file,
          line: span.line,
          message: `the code raises this as ${readable(sameBody[0].prefix)} — \`${span.raw.slice(0, 92)}\``,
        });
        continue;
      }

      if (sameBody.some((entry) => headMatches(entry.prefix, prefix))) continue;

      // ⚠ A BARE body in the source may be a factory argument whose head the
      // CALL SITE supplies — `createRouterError(methodName, "Route path must be
      // a string, got …")` is ten sites in core. The door such a message ends up
      // naming is not in the literal, so it cannot be judged here. Measured: the
      // two rows this exempts were the checker's last false positives.
      if (bare.some((entry) => shareAnchor(entry.body, body))) continue;

      findings.push({
        kind: "wrong-door",
        file,
        line: span.line,
        message:
          `quotes ${prefix}, but the code raises this body under ` +
          `${[...new Set(sameBody.map((e) => readable(e.prefix)))].join(" / ")} — ` +
          `\`${span.raw.slice(0, 92)}\``,
      });
    }
  }

  return { findings, inspected };
}

// ---- self-test --------------------------------------------------------------

if (SELFTEST) {
  // Through `shapeOf`, exactly as the code side goes — a self-test on a different
  // pipeline than the run would prove nothing about the run.
  const shapes = [
    "`[router.${methodName}] Route \"${fullName}\" already exists`",
    "`[router.updateRoute] forwardTo target \"${target}\" requires params [${list}] that are not available`",
    "`[router] Circular forwardTo: ${chain}`",
    "`[router.addRoute] ${slot} must be an object for route \"${fullName}\", got ${type}`",
    "`forwardTo must be a string or function for route \"${fullName}\", got ${type}`",
    "`[router.addRoute] forwardTo must be a string or function for route \"${name}\"`",
    // ⚠ The RAISER form, spelled as `codeMessages` hands it over: the head from
    // the binding, the body from the template. Without a case in this form the
    // self-test stays frozen on the shapes the tree carried BEFORE #2487, and it
    // would have gone on printing "all as expected" while both checks were blind.
    "`[router.clear] Cannot clear routes while a state is committed`",
    "`[router.subscribeLeave] Expected a function`",
  ].map(shapeOf);

  const cases = [
    // 0 — the raiser form, both polarities.
    [
      "wrong-door",
      '`[router.removeRoute] Cannot clear routes while a state is committed`',
    ],
    [undefined, '`[router.clear] Cannot clear routes while a state is committed`'],
    // 1 — the door is wrong (#2399).
    ["wrong-door", '`[router.addRoute] forwardTo target "{name}" requires params [{list}] that are not available`'],
    // 2 — the prefix was dropped (#2458).
    ["missing-prefix", "`Circular forwardTo: {chain}`"],
    // 3 — the template head answers for any door.
    [undefined, '`[router.addRoute] Route "x" already exists`'],
    // 4 — a substitution resolved in the BODY, not only the head.
    [undefined, '`[router.addRoute] defaultParams must be an object for route "{name}", got {type}`'],
    // 5 — bare is legitimate where the code itself raises it bare.
    [undefined, '`forwardTo must be a string or function for route "{name}", got {type}`'],
    // 6 — prose that is not a message at all.
    [undefined, "`the router resolves it lazily`"],
  ];

  let failed = 0;

  for (const [expected, line] of cases) {
    const { findings } = check([["selftest.md", line]], shapes);
    const got = findings[0]?.kind;

    if (got === expected) {
      console.log(`  ok   ${expected ?? "clean"} :: ${line.slice(0, 64)}`);
    } else {
      failed++;
      console.log(
        `  FAIL expected ${expected ?? "no finding"}, got ${got ?? "no finding"} :: ${line.slice(0, 64)}`,
      );
    }
  }

  console.log(
    failed
      ? `\nself-test: ${failed} of ${cases.length} FAILED`
      : `\nself-test: ${cases.length} cases, all as expected`,
  );
  process.exit(failed ? 1 : 0);
}

// ---- run --------------------------------------------------------------------

const pages = fs
  .readdirSync(WIKI)
  .filter((f) => f.endsWith(".md"))
  .sort();
const pagesText = pages.map((f) => [
  f,
  blankFences(fs.readFileSync(path.join(WIKI, f), "utf8")),
]);

const shapes = await codeMessages();

if (!shapes || shapes.length === 0) {
  // Three reasons, named apart. A checker that blames the wrong one sends the
  // reader to fix something that is not broken — the first draft reported a
  // missing `node_modules` when the walk itself had stopped finding literals.
  let why = "monorepo not found (set REAL_ROUTER_ROOT or clone next to this wiki)";

  if (ROOT !== undefined) {
    why =
      shapes === undefined
        ? "the monorepo has no node_modules/typescript (run `pnpm install` there)"
        : "the walk over packages/*/src found NO message literal — the extractor is broken";
  }

  console.log(`no checks run — ${pages.length} pages; ${why}`);
  process.exit(1);
}

const { findings: all, inspected } = check(pagesText, shapes);

const at = (f) => `${f.file}:${f.line}`;
const findings = all.filter((f) => !KNOWN.has(at(f)));
const stale = [...KNOWN].filter((key) => !all.some((f) => at(f) === key));

for (const key of stale) {
  const [file, line] = key.split(":");

  findings.push({
    kind: "stale-backlog",
    file,
    line,
    message: "no longer found — delete this line from KNOWN",
  });
}

const KINDS = {
  "wrong-door": "quotes that name the wrong door",
  "missing-prefix": "quotes that dropped the prefix the code prints",
  "stale-backlog": "backlog rows the checker no longer finds",
};

if (!QUIET) {
  for (const [kind, title] of Object.entries(KINDS)) {
    const group = findings.filter((f) => f.kind === kind);

    if (group.length === 0) continue;

    console.log(`\n${title} (${group.length}):`);
    for (const f of group) console.log(`  ${f.file}:${f.line}  ${f.message}`);
  }
}

// Both counts are in the scope line on purpose: a broken extractor on either side
// would otherwise be invisible in a green run.
const scope =
  `${pages.length} pages, ${inspected} quoted spans, ${shapes.length} code messages, ` +
  `${KNOWN.size} in the backlog`;

console.log(
  findings.length
    ? `\n${findings.length} finding(s) — ${scope}`
    : `no findings — ${scope}`,
);

process.exit(findings.length ? 1 : 0);
