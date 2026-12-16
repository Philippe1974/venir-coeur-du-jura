# Venir sans voiture dans le Cœur du Jura

Module d'information transport de l'Office de tourisme et de commerce Arbois Poligny Salins Cœur du Jura, intégré en iframe sur coeurdujura-tourisme.com (page « Accès et transports »).

Il indique, depuis Paris, Besançon, Dole, Dijon et Lyon, le nombre de trains et de cars pour rejoindre Arbois, Poligny et Salins-les-Bains en semaine, le samedi et le dimanche.

## Fonctionnement

- `build.mjs` télécharge chaque lundi les horaires ouverts (GTFS SNCF et GTFS Mobigo Jura), calcule les liaisons avec `compute.js` et écrit `data.json`.
- `.github/workflows/mise-a-jour.yml` lance ce calcul chaque lundi et peut être lancé à la main (onglet Actions > Mise à jour des horaires > Run workflow).
- `index.html` affiche les données de `data.json`. Si le calcul échoue, l'ancien `data.json` reste en ligne et GitHub envoie un e-mail d'alerte au propriétaire du dépôt.
- `config.js` contient les villes, les gares (codes UIC) et les adresses des sources.

## Sources

- SNCF, horaires TGV, Intercités et TER (licence ODbL) : https://transport.data.gouv.fr/datasets/horaires-sncf
- Région Bourgogne-Franche-Comté, réseau Mobigo (Licence Ouverte) : https://transport.data.gouv.fr/datasets/reseau-de-transport-interurbain-mobigo-en-bourgogne-franche-comte
