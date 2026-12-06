// Markdown readers shared by the wiki checkers: `check-messages.mjs` reads its
// quotes with them, and `check-links.mjs` its links and headings. A reader
// blanks what it takes out and keeps every line break and the text's length,
// so an offset into its output is an offset into the page. `node
// check-messages.mjs --selftest` holds them.

/** Each line of `text` turned into spaces of the same length. */
const blank = (text) =>
  text
    .split("\n")
    .map((line) => " ".repeat(line.length))
    .join("\n");

/** A run of three or more backticks or tildes after spaces, tabs or `>`. */
const FENCE = /^[ \t>]*(`{3,}|~{3,})(.*)$/u;

/**
 * The text with its fenced blocks blanked. A fence opens on a line that holds
 * a run of three or more backticks or tildes, and closes on a line whose run is
 * of the same character, at least as long, with nothing after it; a fence left
 * open runs to the end of the text. A backtick fence whose info string holds a
 * backtick is a code span.
 *
 * ⚠ Indentation is not read: a fence-shaped line opens a fence in a list item,
 * where CommonMark agrees, and in an indented code block, where it does not.
 */
export function blankFences(text) {
  let open;

  return text
    .split("\n")
    .map((line) => {
      const fence = FENCE.exec(line);

      if (open === undefined) {
        if (fence === null || (fence[1][0] === "`" && fence[2].includes("`")))
          return line;
        open = fence[1];
      } else if (
        fence !== null &&
        fence[1][0] === open[0] &&
        fence[1].length >= open.length &&
        fence[2].trim() === ""
      ) {
        open = undefined;
      }

      return blank(line);
    })
    .join("\n");
}

/**
 * A line a code span does not run on into: a blank one, one that opens with
 * `|`, `#` or `>`, or one that opens with a list marker and a space or tab. A
 * break before any other line reads as a space.
 */
const BLOCK_START = /^[ \t]*(?:$|[|#>]|[-*+][ \t]|\d+[.)][ \t])/u;

/**
 * The code spans of `text` as CommonMark pairs them: a run of backticks closes
 * on the next run of the same length, a run with no partner is text, and a span
 * runs on past a line break inside a paragraph. A table row, a line that opens
 * with `|` after spaces or quote markers, is cut at each `|` no backslash
 * escapes, as GFM cuts it into cells. Each span comes trimmed, with the offsets
 * of its opening run and of the end of its closing one.
 *
 * ⚠ A break is read by the line after it alone, so a span can run on where
 * CommonMark ends it (from a heading, into a `---` line) and end where
 * CommonMark goes on with it (before a line in a quote, or one that opens with
 * `#2571` or `2. `).
 *
 * ⚠ Every line that opens with `|` is cut, and so is the text a soft break
 * joins to it, while a table row written without a leading `|` is not. GFM
 * cuts only a table's rows, and a table needs a delimiter row and ends at a
 * blank line or at any other block.
 *
 * ⚠ A backslash before a backtick is not read as an escape.
 */
export function codeSpans(text) {
  // Same length as `text`, so an offset into it is the same offset into `text`.
  const joined = text
    .replaceAll(/\n([^\n]*)/gu, (lineBreak, next) =>
      BLOCK_START.test(next) ? lineBreak : ` ${next}`,
    )
    .replaceAll(/^[ >]*\|[^\n]*/gmu, (row) =>
      row.replaceAll(/(?<!\\)\|/gu, "\n"),
    );

  return [...joined.matchAll(/(?<!`)(`+)(?!`)([^\n]*?)(?<!`)\1(?!`)/gu)].map(
    (m) => ({
      content: m[2].trim(),
      index: m.index,
      end: m.index + m[0].length,
    }),
  );
}

/** The text with its fenced blocks and its code spans blanked. */
export function blankCode(text) {
  const fenced = blankFences(text);
  let out = "";
  let at = 0;

  for (const { index, end } of codeSpans(fenced)) {
    out += fenced.slice(at, index) + blank(fenced.slice(index, end));
    at = end;
  }

  return out + fenced.slice(at);
}

/**
 * The offsets of the runs of backticks `codeSpans` pairs with none. GitHub
 * shows such a run as text, and the quote it was meant to open or close is
 * read as prose.
 */
export function unpairedRuns(text) {
  const spans = codeSpans(text);

  return [...text.matchAll(/`+/gu)]
    .map((m) => m.index)
    .filter((index) => !spans.some((s) => index >= s.index && index < s.end));
}
