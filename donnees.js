/* Données de départ : utilisées UNE SEULE FOIS, à la toute première ouverture.
   Ensuite, seules les données enregistrées sur le téléphone comptent.
   Elles sont au format 1 : logique.js (fonctions versFormat…) y ajoute aussitôt le plan
   d'entretien officiel et la vidange confirmée, exactement comme sur un téléphone déjà rempli.
   Ne jamais écrire ici de plaque, de numéro de série ni de facture. */
(function (racine) {
  "use strict";
  function donneesDepart(aujourdhui) {
    return {
      schema: 1,
      creeLe: aujourdhui,
      derniereSauvegarde: null,
      rappelReporteAu: null,
      kmDemande: false,
      km: { valeur: 24680, date: "2026-04-15" },
      voiture: {
        modele: "Citroën C3 Aircross",
        version: "PureTech 110 S&S Shine",
        norme: "E6.d",
        energie: "Essence",
        couleur: "Rouge",
        puissance: "5 CV",
        miseEnCirculation: "2019-12-30",
        achat: "2026-04-17",
        garantie: "2027-04-17"
      },
      carnet: [
        { id: "h1", date: "2024-01-02", km: 19871, titre: "Contrôle technique", garage: "", prix: null, notes: "", echeances: ["ct"] },
        { id: "h2", date: "2025-09-26", km: 24612, titre: "Contrôle technique", garage: "", prix: null, notes: "", echeances: ["ct"] },
        { id: "h3", date: "2026-04-13", km: 24643, titre: "Courroie de distribution, pneus, filtre à pollen, filtre à air", garage: "", prix: null, notes: "Une ligne de la facture à déchiffrer.", echeances: ["distribution", "filtres", "pneus"] },
        { id: "h4", date: "2026-04-15", km: 24680, titre: "Contrôle technique favorable", garage: "", prix: null, notes: "", echeances: ["ct"] }
      ],
      /* mode "repete" : dernière fois + intervalle.  mode "fixe" : date et/ou km écrits tels quels.
         base = dernière fois connue quand elle n'est pas dans le carnet.
         veille = valable jusqu'à la veille du jour anniversaire (contrôle technique). */
      echeances: [
        { id: "vidange", nom: "Vidange et contrôle de la courroie", mode: "repete", mois: 12, tousKm: 15000,
          base: { date: "2026-04-13", km: 24643, note: "Dernière vidange probable le 13/04/2026, à confirmer." }, note: "" },
        { id: "garantie", nom: "Fin de garantie vendeur", mode: "fixe", date: "2027-04-17", km: null, note: "" },
        { id: "ct", nom: "Contrôle technique", mode: "repete", mois: 24, tousKm: null, veille: true, base: null, note: "" },
        { id: "stellantis", nom: "Fin possible de la prise en charge Stellantis", mode: "fixe", date: "2029-12-30", km: 180000, note: "Conditions à confirmer." },
        { id: "distribution", nom: "Courroie de distribution", mode: "repete", mois: 72, tousKm: 100000, base: null, note: "" },
        { id: "filtres", nom: "Filtres à air et à pollen", mode: "repete", mois: null, tousKm: null, base: null, note: "" },
        { id: "pneus", nom: "Pneus", mode: "repete", mois: null, tousKm: null, base: null, note: "Nombre de pneus changés à préciser." },
        { id: "freins", nom: "Freins", mode: "repete", mois: null, tousKm: null, base: null, note: "" },
        { id: "batterie", nom: "Batterie", mode: "repete", mois: null, tousKm: null, base: null, note: "" },
        { id: "liquide", nom: "Liquide de frein", mode: "repete", mois: null, tousKm: null, base: null, note: "" }
      ],
      pense: [
        { id: "p1", type: "À vérifier", texte: "Frein de stationnement : 19 % pour un minimum de 18 %", date: null, groupe: "Révision, début avril 2027", regle: false },
        { id: "p2", type: "À vérifier", texte: "Antibrouillard avant droit : orientation à régler", date: null, groupe: "Révision, début avril 2027", regle: false },
        { id: "p3", type: "À vérifier", texte: "Batterie : à tester", date: null, groupe: "Révision, début avril 2027", regle: false },
        { id: "p4", type: "Question", texte: "Demander la référence et la norme de l’huile utilisée", date: null, groupe: "Révision, début avril 2027", regle: false }
      ]
    };
  }
  racine.donneesDepart = donneesDepart;
  if (typeof module !== "undefined") module.exports = donneesDepart;
})(typeof self !== "undefined" ? self : globalThis);
