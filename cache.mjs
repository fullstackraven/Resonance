import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { relative, join, sep } from "node:path";
import { createHash } from "node:crypto";
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== "sw.js")
  .map((f) => relative("dist", join(f.parentPath, f.name)).split(sep).join("/"))
  .sort();
const worker = readFileSync("worker.js", "utf8");
const hash = createHash("sha256").update(worker);
for (const name of files)
  hash.update(name).update(readFileSync("dist/" + name));
writeFileSync(
  "dist/sw.js",
  `const version='${hash.digest("hex").slice(0, 16)}',files=${JSON.stringify(files)};\n` +
    worker,
);
