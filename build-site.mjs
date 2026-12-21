// Copies the files the browser needs into _site/, which Vercel serves (see
// vercel.json). Add any new browser module, data file or asset folder here.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const FILES = [
  "index.html",
  "styles.css",
  "app.js",
  "ratings.js",
  "supabase.js",
  "supabase-config.js",
  "games-sheet.json",
  "site-data.json",
  "Blood on the Clocktower - Games Sheet.csv",
];
const DIRS = ["photos"];

const root = fileURLToPath(new URL(".", import.meta.url));
const out = join(root, "_site");
const missing = [...FILES, ...DIRS].filter(file => !existsSync(join(root, file)));
if (missing.length) {
  console.error(`Missing site files: ${missing.join(", ")}`);
  process.exit(1);
}
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
FILES.forEach(file => copyFileSync(join(root, file), join(out, file)));
DIRS.forEach(dir => cpSync(join(root, dir), join(out, dir), { recursive: true }));

// Replace every "name?v=..." with a hash of that file's final content, so
// vercel.json can let browsers cache scripts and styles for a year. Files are
// stamped dependencies-first, so each hash covers the stamps inside it.
const hashOf = file => createHash("sha256").update(readFileSync(join(out, file))).digest("hex").slice(0, 12);
const stamp = (file, names) => {
  let text = readFileSync(join(out, file), "utf8");
  names.forEach(name => {
    const pattern = new RegExp(`(?<![\\w-])${name.replace(/\./g, "\\.")}\\?v=[\\w-]+`, "g");
    if (!pattern.test(text)) throw new Error(`${file} has no versioned reference to ${name}`);
    text = text.replace(pattern, `${name}?v=${hashOf(name)}`);
  });
  writeFileSync(join(out, file), text);
};
stamp("supabase.js", ["supabase-config.js"]);
stamp("app.js", ["ratings.js", "supabase.js"]);
stamp("index.html", ["styles.css", "app.js", "ratings.js", "supabase.js", "supabase-config.js"]);
console.log(`Copied ${FILES.length} files and ${DIRS.join(", ")}/ to _site/.`);
