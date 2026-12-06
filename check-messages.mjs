#!/usr/bin/env node
// Error-message checker for the real-router wiki (#2463).
//
//   node check-messages.mjs             # check everything, exit 1 on findings
//   node check-messages.mjs --quiet     # only print the summary
//   node check-messages.mjs --selftest  # prove each check fires, then exit
//
// Compares a message QUOTED in the wiki against the head the code prints, and a
// logger channel it quotes against the channels the code passes. Three checks,
// one per drift that actually shipped:
//
//   1. wrong-door      — a quote prefixed `[router.X]` whose body the code raises
//                        under `[router.Y]`. This is #2399.
//   2. missing-prefix  — a quote with NO prefix whose body the code raises WITH
//                        one, and which the code never raises bare. This is
//                        #2458, twelve rows across two pages.
//   3. unknown-channel — a quoted `"router.<name>"` channel no logger call
//                        passes. This is #2536: `router.clearRoutes` on two
//                        pages, where the code passes `router.clear`.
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
//
// Before judging a page the run checks its own extractor against the monorepo's
// raiser-head fixture (#2537), and its door reader against a planted control,
// and refuses the same way when an answer is wrong or the fixture is gone — see
// `FIXTURE` and `doorVerdict`.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  blankCode,
  blankFences,
  codeSpans,
  unpairedRuns,
} from "./markdown.mjs";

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

/** How long a literal run must be to identify a message. */
const ANCHOR = 12;

/** Literal runs between substitutions, long enough to identify a message. */
const anchorsOf = (body) =>
  body
    .split(HOLE)
    .map((part) => part.trim())
    .filter((part) => part.length >= ANCHOR);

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

/**
 * A substitution a body opens with: a head (`${ERROR_PREFIX} `, `[${X}] `,
 * `[@real-router/${X}] `) or a value (`${count} `). `carriesMessage` tells the
 * two apart by what the quote holds in its place.
 */
const SUBSTITUTED_HEAD = /^(?:\u{1}|\[[^\]\s]*\u{1}[^\]\s]*\])\s*/u;

/** A head written out that `PREFIX` does not read: `[cloneRouter] `, `[real-router] `. */
const WRITTEN_HEAD = /^\[[^\]\s\u{1}]+\]\s/u;

/**
 * Does the quote carry this bare code message?
 *
 * A shared anchor says which messages a quote is about; an exemption needs the
 * message itself. The literal runs of the code body must stand in the quote in
 * their order, so a message that shares one phrase with it and differs elsewhere
 * is another message — the plugin's `Option "context" must be a non-empty
 * string` is not core's `namespace must be a non-empty string, got …` (#2854).
 * What the page writes where the code substitutes is free, a value glued to a
 * literal included.
 *
 * A body that opens with a head of its own is a message the code prints whole,
 * so the page may stop early: inside a run, or after the value that precedes
 * it, and nothing follows. A head written out (`[real-router] `) is part of the
 * first run. A substitution the body opens with is a head only where the quote
 * holds nothing before the message, or text ending in `]` (a head written
 * there); anything else there is a value, and the body has no head. A body with
 * no head may be a factory's, printed after the head its caller adds, and a
 * fragment of it is not that message.
 *
 * ⚠ What the quote keeps must still identify the message: a run of `ANCHOR`
 * characters. `Route {}: its codec` has none, and a quote carrying its runs
 * proves nothing.
 */
function carriesMessage(codeBody, quoteBody) {
  const head = SUBSTITUTED_HEAD.exec(codeBody)?.[0] ?? "";
  // Trimmed, so a run counts toward `ANCHOR` as `anchorsOf` counts it.
  const parts = codeBody
    .slice(head.length)
    .split(HOLE)
    .map((part) => part.trim());
  const start = quoteBody.indexOf(parts[0]);
  let at =
    start === -1 ? quoteBody.length - opening(parts[0], quoteBody) : start;
  const lead = quoteBody.slice(0, at).trim();
  const mayCut =
    WRITTEN_HEAD.test(codeBody) ||
    (head !== "" && (lead === "" || lead.endsWith("]")));
  let kept = 0;

  for (const part of parts) {
    const found = quoteBody.indexOf(part, at);

    if (found === -1) {
      if (!mayCut) return false;

      // The page stopped here: one value at most after the last run, then an
      // opening of this one.
      const cut = opening(part, quoteBody);

      if (/\s/u.test(quoteBody.slice(at, quoteBody.length - cut).trim())) {
        return false;
      }

      return Math.max(kept, cut) >= ANCHOR;
    }

    at = found + part.length;
    kept = Math.max(kept, part.length);
  }

  return kept >= ANCHOR;
}

/** How many characters of `part`, from its start, the quote ends with. */
function opening(part, quoteBody) {
  let cut = part.length;

  while (cut > 0 && !quoteBody.endsWith(part.slice(0, cut))) cut--;

  return cut;
}

// ---- the code side ----------------------------------------------------------

/** The monorepo's own `typescript`, or undefined when it cannot be loaded. */
async function loadTypescript() {
  if (!ROOT) return undefined;

  const tsPath = path.join(ROOT, "node_modules", "typescript", "lib", "typescript.js");

  if (!fs.existsSync(tsPath)) return undefined;

  return (await import(`file://${tsPath}`)).default;
}

/**
 * Every message-like literal under `roots` — directories, or single files — as
 * a shape.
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
/**
 * Every source file under `roots` — directories, or single files.
 *
 * ⚠ A SYMLINKED directory answers `isDirectory()` with false, and this repo
 * symlinks `shared/*` into each consumer's `src` — so a walk that trusts the
 * dirent skips every shared source. Measured: the ssr loader's
 * `factory for route "…" must return a function` was invisible, and the page
 * quoting it read as naming the wrong door. `statSync` follows the link; `seen`
 * keeps a link back into the tree from looping.
 */
function filesUnder(roots) {
  const seen = new Set();
  const walkDir = (dir, out = []) => {
    // A single file is its own walk: the fixture check reads one at a time.
    if (fs.statSync(dir).isFile()) {
      out.push(dir);

      return out;
    }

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

  return roots.flatMap((dir) => walkDir(dir));
}

function messagesUnder(ts, roots) {
  return messagesIn(
    ts,
    filesUnder(roots).map((file) => [file, fs.readFileSync(file, "utf8")]),
  );
}

/** The shapes of sources already read, as `[file, text]` pairs. */
function messagesIn(ts, sources) {
  const shapes = new Set();

  for (const [file, text] of sources) {
    const source = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      /* setParentNodes */ true,
      ts.ScriptKind.TS,
    );

    /**
     * Is `door` a parameter its function declares able to be absent: optional,
     * or with `undefined` in its type?
     */
    const mayBeAbsent = (door) => {
      for (let scope = door.parent; scope !== undefined; scope = scope.parent) {
        if (!ts.isFunctionLike(scope)) continue;

        const param = scope.parameters.find(
          (p) => ts.isIdentifier(p.name) && p.name.text === door.text,
        );

        if (param === undefined) continue;

        return (
          param.questionToken !== undefined ||
          (param.type !== undefined &&
            ts.isUnionTypeNode(param.type) &&
            param.type.types.some(
              (type) => type.kind === ts.SyntaxKind.UndefinedKeyword,
            ))
        );
      }

      return false;
    };

    /**
     * The heads one `raiser(...)` call prints. `raiser` prints the receiver
     * alone when the door is absent, so a door that may be absent heads the
     * message both ways.
     */
    const headsOfRaiserCall = (call) => {
      const receiver = call.arguments.at(0);

      if (receiver === undefined || !ts.isStringLiteral(receiver)) {
        return undefined;
      }

      const door = call.arguments.at(1);

      if (door === undefined) {
        return [`[${receiver.text}] `];
      }

      if (ts.isStringLiteral(door)) {
        return [`[${receiver.text}.${door.text}] `];
      }

      const dynamic = `[${receiver.text}.${"$"}{door}] `;

      return mayBeAbsent(door) ? [dynamic, `[${receiver.text}] `] : [dynamic];
    };

    /**
     * The heads the binding `name` builds AT `node`, by LEXICAL SCOPE.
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
              return headsOfRaiserCall(d.initializer);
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
          for (const head of raiserHeadAt(node, member.expression.text) ?? []) {
            const shape = shapeOf(head + node.template.getText(source));

            if (keep(shape)) shapes.add(shape);
          }
        }
      }

      ts.forEachChild(node, visit);
    };

    visit(source);
  }

  return [...shapes];
}

/** Every package's `src`, the roots both code-side walks read. */
const srcDirs = () =>
  fs
    .readdirSync(path.join(ROOT, "packages"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(ROOT, "packages", entry.name, "src"))
    .filter((dir) => fs.existsSync(dir));

/** Every message-like literal the packages hold, as a shape. */
function codeMessages(ts) {
  return messagesUnder(ts, srcDirs());
}

// ---- logger channels (#2536) --------------------------------------------------

/**
 * The levels `RouterLogger` publishes, read off the class: a method whose first
 * two parameters are `(context: string, message: string)`.
 *
 * ⚠ Read, not written down. The class has `log` and no `info`/`debug`, and a set
 * written from habit gets both wrong: #2536's own inventory counted 43 logger
 * calls, and there are 44.
 */
function routerLoggerLevels(ts) {
  const file = path.join(ROOT, "packages/core/src/utils/logger/RouterLogger.ts");
  const levels = new Set();

  if (!fs.existsSync(file)) return levels;

  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    /* setParentNodes */ true,
    ts.ScriptKind.TS,
  );

  const visit = (node) => {
    if (
      ts.isMethodDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.parameters.length >= 2 &&
      node.parameters
        .slice(0, 2)
        .every((p) => p.type?.kind === ts.SyntaxKind.StringKeyword) &&
      ts.isIdentifier(node.parameters[0].name) &&
      node.parameters[0].name.text === "context"
    ) {
      levels.add(node.name.text);
    }

    ts.forEachChild(node, visit);
  };

  visit(source);

  return levels;
}

/**
 * The channels the code hands a logger, read from `[fileName, text]` pairs.
 *
 * Three spellings reach a logger's first argument — the three
 * `logger-channel-authority-2461` judges in the monorepo: a literal, a template
 * built from the door a caller handed in (`` `router.${methodName}` ``), and a
 * `…CONTEXT` / `…CTX` constant.
 *
 * ⚠ A constant is read at its DECLARATION. An imported one holds only its name
 * at the call site, and resolving that name across files is the keyed-by-name
 * mistake #2537 removed: eight files declare a `LOGGER_CONTEXT`.
 *
 * `doors` is every door-shaped string the code passes as a call argument — what
 * a template's hole can be filled with.
 */
function channelsUnder(ts, sources, levels) {
  const labels = new Set();
  const skeletons = new Set();
  const doors = new Set();
  const counts = { literal: 0, template: 0, constant: 0, other: 0 };

  for (const [name, text] of sources) {
    const source = ts.createSourceFile(
      name,
      text,
      ts.ScriptTarget.Latest,
      /* setParentNodes */ true,
      ts.ScriptKind.TS,
    );

    for (const statement of source.statements) {
      if (!ts.isVariableStatement(statement)) continue;

      for (const d of statement.declarationList.declarations) {
        if (
          ts.isIdentifier(d.name) &&
          /(CONTEXT|CTX)$/u.test(d.name.text) &&
          d.initializer !== undefined &&
          ts.isStringLiteral(d.initializer)
        ) {
          labels.add(d.initializer.text);
          counts.constant++;
        }
      }
    }

    const visit = (node) => {
      if (ts.isCallExpression(node)) {
        for (const argument of node.arguments) {
          if (ts.isStringLiteral(argument) && /^[a-z][A-Za-z]+$/u.test(argument.text)) {
            doors.add(argument.text);
          }
        }

        if (
          ts.isPropertyAccessExpression(node.expression) &&
          levels.has(node.expression.name.text) &&
          /logger$/iu.test(node.expression.expression.getText(source))
        ) {
          const [first] = node.arguments;

          if (
            first !== undefined &&
            (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first))
          ) {
            labels.add(first.text);
            counts.literal++;
          } else if (first !== undefined && ts.isTemplateExpression(first)) {
            skeletons.add(
              first.head.text +
                first.templateSpans.map((span) => HOLE + span.literal.text).join(""),
            );
            counts.template++;
          } else {
            // An identifier the call site cannot resolve — a plugin's own context
            // handed through, or a constant counted at its declaration above.
            counts.other++;
          }
        }
      }

      ts.forEachChild(node, visit);
    };

    visit(source);
  }

  return { labels, skeletons, doors, counts };
}

/**
 * The channel extractor's own control, run before any page is read: one planted
 * source holding each spelling once, and one planted line holding a quote beside
 * an attribute. A wrong answer refuses the run.
 */
function channelVerdict(ts, levels) {
  const planted = [
    'const LOGGER_CONTEXT = "router.fromConstant";',
    "function door(methodName) {",
    '  ctx.logger.warn(`router.${methodName}`, "planted");',
    "}",
    'ctx.logger.error("router.literal", "planted");',
    'api.logger.log(context, "planted");',
    "ctx.logger.getConfig();",
    'console.warn("router.notALogger", "planted");',
    'door("fromCall");',
  ].join("\n");
  const got = channelsUnder(ts, [["control.ts", planted]], levels);
  const expected = {
    labels: ["router.fromConstant", "router.literal"],
    skeletons: [`router.${HOLE}`],
    counts: { literal: 1, template: 1, constant: 1, other: 1 },
  };
  const answer = {
    labels: [...got.labels].sort(),
    skeletons: [...got.skeletons],
    counts: got.counts,
  };
  const quotes = channelQuotes('<X :router="router"> on "router.literal"').map(
    (quote) => quote.label,
  );

  if (JSON.stringify(answer) !== JSON.stringify(expected) || !got.doors.has("fromCall")) {
    return {
      refusal: `the channel extractor answers its control wrongly — ${JSON.stringify(answer)}`,
    };
  }

  if (JSON.stringify(quotes) !== JSON.stringify(["router.literal"])) {
    return {
      refusal: `the channel quote reader answers its control wrongly — ${JSON.stringify(quotes)}`,
    };
  }

  return { refusal: undefined };
}

// ---- the extractor's own control --------------------------------------------

/**
 * The monorepo's raiser-head fixture (#2537): one tree of the shapes a reader of
 * a raiser binding must handle. Every reader answers for every site in it, each
 * in its own terms, and this one answers with the shapes it would compare a quote
 * against.
 *
 * ⚑ The run checks it BEFORE reading a page, because nothing else watches the
 * extractor: the pages are judged against whatever it hands over, so a wrong head
 * there reads as a page naming the wrong door, or as no finding at all.
 * `two-bindings.ts` is the row that matters — an extractor resolving a binding's
 * name file-wide gives the first site the second binding's head.
 */
const FIXTURE = "packages/core/tests/fixtures/raiser-heads";

/**
 * What the extractor must hand over for each file of the fixture, as a human
 * reads it.
 *
 * ⚠ Keyed by FILE, so a new file needs its own answer here even when its shapes
 * repeat another file's or none survive `keep` — a flat set of shapes absorbs
 * such a file and stays green. The run refuses until the answer is written:
 * the monorepo adds a shape, and this reader has to say what it makes of it.
 */
const FIXTURE_ANSWER = {
  "bare-receiver.ts": ["[router] a bare receiver names no door at all"],
  "binding-after-use.ts": [
    "[router.matchPath] this site is written above the binding that serves it",
  ],
  // The tag of a code refusal is a call, and its binding sits under it.
  "code-flavour.ts": [
    "[router.navigateToState] a code refusal names its binding through a call",
  ],
  // A dynamic door is a substitution, so it reads as the hole `shapeOf` makes.
  "dynamic-door.ts": ["[router.{}] a dynamic door arrives as an argument"],
  "static-door.ts": [
    "[router.buildPath] a static door is written into the binding",
  ],
  "two-bindings.ts": [
    "[router.Segment Matcher] the first binding plants a door no reader may accept",
    // `shapeOf` drops every quote character, the apostrophe included.
    "[router.navigate] the second binding shares the first ones name",
  ],
};

/**
 * The extractor's answer for the fixture, file by file: how many files matched,
 * or why the run cannot trust it.
 *
 * ⚠ The count feeds the scope line, so a green line can only print a number
 * this check computed — never a claim that survives the check being removed.
 */
function fixtureVerdict(ts) {
  const dir = path.join(ROOT, FIXTURE);

  if (!fs.existsSync(dir)) {
    return {
      refusal: `the raiser-head fixture is missing at ${FIXTURE}, so the extractor is unchecked`,
    };
  }

  const files = fs
    .readdirSync(dir, { recursive: true })
    .filter((file) => /\.tsx?$/u.test(file) && !file.endsWith(".d.ts"))
    .sort();
  const wrong = [];

  for (const file of new Set([...files, ...Object.keys(FIXTURE_ANSWER)])) {
    const expected = FIXTURE_ANSWER[file];

    if (!files.includes(file)) {
      wrong.push(`    ${file}  is answered here, and the fixture has no such file`);
      continue;
    }

    if (expected === undefined) {
      wrong.push(`    ${file}  has no answer written here`);
      continue;
    }

    const got = messagesUnder(ts, [path.join(dir, file)]).map(readable);

    for (const shape of expected.filter((shape) => !got.includes(shape))) {
      wrong.push(`    ${file}  expected  ${shape}`);
    }

    for (const shape of got.filter((shape) => !expected.includes(shape))) {
      wrong.push(`    ${file}  got       ${shape}`);
    }
  }

  if (wrong.length === 0) return { matched: files.length };

  return {
    refusal: [
      `the extractor answers the raiser-head fixture (${FIXTURE}) wrongly:`,
      ...wrong,
    ].join("\n"),
  };
}

/**
 * The door reader's own control, run before any page is judged. `raiser` prints
 * the receiver alone when the door is absent, so a message whose door may be
 * absent is handed over under both heads, and one whose door is required under
 * one. Read as required, a door turns a correct `[router]` quote into a
 * wrong-door finding; read as optional, it lets a stale one pass.
 *
 * The reader goes by what a parameter declares, so a door read off an object or
 * destructured, or a parameter with neither `?` nor a type of its own, is read
 * as present.
 */
function doorVerdict(ts) {
  const planted = [
    "function optional(methodName?: string) {",
    '  const at = raiser("router", methodName);',
    "  throw at.type`an optional door prints the receiver alone too`;",
    "}",
    "function widened(methodName: string | undefined) {",
    "  const nested = () => {",
    '    const at = raiser("router", methodName);',
    "    throw at.type`a door typed with undefined does so from a nested function`;",
    "  };",
    "}",
    "function required(methodName: string) {",
    '  const at = raiser("router", methodName);',
    "  throw at.type`a required door always prints itself`;",
    "}",
    "function property(opts: { door: string }, { extra }: { extra: string } | undefined) {",
    '  const at = raiser("router", opts.door);',
    "  throw at.type`a door read off an object is read as present`;",
    "}",
    "function callback(doors: string[]) {",
    "  doors.forEach((methodName) => {",
    '    const at = raiser("router", methodName);',
    "    throw at.type`a door with no type of its own is read as present`;",
    "  });",
    "}",
  ].join("\n");
  const got = messagesIn(ts, [["control.ts", planted]]).map(readable).sort();
  const expected = [
    "[router.{}] an optional door prints the receiver alone too",
    "[router] an optional door prints the receiver alone too",
    "[router.{}] a door typed with undefined does so from a nested function",
    "[router] a door typed with undefined does so from a nested function",
    "[router.{}] a required door always prints itself",
    "[router.{}] a door read off an object is read as present",
    "[router.{}] a door with no type of its own is read as present",
  ].sort();

  if (JSON.stringify(got) === JSON.stringify(expected)) {
    return { refusal: undefined };
  }

  return {
    refusal: `the door reader answers its control wrongly — ${JSON.stringify(got)}`,
  };
}

// ---- the wiki side ----------------------------------------------------------

const lineOf = (text, index) => text.slice(0, index).split("\n").length;

/**
 * The name a console prints before a thrown error's message. A page quoting
 * `TypeError: [router.matchPath] …` quotes `String(error)`, so the message and
 * its head start after the name. The name itself is not compared.
 */
const ERROR_NAME = /^(?:[A-Z][A-Za-z]*)?Error: /u;

/** Code spans long enough and sentence-like enough to be a message. */
function quotedSpans(text) {
  const spans = [];

  for (const { content, index } of codeSpans(text)) {
    // A span shorter than an anchor shares no anchor with any message, so no
    // message could judge it.
    if (content.length < ANCHOR) continue;

    const shape = shapeOf(content).replace(ERROR_NAME, "");
    const sentenceLike = /\s/u.test(shape) && /[a-z]{3}\s/u.test(shape);
    // ⚠ A CALL, not a quote. A page showing `TypeError("[router.x] …")` is
    // quoting the constructor a reader will see in a stack, not the message the
    // door prints, and reading it as one reported the page for dropping a prefix
    // it never carried. `await` and `new` open a call as well: `await start()`,
    // `new TypeError("[router.x] …")`.
    const callExpression = /^(?:(?:await|new)\s+)?[A-Za-z][A-Za-z0-9_.]*\(/u.test(
      content,
    );

    if (!callExpression && (PREFIX.test(shape) || sentenceLike)) {
      spans.push({ raw: content, shape, line: lineOf(text, index) });
    }
  }

  return spans;
}

/**
 * The logger channels a page quotes: a double-quoted `"router"` or
 * `"router.<name>"`, in prose or inside a fence — a channel is a string VALUE, and
 * pages write it as one (`if (context === "router.start")`).
 *
 * ⚠ An attribute value is markup, not a quote: the Vue examples on these pages
 * write `:router="router"` thirteen times.
 *
 * ⚠ A BACKTICKED `router.x` is not read. On these pages it is almost always a
 * method (`router.subscribe`, 31 times), and even beside the word "context" it
 * is one — `Hash.md` and `useRouteEnter.md` name `router.subscribe` there.
 */
function channelQuotes(text) {
  return [...text.matchAll(/(?<!=)"(router(?:\.[A-Za-z]+)?)"/gu)].map((m) => ({
    label: m[1],
    line: lineOf(text, m.index),
  }));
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
 *
 * ⚠ A row is keyed by `file:line`, so it hides every finding on its line, a
 * real quote's among them.
 */
const KNOWN = new Set([]);

// ---- the checks -------------------------------------------------------------

function check(pagesText, shapes) {
  const findings = [];
  const parsed = shapes.map((shape) => ({ shape, ...split(shape) }));
  const prefixed = parsed.filter((entry) => entry.prefix !== undefined);
  const bare = parsed.filter((entry) => entry.prefix === undefined);

  let inspected = 0;
  let judged = 0;

  for (const [file, text] of pagesText) {
    for (const span of quotedSpans(text)) {
      const { prefix, body } = split(span.shape);

      inspected++;

      // Every code message whose body this quote is recognisably about.
      const sameBody = prefixed.filter((entry) => shareAnchor(entry.body, body));

      if (sameBody.length === 0) continue;

      judged++;

      if (prefix === undefined) {
        // A message the code holds with no head it can read exempts the quote:
        // one raised bare, a factory body whose caller adds the head, or one
        // under a head this checker cannot read. Only the message itself
        // counts (`carriesMessage`).
        if (bare.some((entry) => carriesMessage(entry.body, body))) continue;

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
      // a string, got …")` in core's route validation. The door such a message
      // ends up naming is not in the literal, so it cannot be judged here. A
      // message under a head that is a substitution (`${ERROR_PREFIX} …`, or the
      // parameter of a shared factory) reads as bare as well, and the same holds.
      // Only the message itself exempts (`carriesMessage`): a bare one that
      // shares a phrase with the quote is another message (#2854).
      if (bare.some((entry) => carriesMessage(entry.body, body))) continue;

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

  return { findings, inspected, judged };
}

/**
 * A quoted channel must be one a logger call passes.
 *
 * ⚠ A template channel (`` `router.${methodName}` ``) names whichever door its
 * caller handed in, so a quote it could produce is accepted when its door is a
 * string the code passes as an argument somewhere. That is an over-approximation,
 * and deliberately: leaving the dynamic half unjudged would accept every quote,
 * because the code holds such templates — including the drift this check exists
 * for, whose door no code spells any more.
 */
function checkChannels(pagesRaw, channels) {
  const findings = [];
  const dynamic = channels.skeletons.has(`router.${HOLE}`);
  let inspected = 0;

  for (const [file, text] of pagesRaw) {
    for (const quote of channelQuotes(text)) {
      inspected++;

      if (channels.labels.has(quote.label)) continue;

      const door = quote.label.startsWith("router.")
        ? quote.label.slice("router.".length)
        : undefined;

      if (dynamic && door !== undefined && channels.doors.has(door)) continue;

      findings.push({
        kind: "unknown-channel",
        file,
        line: quote.line,
        message: `quotes the channel "${quote.label}", which no logger call passes`,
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
    // #2854: a message the checker reads as bare — a plugin's under a
    // substituted head, a factory body — exempts a quote only when the quote
    // carries the message, not when the two share one run.
    "`[router.claimContextNamespace] namespace must be a non-empty string, got ${type}`",
    "`${ERROR_PREFIX} Option \"context\" must be a non-empty string`",
    "`[router.${methodName}] Route name exceeds maximum length of ${MAX} characters`",
    "`Route name exceeds maximum length of ${MAX} characters. This is a technical safety limit.`",
    "`[router.${methodName}] Route \"${routeName}\" ${field} must be a function`",
    // As `codeMessages` hands it over when the door may be absent.
    "`[router] Route \"${routeName}\" ${field} must be a function`",
    "`${ERROR_PREFIX} Option \"callback\" must be a function, got ${type}`",
    "`[router.navigate] Route \"${name}\": its codec drops \"${key}\" from state.params`",
    "`Route \"${name}\": its codec`",
    "`[@real-router/preload-plugin] is already registered on this router — a clone already carries the plugins of its base router`",
    "`[@real-router/${LOGGER_CONTEXT}] is already registered on this router — a clone already carries the plugins of its base router`",
    "`[router.buildPath] '${name}' is not defined`",
    "`[real-router] Route \"${routeName}\" is not defined. The element will render without an href attribute.`",
    "`[router.${methodName}] Invalid \"allowNotFound\": expected boolean, got ${type}`",
    "`${ERROR_PREFIX} Invalid strict option: expected boolean, got ${type}.`",
    "`[router.matchPath] ${path} is not found`",
    // Rows 15–17: core refusals that open like a message the checker reads as
    // bare (`[router.navigate] Invalid type for …` stands in for one), and a
    // factory body that opens with a value.
    "`[router.navigate] Invalid type for '${key}': a navigation param cannot hold a function`",
    "`[${loggerContext}] Invalid type for '${key}': expected ${expected}, got ${actual}`",
    "`[router.${methodName}] Route must not have getters or setters`",
    "`${field} must be a function of the params, got ${type}`",
    // Row 19: a plugin's refusal under a head the checker reads, and a message
    // that opens with a bracketed substitution and shares a run with it.
    "`[@real-router/navigation-plugin] No history entry for route \"${routeName}\"`",
    "`[${LOGGER_CONTEXT}] entry for route \"${route}\" must be a function or { ssr?, loader? } object`",
    // Row 21: a refusal whose run a call on a page repeats.
    "`[router] cannot commit before the start navigation does — the boot would overwrite it; await start() first`",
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
    ["unjudged", "`the router resolves it lazily`"],
    // 7 — a bare message sharing one run is another message (#2854), in both
    // branches: the plugin's `Option "context" …` does not exempt core's refusal.
    ["missing-prefix", "`namespace must be a non-empty string, got …`"],
    ["wrong-door", "`[router.usePlugin] namespace must be a non-empty string, got …`"],
    // 8 — a fragment of a factory body is not that body.
    ["missing-prefix", "`Route name exceeds maximum length`"],
    // 9 — `[router]` is a head of its own: the code holds a message under it,
    // beside the door, where the door may be absent, and no other door answers
    // for it.
    [undefined, '`[router] Route "x" decodeParams must be a function`'],
    [undefined, '`[router.addRoute] Route "x" decodeParams must be a function`'],
    ["wrong-door", '`[RouterError] Route "x" decodeParams must be a function`'],
    ["wrong-door", "`[router] Cannot clear routes while a state is committed`"],
    ["wrong-door", "`[router] Route name exceeds maximum length of 10000 characters`"],
    // 10 — a value the page fills in beside a literal is still the message.
    [undefined, '`[@real-router/logger-plugin] Option "callback" must be a function, got string`'],
    // 11 — a bare message too short to identify, `Route {}: its codec`, exempts
    // nothing even when the quote carries every run of it.
    ["missing-prefix", '`Route "shop.product": its codec drops "shopId" from state.params`'],
    // 12 — a message under a head the checker cannot read is printed whole, so
    // the page may quote it whole or cut it short: past a run, inside the first
    // one, or by its final period. The head is substituted or written out.
    [undefined, '`[@real-router/logger-plugin] Option "context" must be a non-empty string`'],
    [undefined, "`[@real-router/lifecycle-plugin] is already registered on this router — a clone already carries the plugins of its base router`"],
    [undefined, '`[@real-router/logger-plugin] Option "callback" must be a function…`'],
    [undefined, "`[@real-router/lifecycle-plugin] is already registered on this router…`"],
    [undefined, "`[search-schema-plugin] Invalid strict option: expected boolean, got string`"],
    [undefined, '`[real-router] Route "users" is not defined. The element will render without an href attribute`'],
    // 13 — the runs stand in the quote in the message's order.
    ["wrong-door", '`[@real-router/logger-plugin] must be a function, got string: Option "callback"`'],
    // 14 — twelve characters identify a message: `is not found` does.
    ["wrong-door", "`[router.match] /users is not found`"],
    // 15 — a message printed whole stops early, but nothing follows the cut: a
    // quote going on past a plugin's opening run is another message.
    ["missing-prefix", "`Invalid type for 'x': a navigation param cannot hold a function`"],
    // 16 — a head written out is part of the first run, and the run is not the
    // message: the adapters' `[real-router] Route` on a core refusal.
    ["missing-prefix", "`[real-router] Route must not have getters or setters`"],
    // 17 — a value where the quote shows no head: the body opens with a value,
    // has no head of its own, and a fragment of it is not the message.
    ["missing-prefix", "`decodeParams must be a function…`"],
    // 18 — a page that drops a head written out does not carry the message.
    ["missing-prefix", '`Route "users" is not defined. The element will render without an href attribute`'],
    // 19 — a bracketed substitution is a head only where the quote holds none
    // or one in its place: before `entry for route` stands `No history`, so the
    // quote is another message, not this one cut short.
    ["missing-prefix", '`No history entry for route "x"`'],
    // 20 — a quote that opens with the name a console prints is judged by the
    // head after the name, and stays a quote when a call follows the name.
    [undefined, "`TypeError: [router.clear] Cannot clear routes while a state is committed`"],
    ["wrong-door", "`Error: [router.removeRoute] Cannot clear routes while a state is committed`"],
    ["missing-prefix", "`TypeError: Cannot clear routes while a state is committed`"],
    ["missing-prefix", "`TypeError: clear() Cannot clear routes while a state is committed`"],
    // 21 — a call behind `await` or `new` is code, not a quote.
    ["unjudged", "`await start()`"],
    ["unjudged", '`new TypeError("[router.clear] Cannot clear routes while a state is committed")`'],
    // 22 — a run of backticks closes on the next run of the same length, so a
    // short span leaves the quote after it whole (#2571), a quote that holds a
    // backtick is read inside a run of two, and a run of another length closes
    // nothing.
    ["wrong-door", "Under `{ parent }` it is refused as `[router.removeRoute] Cannot clear routes while a state is committed`."],
    ["wrong-door", "``[router.removeRoute] Cannot `clear` routes while a state is committed``"],
    ["unjudged", "``[router.removeRoute] Cannot clear routes while a state is committed`"],
    ["unjudged", "`[router.removeRoute] Cannot clear routes while a state is committed``"],
    // 23 — a span goes on past a line break inside a paragraph, and is reported
    // on the line it opens on. A list marker is `-`, `*`, `+` or a number with
    // `.` or `)`, and a space or tab follows it, so a line that opens with `-1`,
    // `0.1`, `. x`, `**` or the closing backtick goes on the paragraph. The
    // spaces that pad a span inside its backticks are not what it holds.
    ["wrong-door", "Refused as\n`[router.removeRoute] Cannot clear routes\nwhile a state is committed`.", 2],
    ["wrong-door", "Refused as `\n[router.removeRoute] Cannot clear routes while a state is committed`.", 1],
    ...["-1", "0.113", ". x", "**/*.ts"].map((opening) => [
      "wrong-door",
      `Refused as \`[router.removeRoute] Cannot clear routes while a state is committed for\n${opening}\` here.`,
    ]),
    ["wrong-door", "Refused as `[router.removeRoute] Cannot clear routes while a state is committed\n` here."],
    ["unjudged", '`` new TypeError("[router.clear] Cannot clear `routes` while a state is committed") ``'],
    // 24 — a blank line (a fence leaves its lines blank), a table row, a
    // heading, a quote or a list item opens a block of its own: a run left open
    // before it is text, and the quote in the block is read.
    ...["\n", "   \n", "```ts\nconst x = 1;\n```\n", "| ", "### ", "> ", "- ", "-\t", "   - ", "\t- ", "* ", "+ ", "1. ", "1.\t", "10. ", "1) "].map(
      (block) => [
        "wrong-door",
        `a \` b\n${block}\`[router.removeRoute] Cannot clear routes while a state is committed\``,
        block.split("\n").length + 1,
      ],
    ),
    // 25 — a table row, indented as in a list item or inside a quote too, is
    // read cell by cell: a run left open in one cell is text in it, and an
    // escaped `|` stays in its cell. On a line of prose, `|` cuts nothing.
    ...["  ", "> "].map((lead) => [
      "wrong-door",
      `${lead}| Condition | Message |\n${lead}| --- | --- |\n${lead}| \`clear during a commit | \`[router.removeRoute] Cannot clear routes while a state is committed\` |`,
      3,
    ]),
    ["wrong-door", "| `[router.removeRoute] Cannot clear routes while a state is committed \\| x` |"],
    ["wrong-door", "Takes `string | undefined`, refused as `[router.removeRoute] Cannot clear routes while a state is committed`."],
    // 26 — a quote is read at any length, from an anchor of twelve characters up.
    ["missing-prefix", "`is not found`"],
    ["wrong-door", "`[router.removeRoute] Cannot clear routes while a state is committed" + ", and the page goes on".repeat(60) + "`"],
    // 27 — a span that opens with a head is read when it is not a sentence.
    ["wrong-door", "`[router.addRoute] forwardTo target`"],
  ];

  let failed = 0;

  // A clean row must be JUDGED: a quote no code message is about reads as clean
  // too, so it answers `unjudged`, and a row expecting no finding fails when the
  // shape it is judged against goes away. A row that names a line holds the
  // line its finding reports as well. A row goes through `blankFences` as a page
  // does, and reports one finding at most.
  for (const [expected, line, atLine] of cases) {
    const { findings, judged } = check([["selftest.md", blankFences(line)]], shapes);
    const got = findings[0]?.kind ?? (judged === 0 ? "unjudged" : undefined);
    const gotLine = findings[0]?.line;
    const shown = line.replaceAll("\n", "⏎").slice(0, 64);

    if (
      got === expected &&
      findings.length <= 1 &&
      (atLine === undefined || gotLine === atLine)
    ) {
      console.log(`  ok   ${expected ?? "clean"} :: ${shown}`);
    } else {
      failed++;
      console.log(
        `  FAIL expected ${expected ?? "no finding"}, got ${got ?? "no finding"}${gotLine === undefined ? "" : ` at line ${gotLine}`}${findings.length > 1 ? ` and ${findings.length - 1} more` : ""} :: ${shown}`,
      );
    }
  }

  // The channel check (#2536), through `checkChannels` exactly as the run goes.
  const channels = {
    labels: new Set(["router", "router.clear", "router.navigate"]),
    skeletons: new Set([`router.${HOLE}`]),
    doors: new Set(["setDependencies"]),
  };
  const channelCases = [
    // The drift that shipped: a door renamed away everywhere.
    ["unknown-channel", '// on the channel "router.clearRoutes":'],
    [undefined, '// on the channel "router.clear":'],
    // A template channel, whose door the code passes as a string.
    [undefined, '// console.warn: "router.setDependencies" "Overwritten:"'],
    // Markup, not a quote.
    [undefined, '<RouterProvider :router="router">'],
  ];

  for (const [expected, line] of channelCases) {
    const { findings } = checkChannels([["selftest.md", line]], channels);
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

  // The readers of `markdown.mjs`, which `check-links.mjs` shares. A `fences`
  // or `code` row names the text its reader leaves, whitespace collapsed; an
  // `unpaired` row names the lines of the runs no span takes. Every reader
  // keeps the text's length.
  const readerCases = [
    ["fences", "~~~\n`x`\n~~~\nafter", "after"],
    ["fences", "````\n```\n`x`\n````\nafter", "after"],
    ["fences", "> ```\n> `x`\n> ```\nafter", "after"],
    ["fences", "\t```\n`x`\n\t```\nafter", "after"],
    ["fences", "```\nopen to the end", ""],
    ["fences", "~~~\nkept open\n```\nby a backtick fence", ""],
    ["fences", "```\n``` ts\nafter", ""],
    ["fences", "```a`b\nnot a fence", "```a`b not a fence"],
    ["fences", "use ```ts fences\nhere", "use ```ts fences here"],
    ["fences", "``\n~~\n`x`", "`` ~~ `x`"],
    ["code", "``[a](b) `c` d`` [e](f)", "[e](f)"],
    ["code", "`x` [a](b)", "[a](b)"],
    ["code", "```\n[a](b)\n```\n`x` [c](d)", "[c](d)"],
    ["code", "| `a | b` [c](d) |", "| `a | b` [c](d) |"],
    ["code", "`x\n```\n`\n```\n[a](b)", "`x [a](b)"],
    ["unpaired", "A ` stray.", "1"],
    ["unpaired", "A `` stray.", "1"],
    ["unpaired", "``a ` b`` and `c`", ""],
    ["unpaired", "~~~\na ` b\n~~~", ""],
    ["unpaired", "x\n| `a | b` |", "2,2"],
  ];
  const readers = {
    fences: (text) => blankFences(text).replaceAll(/\s+/gu, " ").trim(),
    code: (text) => blankCode(text).replaceAll(/\s+/gu, " ").trim(),
    unpaired: (text) =>
      unpairedRuns(blankFences(text))
        .map((index) => lineOf(text, index))
        .join(","),
  };

  for (const [reader, input, expected] of readerCases) {
    const got = readers[reader](input);
    const kept =
      blankFences(input).length === input.length &&
      blankCode(input).length === input.length;
    const shown = input.replaceAll("\n", "⏎").slice(0, 64);

    if (got === expected && kept) {
      console.log(`  ok   ${reader} :: ${shown}`);
    } else {
      failed++;
      console.log(
        `  FAIL ${reader} expected ${JSON.stringify(expected)}, got ${JSON.stringify(got)}${kept ? "" : ", length changed"} :: ${shown}`,
      );
    }
  }

  const total = cases.length + channelCases.length + readerCases.length;

  console.log(
    failed
      ? `\nself-test: ${failed} of ${total} FAILED`
      : `\nself-test: ${total} cases, all as expected`,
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

const ts = await loadTypescript();
const shapes = ts === undefined ? undefined : codeMessages(ts);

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

const fixture = fixtureVerdict(ts);

if (fixture.refusal !== undefined) {
  console.log(`no checks run — ${pages.length} pages; ${fixture.refusal}`);
  process.exit(1);
}

const doorControl = doorVerdict(ts);

if (doorControl.refusal !== undefined) {
  console.log(`no checks run — ${pages.length} pages; ${doorControl.refusal}`);
  process.exit(1);
}

const levels = routerLoggerLevels(ts);
const control = channelVerdict(ts, levels);

if (control.refusal !== undefined) {
  console.log(`no checks run — ${pages.length} pages; ${control.refusal}`);
  process.exit(1);
}

const channels = channelsUnder(
  ts,
  filesUnder(srcDirs()).map((file) => [file, fs.readFileSync(file, "utf8")]),
  levels,
);
// Fences are NOT blanked here: a channel is quoted in a code comment as often as
// in prose — the drift #2536 records sat in one.
const channelRun = checkChannels(
  pages.map((f) => [f, fs.readFileSync(path.join(WIKI, f), "utf8")]),
  channels,
);
const messageRun = check(pagesText, shapes);
// A run of backticks no span takes: GitHub shows it as text, and the quote it
// was meant to open or close goes unjudged.
const strays = pagesText.flatMap(([file, text]) =>
  unpairedRuns(text).map((index) => ({
    kind: "unpaired-backtick",
    file,
    line: lineOf(text, index),
    message: "a run of backticks that pairs with none — GitHub shows it as text",
  })),
);
const all = [...messageRun.findings, ...channelRun.findings, ...strays];
const inspected = messageRun.inspected;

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
  "unknown-channel": "quoted logger channels no call passes",
  "unpaired-backtick": "runs of backticks that pair with none",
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
// would otherwise be invisible in a green run. The fixture is there for the same
// reason — a check that did not run reads exactly like one that passed.
const scope =
  `${pages.length} pages, ${inspected} quoted spans, ${shapes.length} code messages, ` +
  `${channelRun.inspected} channel quotes against ${channels.labels.size} logger channels, ` +
  `${KNOWN.size} in the backlog, ${fixture.matched} fixture files as expected`;

console.log(
  findings.length
    ? `\n${findings.length} finding(s) — ${scope}`
    : `no findings — ${scope}`,
);

process.exit(findings.length ? 1 : 0);
