import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

test("manifest valide", () => {
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.ok(Array.isArray(manifest.files) && manifest.files.length > 0);
  assert.equal(manifest.files.every((f) => typeof f === "string" && f.length > 0), true);
});

test("fichiers listés dans le manifest présents", () => {
  for (const f of manifest.files) {
    assert.equal(existsSync(new URL("../" + f, import.meta.url).pathname), true, f + " manquant");
  }
});

test("launcher : fichiers clés présents", () => {
  for (const f of ["index.html", "manifest.json", "game/main.js", "README.md"]) {
    assert.equal(existsSync(new URL("../" + f, import.meta.url).pathname), true, f + " manquant");
  }
});

test("index.html référence le manifest et le bouton JOUER", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /manifest\.json/);
  assert.match(html, /id="play"/);
  assert.match(html, /localStorage/);
});
