// Lancer avec :  node --test tests/*.test.js
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../logique.js");
const depart = require("../donnees.js");
const JOUR = "2026-12-30";
const neuf = () => ({ ...L.normaliser(depart(JOUR)), usage: "severise" }); // les tests partent du mode sévérisé
const calc = (d, id, jour = JOUR) => L.calculer(d.echeances.find(e => e.id === id), d, jour);

test("les échéances préremplies tombent aux dates et km demandés", () => {
  const d = neuf();
  const attendu = { vidange: ["2027-04-13", 39643], garantie: ["2027-04-17", null], ct: ["2028-04-14", null],
    habitacle: ["2027-04-13", 39643], air: ["2030-04-13", 54643], refroidissement: ["2029-12-30", 165000],
    kitdistribution: ["2031-12-30", 210000], kitaccessoires: ["2031-12-30", 210000],
    stellantis: ["2029-12-30", 180000], distribution: ["2032-04-13", 124643] };
  for (const [id, [date, km]] of Object.entries(attendu)) {
    const c = calc(d, id);
    assert.deepEqual([c.date, c.km], [date, km], id);
  }
  for (const id of ["pneus", "freins", "batterie"]) assert.equal(calc(d, id).statut, "inconnu", id);
  assert.deepEqual(calc(d, "vidange").derniere, { date: "2026-04-13", km: 24643, source: "carnet", note: "" });
  assert.match(d.echeances.find(e => e.id === "distribution").note, /kit complet : à confirmer avec Citroën.*30\/12\/2031/);
  assert.equal(calc(d, "freins").derniere, null);
});

test("ajouter, modifier puis supprimer une vidange recalcule l'échéance", () => {
  const d = neuf();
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
  assert.deepEqual(L.proposer("Remplacement courroie de distribution, pneus", e), ["pneus", "distribution"].sort());
  assert.deepEqual(L.proposer("Courroie d’accessoires", e), ["accessoires"]);
  assert.deepEqual(L.proposer("Kit de courroie de distribution", e).sort(), ["distribution", "kitdistribution"]);
  assert.deepEqual(L.proposer("Kit courroie d’accessoires", e).sort(), ["accessoires", "kitaccessoires"]);
  assert.deepEqual(L.proposer("Vidange du liquide de refroidissement", e), ["refroidissement"]);
  assert.deepEqual(L.proposer("Contrôle du pH du liquide de refroidissement", e), ["ph"]);
  assert.deepEqual(L.proposer("Filtre à air", e), ["air"]);
  assert.deepEqual(L.proposer("Filtre à pollen, bougies", e).sort(), ["bougies", "habitacle"]);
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

test("réglage normal : intervalles du plan officiel, courroie de distribution inchangée", () => {
  const d = neuf();
  assert.equal(d.usage, "severise");
  d.usage = "normal";
  const attendu = { vidange: ["2027-04-13", 44643], habitacle: ["2028-04-13", 44643], air: ["2030-04-13", 64643],
    refroidissement: ["2029-12-30", 180000], distribution: ["2032-04-13", 124643],
    kitdistribution: ["2031-12-30", 200000], kitaccessoires: ["2031-12-30", 200000] };
  for (const [id, r] of Object.entries(attendu)) { const c = calc(d, id); assert.deepEqual([c.date, c.km], r, id); }
});

test("« à vérifier » : aucune date de réalisation inventée, puis calcul normal une fois l'intervention ajoutée", () => {
  const d = neuf();
  d.carnet[2].echeances = ["vidange", "distribution"]; // comme si rien n'était connu
  d.echeances.find(e => e.id === "liquide").base = null;
  const prevu = { accessoires: "2025-12-30", bougies: "2023-12-30", liquide: null, ph: "2023-12-30" };
  for (const [id, p] of Object.entries(prevu)) {
    const c = calc(d, id);
    assert.deepEqual([c.statut, c.derniere, c.date, c.km, c.prevu], ["averifier", null, null, null, p], id);
  }
  d.carnet.push({ id: "x", date: "2027-04-05", km: 30000, titre: "Entretien", echeances: ["accessoires", "bougies", "liquide", "ph"] });
  const suite = { bougies: ["2031-04-05", 60000], liquide: ["2029-04-05", null], ph: ["2028-04-05", 45000], accessoires: ["2033-04-05", 130000] };
  for (const [id, r] of Object.entries(suite)) { const c = calc(d, id); assert.deepEqual([c.date, c.km, c.statut], [...r, "vert"], id); }
  d.usage = "normal";
  assert.deepEqual([calc(d, "accessoires").km, calc(d, "ph").km], [130000, 50000]);
});

test("conversion d'un téléphone déjà rempli : toutes les saisies sont gardées", () => {
  const v1 = depart(JOUR);
  v1.km = { valeur: 29111, date: "2026-12-30" };
  v1.voiture.couleur = "Rouge vif";
  v1.carnet[2].prix = 812.5; v1.carnet[2].garage = "Garage X";
  v1.carnet.push({ id: "u1", date: "2026-11-02", km: 28000, titre: "Vidange, filtre à air", garage: "", prix: 99, notes: "ok", echeances: ["vidange", "filtres"] });
  const ech = id => v1.echeances.find(e => e.id === id);
  ech("filtres").note = "note filtres"; ech("distribution").note = "ma note"; ech("vidange").nom = "Ma vidange";
  ech("liquide").base = { date: "2026-05-01", km: 25000, note: "" };
  v1.echeances.push({ id: "perso", nom: "Essuie-glaces", mode: "repete", mois: 6, tousKm: null, base: null, note: "" });
  v1.pense.push({ id: "u2", type: "Bruit", texte: "Grincement", date: JOUR, groupe: "", regle: true });
  const d = L.normaliser(JSON.parse(JSON.stringify(v1)));
  assert.equal(d.schema, L.SCHEMA);
  assert.equal(d.usage, "normal");
  assert.deepEqual(d.km, v1.km);
  assert.equal(d.voiture.couleur, "Rouge vif");
  assert.equal(d.voiture.huile, "5W30, norme FPW9.55535/03");
  const autres = c => c.filter((e, i) => i !== 2).map(({ echeances, ...e }) => e);
  assert.deepEqual(autres(d.carnet), autres(v1.carnet));
  assert.deepEqual([d.carnet[2].prix, d.carnet[2].km], [812.5, 24643]);
  assert.deepEqual(d.carnet[4].echeances, ["vidange", "air"]);
  const e2 = id => d.echeances.find(e => e.id === id);
  assert.equal(e2("filtres"), undefined);
  assert.equal(e2("vidange").nom, "Ma vidange");
  assert.equal(e2("vidange").base, null);
  assert.equal(e2("air").note, "note filtres");
  assert.match(e2("distribution").note, /^ma note\nCourroie seule/);
  assert.equal(e2("perso").mois, 6);
  assert.equal(calc(d, "liquide").date, "2028-05-01", "date saisie plus récente gardée");
  assert.equal(calc(d, "habitacle").date, "2028-04-13");
  assert.deepEqual([calc(d, "air").date, calc(d, "air").km], ["2030-11-02", 68000]);
  assert.equal(d.pense.length, 4);
  assert.equal(d.pense[2].texte, "Vérifier que l’huile utilisée est bien une 5W30 FPW9.55535/03");
  assert.deepEqual(L.normaliser(d), d, "relire ne reconvertit pas");
});

test("note sur l'huile déjà réglée : gardée, la nouvelle est ajoutée", () => {
  const v1 = depart(JOUR); v1.pense[3].regle = true;
  const d = L.normaliser(v1);
  assert.equal(d.pense.length, 4);
  assert.match(d.pense[2].texte, /^Demander/);
  assert.equal(d.pense[3].regle, false);
});

test("relevé du kilométrage demandé une fois par mois", () => {
  const d = neuf();
  d.km = { valeur: 28400, date: "2027-01-31" };
  assert.equal(L.rappelKm(d, "2027-02-27"), false);
  assert.equal(L.rappelKm(d, "2027-02-28"), true);
  d.kmReporteAu = "2027-03-03";
  assert.equal(L.rappelKm(d, "2027-03-02"), false);
  assert.equal(L.rappelKm(d, "2027-03-03"), true);
});

test("kit remplacé : ensuite, seulement au kilométrage, comme sur le plan Citroën", () => {
  const d = neuf();
  d.carnet.push({ id: "x", date: "2031-11-01", km: 90000, titre: "Kit", echeances: ["kitdistribution"] });
  const c = calc(d, "kitdistribution", "2031-11-02");
  assert.deepEqual([c.date, c.km, c.premier], [null, 300000, null]);
});

test("passage de la version 1.6 (format 2) à la suivante : saisies et intervalles personnels gardés", () => {
  const v3 = neuf();
  const v2 = { ...v3, schema: 2, echeances: v3.echeances.filter(e => !e.id.startsWith("kit")).map(({ premier, ...e }) =>
    e.id === "accessoires" || e.id === "ph" ? { ...e, intervalles: undefined, prevuMois: e.id === "ph" ? 48 : 72, mois: e.id === "ph" ? 12 : null } : e) };
  const ech = id => v2.echeances.find(e => e.id === id);
  ech("air").intervalles.normal.mois = 36;
  ech("ph").base = { date: "2026-06-01", km: 25000, note: "" };
  ech("accessoires").note = "ma note";
  v2.carnet.push({ id: "u", date: "2026-12-01", km: 28000, titre: "Vidange", garage: "", prix: 90, notes: "", echeances: ["vidange"] });
  const d = L.normaliser(JSON.parse(JSON.stringify(v2)));
  assert.equal(d.carnet.length, v2.carnet.length);
  assert.deepEqual(d.carnet[4], v2.carnet[4]);
  assert.deepEqual(d.pense, v2.pense);
  assert.deepEqual(d.voiture, v2.voiture);
  assert.equal(calc(d, "air").date, "2029-04-13");
  assert.deepEqual([calc(d, "ph").date, calc(d, "ph").km], ["2027-06-01", 45000]);
  assert.equal(d.echeances.find(e => e.id === "accessoires").note, "ma note");
  assert.equal(d.echeances.length, v2.echeances.length + 2);
  assert.deepEqual(L.normaliser(d), d);
});

test("vidange du 13/04/2026 confirmée, entretien normal : 13/04/2027 ou 44 643 km", () => {
  const verifier = (d, n) => {
    const c = calc(d, "vidange");
    assert.equal(d.usage, "normal");
    assert.deepEqual([c.date, c.km, c.derniere.date, c.derniere.km, c.derniere.note], ["2027-04-13", 44643, "2026-04-13", 24643, ""]);
    assert.equal(d.carnet.length, n);
    assert.doesNotMatch(JSON.stringify(d.echeances.find(e => e.id === "vidange")), /à confirmer/);
    assert.deepEqual([calc(d, "distribution").date, calc(d, "distribution").km], ["2032-04-13", 124643]);
  };
  verifier(L.normaliser(depart(JOUR)), 4);
  // déjà corrigé à la main dans l'appli : rien n'est ajouté deux fois
  const v3 = depart(JOUR);
  v3.carnet[2].titre = "vidange, courroie"; v3.carnet[2].echeances.push("vidange"); v3.carnet[2].prix = 700;
  const d = L.normaliser(v3);
  verifier(d, 4);
  assert.match(d.carnet[2].titre, /^vidange, courroie, courroie de distribution, .*essuie-glaces$/);
  assert.equal(d.carnet[2].prix, 700);
  assert.equal(d.carnet[2].echeances.filter(x => x === "vidange").length, 1);
  // vidange notée à part le même jour : l'autre intervention n'est pas modifiée
  const v3b = depart(JOUR);
  v3b.carnet.push({ id: "v", date: "2026-04-13", km: 24643, titre: "Vidange", garage: "", prix: null, notes: "", echeances: ["vidange"] });
  const b = L.normaliser(v3b);
  verifier(b, 5);
  assert.equal(b.carnet[4].titre, "Vidange");
  // le réglage reste ensuite au choix
  assert.equal(L.normaliser({ ...d, usage: "severise" }).usage, "severise");
});

test("fiche SAVRA : travaux du 13/04/2026 et échéances en entretien normal", () => {
  const v1 = depart(JOUR);
  v1.carnet[2].prix = 650; v1.carnet[2].notes += "\nMa remarque.";
  const d = L.normaliser(v1), e = d.carnet[2];
  assert.equal(e.titre, "Vidange et filtre à huile, courroie de distribution, courroie d’accessoires, bougies, filtre à air, filtre d’habitacle, pneus, équilibrage, batterie, essuie-glaces");
  assert.deepEqual([e.garage, e.km, e.prix, e.notes], ["SAVRA", 24643, 650, "Ma remarque.\nLiquide de frein : à confirmer avec SAVRA."]);
  const attendu = { vidange: ["2027-04-13", 44643], habitacle: ["2028-04-13", 44643], liquide: ["2028-04-13", null], bougies: ["2030-04-13", 64643],
    air: ["2030-04-13", 64643], accessoires: ["2032-04-13", 124643], distribution: ["2032-04-13", 124643] };
  for (const [id, x] of Object.entries(attendu)) { const c = calc(d, id); assert.deepEqual([c.date, c.km, c.statut], [...x, "vert"], id); }
  assert.match(calc(d, "liquide").derniere.note, /à confirmer avec SAVRA/);
  assert.deepEqual(L.toutesEcheances(d, JOUR).filter(c => c.statut === "averifier").map(c => c.ech.id), ["ph"]);
  assert.equal(d.pense.some(p => /batterie/i.test(p.texte)), false);
  assert.equal(d.pense.length, 3);
  assert.deepEqual(L.normaliser(d), d);
});
