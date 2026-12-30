const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../logique.js");
const P = require("../papiers.js");
const depart = require("../donnees.js");
const jpeg = n => Buffer.from([0xff, 0xd8, 0xff, n]).toString("base64");
const doc = (id, ...pages) => ({ id, titre: id, type: "Facture", date: null, note: "", intervention: null, cree: 1, pages: pages.map(p => ({ id: p, rot: 0 })) });

test("fusion : aucune photo du téléphone n'est jamais perdue", () => {
  const ids = plan => plan.map(d => d.id);
  assert.deepEqual(ids(P.planFusion([], [doc("a", "1")])), ["a"]);
  assert.deepEqual(ids(P.planFusion([doc("a")], [doc("a", "1")])), ["a"], "emplacement vide rempli");
  assert.deepEqual(P.planFusion([doc("a", "1")], [doc("a")]), [], "une sauvegarde vide n'efface rien");
  assert.deepEqual(P.planFusion([doc("a", "1", "2")], [doc("a", "1")]), [], "le téléphone a plus de pages");
  assert.deepEqual(ids(P.planFusion([doc("a", "1")], [doc("a", "1", "2")])), ["a"]);
  const conflit = P.planFusion([doc("a", "1")], [doc("a", "2")]);
  assert.equal(conflit.length, 1);
  assert.notEqual(conflit[0].id, "a");
  assert.match(conflit[0].titre, /sauvegarde/);
  assert.deepEqual(P.planFusion([doc("a", "1"), conflit[0]], [doc("a", "2")]), [], "deux imports ne font pas de doublon");
});

test("photos d'une sauvegarde : vérifiées avant d'écrire", () => {
  assert.equal(P.verifier(undefined), null);
  const bon = { version: 1, documents: [{ id: "a", titre: "T", type: "Facture", pages: [{ id: "1", rot: 90, image: jpeg(1), mini: jpeg(2) }] }] };
  assert.equal(P.verifier(bon)[0].pages[0].rot, 90);
  const avec = image => ({ version: 1, documents: [{ id: "a", pages: [{ id: "1", image, mini: jpeg(1) }] }] });
  for (const f of [{}, { version: 1, documents: [null] }, avec("%%%"), avec("aGVsbG8="), avec(undefined)]) assert.throws(() => P.verifier(f), /abîmé/);
  assert.throws(() => P.verifier({ version: 2, documents: [] }), /plus récente/);
});

test("les photos ne vont jamais dans les données du carnet", () => {
  const texte = JSON.stringify({ application: "carnet-de-ma-c3", ...depart("2026-12-30"), papiers: { version: 1, documents: [] } });
  const s = L.lireSauvegarde(texte);
  assert.equal("papiers" in s.donnees, false);
  assert.equal(s.papiers.version, 1);
});
