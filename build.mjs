// Package the app as one file. No CDN, local web server or runtime install.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const read = (name, folder = root) => readFileSync(join(folder, name), "utf8");
const base64 = (name, folder = root) => readFileSync(join(folder, name)).toString("base64");
const pkg = JSON.parse(read("package.json"));
function dependency(name) {
  const location = dirname(require.resolve(name + "/package.json"));
  if (JSON.parse(read("package.json", location)).version !== pkg.dependencies[name]) {
    throw new Error("Install the pinned version of " + name + " before building.");
  }
  return location;
}
const lib = dependency("pdfjs-dist");
const documentLib = dependency("pdf-lib");
const notices = [read("LICENSE"), "Mozilla PDF.js\n" + read("LICENSE", lib), read("THIRD_PARTY.txt")];
const contents = {
  VERSION: pkg.version,
  CSS: read("src/style.css"),
  SANS: base64("src/dm-sans.woff2"),
  SERIF: base64("src/newsreader.woff2"),
  CHECK: read("src/check.mjs"),
  FONTS: read("src/fonts.mjs"),
  IMAGES: read("src/images.mjs"),
  REPORT: read("src/pdf-report.mjs"),
  VIEWER: read("src/viewer.mjs"),
  APP: read("src/app.mjs"),
  PDFLIB: base64("dist/pdf-lib.esm.min.js", documentLib),
  // The compatibility build also works without the newest typed array and Map APIs.
  PDFJS: base64("legacy/build/pdf.min.mjs", lib),
  WORKER: base64("legacy/build/pdf.worker.min.mjs", lib),
  SAMPLE: base64("example/pinup.pdf"),
  REVISION: base64("example/revised.pdf"),
  SECTION: read("src/section.svg"),
  LICENSE: notices.join("\n\n").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
};
const html = read("src/index.html").replace(/@@([A-Z]+)@@/g, (_, key) => {
  if (!(key in contents)) throw Error("Unknown template token " + key);
  return contents[key];
});
writeFileSync(join(root, "Pinup-Preflight.html"), html);
console.log("Built Pinup-Preflight.html");
