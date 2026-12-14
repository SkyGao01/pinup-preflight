// Package the app as one file. No CDN, local web server or runtime install.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = dirname(fileURLToPath(import.meta.url));
const pkg = createRequire(import.meta.url).resolve("pdfjs-dist/package.json");
const read = (name, folder = root) => readFileSync(join(folder, name), "utf8");
const base64 = (name, folder = root) => readFileSync(join(folder, name)).toString("base64");
if (JSON.parse(readFileSync(pkg, "utf8")).version !== JSON.parse(read("package.json")).dependencies["pdfjs-dist"]) {
  throw new Error("Install the pinned version of pdfjs-dist before building.");
}
const lib = dirname(pkg);
const contents = {
  CSS: read("src/style.css"),
  CHECK: read("src/check.mjs"),
  APP: read("src/app.mjs"),
  PDFJS: base64("build/pdf.min.mjs", lib),
  WORKER: base64("build/pdf.worker.min.mjs", lib),
  SAMPLE: base64("example/pinup.pdf"),
  LICENSE: read("LICENSE") + "\n\nPDF.js (Mozilla Foundation)\n" + read("LICENSE", lib)
};
const html = read("src/index.html").replace(/@@([A-Z]+)@@/g, (_, key) => {
  if (!(key in contents)) throw Error("Unknown template token " + key);
  return contents[key];
});
writeFileSync(join(root, "Pinup-Preflight.html"), html);
console.log("Built Pinup-Preflight.html");
