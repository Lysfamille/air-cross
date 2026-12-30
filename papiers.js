/* « Mes papiers » : photos des documents, rangées dans IndexedDB, uniquement sur ce téléphone.
   Rien n'est jamais envoyé en ligne. Séparé des données du carnet : une panne ici ne touche pas le carnet.
   Chaque écriture est « tout ou rien » : si elle échoue, l'état précédent reste intact. */
(function (racine) {
  "use strict";
  // Ne JAMAIS changer ce nom : c'est l'adresse des photos sur le téléphone.
  const BASE = "carnet-de-ma-c3-papiers";
  const TYPES = ["Contrôle technique", "Plan d’entretien", "Facture", "Autre"];
  const SURFACE_MAX = 5.5e6, COTE_MAX = 4000, QUALITE = 0.82; // environ 230 points par pouce pour une page A4
  const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

  const DEPART = [
    { id: "doc-ct", titre: "Contrôle technique du 15/04/2026", type: TYPES[0], date: "2026-04-15", note: "", intervention: "h4", pages: [] },
    { id: "doc-plan", titre: "Plan d’entretien Citroën", type: TYPES[1], date: null, note: "", intervention: null, pages: [] },
    { id: "doc-spoticar", titre: "Fiche Spoticar SAVRA", type: TYPES[3], date: null, note: "", intervention: "h3", pages: [] }
  ];

  // ---------- Base de données ----------
  let connexion = null;
  function ouvrir() {
    if (!connexion) connexion = new Promise((ok, ko) => {
      const r = indexedDB.open(BASE, 2);
      r.onupgradeneeded = e => {
        if (e.oldVersion < 1) { // première ouverture
          const docs = r.result.createObjectStore("documents", { keyPath: "id" });
          r.result.createObjectStore("pages", { keyPath: "id" });
          DEPART.forEach((d, i) => docs.put({ ...d, cree: i }));
        } else if (e.oldVersion < 2) { // emplacement ajouté ensuite : les documents présents ne sont pas touchés
          const docs = r.transaction.objectStore("documents"), deja = docs.get(DEPART[2].id);
          deja.onsuccess = () => { if (!deja.result) docs.put({ ...DEPART[2], cree: 2 }); };
        }
      };
      r.onsuccess = () => {
        const db = r.result;
        db.onversionchange = () => { db.close(); connexion = null; };
        db.onclose = () => { connexion = null; };
        ok(db);
      };
      r.onerror = () => ko(r.error);
    }).catch(e => { connexion = null; throw e; });
    return connexion;
  }
  /* L'iPhone coupe parfois la connexion en arrière-plan : on rouvre et on réessaie une fois. */
  async function transaction(mode, action, deuxieme) {
    const db = await ouvrir();
    try {
      return await new Promise((ok, ko) => {
        const t = db.transaction(["documents", "pages"], mode);
        let resultat, erreur;
        t.oncomplete = () => ok(resultat && "result" in resultat ? resultat.result : undefined);
        t.onabort = () => ko(erreur || t.error || new Error("Écriture interrompue"));
        try { resultat = action(t.objectStore("documents"), t.objectStore("pages")); }
        catch (e) { erreur = e; t.abort(); }
      });
    } catch (e) {
      if (deuxieme || !/InvalidStateError|UnknownError/.test(e.name)) throw e;
      try { db.close(); } catch (x) { /* déjà fermée */ }
      connexion = null;
      return transaction(mode, action, true);
    }
  }
  const liste = async () => (await transaction("readonly", d => d.getAll())).sort((a, b) => a.cree - b.cree);
  async function lirePage(id) {
    const p = await transaction("readonly", (d, pages) => pages.get(id));
    if (!p) throw new Error("Photo introuvable");
    return new Blob([p.data], { type: "image/jpeg" });
  }

  function placeManque() { const e = new Error("Place insuffisante"); e.name = "QuotaExceededError"; return e; }
  async function verifierPlace(octets) {
    if (!octets || !navigator.storage || !navigator.storage.estimate) return;
    let e;
    try { e = await navigator.storage.estimate(); } catch (x) { return; }
    if (e.quota && e.quota - e.usage < octets * 1.2) throw placeManque();
  }
  /* nouvelles : pages à écrire [{ id, data }]. Les pages retirées du document sont supprimées dans la même opération. */
  async function enregistrer(doc, nouvelles) {
    await verifierPlace(nouvelles.reduce((s, p) => s + p.data.byteLength, 0));
    await transaction("readwrite", (docs, pages) => {
      const r = docs.get(doc.id);
      r.onsuccess = () => {
        const gardees = new Set(doc.pages.map(p => p.id));
        for (const p of (r.result ? r.result.pages : [])) if (!gardees.has(p.id)) pages.delete(p.id);
      };
      for (const p of nouvelles) pages.put({ id: p.id, data: p.data });
      docs.put(doc);
    });
  }
  const supprimer = doc => transaction("readwrite", (docs, pages) => { doc.pages.forEach(p => pages.delete(p.id)); docs.delete(doc.id); });

  // ---------- Photos ----------
  function reduire(image, surface, cote) {
    const l = image.naturalWidth, h = image.naturalHeight;
    const k = Math.min(1, Math.sqrt(surface / (l * h)), cote / Math.max(l, h));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(l * k));
    c.height = Math.max(1, Math.round(h * k));
    const x = c.getContext("2d");
    x.fillStyle = "#fff";
    x.fillRect(0, 0, c.width, c.height);
    x.imageSmoothingQuality = "high";
    x.drawImage(image, 0, 0, c.width, c.height);
    return new Promise((ok, ko) => c.toBlob(async b => {
      c.width = c.height = 0; // rend la mémoire tout de suite (iPhone)
      if (b) ok(await b.arrayBuffer()); else ko(new Error("Photo illisible"));
    }, "image/jpeg", QUALITE));
  }
  /* Redresse et allège la photo. La recréer retire aussi le lieu et l'appareil cachés dans le fichier. */
  async function preparer(fichier) {
    const url = URL.createObjectURL(fichier), image = new Image();
    try {
      image.src = url;
      await image.decode();
      const data = await reduire(image, SURFACE_MAX, COTE_MAX);
      const mini = await reduire(image, 90000, 480);
      return { id: nouvelId(), data, mini, poids: data.byteLength, rot: 0 };
    } finally { URL.revokeObjectURL(url); }
  }

  // ---------- Sauvegarde ----------
  const enBase64 = data => new Promise((ok, ko) => {
    const l = new FileReader();
    l.onload = () => ok(l.result.slice(l.result.indexOf(",") + 1));
    l.onerror = () => ko(l.error);
    l.readAsDataURL(new Blob([data]));
  });
  function depuisBase64(t) {
    const s = atob(t), o = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
    return o.buffer;
  }
  const estJpeg = b => { const o = new Uint8Array(b, 0, Math.min(3, b.byteLength)); return o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff; };
  /* Renvoie des morceaux de texte JSON, pour ne pas fabriquer une seule chaîne géante. */
  async function exporter() {
    const morceaux = ['{"version":1,"documents":['];
    const docs = await liste();
    for (let i = 0; i < docs.length; i++) {
      const { pages, ...infos } = docs[i];
      morceaux.push((i ? "," : "") + JSON.stringify(infos).slice(0, -1) + ',"pages":[');
      for (let j = 0; j < pages.length; j++) {
        const blob = await lirePage(pages[j].id);
        morceaux.push((j ? "," : "") + '{"id":' + JSON.stringify(pages[j].id) + ',"rot":' + pages[j].rot + ',"mini":"' + await enBase64(pages[j].mini) + '","image":"' + await enBase64(blob) + '"}');
      }
      morceaux.push("]}");
    }
    morceaux.push("]}");
    return morceaux;
  }
  /* Vérifie toutes les photos d'une sauvegarde AVANT d'écrire quoi que ce soit. */
  function verifier(brut) {
    if (brut == null) return null; // ancienne sauvegarde, sans photos
    const abime = () => new Error("Le fichier est abîmé : une photo ou un document est illisible.");
    if (typeof brut !== "object" || !Array.isArray(brut.documents)) throw abime();
    if (brut.version !== 1) throw new Error("Ces photos viennent d’une version plus récente de l’appli. Il faut d’abord mettre l’appli à jour.");
    const texte = v => typeof v === "string" ? v : "";
    return brut.documents.map((d, i) => {
      if (!d || typeof d !== "object" || !texte(d.id) || !Array.isArray(d.pages)) throw abime();
      return {
        id: d.id, titre: texte(d.titre) || "Document", type: TYPES.includes(d.type) ? d.type : "Autre",
        date: racine.Logique.dateValide(d.date) ? d.date : null, note: texte(d.note), intervention: texte(d.intervention) || null,
        cree: typeof d.cree === "number" ? d.cree : i,
        pages: d.pages.map(p => {
          let data, mini;
          try { data = depuisBase64(p.image); mini = depuisBase64(p.mini); } catch (e) { throw abime(); }
          if (!texte(p.id) || !estJpeg(data) || !estJpeg(mini)) throw abime();
          return { id: p.id, data, mini, poids: data.byteLength, rot: [90, 180, 270].includes(p.rot) ? p.rot : 0 };
        })
      };
    });
  }
  /* Décide quoi écrire sans jamais perdre une photo déjà présente :
     si les deux versions d'un document ont des photos différentes, on garde les deux. */
  function planFusion(presents, importes) {
    const plan = [];
    for (const d of importes) {
      const actuel = presents.find(x => x.id === d.id);
      const ids = d.pages.map(p => p.id);
      if (!actuel || actuel.pages.every(p => ids.includes(p.id))) { plan.push(d); continue; }
      if (!ids.length || ids.every(id => actuel.pages.some(p => p.id === id))) continue; // le téléphone a déjà tout
      const id = d.id + "~" + ids.join(".");
      if (!presents.some(x => x.id === id))
        plan.push({ ...d, id, titre: d.titre + " (sauvegarde)", pages: d.pages.map(p => ({ ...p, id: id + "~" + p.id })) });
    }
    return plan;
  }
  async function importer(documents) {
    const plan = planFusion(await liste(), documents);
    const pagesPlan = plan.flatMap(d => d.pages);
    await verifierPlace(pagesPlan.reduce((s, p) => s + p.poids, 0));
    await transaction("readwrite", (docs, pages) => {
      for (const p of pagesPlan) pages.put({ id: p.id, data: p.data });
      for (const d of plan) docs.put({ ...d, pages: d.pages.map(({ data, ...p }) => p) });
    });
  }

  const messageErreur = e => e && e.name === "QuotaExceededError"
    ? "La place manque sur le téléphone : rien n’a été enregistré, et les documents déjà présents sont intacts. Libérer de la place puis réessayer."
    : "L’enregistrement a échoué : les documents déjà présents sont intacts. Réessayer, ou fermer puis rouvrir l’appli.";

  const Papiers = { TYPES, nouvelId, liste, lirePage, enregistrer, supprimer, preparer, exporter, verifier, planFusion, importer, messageErreur };
  racine.Papiers = Papiers;
  if (typeof module !== "undefined") module.exports = Papiers;
})(typeof self !== "undefined" ? self : globalThis);
