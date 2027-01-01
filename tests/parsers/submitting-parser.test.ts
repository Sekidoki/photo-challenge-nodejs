import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "../support/harness.js";
import {
  extractPrefixIndexPrefix,
  parseSubmissionPage,
  parseSubmissionPageWithIssues,
  parseSubmittedChallenges
} from "../../src/parsers/submitting-parser.js";

const fixturesDir = path.resolve("tests", "fixtures");

test("parseSubmittedChallenges strips comments and deduplicates challenge templates", () => {
  const wikiText = [
    "<!-- {{Commons:Photo challenge/2026 - April - Hidden}} -->",
    "{{Commons:Photo challenge/2026 - March - Three-wheelers}}",
    "{{Commons:Photo challenge/2026 - March - Three-wheelers}}",
    "{{Commons:Photo challenge/2026 - April - Town entrances}}"
  ].join("\n");

  const challenges = parseSubmittedChallenges(wikiText);

  assert.deepEqual(challenges, [
    {
      raw: "2026 - March - Three-wheelers",
      year: "2026",
      month: "March",
      theme: "Three-wheelers"
    },
    {
      raw: "2026 - April - Town entrances",
      year: "2026",
      month: "April",
      theme: "Town entrances"
    }
  ]);
});

test("parseSubmissionPage parses gallery entries and ignores helper images", () => {
  const wikiText = readFileSync(path.join(fixturesDir, "submission-page.txt"), "utf8");

  const entries = parseSubmissionPage(wikiText);

  assert.equal(entries.length, 2);
  assert.deepEqual(entries[0], {
    fileName: "Three-wheeler Tempo T6 901-0005.jpg",
    title: "Three-wheeler Tempo T6 shown at exhibition"
  });
  assert.deepEqual(entries[1], {
    fileName: "Econelo Nelo 3.1 Kabinenroller 172825.jpg",
    title: "Econelo Nelo 3.1 Kabinenroller in Senden bei Ulm"
  });
});

test("extractPrefixIndexPrefix finds the submission subpage prefix", () => {
  const prefix = extractPrefixIndexPrefix("{{Special:PrefixIndex/Commons:Photo challenge/2026 - March - Three-wheelers/}}");
  assert.equal(prefix, "Commons:Photo challenge/2026 - March - Three-wheelers/");
});

test("parseSubmissionPage finds the real Home appliances Entries gallery and removes the submit helper", () => {
  const wikiText = readFileSync(path.join(fixturesDir, "submission-page-duo-coequal-home-appliances.txt"), "utf8");

  const entries = parseSubmissionPage(wikiText);

  assert.equal(entries.length, 40);
  assert.deepEqual(entries.slice(0, 2), [
    { fileName: "RK 1701 1353 Zweitwecker.jpg", title: "Very simple, but hundreds of thousands in use: An auxiliary ringer bell for a telephone" },
    { fileName: "RK 1701 1346 Zweitwecker.jpg", title: "Very simple, but hundreds of thousands in use: An auxiliary ringer bell for a telephone" }
  ]);
  assert.equal(entries.some((entry) => entry.fileName === "W2321-ToInsertYourPicToChallengeClickBelow.svg"), false);
  assert.equal(
    entries.find((entry) => entry.fileName === "Silicon Graphics 02 - front.jpg")?.title,
    "[[:en:SGI O2|Silicon Graphics 02]] front"
  );
});

test("parseSubmissionPage finds the real 100 years later 500px Entries gallery and keeps external sources", () => {
  const wikiText = readFileSync(path.join(fixturesDir, "submission-page-duo-reference-100-years-later.txt"), "utf8");

  const entries = parseSubmissionPage(wikiText);
  const external = entries.find((entry) => entry.fileName === "Not on Commons" && entry.sourceUrl);

  assert.equal(entries.length, 190);
  assert.equal(external?.sourceUrl, "http://memoire-net.org/article.php3?id_article=141");
});

test("parseSubmissionPage closes the gallery when the closing tag follows other text", () => {
  const wikiText = [
    "===={{Entries tag}}====",
    "<gallery mode=\"packed-hover\" widths=250px>",
    "File:First.jpg|First",
    "File:Last.jpg|Last </gallery><noinclude>",
    "[[Category:Photo challenge subpages]]",
    "</noinclude>"
  ].join("\n");

  assert.deepEqual(parseSubmissionPage(wikiText).map((entry) => entry.fileName), ["First.jpg", "Last.jpg"]);
});

test("parseSubmissionPage ignores a closing tag inside a comment", () => {
  const wikiText = [
    "===={{Entries tag}}====",
    "<gallery>",
    "<!-- add files above </gallery> -->",
    "File:First.jpg <!-- </gallery> -->",
    "File:Second.jpg",
    "</gallery>"
  ].join("\n");

  assert.deepEqual(parseSubmissionPage(wikiText).map((entry) => entry.fileName), ["First.jpg", "Second.jpg"]);
});

test("parseSubmissionPageWithIssues skips pasted HTML and reports it", () => {
  const wikiText = [
    "===={{Entries tag}}====",
    "<gallery>",
    "<a href=\"https://commons.wikimedia.org/wiki/File:Glocken_gestapelt.jpg\">Someone</a>, CC0, via Wikimedia Commons",
    "File:Kept.jpg",
    "<br>",
    "<a href=\"https://commons.wikimedia.org/wiki/File:Baugerr%C3%BCststangen.jpg\"><img></a> </gallery><noinclude>"
  ].join("\n");

  const parsed = parseSubmissionPageWithIssues(wikiText);

  assert.deepEqual(parsed.entries.map((entry) => entry.fileName), ["Kept.jpg"]);
  assert.equal(parsed.issues.length, 3);
  assert.match(parsed.issues[0], /\[\[:File:Glocken gestapelt\.jpg\]\]/);
  assert.match(parsed.issues[1], /<nowiki>&lt;br><\/nowiki>/);
  assert.match(parsed.issues[2], /\[\[:File:Baugerrüststangen\.jpg\]\]/);
});

test("parseSubmissionPage normalizes file names the way MediaWiki does", () => {
  const wikiText = [
    "===={{Entries tag}}====",
    "<gallery>",
    "File:weight_stack.jpg",
    "File:Baugerr%C3%BCststangen.jpg",
    "File:Long  distance   bus.jpg",
    "File: 100% wool.jpg",
    "</gallery>"
  ].join("\n");

  assert.deepEqual(parseSubmissionPage(wikiText).map((entry) => entry.fileName), [
    "Weight stack.jpg",
    "Baugerrüststangen.jpg",
    "Long distance bus.jpg",
    "100% wool.jpg"
  ]);
});
