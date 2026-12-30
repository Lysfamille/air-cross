// Lancer avec :  node --test tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../logique.js");
const depart = require("../donnees.js");
const JOUR = "2026-12-30";
const neuf = () => L.normaliser(depart(JOUR));
const calc = (d, id, jour = JOUR) => L.calculer(d.echeances.find(e => e.id === id), d, jour);

test("les échéances préremplies tombent aux dates et km demandés", () => {
  const d = neuf();
  const attendu = { vidange: ["2027-04-13", 39643], garantie: ["2027-04-17", null], ct: ["2028-04-14", null],
    stellantis: ["2029-12-30", 180000], distribution: ["2032-04-13", 124643] };
  for (const [id, [date, km]] of Object.entries(attendu)) {
    const c = calc(d, id);
    assert.deepEqual([c.date, c.km], [date, km], id);
  }
  for (const id of ["filtres", "pneus", "freins", "batterie", "liquide"]) assert.equal(calc(d, id).statut, "inconnu", id);
  assert.equal(calc(d, "filtres").derniere.date, "2026-04-13");
  assert.deepEqual(calc(d, "filtres").manque, ["intervalle"]);
  assert.equal(calc(d, "freins").derniere, null);
});

test("ajouter, modifier puis supprimer une vidange recalcule l'échéance", () => {
  const d = neuf();
  assert.match(calc(d, "vidange").derniere.note, /à confirmer/);
  const v = { id: "x", date: "2027-03-20", km: 30100, titre: "Vidange", prix: 120, echeances: ["vidange"] };
  d.carnet.push(v);
  let c = calc(d, "vidange");
  assert.deepEqual([c.date, c.km, c.derniere.note], ["2028-03-20", 45100, ""]);
  assert.equal(calc(d, "distribution").date, "2032-04-13");
  v.date = "2027-03-25"; v.km = 30200;
  c = calc(d, "vidange");
  assert.deepEqual([c.date, c.km], ["2028-03-25", 45200]);
  d.carnet.pop();
  assert.equal(calc(d, "vidange").date, "2027-04-13");
});

test("une vidange confirmée à la date probable lève le doute ; une plus ancienne ne change rien", () => {
  const d = neuf();
  d.carnet.push({ id: "a", date: "2025-01-10", km: 22000, titre: "Vidange", echeances: ["vidange"] });
  assert.equal(calc(d, "vidange").date, "2027-04-13");
  d.carnet.push({ id: "b", date: "2026-04-13", km: 24643, titre: "Vidange", echeances: ["vidange"] });
  assert.equal(calc(d, "vidange").derniere.source, "carnet");
});

test("vert / orange / rouge : 60 jours, 1 000 km, la première limite atteinte compte", () => {
  const d = neuf();
  assert.equal(calc(d, "vidange", "2027-02-11").statut, "vert");   // 61 jours
  assert.equal(calc(d, "vidange", "2027-02-12").statut, "orange"); // 60 jours
  assert.equal(calc(d, "vidange", "2027-04-13").statut, "orange"); // jour même
  assert.equal(calc(d, "vidange", "2027-04-14").statut, "rouge");
  d.km.valeur = 38642; assert.equal(calc(d, "vidange").statut, "vert");
  d.km.valeur = 38643; assert.equal(calc(d, "vidange").statut, "orange");
  d.km.valeur = 39643; assert.equal(calc(d, "vidange").statut, "rouge");
});

test("intervention sans km : la date est calculée, le km est signalé manquant", () => {
  const d = neuf();
  d.carnet.push({ id: "x", date: "2027-03-20", km: null, titre: "Vidange", echeances: ["vidange"] });
  const c = calc(d, "vidange");
  assert.deepEqual([c.date, c.km], ["2028-03-20", null]);
  assert.deepEqual(c.manque, ["kilométrage de la dernière intervention"]);
});

test("mois et fins de mois", () => {
  assert.equal(L.ajouterMois("2027-01-31", 1), "2027-02-28");
  assert.equal(L.ajouterMois("2028-02-29", 12), "2029-02-28");
  assert.equal(L.ajouterMois("2026-12-15", 1), "2027-01-15");
  assert.equal(L.dateValide("2026-02-30"), false);
});

test("lecture des saisies à la française", () => {
  assert.equal(L.lireEntier("24 680 km"), 24680);
  assert.equal(L.lireEntier("24.680"), 24680);
  assert.equal(L.lireEntier("24680,5"), undefined);
  assert.equal(L.lireEntier(""), null);
  assert.equal(L.lirePrix("1 234,50 €"), 1234.5);
  assert.equal(L.lirePrix("1.234,50"), 1234.5);
  assert.equal(L.lirePrix("89.9"), 89.9);
  assert.equal(L.lirePrix("abc"), undefined);
});

test("les échéances proposées d'après le texte restent prudentes", () => {
  const e = neuf().echeances;
  assert.deepEqual(L.proposer("Vidange et contrôle de la courroie de distribution", e), ["vidange"]);
  assert.deepEqual(L.proposer("Contrôle technique", e), ["ct"]);
  assert.deepEqual(L.proposer("Contrôle technique défavorable", e), []);
  assert.deepEqual(L.proposer("Filtre à huile", e), []);
  assert.deepEqual(L.proposer("Changement du liquide de frein", e), ["liquide"]);
  assert.deepEqual(L.proposer("Remplacement courroie de distribution, pneus", e), ["distribution", "pneus"]);
});

test("coût de l'année et prix manquants", () => {
  const d = neuf();
  assert.deepEqual(L.coutAnnee(d.carnet, 2026), { total: 0, nombre: 2, sansPrix: 2 });
  d.carnet[2].prix = 650.1; d.carnet[3].prix = 80.2;
  assert.deepEqual(L.coutAnnee(d.carnet, 2026), { total: 730.3, nombre: 2, sansPrix: 0 });
});

test("export puis import : données identiques", () => {
  const d = neuf();
  d.carnet.push({ id: "é", date: "2026-12-01", km: 28000, titre: "Vidange « spéciale » <b>", garage: "L'Étoile", prix: 99.9, notes: "ligne 1\nligne 2", echeances: ["vidange"] });
  assert.deepEqual(L.importer(L.exporter(d)), d);
});

test("un mauvais fichier est refusé", () => {
  for (const f of ["", "bonjour", "[]", "null", "{}", '{"application":"carnet-de-ma-c3"}']) assert.throws(() => L.importer(f), Error, f);
  const trop = { ...neuf(), schema: 99 };
  assert.throws(() => L.importer(L.exporter(trop)), /plus récente/);
  const abime = neuf(); abime.carnet[0].date = "hier";
  assert.throws(() => L.importer(L.exporter(abime)), /abîmé/);
});

test("rappel de sauvegarde tous les 30 jours", () => {
  const d = neuf();
  assert.equal(L.rappelSauvegarde(d, "2027-01-28"), false);
  assert.equal(L.rappelSauvegarde(d, "2027-01-29"), true);
  d.derniereSauvegarde = "2027-01-29";
  assert.equal(L.rappelSauvegarde(d, "2027-02-10"), false);
  assert.equal(L.rappelSauvegarde(d, "2027-02-28"), true);
});

test("fichier agenda conforme", () => {
  const ics = L.fichierAgenda(calc(neuf(), "vidange"), new Date("2026-12-30T08:00:00Z"));
  assert.match(ics, /DTSTART;VALUE=DATE:20270413\r\nDTEND;VALUE=DATE:20270414\r\n/);
  assert.match(ics, /DTSTAMP:20261230T080000Z/);
  assert.match(ics.replace(/\r\n /g, ""), /39 643 km\\, selon/);
  for (const l of ics.split("\r\n")) assert.ok(Buffer.byteLength(l) <= 75, l);
});

test("aucune plaque ni numéro de série dans le code", () => {
  const fs = require("node:fs"), path = require("node:path");
  for (const f of ["donnees.js", "logique.js", "app.js", "index.html"]) {
    const p = path.join(__dirname, "..", f);
    if (!fs.existsSync(p)) continue;
    const t = fs.readFileSync(p, "utf8");
    assert.doesNotMatch(t, /\b[A-Z]{2}[- ]\d{3}[- ][A-Z]{2}\b/, f);
    assert.doesNotMatch(t, /\bVF[A-HJ-NPR-Z0-9]{15}\b/, f);
  }
});
