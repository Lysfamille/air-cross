/* Les calculs du carnet (dates, échéances, coûts, agenda, sauvegarde).
   Aucun affichage ici : ce fichier est vérifié par tests/logique.test.js */
(function (racine) {
  "use strict";
  const SCHEMA = 5;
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
  function derniereFois(ech, carnet, voiture) {
    let trouve = null;
    for (const e of carnet) {
      if (!e.echeances.includes(ech.id) || !e.date) continue;
      if (!trouve || e.date > trouve.date || (e.date === trouve.date && (e.km || 0) > (trouve.km || 0))) trouve = e;
    }
    const b = ech.base;
    if (b && (b.date || b.km != null) && (!trouve || (b.date && b.date > trouve.date)))
      return { date: b.date || null, km: b.km == null ? null : b.km, source: "base", note: b.note || "" };
    if (trouve) return { date: trouve.date, km: trouve.km == null ? null : trouve.km, source: "carnet", note: "" };
    // Pièce d'origine : on compte depuis la mise en circulation, à 0 km.
    if (ech.origine && voiture && voiture.miseEnCirculation)
      return { date: voiture.miseEnCirculation, km: 0, source: "origine", note: "" };
    return null;
  }

  // Intervalle en vigueur : celui du réglage normal / sévérisé s'il existe, sinon celui de l'échéance.
  const intervalle = (ech, usage) => (ech.intervalles && ech.intervalles[usage]) || { mois: ech.mois, tousKm: ech.tousKm };

  function calculer(ech, donnees, jour) {
    let date = null, km = null, derniere = null, prevu = null, aVerifier = false;
    let { mois, tousKm } = intervalle(ech, donnees.usage);
    // Certaines pièces ont une première limite différente de la suite (« 6 ans, puis tous les 12 ans »).
    let premier = ech.premier ? ech.premier[donnees.usage] : null;
    const manque = [];
    if (ech.mode === "fixe") {
      date = ech.date || null;
      km = ech.km == null ? null : ech.km;
      if (!date && km == null) manque.push("date ou kilométrage");
    } else {
      derniere = derniereFois(ech, donnees.carnet, donnees.voiture);
      aVerifier = !derniere && ech.sansTrace === true;
      if (derniere && derniere.source !== "origine") premier = null;
      if (derniere && premier) ({ mois, tousKm } = premier);
      if (aVerifier && !premier && ech.prevuMois) premier = { mois: ech.prevuMois, tousKm: null };
      if (aVerifier && premier && donnees.voiture.miseEnCirculation) prevu = ajouterMois(donnees.voiture.miseEnCirculation, premier.mois);
      if (!derniere && !aVerifier) manque.push("dernière intervention");
      if (!mois && !tousKm && !aVerifier) manque.push("intervalle");
      if (derniere && mois) {
        if (derniere.date) {
          date = ajouterMois(derniere.date, mois);
          if (ech.veille) date = ajouterJours(date, -1);
        } else manque.push("date de la dernière intervention");
      }
      if (derniere && tousKm) {
        if (derniere.km != null) km = derniere.km + tousKm;
        else manque.push("kilométrage de la dernière intervention");
      }
    }
    const jours = date ? joursEntre(jour, date) : null;
    const resteKm = km != null ? km - donnees.km.valeur : null;
    let statut = "vert";
    if (aVerifier) statut = "averifier";
    else if (date === null && km === null) statut = "inconnu";
    else if ((jours !== null && jours < 0) || (resteKm !== null && resteKm <= 0)) statut = "rouge";
    else if ((jours !== null && jours <= ORANGE_JOURS) || (resteKm !== null && resteKm <= ORANGE_KM)) statut = "orange";
    // Urgence commune aux dates et aux km : 1 = seuil orange. Le plus petit passe devant.
    const urgence = statut === "inconnu" || aVerifier ? Infinity : Math.min(
      jours === null ? Infinity : jours / ORANGE_JOURS,
      resteKm === null ? Infinity : resteKm / ORANGE_KM);
    return { ech, date, km, suite: intervalle(ech, donnees.usage), premier, derniere, prevu, manque, jours, resteKm, statut, urgence };
  }

  function toutesEcheances(donnees, jour) {
    const rang = { rouge: 0, averifier: 1, orange: 2, vert: 3, inconnu: 4 };
    return donnees.echeances.map(e => calculer(e, donnees, jour))
      .sort((a, b) => rang[a.statut] - rang[b.statut] || (a.urgence === b.urgence ? 0 : a.urgence - b.urgence));
  }

  // Propose (sans imposer) les échéances concernées d'après le texte de l'intervention.
  const sansAccent = t => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const REGLES = {
    vidange: t => /\brevision\b/.test(t) || (/vidange/.test(t) && !/vidange (du |de la |de )?(liquide|boite|circuit)/.test(t)),
    ct: t => /controle technique/.test(t) && !/defavorable|contre-?\s?visite/.test(t),
    distribution: t => /distribution/.test(t) && !/controle/.test(t),
    habitacle: t => /filtres?\b.*(pollen|habitacle)/.test(t),
    air: t => /filtres?\b.*\bair\b/.test(t),
    bougies: t => /bougies?/.test(t) && !/controle/.test(t),
    kitdistribution: t => /\bkit\b.*distribution/.test(t) && !/controle/.test(t),
    kitaccessoires: t => /\bkit\b.*accessoires?/.test(t) && !/controle/.test(t),
    accessoires: t => /courroies? .*accessoires?/.test(t) && !/controle/.test(t),
    refroidissement: t => /liquide de refroidissement/.test(t) && !/\bph\b|controle|niveau|appoint/.test(t),
    ph: t => /\bph\b/.test(t),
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
  const lireIntervalle = v => ({ mois: nombre(v && v.mois), tousKm: nombre(v && v.tousKm) });
  const objet = v => v && typeof v === "object" && !Array.isArray(v);

  // ---------- Plan d'entretien officiel Citroën (format 2) ----------
  const inter = (mois, tousKm) => ({ mois, tousKm });
  const double = (normal, severise) => ({ normal, severise });
  const NOTE_COURROIE = "Courroie seule ou kit complet : à confirmer avec Citroën, kit prévu aux 12 ans de la voiture, soit le 30/12/2031.";
  const NOTE_HUILE = "Vérifier que l’huile utilisée est bien une 5W30 FPW9.55535/03";
  const PLAN = [
    { id: "vidange", nom: "Révision, vidange et contrôle de la courroie", intervalles: double(inter(12, 20000), inter(12, 15000)) },
    { id: "habitacle", nom: "Filtre d’habitacle (pollen)", intervalles: double(inter(24, 20000), inter(12, 15000)) },
    { id: "air", nom: "Filtre à air", intervalles: double(inter(48, 40000), inter(48, 30000)) },
    { id: "refroidissement", nom: "Liquide de refroidissement", intervalles: double(inter(120, 180000), inter(120, 165000)), origine: true },
    { id: "accessoires", nom: "Courroie d’accessoires", sansTrace: true, prevuMois: 72 },
    { id: "bougies", nom: "Bougies", intervalles: double(inter(48, 40000), inter(48, 30000)), sansTrace: true, prevuMois: 48 },
    { id: "liquide", nom: "Liquide de frein", intervalles: double(inter(24, null), inter(24, null)), sansTrace: true },
    { id: "ph", nom: "Contrôle du pH du liquide de refroidissement", mois: 12, sansTrace: true, prevuMois: 48 }
  ];
  /* Passe des données du format 1 au format 2 : change les intervalles, garde toutes les saisies. */
  function versFormat2(d) {
    const vide = { mode: "repete", mois: null, tousKm: null, date: null, km: null, base: null, note: "", veille: false };
    const NOMS_AVANT = ["Vidange et contrôle de la courroie"];
    const filtres = d.echeances.find(e => e.id === "filtres");
    const echeances = d.echeances.filter(e => e.id !== "filtres");
    for (const p of PLAN) {
      const i = echeances.findIndex(e => e.id === p.id);
      if (i < 0) {
        const reprise = filtres && (p.id === "habitacle" || p.id === "air") ? { base: filtres.base, note: filtres.note } : {};
        echeances.push({ ...vide, ...p, ...reprise });
      } else {
        const e = echeances[i];
        echeances[i] = { ...e, ...p, nom: NOMS_AVANT.includes(e.nom) ? p.nom : e.nom };
      }
    }
    const courroie = echeances.find(e => e.id === "distribution");
    if (courroie) courroie.note = [courroie.note, NOTE_COURROIE].filter(Boolean).join("\n");
    // « Filtres à air et à pollen » devient deux échéances : les interventions liées suivent.
    const carnet = d.carnet.map(e => {
      if (!e.echeances.includes("filtres")) return e;
      const cites = proposer(e.titre, echeances).filter(x => x === "air" || x === "habitacle");
      return { ...e, echeances: [...e.echeances.filter(x => x !== "filtres"), ...(cites.length ? cites : ["habitacle", "air"])] };
    });
    // La note sur l'huile est remplacée, sauf si elle a été réglée ou réécrite : on ajoute alors la nouvelle.
    const pense = [...d.pense];
    const n = pense.findIndex(p => p.id === "p4" && !p.regle && p.texte === "Demander la référence et la norme de l’huile utilisée");
    if (n >= 0) pense[n] = { ...pense[n], type: "À vérifier", texte: NOTE_HUILE };
    else pense.push({ id: "p-huile", type: "À vérifier", texte: NOTE_HUILE, date: null, groupe: "Révision, début avril 2027", regle: false });
    return { ...d, usage: "severise", echeances, carnet, pense, voiture: { ...d.voiture, huile: d.voiture.huile || "5W30, norme FPW9.55535/03" } };
  }

  /* Format 3 : compléments relevés sur le plan d'entretien Citroën remis à l'achat
     (première limite puis suite, et kits de courroie). Le reste était déjà conforme. */
  const PLAN_COMPLEMENTS = [
    { id: "accessoires", nom: "Courroie d’accessoires", sansTrace: true,
      premier: double(inter(72, 100000), inter(72, 105000)), intervalles: double(inter(144, 200000), inter(144, 210000)) },
    { id: "ph", nom: "Contrôle du pH du liquide de refroidissement", sansTrace: true,
      premier: double(inter(48, 120000), inter(48, 120000)), intervalles: double(inter(12, 20000), inter(12, 15000)) },
    { id: "kitdistribution", nom: "Kit de courroie de distribution", origine: true,
      premier: double(inter(144, 200000), inter(144, 210000)), intervalles: double(inter(null, 200000), inter(null, 210000)) },
    { id: "kitaccessoires", nom: "Kit de courroie d’accessoires", origine: true,
      premier: double(inter(144, 200000), inter(144, 210000)), intervalles: double(inter(null, 200000), inter(null, 210000)) }
  ];
  function versFormat3(d) {
    const vide = { mode: "repete", mois: null, tousKm: null, date: null, km: null, base: null, note: "", veille: false };
    const echeances = [...d.echeances];
    for (const p of PLAN_COMPLEMENTS) {
      const i = echeances.findIndex(e => e.id === p.id);
      if (i < 0) echeances.push({ ...vide, ...p });
      else echeances[i] = { ...echeances[i], ...p, nom: echeances[i].nom || p.nom };
    }
    return { ...d, echeances };
  }

  /* Format 4 : vidange du 13/04/2026 confirmée par la propriétaire, et passage en entretien normal.
     Fait une seule fois : le réglage peut ensuite être changé librement. */
  function versFormat4(d) {
    const JOUR_VIDANGE = "2026-04-13";
    const duJour = d.carnet.filter(e => e.date === JOUR_VIDANGE);
    const cible = duJour.find(e => e.echeances.includes("vidange")) || duJour.find(e => /vidange/i.test(e.titre)) ||
      duJour.find(e => e.echeances.includes("distribution")) || duJour[0];
    const carnet = d.carnet.map(e => e !== cible ? e : { ...e,
      titre: /vidange/i.test(e.titre) ? e.titre : "Vidange, " + e.titre.charAt(0).toLowerCase() + e.titre.slice(1),
      km: e.km == null ? 24643 : e.km,
      echeances: e.echeances.includes("vidange") ? e.echeances : ["vidange", ...e.echeances] });
    const echeances = d.echeances.map(e => {
      if (e.id !== "vidange" || !e.base || e.base.date !== JOUR_VIDANGE) return e;
      return { ...e, base: cible ? null : { ...e.base, note: "" } };
    });
    return { ...d, usage: "normal", carnet, echeances };
  }

  /* Format 5 : travaux du 13/04/2026 confirmés par la fiche de préparation du garage. */
  const TRAVAUX = [
    ["Vidange et filtre à huile", /vidange/], ["courroie de distribution", /distribution/], ["courroie d’accessoires", /accessoires/],
    ["bougies", /bougie/], ["filtre à air", /filtre a air/], ["filtre d’habitacle", /habitacle|pollen/], ["pneus", /pneu/],
    ["équilibrage", /equilibrage/], ["batterie", /batterie/], ["essuie-glaces", /essuie/]
  ];
  function versFormat5(d) {
    const JOUR_TRAVAUX = "2026-04-13", FREIN = "Liquide de frein : à confirmer avec SAVRA.";
    const LIENS = ["vidange", "distribution", "accessoires", "bougies", "air", "habitacle", "pneus", "batterie"];
    const complet = TRAVAUX.map(t => t[0]).join(", ");
    const TITRES_CONNUS = ["courroie de distribution, pneus, filtre a pollen, filtre a air", "vidange, courroie de distribution, pneus, filtre a pollen, filtre a air"];
    const carnet = [...d.carnet];
    let i = carnet.findIndex(e => e.date === JOUR_TRAVAUX && e.echeances.includes("distribution"));
    if (i < 0) i = carnet.findIndex(e => e.date === JOUR_TRAVAUX);
    if (i < 0) i = carnet.push({ id: "h3", date: JOUR_TRAVAUX, km: 24643, titre: "", garage: "", prix: null, notes: "", echeances: [] }) - 1;
    const e = carnet[i], t = sansAccent(e.titre.trim());
    const manquants = TRAVAUX.filter(x => !x[1].test(t)).map(x => x[0]);
    carnet[i] = { ...e,
      km: e.km == null ? 24643 : e.km,
      // Un titre réécrit à la main est gardé : on y ajoute seulement ce qui manque.
      titre: !t || TITRES_CONNUS.includes(t) ? complet : [e.titre, ...manquants].join(", "),
      garage: /savra/i.test(e.garage) ? e.garage : "SAVRA",
      notes: [e.notes.replace(/une ligne de la facture à déchiffrer\s*\.?/i, "").trim(), e.notes.includes(FREIN) ? "" : FREIN].filter(Boolean).join("\n"),
      echeances: [...new Set([...e.echeances, ...LIENS])] };
    const echeances = d.echeances.map(x => {
      if (x.id === "accessoires") return { ...x, intervalles: double(inter(72, 100000), inter(72, 100000)) };
      if (x.id === "liquide" && !(x.base && x.base.date > JOUR_TRAVAUX))
        return { ...x, base: { date: JOUR_TRAVAUX, km: 24643, note: "Remplacement du 13/04/2026 à confirmer avec SAVRA." } };
      return x;
    });
    return { ...d, carnet, echeances, pense: d.pense.filter(p => sansAccent(p.texte.trim()) !== "batterie : a tester") };
  }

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
    const propre = {
      ...brut,
      usage: brut.usage === "normal" ? "normal" : "severise",
      schema: SCHEMA,
      creeLe: dateOuNull(brut.creeLe),
      derniereSauvegarde: dateOuNull(brut.derniereSauvegarde),
      rappelReporteAu: dateOuNull(brut.rappelReporteAu),
      kmReporteAu: dateOuNull(brut.kmReporteAu),
      kmDemande: brut.kmDemande === true,
      km: { valeur: brut.km.valeur, date: dateOuNull(brut.km.date) },
      voiture: { ...v,
        modele: texte(v.modele), version: texte(v.version), norme: texte(v.norme), energie: texte(v.energie),
        couleur: texte(v.couleur), puissance: texte(v.puissance), huile: texte(v.huile),
        miseEnCirculation: dateOuNull(v.miseEnCirculation), achat: dateOuNull(v.achat), garantie: dateOuNull(v.garantie) },
      carnet: brut.carnet.map(e => ({ ...e, id: texte(e.id) || nouvelId(), km: nombre(e.km), titre: texte(e.titre),
        garage: texte(e.garage), prix: nombre(e.prix), notes: texte(e.notes),
        echeances: Array.isArray(e.echeances) ? e.echeances.filter(x => typeof x === "string") : [] })),
      echeances: brut.echeances.map(e => ({ ...e, id: texte(e.id) || nouvelId(), nom: texte(e.nom),
        mode: e.mode === "fixe" ? "fixe" : "repete", mois: nombre(e.mois), tousKm: nombre(e.tousKm),
        date: dateOuNull(e.date), km: nombre(e.km), note: texte(e.note), veille: e.veille === true,
        ...(objet(e.premier) ? { premier: { normal: lireIntervalle(e.premier.normal), severise: lireIntervalle(e.premier.severise) } } : {}),
        ...(objet(e.intervalles) ? { intervalles: { normal: lireIntervalle(e.intervalles.normal), severise: lireIntervalle(e.intervalles.severise) } } : {}),
        base: objet(e.base) ? { date: dateOuNull(e.base.date), km: nombre(e.base.km), note: texte(e.base.note) } : null })),
      pense: brut.pense.map(p => ({ ...p, id: texte(p.id) || nouvelId(), type: texte(p.type), texte: texte(p.texte),
        date: dateOuNull(p.date), groupe: texte(p.groupe), regle: p.regle === true }))
    };
    const v2 = brut.schema < 2 ? versFormat2(propre) : propre;
    const v3 = brut.schema < 3 ? versFormat3(v2) : v2;
    const v4 = brut.schema < 4 ? versFormat4(v3) : v3;
    // Copie complète : les données ne partagent jamais les listes de référence ci-dessus.
    return brut.schema < 5 ? JSON.parse(JSON.stringify(versFormat5(v4))) : v4;
  }
  const exporter = (donnees) => JSON.stringify({ application: "carnet-de-ma-c3", ...donnees }, null, 2);
  /* Renvoie { donnees, papiers } ; papiers est absent des anciennes sauvegardes. */
  function lireSauvegarde(contenu) {
    let brut;
    try { brut = JSON.parse(String(contenu).replace(/^\uFEFF/, "")); }
    catch (e) { throw new Error("Ce fichier n’est pas lisible. Choisir un fichier « carnet-c3-sauvegarde… »."); }
    if (!objet(brut) || brut.application !== "carnet-de-ma-c3") throw new Error("Ce fichier n’est pas une sauvegarde du Carnet de ma C3.");
    const { application, papiers, ...reste } = brut;
    return { donnees: normaliser(reste), papiers };
  }
  const importer = contenu => lireSauvegarde(contenu).donnees;
  function rappelSauvegarde(donnees, jour) {
    if (donnees.rappelReporteAu && jour < donnees.rappelReporteAu) return false;
    const reference = donnees.derniereSauvegarde || donnees.creeLe;
    return !reference || joursEntre(reference, jour) >= RAPPEL_JOURS;
  }

  // Une fois par mois après le dernier relevé, sauf si « Plus tard » a repoussé la question.
  function rappelKm(donnees, jour) {
    if (donnees.kmReporteAu && jour < donnees.kmReporteAu) return false;
    return !donnees.km.date || jour >= ajouterMois(donnees.km.date, 1);
  }

  const Logique = { SCHEMA, dateValide, aujourdhui, joursEntre, ajouterJours, ajouterMois, lireEntier, lirePrix,
    derniereFois, intervalle, calculer, toutesEcheances, proposer, incoherenceKm, coutAnnee, fichierAgenda,
    normaliser, exporter, lireSauvegarde, importer, rappelSauvegarde, rappelKm, nouvelId };
  racine.Logique = Logique;
  if (typeof module !== "undefined") module.exports = Logique;
})(typeof self !== "undefined" ? self : globalThis);
