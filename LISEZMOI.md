# Carnet de ma C3

Petite appli web pour suivre l'entretien d'une voiture. Sans serveur ni compte : les données restent sur le téléphone.

| Fichier | Rôle |
| --- | --- |
| `index.html`, `style.css` | la page et son apparence |
| `app.js` | les écrans et les boutons |
| `logique.js` | les calculs (échéances, coûts, agenda, sauvegarde) |
| `papiers.js` | les photos de documents, rangées sur le téléphone (IndexedDB) |
| `donnees.js` | les données de départ, utilisées à la première ouverture seulement |
| `sw.js` | le fonctionnement hors connexion |
| `tests/` | les vérifications automatiques : `node --test tests/*.test.js` |

## Avant de publier une modification

1. Lancer les tests.
2. Augmenter le numéro de `CACHE` dans `sw.js`, et `VERSION` dans `app.js`. Les téléphones se mettent alors à jour tout seuls ; sans cela, ils gardent l'ancienne version.
3. Ne jamais changer `CLE` dans `app.js` : c'est là que sont rangées les données. Pareil pour `BASE` dans `papiers.js` (les photos).
4. Ce dépôt est public : aucune plaque, aucun numéro de série, aucune facture, aucune sauvegarde `.json`, aucune photo de document.
