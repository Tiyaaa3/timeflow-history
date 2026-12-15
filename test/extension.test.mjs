import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(path, "utf8");
const manifest = JSON.parse(await read("dist/manifest.json"));
const scripts = ["background.js", "closed.js", "database.js", "history.js", "model.js", "panel.js", "view.js"];

test("the package contains only regular files needed by the extension", async () => {
  const files = await readdir("dist", { withFileTypes: true });
  assert.ok(files.every(file => file.isFile()), "Unexpected directory or symbolic link in dist/");
  assert.deepEqual(files.map(file => file.name).sort(), [
    ...scripts, ...Object.values(manifest.icons), "LICENSE", "manifest.json",
    "popup.html", "sidepanel.html", "panel.css",
  ].sort(), "Review unexpected files in dist/ before packaging");
});

test("compiled entry points and local resources are present", async () => {
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, JSON.parse(await read("package.json")).version);
  assert.equal(await read("dist/LICENSE"), await read("LICENSE"));
  assert.notEqual(manifest.action.default_popup, manifest.side_panel.default_path);
  const files = [manifest.background.service_worker];
  for (const page of [manifest.action.default_popup, manifest.side_panel.default_path]) {
    const html = await read("dist/" + page);
    assert.match(html, /<button id="history"/);
    assert.match(html, /<button id="closed"/);
    assert.match(html, /role="search"/);
    assert.match(html, /<button id="clear"[^>]+hidden/);
    assert.match(html, /id="waiting" role="status" hidden/);
    assert.doesNotMatch(html, /archive|归档|接续|id="settings"|撤销|删除/);
    for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      if (match[1].startsWith("#")) {
        assert.ok(html.includes('id="' + match[1].slice(1) + '"'), "missing " + match[1]);
        continue;
      }
      files.push(match[1]);
    }
  }
  for (const file of files) {
    assert.match(file, /^[\w.-]+$/);
    assert.ok((await stat("dist/" + file)).size > 0);
  }
});

test("toolbar and extension icons ship at the declared PNG sizes", async () => {
  assert.deepEqual(manifest.action.default_icon, manifest.icons);
  assert.deepEqual(Object.keys(manifest.icons).map(Number), [16, 20, 24, 32, 40, 48, 64, 128]);
  for (const [size, file] of Object.entries(manifest.icons)) {
    assert.equal(file, `icon${size}.png`);
    const png = await readFile("dist/" + file);
    assert.deepEqual(png, await readFile("assets/" + file));
    assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a");
    assert.equal(png.readUInt32BE(16), Number(size));
    assert.equal(png.readUInt32BE(20), Number(size));
  }
});

test("permissions are limited to history features without page injection or network access", async () => {
  assert.deepEqual(manifest.permissions.toSorted(), ["favicon", "history", "sessions", "sidePanel", "storage", "tabs"]);
  for (const script of scripts) {
    assert.doesNotMatch(await read("dist/" + script), /history\.(?:delete|addUrl)/, script);
  }
  assert.equal(manifest.incognito, "not_allowed");
  for (const key of ["host_permissions", "optional_host_permissions", "optional_permissions",
    "content_scripts", "externally_connectable", "web_accessible_resources"]) {
    assert.equal(manifest[key], undefined, key);
  }
  assert.deepEqual(manifest.content_security_policy, {
    extension_pages: "default-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'",
  });
  assert.deepEqual(JSON.parse(await read("package.json")).dependencies ?? {}, {});
});
