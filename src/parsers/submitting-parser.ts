export type SubmissionChallenge = {
  raw: string;
  year: string;
  month: string;
  theme: string;
};

export type SubmissionEntry = {
  fileName: string;
  title: string;
  sourceUrl?: string | null;
};

export type ParsedSubmissionPage = {
  entries: SubmissionEntry[];
  issues: string[];
};

const SUBMIT_HELPER_IMAGES = new Set([
  "CLICK HERE To submit your photos to the challenge.svg",
  "W2321-ToInsertYourPicToChallengeClickBelow.svg"
]);

function stripComments(text: string): string {
  return text.replace(/<!--([\s\S]*?)-->/g, "");
}

export function parseSubmittedChallenges(wikiText: string): SubmissionChallenge[] {
  const cleaned = stripComments(wikiText);
  const matches = cleaned.matchAll(/\{\{Commons:Photo challenge\/([^}]+)\}\}/g);
  const seen = new Set<string>();
  const challenges: SubmissionChallenge[] = [];

  for (const match of matches) {
    const raw = match[1]?.trim();
    if (!raw || seen.has(raw)) {
      continue;
    }

    seen.add(raw);
    const [year = "", month = "", ...themeParts] = raw.split(" - ");
    challenges.push({
      raw,
      year,
      month,
      theme: themeParts.join(" - ")
    });
  }

  return challenges;
}

// Match how MediaWiki reads a title, so that the name equals the one the API returns.
function normalizeFileName(rawName: string): string {
  const name = rawName
    .replace(/(?:%[0-9a-f]{2})+/gi, (encoded) => {
      try {
        return decodeURIComponent(encoded);
      } catch {
        return encoded;
      }
    })
    .replace(/[\u200e\u200f]/g, "")
    .replace(/[\s_]+/g, " ")
    .trim()
    .normalize("NFC");
  const [first = "", ...rest] = name;
  const upper = first.toUpperCase();
  // Keep characters such as "ß" whose upper case is more than one letter.
  return (upper.length === first.length ? upper : first) + rest.join("");
}

// Gallery file names cannot contain "<" or ">", so such a line is usually pasted HTML.
function describeInvalidLine(line: string): string {
  const linked = line.match(/\/wiki\/File:([^"?#\s<>]+)/)?.[1];
  if (linked) {
    const name = normalizeFileName(linked).replace(/[[\]{}|<>]/g, "");
    return `REMOVED: A submission gallery line contains pasted HTML instead of a file name (it links to [[:File:${name}]]).`;
  }

  const excerpt = line.slice(0, 80).replace(/</g, "&lt;");
  return `REMOVED: A submission gallery line is not a file name: <code><nowiki>${excerpt}</nowiki></code>`;
}

export function parseSubmissionPage(wikiText: string): SubmissionEntry[] {
  return parseSubmissionPageWithIssues(wikiText).entries;
}

export function parseSubmissionPageWithIssues(wikiText: string): ParsedSubmissionPage {
  const galleries: Array<{ afterEntriesHeading: boolean; header: string; lines: string[] }> = [];
  let sawEntriesHeading = false;
  let gallery: { afterEntriesHeading: boolean; header: string; lines: string[] } | null = null;

  // Comments go first so that a "</gallery>" inside one does not close the gallery.
  for (const rawLine of stripComments(wikiText).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!gallery && /^={2,}.*(?:entries|\{\{\s*entries tag\s*\}\}).*={2,}$/i.test(line)) {
      sawEntriesHeading = true;
    }
    if (!gallery && line.startsWith("<gallery")) {
      gallery = { afterEntriesHeading: sawEntriesHeading, header: line, lines: [] };
      continue;
    }
    if (gallery) {
      // MediaWiki also closes the gallery when the tag follows other text on the same line.
      const closing = line.search(/<\/gallery\s*>/i);
      if (closing < 0) {
        gallery.lines.push(line);
        continue;
      }
      gallery.lines.push(line.slice(0, closing).trim());
      galleries.push(gallery);
      gallery = null;
    }
  }

  const selected = galleries.find((candidate) => candidate.afterEntriesHeading)
    ?? galleries.find((candidate) => /\b(?:widths\s*=\s*)?250px\b/i.test(candidate.header));
  if (!selected) return { entries: [], issues: [] };

  const issues: string[] = [];
  const entries = selected.lines.flatMap((rawLine) => {
    if (!rawLine) return [];

    let line = rawLine.replace(/\|thumb/gi, "");
    if (/^\[\[(?:File:)?/i.test(line) && line.endsWith("]]")) {
      line = line.slice(2, -2);
    }
    const separator = line.indexOf("|");
    const rawFileName = separator >= 0 ? line.slice(0, separator) : line;
    let title = separator >= 0 ? line.slice(separator + 1).trim() : "";
    const fileName = normalizeFileName(rawFileName.trim().replace(/^file:/i, ""));

    if (!fileName || SUBMIT_HELPER_IMAGES.has(fileName)) return [];
    if (/[<>]/.test(fileName)) {
      issues.push(describeInvalidLine(rawLine));
      return [];
    }
    if (!title) {
      const dot = fileName.lastIndexOf(".");
      title = dot === -1 ? fileName : fileName.slice(0, dot);
    }

    const sourceUrl = title.match(/\[(https?:\/\/[^\s\]]+)/)?.[1] ?? null;
    return [{
      fileName,
      title,
      ...(sourceUrl ? { sourceUrl } : {})
    }];
  });

  return { entries, issues };
}

export function extractPrefixIndexPrefix(wikiText: string): string | null {
  const match = wikiText.match(/\{\{\s*Special:PrefixIndex\/([^}|]+?)(?:\|[^}]*)?\}\}/i);
  return match?.[1]?.trim() ?? null;
}
