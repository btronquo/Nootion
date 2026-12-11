import fs from "node:fs";
import path from "node:path";
import yauzl from "yauzl";
import { t } from "@nootion/shared";
import { HttpError } from "./http.js";
import { safeEntryPath } from "./import-files.js";

/** What an archive may hold once unpacked: plugins are code and a few assets, not media libraries. */
export const PLUGIN_ARCHIVE_LIMITS = { maxEntries: 2000, maxTotalBytes: 100 * 1024 * 1024 };

/** Files that zip tools of some systems add, left out. */
const SKIPPED = /(^|\/)(__MACOSX|\.DS_Store$|Thumbs\.db$|desktop\.ini$)/i;

const S_IFMT = 0o170000;
const S_IFREG = 0o100000;
const S_IFDIR = 0o040000;

const fail = (code: string, message: string) => new HttpError(400, code, message);

/**
 * Unpacks a plugin archive into `dest` (a new, empty folder), then returns the folder holding manifest.json: the
 * archive's root, or its only top-level folder (as when a folder was zipped). Refuses, rather than skips, what a
 * plugin can't need and what an attack would: paths leaving the folder, links, special files, and archives that grow
 * past the limits once unpacked (bytes really written are counted, not the sizes the archive claims).
 */
export async function unpackPluginArchive(file: string, dest: string, limits = PLUGIN_ARCHIVE_LIMITS): Promise<string> {
  const zip = await new Promise<yauzl.ZipFile>((resolve, reject) =>
    yauzl.open(file, { lazyEntries: true, decodeStrings: false, autoClose: false, strictFileNames: false, validateEntrySizes: true }, (err, z) =>
      err || !z ? reject(fail("not_zip", t("plugins.installError.notZip"))) : resolve(z),
    ),
  );
  let entries = 0;
  let total = 0;
  try {
    await new Promise<void>((resolve, reject) => {
      zip.on("error", () => reject(fail("not_zip", t("plugins.installError.notZip"))));
      zip.on("end", resolve);
      zip.on("entry", (entry: yauzl.Entry) => {
        // Names stay bytes so that unsafe ones reach the checks below (yauzl would only fail with a vague error).
        const raw = (entry.fileName as unknown as Buffer).toString("utf8");
        const isDir = raw.endsWith("/") || raw.endsWith("\\");
        const name = safeEntryPath(raw);
        if (!name) {
          // "./" and the like are harmless; anything else going up or to a disk's root is not.
          if (/^[./\\]*$/.test(raw)) return zip.readEntry();
          return reject(fail("unsafe_archive", t("plugins.installError.unsafe", { path: raw.slice(0, 200) })));
        }
        // Unix permissions, when the archive was made on a system that keeps them: only plain files and folders.
        const mode = (entry.externalFileAttributes >>> 16) & S_IFMT;
        if (mode && mode !== S_IFREG && mode !== S_IFDIR) {
          return reject(fail("unsafe_archive", t("plugins.installError.unsafe", { path: name.slice(0, 200) })));
        }
        if (SKIPPED.test(name)) return zip.readEntry();
        if (++entries > limits.maxEntries) {
          return reject(fail("too_many_files", t("plugins.installError.tooManyFiles", { max: limits.maxEntries })));
        }
        const target = path.join(dest, ...name.split("/"));
        if (isDir || mode === S_IFDIR) {
          fs.mkdirSync(target, { recursive: true });
          return zip.readEntry();
        }
        const tooLarge = () => fail("too_large", t("plugins.installError.tooLarge", { max: Math.round(limits.maxTotalBytes / 1024 / 1024) }));
        if (total + entry.uncompressedSize > limits.maxTotalBytes) return reject(tooLarge());
        zip.openReadStream(entry, (err, stream) => {
          if (err || !stream) return reject(fail("not_zip", t("plugins.installError.notZip")));
          fs.mkdirSync(path.dirname(target), { recursive: true });
          // "wx": two entries with the same name are refused instead of one silently replacing the other.
          const sink = fs.createWriteStream(target, { flags: "wx" });
          let failed: Error | null = null;
          stream.on("data", (chunk: Buffer) => {
            total += chunk.length;
            if (total > limits.maxTotalBytes && !failed) {
              failed = tooLarge();
              stream.destroy();
            }
          });
          stream.on("error", (e) => {
            failed ??= e;
            sink.destroy();
          });
          sink.on("error", (e) => {
            failed ??= e;
            stream.destroy();
          });
          sink.on("close", () => {
            if (failed instanceof HttpError) return reject(failed);
            if (failed) return reject(fail("not_zip", t("plugins.installError.notZip")));
            zip.readEntry();
          });
          stream.pipe(sink);
        });
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
  if (fs.existsSync(path.join(dest, "manifest.json"))) return dest;
  const top = fs.readdirSync(dest, { withFileTypes: true });
  if (top.length === 1 && top[0]!.isDirectory() && fs.existsSync(path.join(dest, top[0]!.name, "manifest.json"))) {
    return path.join(dest, top[0]!.name);
  }
  throw fail("no_manifest", t("plugins.installError.noManifest"));
}
