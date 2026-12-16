import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ReleaseNotes } from "@nootion/shared";
import { isNewer, parseVersion } from "./updates.js";

/** At most this many releases in the "What's new" window, newest first. */
const MAX_RELEASES = 10;

/**
 * The releases of a Keep a Changelog file: each "## [x.y.z] - date" section, newest first, with its Markdown.
 * "Unreleased" and anything that isn't a version are left out.
 */
export function parseChangelog(text: string): ReleaseNotes[] {
  const releases: ReleaseNotes[] = [];
  let current: ReleaseNotes | null = null;
  let lines: string[] = [];
  const flush = () => {
    if (current) releases.push({ ...current, markdown: lines.join("\n").trim() });
    current = null;
    lines = [];
  };
  for (const line of text.replace(/\r/g, "").split("\n")) {
    const heading = /^## \[?([^\]\s]+)\]?(?:\s*-\s*(\d{4}-\d{2}-\d{2}))?/.exec(line);
    if (heading) {
      flush();
      if (parseVersion(heading[1])) current = { version: heading[1]!.replace(/^v/, ""), date: heading[2] ?? null, markdown: "" };
    } else if (current) lines.push(line);
  }
  flush();
  return releases;
}

const cache = new Map<string, ReleaseNotes[]>();

/** The first of these files that can be read, parsed; [] when none can. */
function readChangelog(key: string, files: string[]): ReleaseNotes[] {
  const known = cache.get(key);
  if (known) return known;
  for (const file of files) {
    try {
      const releases = parseChangelog(fs.readFileSync(file, "utf8"));
      cache.set(key, releases);
      return releases;
    } catch {
      // Not there: the next one.
    }
  }
  cache.set(key, []);
  return [];
}

/** Where CHANGELOG.md and the changelog/ folder are: next to the code in the image (/app), at the root of the repository in development. */
function roots(): string[] {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return [path.join(here, ".."), path.join(here, "..", "..", "..")];
}

/**
 * CHANGELOG.md, in English. With a locale, each release is taken from changelog/CHANGELOG.<locale>.md when that file
 * has it, so the "What's new" window speaks the reader's language; a release it doesn't have stays in English.
 */
export function changelog(locale?: string): ReleaseNotes[] {
  const english = readChangelog("en", roots().map((root) => path.join(root, "CHANGELOG.md")));
  if (!locale || locale === "en" || !/^[a-z]{2}$/.test(locale)) return english;
  const translated = readChangelog(
    locale,
    roots().map((root) => path.join(root, "changelog", `CHANGELOG.${locale}.md`)),
  );
  return translatedReleases(english, translated);
}

/** The English releases, each replaced by its translation when there is one (same version). */
export function translatedReleases(english: ReleaseNotes[], translated: ReleaseNotes[]): ReleaseNotes[] {
  if (!translated.length) return english;
  const byVersion = new Map(translated.map((r) => [r.version, r]));
  return english.map((r) => {
    const t = byVersion.get(r.version);
    return t?.markdown ? { ...r, markdown: t.markdown } : r;
  });
}

/**
 * The releases to show someone who last saw `seen` and now runs `current`: those newer than `seen`, up to `current`.
 * Never seen anything (an account from before this feature): only the current release.
 */
export function releasesSince(all: ReleaseNotes[], seen: string | null, current: string): ReleaseNotes[] {
  return all
    .filter((r) => !isNewer(r.version, current) && (seen ? isNewer(r.version, seen) : r.version === current))
    .slice(0, MAX_RELEASES);
}
