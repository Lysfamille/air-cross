/* Les calculs du carnet (dates, échéances, coûts, agenda, sauvegarde).
   Aucun affichage ici : ce fichier est vérifié par tests/logique.test.js */
(function (racine) {
  "use strict";
  const SCHEMA = 1;
  const ORANGE_JOURS = 60, ORANGE_KM = 1000, RAPPEL_JOURS = 30;

  // ---------- Dates (toujours au format AAAA-MM-JJ) ----------
  const deuxChiffres = n => String(n).padStart(2, "0");
  const enUTC = d => { const [a, m, j] = d.split("-").map(Number); return Date.UTC(a, m - 1, j); };
  const depuisUTC = t => new Date(t).toISOString().slice(0, 10);
  function dateValide(d) {
    return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) &&
      Number.isFinite(enUTC(d)) && depuisUTC(enUTC(d)) === d;
  }
  function aujourdhui() {
    const d = new Date();
    return d.getFullYear() + "-" + deuxChiffres(d.getMonth() + 1) + "-" + deuxChiffres(d.getDate());
  }
  const joursEntre = (a, b) => Math.round((enUTC(b) - enUTC(a)) / 86400000);
  const ajouterJours = (d, n) => depuisUTC(enUTC(d) + n * 86400000);
  function ajouterMois(d, n) {
    const [a, m, j] = d.split("-").map(Number);
    const dernierJour = new Date(Date.UTC(a, m - 1 + n + 1, 0)).getUTCDate();
    return depuisUTC(Date.UTC(a, m - 1 + n, Math.min(j, dernierJour)));
  }

  // ---------- Saisie : undefined = illisible, null = vide ----------
  function lireEntier(texte) {
    const t = String(texte == null ? "" : texte).replace(/[\s\u00a0\u202f]|km/gi, "");
    if (t === "") return null;
    if (/^\d{1,3}(\.\d{3})+$/.test(t)) return Number(t.replace(/\./g, ""));
    return /^\d{1,7}$/.test(t) ? Number(t) : undefined;
  }
  function lirePrix(texte) {
    let t = String(texte == null ? "" : texte).replace(/[\s\u00a0\u202f€]/g, "");
    if (t === "") return null;
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) t = t.replace(/\./g, "");
    return /^\d{1,7}([.,]\d{1,2})?$/.test(t) ? Number(t.replace(",", ".")) : undefined;
  }

  // ---------- Échéances ----------
  /* Dernière fois : la plus récente entre le carnet et la « dernière fois connue ».
     Comme c'est recalculé à chaque affichage, ajouter, modifier ou supprimer
     une intervention met toujours l'échéance à jour. */
  function derniereFois(ech, carnet) {
    let trouve = null;
    for (const e of carnet) {
      if (!e.echeances.includes(ech.id) || !e.date) continue;
      if (!trouve || e.date > trouve.date || (e.date === trouve.date && (e.km || 0) > (trouve.km || 0))) trouve = e;
    }
    const b = ech.base;
    if (b && (b.date || b.km != null) && (!trouve || (b.date && b.date > trouve.date)))
      return { date: b.date || null, km: b.km == null ? null : b.km, source: "base", note: b.note || "" };
    return trouve ? { date: trouve.date, km: trouve.km == null ? null : trouve.km, source: "carnet", note: "" } : null;
  }

  function calculer(ech, donnees, jour) {
    let date = null, km = null, derniere = null;
    const manque = [];
    if (ech.mode === "fixe") {
      date = ech.date || null;
      km = ech.km == null ? null : ech.km;
      if (!date && km == null) manque.push("date ou kilométrage");
    } else {
      derniere = derniereFois(ech, donnees.carnet);
      if (!derniere) manque.push("dernière intervention");
      if (!ech.mois && !ech.tousKm) manque.push("intervalle");
      if (derniere && ech.mois) {
        if (derniere.date) {
          date = ajouterMois(derniere.date, ech.mois);
          if (ech.veille) date = ajouterJours(date, -1);
        } else manque.push("date de la dernière intervention");
      }
      if (derniere && ech.tousKm) {
        if (derniere.km != null) km = derniere.km + ech.tousKm;
        else manque.push("kilométrage de la dernière intervention");
      }
    }
    const jours = date ? joursEntre(jour, date) : null;
    const resteKm = km != null ? km - donnees.km.valeur : null;
    let statut = "vert";
    if (date === null && km === null) statut = "inconnu";
    else if ((jours !== null && jours < 0) || (resteKm !== null && resteKm <= 0)) statut = "rouge";
    else if ((jours !== null && jours <= ORANGE_JOURS) || (resteKm !== null && resteKm <= ORANGE_KM)) statut = "orange";
    // Urgence commune aux dates et aux km : 1 = seuil orange. Le plus petit passe devant.
    const urgence = statut === "inconnu" ? Infinity : Math.min(
      jours === null ? Infinity : jours / ORANGE_JOURS,
      resteKm === null ? Infinity : resteKm / ORANGE_KM);
    return { ech, date, km, derniere, manque, jours, resteKm, statut, urgence };
  }

  function toutesEcheances(donnees, jour) {
    const rang = { rouge: 0, orange: 1, vert: 2, inconnu: 3 };
    return donnees.echeances.map(e => calculer(e, donnees, jour))
      .sort((a, b) => rang[a.statut] - rang[b.statut] || (a.urgence === b.urgence ? 0 : a.urgence - b.urgence));
  }

  // Propose (sans imposer) les échéances concernées d'après le texte de l'intervention.
  const sansAccent = t => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const REGLES = {
    vidange: t => /vidange/.test(t),
    ct: t => /controle technique/.test(t) && !/defavorable|contre-?\s?visite/.test(t),
    distribution: t => /distribution/.test(t) && !/controle/.test(t),
    filtres: t => /filtres?\b.*(\bair\b|pollen|habitacle)/.test(t),
    pneus: t => /pneu/.test(t) && !/pression|gonfl|permut|crevaison|repar/.test(t),
    freins: t => /plaquette|disques? de frein|\bfreins\b/.test(t),
    batterie: t => /batterie/.test(t) && !/test|controle/.test(t),
    liquide: t => /liquide de freins?/.test(t)
  };
  function proposer(titre, echeances) {
    const t = sansAccent(titre);
    return echeances.filter(e => e.mode === "repete" &&
      (REGLES[e.id] ? REGLES[e.id](t) : e.nom && t.includes(sansAccent(e.nom)))).map(e => e.id);
  }

  // Le kilométrage est-il cohérent avec les autres lignes du carnet ?
  function incoherenceKm(entree, carnet) {
    if (entree.km == null) return null;
    for (const e of carnet) {
      if (e.id === entree.id || e.km == null) continue;
      if ((e.date < entree.date && e.km > entree.km) || (e.date > entree.date && e.km < entree.km)) return e;
    }
    return null;
  }

  // ---------- Coûts ----------
  function coutAnnee(carnet, annee) {
    const lignes = carnet.filter(e => e.date.slice(0, 4) === String(annee));
    return {
      total: Math.round(lignes.reduce((s, e) => s + (e.prix || 0), 0) * 100) / 100,
      nombre: lignes.length,
      sansPrix: lignes.filter(e => e.prix == null).length
    };
  }

  // ---------- Agenda (.ics) ----------
  const echapper = t => String(t).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  function plier(ligne) { // 75 octets maximum par ligne, exigé par le format
    const octets = c => new TextEncoder().encode(c).length;
    let sortie = "", taille = 0;
    for (const c of ligne) {
      if (taille + octets(c) > 74) { sortie += "\r\n "; taille = 1; }
      sortie += c; taille += octets(c);
    }
    return sortie;
  }
  function fichierAgenda(calc, maintenant) {
    const compact = d => d.replace(/-/g, "");
    const alarme = (duree) => ["BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + echapper(calc.ech.nom), "TRIGGER:" + duree, "END:VALARM"];
    const details = [];
    if (calc.km != null) details.push("À faire à cette date ou à " + String(calc.km).replace(/\B(?=(\d{3})+$)/g, " ") + " km, selon ce qui arrive en premier.");
    if (calc.derniere && calc.derniere.note) details.push(calc.derniere.note);
    if (calc.ech.note) details.push(calc.ech.note);
    details.push("Ajouté depuis Carnet de ma C3.");
    if (calc.ech.mode === "fixe" && calc.km != null) details[0] = details[0].replace("À faire à cette date", "À cette date");
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Carnet de ma C3//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      "UID:" + String(calc.ech.id).replace(/[^\w-]/g, "") + "@carnet-de-ma-c3",
      "DTSTAMP:" + maintenant.toISOString().replace(/[-:]|\.\d{3}/g, ""),
      "SEQUENCE:" + Math.floor(maintenant.getTime() / 60000),
      "DTSTART;VALUE=DATE:" + compact(calc.date),
      "DTEND;VALUE=DATE:" + compact(ajouterJours(calc.date, 1)),
      "SUMMARY:" + echapper("C3 : " + calc.ech.nom),
      "DESCRIPTION:" + echapper(details.join("\n")),
      "TRANSP:TRANSPARENT",
      ...alarme("-P29DT15H"), // 30 jours avant, à 9 h
      ...alarme("-P6DT15H"),  // 7 jours avant, à 9 h
      "END:VEVENT", "END:VCALENDAR"].map(plier).join("\r\n") + "\r\n";
  }

  // ---------- Sauvegarde ----------
  const texte = v => typeof v === "string" ? v : "";
  const nombre = v => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
  const dateOuNull = v => dateValide(v) ? v : null;
  const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const objet = v => v && typeof v === "object" && !Array.isArray(v);

  /* Remet des données (téléphone ou sauvegarde) en ordre, sans jamais jeter une ligne.
     C'est ici que de futures versions ajouteront leurs conversions de schéma. */
  function normaliser(brut) {
    if (!objet(brut) || !Array.isArray(brut.carnet) || !Array.isArray(brut.echeances) || !Array.isArray(brut.pense) ||
        !objet(brut.km) || nombre(brut.km.valeur) === null)
      throw new Error("Ce fichier n’est pas une sauvegarde du Carnet de ma C3.");
    if (typeof brut.schema !== "number") throw new Error("Version de la sauvegarde introuvable.");
    if (brut.schema > SCHEMA) throw new Error("Ces données viennent d’une version plus récente de l’appli. Il faut d’abord mettre l’appli à jour.");
    for (const liste of [brut.carnet, brut.echeances, brut.pense])
      if (!liste.every(objet)) throw new Error("Le fichier est abîmé : certaines lignes sont illisibles.");
    if (!brut.carnet.every(e => dateValide(e.date))) throw new Error("Le fichier est abîmé : une intervention n’a pas de date valable.");
    const v = objet(brut.voiture) ? brut.voiture : {};
    return {
      ...brut,
      schema: SCHEMA,
      creeLe: dateOuNull(brut.creeLe),
      derniereSauvegarde: dateOuNull(brut.derniereSauvegarde),
      rappelReporteAu: dateOuNull(brut.rappelReporteAu),
      kmDemande: brut.kmDemande === true,
      km: { valeur: brut.km.valeur, date: dateOuNull(brut.km.date) },
      voiture: { ...v,
        modele: texte(v.modele), version: texte(v.version), norme: texte(v.norme), energie: texte(v.energie),
        couleur: texte(v.couleur), puissance: texte(v.puissance),
        miseEnCirculation: dateOuNull(v.miseEnCirculation), achat: dateOuNull(v.achat), garantie: dateOuNull(v.garantie) },
      carnet: brut.carnet.map(e => ({ ...e, id: texte(e.id) || nouvelId(), km: nombre(e.km), titre: texte(e.titre),
        garage: texte(e.garage), prix: nombre(e.prix), notes: texte(e.notes),
        echeances: Array.isArray(e.echeances) ? e.echeances.filter(x => typeof x === "string") : [] })),
      echeances: brut.echeances.map(e => ({ ...e, id: texte(e.id) || nouvelId(), nom: texte(e.nom),
        mode: e.mode === "fixe" ? "fixe" : "repete", mois: nombre(e.mois), tousKm: nombre(e.tousKm),
        date: dateOuNull(e.date), km: nombre(e.km), note: texte(e.note), veille: e.veille === true,
        base: objet(e.base) ? { date: dateOuNull(e.base.date), km: nombre(e.base.km), note: texte(e.base.note) } : null })),
      pense: brut.pense.map(p => ({ ...p, id: texte(p.id) || nouvelId(), type: texte(p.type), texte: texte(p.texte),
        date: dateOuNull(p.date), groupe: texte(p.groupe), regle: p.regle === true }))
    };
  }
  const exporter = (donnees) => JSON.stringify({ application: "carnet-de-ma-c3", ...donnees }, null, 2);
  function importer(contenu) {
    let brut;
    try { brut = JSON.parse(String(contenu).replace(/^\uFEFF/, "")); }
    catch (e) { throw new Error("Ce fichier n’est pas lisible. Choisir un fichier « carnet-c3-sauvegarde… »."); }
    if (!objet(brut) || brut.application !== "carnet-de-ma-c3") throw new Error("Ce fichier n’est pas une sauvegarde du Carnet de ma C3.");
    const propre = normaliser(brut);
    delete propre.application;
    return propre;
  }
  function rappelSauvegarde(donnees, jour) {
    if (donnees.rappelReporteAu && jour < donnees.rappelReporteAu) return false;
    const reference = donnees.derniereSauvegarde || donnees.creeLe;
    return !reference || joursEntre(reference, jour) >= RAPPEL_JOURS;
  }

  const Logique = { SCHEMA, dateValide, aujourdhui, joursEntre, ajouterJours, ajouterMois, lireEntier, lirePrix,
    derniereFois, calculer, toutesEcheances, proposer, incoherenceKm, coutAnnee, fichierAgenda,
    normaliser, exporter, importer, rappelSauvegarde, nouvelId };
  racine.Logique = Logique;
  if (typeof module !== "undefined") module.exports = Logique;
})(typeof self !== "undefined" ? self : globalThis);
