/* The published app shell: manifest fields, and a cache name stamped by build.py. */
"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.resolve(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel));
}

test("manifest has the install fields and relative urls", () => {
  const manifest = JSON.parse(read("v4/manifest.webmanifest").toString("utf8"));
  assert.equal(manifest.name, "Knuffle");
  assert.equal(manifest.short_name, "Knuffle");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.background_color, "#FBF7F4");
  assert.equal(manifest.theme_color, "#FBF7F4");
  const sizes = manifest.icons.map((icon) => icon.sizes + " " + icon.purpose);
  assert.ok(sizes.indexOf("192x192 any") !== -1);
  assert.ok(sizes.indexOf("512x512 any") !== -1);
  assert.ok(sizes.indexOf("512x512 maskable") !== -1);
  manifest.icons.forEach((icon) => {
    assert.ok(!icon.src.startsWith("http"), icon.src);
    assert.ok(fs.existsSync(path.join(ROOT, "v4", icon.src)), icon.src);
  });
});

test("the page only registers a worker over http(s)", () => {
  const html = read("v4/index.html").toString("utf8");
  assert.match(html, /location\.protocol === "http:"/);
  assert.match(html, /location\.protocol === "https:"/);
  assert.match(html, /serviceWorker\.register\("sw\.js"\)/);
  assert.match(html, /apple-mobile-web-app-capable/);
  assert.match(html, /apple-mobile-web-app-title/);
});

test("build.py stamps the cache from the published shell", () => {
  execFileSync("python3", ["build.py"], { cwd: ROOT });
  const html = read("docs/index.html");
  const manifest = read("docs/manifest.webmanifest");
  const template = read("v4/sw.js");
  const digest = crypto.createHash("sha256");
  digest.update(html);
  digest.update(manifest);
  digest.update(template);
  fs.readdirSync(path.join(ROOT, "v4/icons")).sort().forEach((name) => {
    const file = path.join(ROOT, "v4/icons", name);
    if (!fs.statSync(file).isFile()) return;
    digest.update(Buffer.from(name));
    digest.update(read(path.join("v4/icons", name)));
  });
  const version = digest.digest("hex").slice(0, 12);
  const sw = read("docs/sw.js").toString("utf8");
  assert.match(sw, new RegExp('var CACHE = "knuffle-' + version + '"'));
  assert.doesNotMatch(sw, /knuffle-dev/);
  assert.match(sw, /manifest\.webmanifest/);
  assert.doesNotMatch(sw, /js\/rules\.js/);
  assert.equal(read("docs/manifest.webmanifest").toString("utf8"), read("v4/manifest.webmanifest").toString("utf8"));
  assert.ok(fs.existsSync(path.join(ROOT, "docs/icons/icon-192.png")));
  assert.ok(fs.existsSync(path.join(ROOT, "docs/icons/icon-512.png")));
  assert.ok(fs.existsSync(path.join(ROOT, "docs/icons/icon-maskable-512.png")));
});
