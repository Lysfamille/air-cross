/* L'affichage et l'enregistrement. Les calculs sont dans logique.js. */
(function () {
  "use strict";
  const L = window.Logique;
  const VERSION = "1.0";
  // Ne JAMAIS changer cette clé : c'est l'adresse des données sur le téléphone.
  const CLE = "carnet-de-ma-c3:donnees";
  const CLE_AVANT_IMPORT = "carnet-de-ma-c3:avant-import";
  const $ = s => document.querySelector(s);
  const ecran = $("#ecran"), fenetre = $("#fenetre"), question = $("#question");
  const jour = () => L.aujourdhui();

  // ---------- Enregistrement ----------
  let donnees = null, blocage = "", nouvelleVersion = null;

  function charger() {
    let brut;
    try { brut = localStorage.getItem(CLE); }
    catch (e) { blocage = "Le navigateur empêche l’enregistrement sur ce téléphone. Vérifier que la navigation privée est désactivée."; }
    if (brut) {
      try { donnees = L.normaliser(JSON.parse(brut)); return; }
      catch (e) {
        // On garde les données telles quelles et on n'écrit plus rien par-dessus.
        blocage = "Les données enregistrées n’ont pas pu être lues. Elles n’ont pas été effacées et rien ne sera modifié. " +
          (/récente/.test(e.message) ? e.message : "Importer une sauvegarde depuis « Ma voiture », ou demander de l’aide.");
      }
    }
    donnees = L.normaliser(window.donneesDepart(jour()));
    if (!blocage) enregistrer();
  }
  function enregistrer() {
    if (blocage) { dire("Rien n’a été enregistré : voir le message en haut de l’écran."); return false; }
    try { localStorage.setItem(CLE, JSON.stringify(donnees)); return true; }
    catch (e) { dire("L’enregistrement a échoué : la mémoire du téléphone est peut-être pleine."); return false; }
  }
  /* Applique une modification ; si l'enregistrement échoue, on revient en arrière. */
  function modifier(action) {
    const avant = JSON.stringify(donnees);
    action(donnees);
    const ok = enregistrer();
    if (!ok) donnees = JSON.parse(avant);
    afficher();
    return ok;
  }

  // ---------- Mise en forme ----------
  const h = t => String(t == null ? "" : t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const milliers = n => String(n).replace(/\B(?=(\d{3})+$)/g, "\u202f");
  const fKm = n => milliers(n) + "\u00a0km";
  const fDate = d => d ? d.split("-").reverse().join("/") : "";
  const fPrix = n => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n);
  const pluriel = (n, un, des) => n + "\u00a0" + (n > 1 ? des : un);
  const fDuree = j => {
    if (j < 90) return pluriel(j, "jour", "jours");
    const mois = Math.floor(j / 30.44);
    return mois < 24 ? mois + "\u00a0mois" : pluriel(Math.floor(j / 365.25), "an", "ans");
  };
  const fIntervalle = e => [
    e.mois ? (e.mois === 12 ? "tous les ans" : e.mois % 12 === 0 ? "tous les " + e.mois / 12 + " ans" : e.mois === 1 ? "tous les mois" : "tous les " + e.mois + " mois") : "",
    e.tousKm ? "tous les " + fKm(e.tousKm) : ""].filter(Boolean).join(" ou ");
  const totalAnnee = c => c.sansPrix === c.nombre ? "prix à renseigner" : fPrix(c.total);
  const parId = (liste, id) => liste.find(x => x.id === id);
  const phrase = t => t.charAt(0).toUpperCase() + t.slice(1);

  function limites(c) {
    const p = [];
    if (c.date) p.push("<strong>" + fDate(c.date) + "</strong> (" + (c.jours > 0 ? "dans " + fDuree(c.jours) : c.jours === 0 ? "aujourd’hui" : "passé depuis " + fDuree(-c.jours)) + ")");
    if (c.km != null) p.push("<strong>" + fKm(c.km) + "</strong> (" + (c.resteKm > 0 ? "encore " + fKm(c.resteKm) : c.resteKm === 0 ? "atteint" : "dépassé de " + fKm(-c.resteKm)) + ")");
    return p.join("<br>ou ");
  }
  const ETATS = { vert: ["✓", "Tranquille"], orange: ["!", "Bientôt"], rouge: ["‼", "Dépassé"], inconnu: ["?", "À renseigner"] };
  const etat = s => '<span class="etat ' + s + '"><span aria-hidden="true">' + ETATS[s][0] + "</span>" + ETATS[s][1] + "</span>";

  // ---------- Écrans ----------
  function carteEcheance(c, complet) {
    const e = c.ech;
    let t = '<li class="carte">' + etat(c.statut) + "<h3>" + h(e.nom) + "</h3>";
    if (c.date || c.km != null) t += '<p class="limites">' + limites(c) + "</p>";
    if (c.manque.length) t += "<p>À renseigner : " + h(c.manque.join(", ")) + ".</p>";
    if (complet && e.mode === "repete") {
      const i = fIntervalle(e);
      if (i) t += '<p class="doux petit">' + phrase(i) + "</p>";
      if (c.derniere && !c.derniere.note) t += '<p class="doux petit">Dernière fois : ' +
        [c.derniere.date ? "le " + fDate(c.derniere.date) : "", c.derniere.km != null ? "à " + fKm(c.derniere.km) : ""].filter(Boolean).join(" ") + "</p>";
    }
    if (c.derniere && c.derniere.note) t += '<p class="doux petit">' + h(c.derniere.note) + "</p>";
    if (e.note) t += '<p class="doux petit multiligne">' + h(e.note) + "</p>";
    if (complet) t += '<div class="actions">' +
      (c.date ? '<button class="bouton second" data-action="agenda" data-id="' + h(e.id) + '">Ajouter à mon agenda</button>' : "") +
      '<button class="bouton second" data-action="echeance" data-id="' + h(e.id) + '" aria-label="Modifier : ' + h(e.nom) + '">' + (c.statut === "inconnu" ? "Renseigner" : "Modifier") + "</button></div>";
    return t + "</li>";
  }

  const ECRANS = {
    accueil() {
      const liste = L.toutesEcheances(donnees, jour());
      const connues = liste.filter(c => c.statut !== "inconnu");
      const urgentes = connues.filter(c => c.statut !== "vert");
      const montrees = connues.slice(0, Math.max(3, urgentes.length));
      const inconnues = liste.length - connues.length;
      const annee = jour().slice(0, 4), cout = L.coutAnnee(donnees.carnet, annee);
      const km = String(donnees.km.valeur).padStart(6, "0");
      const premier = km.search(/[1-9]/);
      const age = donnees.km.date ? L.joursEntre(donnees.km.date, jour()) : 0;
      return '<section class="compteur" aria-label="Kilométrage"><p>Kilométrage' + (donnees.km.date ? " au " + fDate(donnees.km.date) : "") + "</p>" +
        '<div class="chiffres" role="img" aria-label="' + donnees.km.valeur + ' kilomètres">' +
        [...km].map((c, i) => '<b class="' + (premier < 0 || i < premier ? "zero" : "") + '">' + c + "</b>").join("") + "<span>km</span></div>" +
        (age > 30 ? "<p>Relevé il y a " + fDuree(age) + " : à mettre à jour pour des échéances justes.</p>" : "") +
        '<button class="bouton" data-action="km">Mettre à jour le kilométrage</button></section>' +
        '<div class="titre-ligne"><h2>Prochaines échéances</h2></div>' +
        (montrees.length ? '<ul class="liste">' + montrees.map(c => carteEcheance(c)).join("") + "</ul>" : "<p>Aucune échéance datée pour le moment.</p>") +
        '<a class="bouton second large" href="#echeances">Voir toutes les échéances' + (inconnues ? " (" + inconnues + " à renseigner)" : "") + "</a>" +
        '<section class="carte"><div class="cout"><h2>Coût en ' + annee + "</h2><strong>" + fPrix(cout.total) + "</strong></div>" +
        '<p class="doux">' + (cout.nombre ? pluriel(cout.nombre, "intervention", "interventions") + (cout.sansPrix ? ", dont " + cout.sansPrix + " sans prix renseigné" : "") : "Aucune intervention cette année") + ".</p></section>" +
        '<button class="bouton large" data-action="intervention">Ajouter une intervention</button>';
    },
    carnet() {
      const lignes = [...donnees.carnet].sort((a, b) => b.date.localeCompare(a.date) || (b.km || 0) - (a.km || 0));
      let t = '<button class="bouton large" data-action="intervention">Ajouter une intervention</button>', annee = "";
      if (!lignes.length) return t + "<p>Le carnet est vide. La première intervention apparaîtra ici.</p>";
      for (const e of lignes) {
        if (e.date.slice(0, 4) !== annee) {
          if (annee) t += "</ul>";
          annee = e.date.slice(0, 4);
          t += '<div class="titre-ligne"><h2>' + annee + "</h2><span>" + totalAnnee(L.coutAnnee(lignes, annee)) + '</span></div><ul class="liste">';
        }
        t += '<li class="carte"><p class="doux limites">' + fDate(e.date) + (e.km != null ? ", " + fKm(e.km) : ", kilométrage à renseigner") + "</p><h3>" + h(e.titre) + "</h3>" +
          "<p>Garage : " + (e.garage ? h(e.garage) : '<span class="doux">à renseigner</span>') + "<br>Prix : " + (e.prix != null ? fPrix(e.prix) : '<span class="doux">à renseigner</span>') + "</p>" +
          (e.notes ? '<p class="doux petit multiligne">' + h(e.notes) + "</p>" : "") +
          '<div class="actions"><button class="bouton second" data-action="intervention" data-id="' + h(e.id) + '" aria-label="Modifier : ' + h(e.titre) + " du " + fDate(e.date) + '">Modifier</button>' +
          '<button class="bouton danger" data-action="supprimer-intervention" data-id="' + h(e.id) + '" aria-label="Supprimer : ' + h(e.titre) + " du " + fDate(e.date) + '">Supprimer</button></div></li>';
      }
      return t + "</ul>";
    },
    echeances() {
      const liste = L.toutesEcheances(donnees, jour());
      const ok = liste.filter(c => c.statut !== "inconnu"), non = liste.filter(c => c.statut === "inconnu");
      return '<p class="doux">Entre la date et le kilométrage, c’est la première limite atteinte qui compte. Orange : moins de 60 jours ou de 1\u202f000 km.</p>' +
        '<ul class="liste">' + ok.map(c => carteEcheance(c, true)).join("") + "</ul>" +
        (non.length ? '<div class="titre-ligne"><h2>À renseigner</h2></div><ul class="liste">' + non.map(c => carteEcheance(c, true)).join("") + "</ul>" : "") +
        '<button class="bouton large" data-action="echeance">Ajouter une échéance</button>';
    },
    pense() {
      const ligne = p => '<li class="carte pense' + (p.regle ? " regle" : "") + '"><label><input type="checkbox" data-action="regler" data-id="' + h(p.id) + '"' + (p.regle ? " checked" : "") +
        '><span><span class="texte multiligne">' + h(p.texte) + "</span><small>" + h([p.type, p.date ? "noté le " + fDate(p.date) : "", p.regle ? "réglé" : ""].filter(Boolean).join(", ")) + "</small></span></label>" +
        '<button data-action="note" data-id="' + h(p.id) + '" aria-label="Modifier : ' + h(p.texte) + '">Modifier</button></li>';
      let t = '<button class="bouton large" data-action="note">Ajouter un pense-bête</button>';
      const ouverts = donnees.pense.filter(p => !p.regle), regles = donnees.pense.filter(p => p.regle);
      const groupes = [...new Set(ouverts.map(p => p.groupe))].sort((a, b) => !a - !b);
      if (!ouverts.length) t += "<p>Rien en attente.</p>";
      for (const g of groupes)
        t += '<div class="titre-ligne"><h2>' + h(g || "Autres") + '</h2></div><ul class="liste">' + ouverts.filter(p => p.groupe === g).map(ligne).join("") + "</ul>";
      if (regles.length) t += "<details" + (reglesOuverts ? " open" : "") + "><summary>Réglé (" + regles.length + ')</summary><ul class="liste">' + regles.map(ligne).join("") + "</ul></details>";
      return t;
    },
    voiture() {
      const v = donnees.voiture, rang = (a, b) => "<div><dt>" + a + "</dt><dd>" + (h(b) || "à renseigner") + "</dd></div>";
      let annulable = false;
      try { annulable = !!localStorage.getItem(CLE_AVANT_IMPORT); } catch (e) { /* stockage bloqué */ }
      return '<section class="carte"><h2>' + h(v.modele) + '</h2><dl class="fiche">' + rang("Version", v.version) + rang("Norme", v.norme) + rang("Énergie", v.energie) + rang("Couleur", v.couleur) +
        rang("Puissance fiscale", v.puissance) + rang("Mise en circulation", fDate(v.miseEnCirculation)) + rang("Achetée le", fDate(v.achat)) + rang("Garantie vendeur jusqu’au", fDate(v.garantie)) +
        '</dl><button class="bouton second large" data-action="voiture">Modifier</button></section>' +
        '<section class="carte"><h2>Sauvegarde</h2><p>Les données sont uniquement sur ce téléphone. Un fichier de sauvegarde permet de les retrouver si le téléphone est perdu ou changé.</p>' +
        '<p class="doux">Dernière sauvegarde : ' + (donnees.derniereSauvegarde ? fDate(donnees.derniereSauvegarde) : "aucune pour l’instant") + ".</p>" +
        '<div class="actions"><button class="bouton" data-action="exporter">Sauvegarder mes données</button><button class="bouton second" data-action="importer">Importer une sauvegarde</button></div>' +
        (annulable ? '<button class="bouton second large" data-action="annuler-import">Revenir aux données d’avant le dernier import</button>' : "") +
        '</section><p class="doux petit">Carnet de ma C3, version ' + VERSION + ".</p>";
    }
  };
  const TITRES = { accueil: "Carnet de ma C3", carnet: "Carnet", echeances: "Échéances", pense: "Pense-bête", voiture: "Ma voiture" };
  let courant = "", reglesOuverts = false;

  function afficher() {
    const demande = location.hash.slice(1);
    const nom = Object.hasOwn(ECRANS, demande) ? demande : "accueil";
    const change = courant && nom !== courant;
    const d = ecran.querySelector("details");
    if (d) reglesOuverts = d.open;
    courant = nom;
    ecran.innerHTML = ECRANS[nom]();
    $("#logo").hidden = nom !== "accueil";
    $("#titre").textContent = TITRES[nom];
    document.title = nom === "accueil" ? TITRES[nom] : TITRES[nom] + " – Carnet de ma C3";
    document.querySelectorAll('nav a, .lien-voiture').forEach(a => a.getAttribute("href") === "#" + nom ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
    bandeaux();
    if (change) { scrollTo(0, 0); $("#titre").focus({ preventScroll: true }); }
  }
  function bandeaux() {
    let t = "";
    if (blocage) t += '<div class="bandeau erreur">' + h(blocage) + "</div>";
    if (nouvelleVersion) t += '<div class="bandeau"><p>Une nouvelle version de l’appli est prête. Les données sont conservées.</p><div class="actions"><button class="bouton" data-action="mettre-a-jour">Mettre à jour l’appli</button></div></div>';
    if (!blocage && L.rappelSauvegarde(donnees, jour()))
      t += '<div class="bandeau"><p>' + (donnees.derniereSauvegarde ? "Dernière sauvegarde le " + fDate(donnees.derniereSauvegarde) + "." : "Aucune sauvegarde pour l’instant.") +
        ' C’est le moment d’en faire une.</p><div class="actions"><button class="bouton" data-action="exporter">Sauvegarder</button><button class="bouton second" data-action="plus-tard">Dans 3 jours</button></div></div>';
    if ($("#bandeaux").innerHTML !== t) $("#bandeaux").innerHTML = t;
  }

  // ---------- Fenêtres ----------
  let minuterie;
  function dire(texte) {
    clearTimeout(minuterie);
    $("#message").textContent = texte;
    minuterie = setTimeout(() => { $("#message").textContent = ""; }, 6000);
  }
  function confirmer(titre, texte, oui, danger) {
    question.innerHTML = '<h2 id="question-titre">' + h(titre) + '</h2><p class="multiligne">' + h(texte) + '</p><div class="actions"><button class="bouton second" value="non" autofocus>Annuler</button><button class="bouton' + (danger ? " danger" : "") + '" value="oui">' + h(oui) + "</button></div>";
    question.returnValue = "";
    question.showModal();
    return new Promise(fin => {
      question.onclick = e => { const b = e.target.closest("button"); if (b) question.close(b.value); };
      question.onclose = () => fin(question.returnValue === "oui");
    });
  }
  /* valider(formulaire) renvoie un texte d'erreur, false (on reste) ou rien (on ferme). */
  function ouvrir(titre, contenu, valider, options) {
    const o = options || {};
    fenetre.innerHTML = '<form novalidate autocomplete="off"><h2 id="fenetre-titre" tabindex="-1" autofocus>' + h(titre) + "</h2>" + contenu + '<p class="faute" role="alert"></p><div class="actions"><button type="button" class="bouton second" data-fermer>' + (o.annuler || "Annuler") + '</button><button class="bouton">' + (o.valider || "Enregistrer") + "</button></div>" +
      (o.supprimer ? '<div class="actions"><button type="button" class="bouton danger" data-supprimer>Supprimer</button></div>' : "") + "</form>";
    const f = fenetre.querySelector("form");
    let occupe = false;
    f.querySelector("[data-fermer]").onclick = () => fenetre.close();
    if (o.supprimer) f.querySelector("[data-supprimer]").onclick = async () => { if (await o.supprimer()) fenetre.close(); };
    f.onsubmit = async e => {
      e.preventDefault();
      if (occupe) return;
      occupe = true;
      const r = await valider(f);
      occupe = false;
      if (typeof r === "string") f.querySelector(".faute").textContent = r;
      else if (r !== false) fenetre.close();
    };
    fenetre.showModal();
    fenetre.scrollTop = 0;
    return f;
  }
  const champ = (nom, libelle, valeur, o) => {
    const p = o || {};
    return '<label class="champ"><span>' + libelle + '</span><input name="' + nom + '" type="' + (p.type || "text") + '" value="' + h(valeur) + '"' + (p.mode ? ' inputmode="' + p.mode + '"' : "") + (p.max ? ' max="' + p.max + '"' : "") + (p.liste ? ' list="' + p.liste + '"' : "") + ">" + (p.aide ? "<small>" + p.aide + "</small>" : "") + "</label>";
  };
  const zone = (nom, libelle, valeur) => '<label class="champ"><span>' + libelle + '</span><textarea name="' + nom + '" rows="3">' + h(valeur) + "</textarea></label>";
  const kmInhabituel = km => km < donnees.km.valeur || km > donnees.km.valeur + 30000;

  function fenetreKm(premiere) {
    ouvrir(premiere ? "Bienvenue ! Combien de kilomètres au compteur ?" : "Kilométrage actuel",
      "<p>Dernier relevé : " + fKm(donnees.km.valeur) + (donnees.km.date ? " au " + fDate(donnees.km.date) : "") + ".</p>" + champ("km", "Kilométrage affiché au compteur", "", { mode: "numeric" }),
      async f => {
        const km = L.lireEntier(f.km.value);
        if (km == null) return "Indiquer le kilométrage en chiffres, par exemple 25300.";
        if (kmInhabituel(km) && !await confirmer("Vérifier le kilométrage", fKm(km) + (km < donnees.km.valeur ? ", c’est moins que le dernier relevé (" : ", c’est beaucoup plus que le dernier relevé (") + fKm(donnees.km.valeur) + ").", "C’est bien ça")) return false;
        if (!modifier(d => { d.km = { valeur: km, date: jour() }; d.kmDemande = true; })) return false;
        dire("Kilométrage mis à jour : " + fKm(km) + ".");
      }, premiere ? { annuler: "Plus tard" } : {});
    fenetre.querySelector("input").focus();
  }

  function fenetreIntervention(id) {
    const e = id ? parId(donnees.carnet, id) : { date: jour(), km: null, titre: "", garage: "", prix: null, notes: "", echeances: [] };
    if (!e) return;
    const possibles = donnees.echeances.filter(x => x.mode === "repete");
    const garages = [...new Set(donnees.carnet.map(x => x.garage).filter(Boolean))];
    const f = ouvrir(id ? "Modifier l’intervention" : "Nouvelle intervention",
      champ("titre", "Intervention", e.titre, { aide: id ? "" : "Par exemple : vidange, contrôle technique, pneus." }) +
      '<div class="duo">' + champ("date", "Date", e.date, { type: "date", max: jour() }) + champ("km", "Kilométrage", e.km, { mode: "numeric" }) + "</div>" +
      '<div class="duo">' + champ("garage", "Garage", e.garage, { liste: "garages" }) + champ("prix", "Prix en euros", e.prix == null ? "" : String(e.prix).replace(".", ","), { mode: "decimal", aide: "0 si c’était gratuit." }) + "</div>" +
      '<datalist id="garages">' + garages.map(g => '<option value="' + h(g) + '">').join("") + "</datalist>" +
      zone("notes", "Notes", e.notes) +
      (possibles.length ? "<fieldset><legend>Échéances à recalculer</legend><p class=\"aide\">Cocher ce qui a vraiment été fait ou changé. L’échéance repartira de cette date et de ce kilométrage.</p>" +
        possibles.map(x => '<label class="choix"><input type="checkbox" name="ech" value="' + h(x.id) + '"' + (e.echeances.includes(x.id) ? " checked" : "") + "><span>" + h(x.nom) + "</span></label>").join("") + "</fieldset>" : ""),
      async f => {
        const titre = f.titre.value.trim(), km = L.lireEntier(f.km.value), prix = L.lirePrix(f.prix.value), date = f.date.value;
        if (!titre) return "Indiquer l’intervention.";
        if (!L.dateValide(date)) return "Indiquer la date.";
        if (date > jour()) return "Cette date est dans le futur. Le carnet est réservé à ce qui a déjà été fait.";
        if (km === undefined) return "Le kilométrage n’est pas lisible. Écrire seulement des chiffres.";
        if (prix === undefined) return "Le prix n’est pas lisible. Exemple : 89,90.";
        const nouveau = { ...e, id: id || L.nouvelId(), titre, date, km, prix, garage: f.garage.value.trim(), notes: f.notes.value.trim(),
          echeances: [...e.echeances.filter(x => !possibles.some(p => p.id === x)), ...[...f.querySelectorAll("[name=ech]:checked")].map(c => c.value)] };
        const conflit = L.incoherenceKm(nouveau, donnees.carnet);
        if (conflit) { if (!await confirmer("Vérifier le kilométrage", fKm(km) + " au " + fDate(date) + " ne colle pas avec « " + conflit.titre + " » : " + fKm(conflit.km) + " au " + fDate(conflit.date) + ".", "Enregistrer quand même")) return false; }
        else if (km != null && km > donnees.km.valeur + 30000 && !await confirmer("Vérifier le kilométrage", fKm(km) + ", c’est beaucoup plus que le dernier relevé (" + fKm(donnees.km.valeur) + ").", "C’est bien ça")) return false;
        let compteur = false;
        if (!modifier(d => {
          if (id) d.carnet[d.carnet.findIndex(x => x.id === id)] = nouveau; else d.carnet.push(nouveau);
          if (km != null && km > d.km.valeur && (!d.km.date || date >= d.km.date)) { d.km = { valeur: km, date }; compteur = true; }
        })) return false;
        const suites = nouveau.echeances.map(x => parId(donnees.echeances, x)).filter(x => x && x.mode === "repete").map(x => {
          const c = L.calculer(x, donnees, jour());
          return x.nom + " : " + (c.statut === "inconnu" ? c.manque.join(", ") + " à renseigner" : "prochaine " + [c.date ? "le " + fDate(c.date) : "", c.km != null ? "à " + fKm(c.km) : ""].filter(Boolean).join(" ou "));
        });
        dire(["Intervention enregistrée.", ...suites, compteur ? "Compteur mis à jour : " + fKm(km) + "." : ""].filter(Boolean).join("\n"));
      });
    // Coche les échéances reconnues dans le texte, sauf si elles ont été choisies à la main.
    let choisi = !!id;
    f.addEventListener("change", ev => { if (ev.target.name === "ech") choisi = true; });
    f.titre.addEventListener("input", () => {
      if (choisi) return;
      const p = L.proposer(f.titre.value, donnees.echeances);
      f.querySelectorAll("[name=ech]").forEach(c => { c.checked = p.includes(c.value); });
    });
  }

  function fenetreEcheance(id) {
    const e = id ? parId(donnees.echeances, id) : { nom: "", mode: "repete", mois: null, tousKm: null, date: null, km: null, base: null, note: "" };
    if (!e) return;
    const b = e.base || {}, enCarnet = id ? L.derniereFois({ ...e, base: null }, donnees.carnet) : null;
    const f = ouvrir(id ? "Modifier l’échéance" : "Nouvelle échéance",
      champ("nom", "Nom", e.nom) +
      '<fieldset><legend>Type d’échéance</legend><label class="choix"><input type="radio" name="mode" value="repete"' + (e.mode === "repete" ? " checked" : "") + '><span>Entretien qui revient régulièrement</span></label><label class="choix"><input type="radio" name="mode" value="fixe"' + (e.mode === "fixe" ? " checked" : "") + "><span>Date ou kilométrage fixe</span></label></fieldset>" +
      '<div data-mode="repete"><div class="duo">' + champ("mois", "Tous les… mois", e.mois, { mode: "numeric", aide: "12 pour un an." }) + champ("tousKm", "Tous les… km", e.tousKm, { mode: "numeric" }) + "</div>" +
      '<p class="aide">Les intervalles conseillés sont dans le carnet d’entretien Citroën ; le garagiste peut aussi les donner.</p>' +
      "<fieldset><legend>Dernière fois, si elle n’est pas dans le carnet</legend>" + (enCarnet ? '<p class="aide">D’après le carnet : le ' + fDate(enCarnet.date) + (enCarnet.km != null ? " à " + fKm(enCarnet.km) : "") + ".</p>" : "") +
      '<div class="duo">' + champ("baseDate", "Date", b.date, { type: "date", max: jour() }) + champ("baseKm", "Kilométrage", b.km, { mode: "numeric" }) + "</div>" + champ("baseNote", "Précision", b.note, { aide: "Par exemple « à confirmer »." }) + "</fieldset></div>" +
      '<div data-mode="fixe"><div class="duo">' + champ("date", "Date limite", e.date, { type: "date" }) + champ("km", "Kilométrage limite", e.km, { mode: "numeric" }) + "</div></div>" +
      zone("note", "Notes", e.note),
      async f => {
        const nom = f.nom.value.trim(), mode = f.mode.value;
        const n = { mois: L.lireEntier(f.mois.value), tousKm: L.lireEntier(f.tousKm.value), km: L.lireEntier(f.km.value), baseKm: L.lireEntier(f.baseKm.value) };
        if (!nom) return "Donner un nom à l’échéance.";
        if (Object.values(n).includes(undefined)) return "Un nombre n’est pas lisible. Écrire seulement des chiffres.";
        if (n.mois > 600) return "L’intervalle est en mois : 600 au maximum.";
        if ([f.date, f.baseDate].some(c => c.validity.badInput || (c.value && !L.dateValide(c.value)))) return "Une date est incomplète.";
        if (mode === "repete" && f.baseDate.value > jour()) return "La dernière fois ne peut pas être dans le futur.";
        const baseVide = !f.baseDate.value && n.baseKm == null;
        const nouveau = { ...e, id: id || L.nouvelId(), nom, mode, mois: n.mois || null, tousKm: n.tousKm || null, date: f.date.value || null, km: n.km,
          base: baseVide ? null : { date: f.baseDate.value || null, km: n.baseKm, note: f.baseNote.value.trim() }, note: f.note.value.trim() };
        if (!modifier(d => {
          if (id) d.echeances[d.echeances.findIndex(x => x.id === id)] = nouveau; else d.echeances.push(nouveau);
          if (id === "garantie" && mode === "fixe") d.voiture.garantie = nouveau.date;
        })) return false;
        dire("Échéance enregistrée.");
      },
      id ? { supprimer: async () => await confirmer("Supprimer cette échéance ?", "« " + e.nom + " » ne sera plus suivie. Les interventions du carnet restent en place.", "Supprimer", true) && modifier(d => { d.echeances = d.echeances.filter(x => x.id !== id); }) } : {});
    const montrer = () => f.querySelectorAll("[data-mode]").forEach(z => { z.hidden = z.dataset.mode !== f.mode.value; });
    f.addEventListener("change", montrer);
    montrer();
  }

  function fenetreNote(id) {
    const p = id ? parId(donnees.pense, id) : { type: "Bruit", texte: "", date: jour(), groupe: "", regle: false };
    if (!p) return;
    const types = ["Bruit", "Voyant", "Question", "À vérifier", "Autre"];
    if (p.type && !types.includes(p.type)) types.push(p.type);
    ouvrir(id ? "Modifier le pense-bête" : "Nouveau pense-bête",
      '<label class="champ"><span>Type</span><select name="type">' + types.map(t => "<option" + (t === p.type ? " selected" : "") + ">" + h(t) + "</option>").join("") + "</select></label>" +
      zone("texte", "Description", p.texte) + champ("date", "Noté le", p.date, { type: "date" }) +
      champ("groupe", "Pour quel rendez-vous ?", p.groupe, { liste: "groupes", aide: "Facultatif. Les pense-bêtes d’un même rendez-vous sont regroupés." }) +
      '<datalist id="groupes">' + [...new Set(donnees.pense.map(x => x.groupe).filter(Boolean))].map(g => '<option value="' + h(g) + '">').join("") + "</datalist>" +
      '<label class="choix"><input type="checkbox" name="regle"' + (p.regle ? " checked" : "") + "><span>Réglé</span></label>",
      async f => {
        const texte = f.texte.value.trim();
        if (!texte) return "Écrire une description.";
        if (f.date.validity.badInput) return "La date est incomplète.";
        const nouveau = { ...p, id: id || L.nouvelId(), type: f.type.value, texte, date: f.date.value || null, groupe: f.groupe.value.trim(), regle: f.regle.checked };
        if (!modifier(d => { if (id) d.pense[d.pense.findIndex(x => x.id === id)] = nouveau; else d.pense.push(nouveau); })) return false;
        dire("Pense-bête enregistré.");
      },
      id ? { supprimer: async () => await confirmer("Supprimer ce pense-bête ?", "« " + p.texte + " »", "Supprimer", true) && modifier(d => { d.pense = d.pense.filter(x => x.id !== id); }) } : {});
  }

  function fenetreVoiture() {
    const v = donnees.voiture;
    const textes = [["modele", "Modèle"], ["version", "Version"], ["norme", "Norme"], ["energie", "Énergie"], ["couleur", "Couleur"], ["puissance", "Puissance fiscale"]];
    const dates = [["miseEnCirculation", "Mise en circulation"], ["achat", "Achetée le"], ["garantie", "Garantie vendeur jusqu’au"]];
    ouvrir("Ma voiture", textes.map(([n, l]) => champ(n, l, v[n])).join("") + dates.map(([n, l]) => champ(n, l, v[n], { type: "date" })).join(""), async f => {
      if (dates.some(([n]) => f[n].validity.badInput)) return "Une date est incomplète.";
      if (!modifier(d => {
        for (const [n] of textes) d.voiture[n] = f[n].value.trim();
        for (const [n] of dates) d.voiture[n] = f[n].value || null;
        const g = parId(d.echeances, "garantie");
        if (g && g.mode === "fixe") g.date = d.voiture.garantie;
      })) return false;
      dire("Voiture mise à jour.");
    });
  }

  // ---------- Fichiers ----------
  function telecharger(contenu, nom, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([contenu], { type }));
    a.download = nom;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  async function exporter() {
    if (blocage) { dire("Sauvegarde impossible : les données n’ont pas pu être lues."); return; }
    const nom = "carnet-c3-sauvegarde-" + jour() + ".json";
    const copie = { ...donnees, derniereSauvegarde: jour(), rappelReporteAu: null };
    const contenu = L.exporter(copie);
    // Sur iPhone, la feuille de partage permet « Enregistrer dans Fichiers ».
    const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    let partage = false;
    if (iphone && navigator.canShare) {
      const fichier = new File([contenu], nom, { type: "application/json" });
      if (navigator.canShare({ files: [fichier] })) {
        try { await navigator.share({ files: [fichier] }); partage = true; }
        catch (e) { if (e.name === "AbortError") { dire("Sauvegarde annulée."); return; } }
      }
    }
    if (!partage) telecharger(contenu, nom, "application/json");
    modifier(d => { d.derniereSauvegarde = jour(); d.rappelReporteAu = null; });
    dire(partage ? "Sauvegarde transmise." : "Sauvegarde créée : « " + nom + " », dans les téléchargements.");
  }
  function importer() {
    const choix = document.createElement("input");
    choix.type = "file"; // sans filtre : certains téléphones grisent les fichiers .json
    choix.hidden = true;
    choix.id = "fichier-import";
    const ancien = $("#fichier-import");
    if (ancien) ancien.remove();
    choix.onchange = async () => {
      const fichier = choix.files[0];
      choix.remove();
      if (!fichier) return;
      let lu;
      try { lu = L.importer(await fichier.text()); }
      catch (e) { dire(e.message + "\nRien n’a été changé."); return; }
      const ok = await confirmer("Remplacer les données de ce téléphone ?",
        "La sauvegarde contient " + pluriel(lu.carnet.length, "intervention", "interventions") + ", " + pluriel(lu.echeances.length, "échéance", "échéances") + " et " + pluriel(lu.pense.length, "pense-bête", "pense-bêtes") + ", à " + fKm(lu.km.valeur) + (lu.derniereSauvegarde ? ". Elle date du " + fDate(lu.derniereSauvegarde) : "") +
        ".\nLe téléphone contient " + pluriel(donnees.carnet.length, "intervention", "interventions") + ". Il sera possible de revenir en arrière.", "Remplacer");
      if (!ok) return;
      try {
        const actuel = localStorage.getItem(CLE);
        if (actuel) localStorage.setItem(CLE_AVANT_IMPORT, actuel);
        localStorage.setItem(CLE, JSON.stringify({ ...lu, kmDemande: true }));
      } catch (e) { dire("L’import a échoué : la mémoire du téléphone est peut-être pleine. Rien n’a été changé."); return; }
      blocage = "";
      charger();
      afficher();
      dire("Sauvegarde importée.");
    };
    document.body.append(choix);
    choix.click();
  }
  async function annulerImport() {
    if (!await confirmer("Revenir en arrière ?", "Les données d’avant le dernier import remplaceront celles affichées maintenant.", "Revenir en arrière")) return;
    try {
      const avant = localStorage.getItem(CLE_AVANT_IMPORT);
      if (!avant) return;
      localStorage.setItem(CLE_AVANT_IMPORT, localStorage.getItem(CLE));
      localStorage.setItem(CLE, avant);
    } catch (e) { dire("Le retour en arrière a échoué."); return; }
    blocage = "";
    charger();
    afficher();
    dire("Données précédentes rétablies.");
  }

  // ---------- Boutons ----------
  const ACTIONS = {
    km: () => fenetreKm(false),
    intervention: id => fenetreIntervention(id),
    "supprimer-intervention": async id => {
      const e = parId(donnees.carnet, id);
      if (e && await confirmer("Supprimer cette intervention ?", "« " + e.titre + " » du " + fDate(e.date) + ". Les échéances liées seront recalculées.", "Supprimer", true) &&
        modifier(d => { d.carnet = d.carnet.filter(x => x.id !== id); })) dire("Intervention supprimée.");
    },
    echeance: id => fenetreEcheance(id),
    agenda: id => {
      const e = parId(donnees.echeances, id), c = e && L.calculer(e, donnees, jour());
      if (!c || !c.date) return;
      telecharger(L.fichierAgenda(c, new Date()), "c3-" + e.id.replace(/[^\w-]/g, "") + "-" + c.date + ".ics", "text/calendar;charset=utf-8");
      dire("Ouvrir le fichier téléchargé pour l’ajouter à l’agenda. Si l’échéance change, il faudra l’ajouter de nouveau.");
    },
    note: id => fenetreNote(id),
    regler: id => modifier(d => { const p = parId(d.pense, id); p.regle = !p.regle; }),
    voiture: fenetreVoiture,
    exporter, importer,
    "annuler-import": annulerImport,
    "plus-tard": () => modifier(d => { d.rappelReporteAu = L.ajouterJours(jour(), 3); }),
    "mettre-a-jour": () => { if (nouvelleVersion) nouvelleVersion.postMessage("activer"); }
  };
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-action]");
    if (b) ACTIONS[b.dataset.action](b.dataset.id);
  });
  addEventListener("hashchange", () => { if (question.open) question.close(); if (fenetre.open) fenetre.close(); afficher(); });
  // L'appli ouverte deux fois : on reprend toujours les dernières données enregistrées.
  addEventListener("storage", e => { if (e.key === CLE && e.newValue) { charger(); afficher(); } });
  // Retour dans l'appli un autre jour : les couleurs doivent suivre la date.
  let jourAffiche = jour();
  document.addEventListener("visibilitychange", () => { if (!document.hidden && jour() !== jourAffiche) { jourAffiche = jour(); afficher(); } });

  // ---------- Démarrage ----------
  charger();
  afficher();
  if (!donnees.kmDemande && !blocage) fenetreKm(true);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  if ("serviceWorker" in navigator) {
    const deja = !!navigator.serviceWorker.controller;
    let recharge = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (deja && !recharge) { recharge = true; location.reload(); } });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(reg => {
      const prete = sw => { if (navigator.serviceWorker.controller) { nouvelleVersion = sw; bandeaux(); } };
      const suivre = sw => { if (sw) sw.addEventListener("statechange", () => { if (sw.state === "installed") prete(sw); }); };
      if (reg.waiting) prete(reg.waiting);
      suivre(reg.installing);
      reg.addEventListener("updatefound", () => suivre(reg.installing));
      reg.update().catch(() => {}); // cherche une nouvelle version à chaque ouverture
      document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
  }
})();
