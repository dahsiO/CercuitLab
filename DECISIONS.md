# Décisions de conception

Journal des choix faits en autonomie, avec leur justification.

## Outillage

- **Versions** : React 18.3, Zustand 5, Recharts 2.15, Vite 8, Vitest 5, TypeScript 5.7.
  Vite/Vitest ont été montés aux dernières versions car les versions 6/3 remontaient
  des vulnérabilités `npm audit` (dont une critique dans `tinypool`).
- **Binaires natifs sous Windows** : la config npm globale contient `os=linux`, ce qui fait
  installer les binaires Linux de rolldown/esbuild. Le projet a été installé avec
  `npm i --os=win32 --cpu=x64`. Je n'ai pas modifié la config globale (elle n'est pas à moi).
  Voir README, section « Dépannage ».

## Moteur

- **Fils et interrupteurs fermés = fusion de nœuds** (Union-Find) plutôt que de petites
  résistances : résultat exact, aucun problème de conditionnement, et les boucles de fils ne
  rendent pas la matrice singulière.
- **Une masse par composante connexe** (borne − de la première source, sinon le premier nœud)
  + une conductance de fuite GMIN = 1e-12 S sur chaque nœud : un circuit ouvert ou une partie
  isolée ne rend jamais la matrice singulière. Effet sur les mesures : < 1e-9 en relatif.
- **Sources réelles** (piles, f.é.m. + r) : modèle de Norton (pas de variable MNA en plus).
- **Limitation de courant des alimentations** : passage CV → CC par itération (comme une vraie
  alimentation de labo). Une Topward court-circuitée débite donc sa limite sous 0 V au lieu de
  rendre le circuit insoluble. Une source *idéale* sans limite court-circuitée → `ok = false`.
- **Ampoule** : 6 V – 100 mA, filament à 2500 °C au point nominal. R0 et k sont calibrés pour
  respecter ce point. Point fixe amorti (facteur 0,5) sur la température : convergence garantie,
  car |dT/dT| < 0,6 au point fixe. Elle grille au-delà de 1,3 × U_nom (7,8 V).
- **Circuit à deux sources des tests** : les valeurs de référence imposées (1,433 / 1,033 / 0,4 mA
  et 2,244 / 0,978 / 1,266 mA) ne sont obtenues que si E2 est branchée « en opposition » par
  rapport au nœud commun (borne + de E2 à la masse). J'ai vérifié à la main que ce câblage donne
  bien ces valeurs ; c'est celui des tests et des labos.

## Appareils de mesure

- **Un appareil est une pièce de la paillasse** avec ses vraies bornes (COM, VΩ, A…). Le joueur
  le câble comme le reste. Un mauvais branchement est donc *physiquement* faux : la borne A est
  toujours reliée au shunt, quel que soit le mode, comme sur un vrai multimètre.
- **« Un digit de moins »** : le Fluke est modélisé à 60 000 points (ex. 9,000 V sur 60 V) et le
  Wavetek à 2000 points (9,00 V sur 20 V).
- **Protection** : le fusible d'un multimètre digital fond si le courant dans le shunt dépasse le
  calibre (calibre manuel) ou le calibre max de 10 A (calibre auto, ou borne A utilisée hors du
  mode A). Le disjoncteur de l'Avometer saute à 120 % de la pleine échelle (en V comme en A).
- **Voltmètre analogique** : une borne par calibre (3, 15, 30 V) et un équipage mobile de 1 mA.
  Les résistances série sont modélisées individuellement, donc tout câblage donne la bonne physique.
- **Avometer** : modes V et A seulement ; l'ohmmètre analogique (échelle non linéaire) n'est pas
  simulé (voir TODO).
- **Mode idéal** : voltmètre infini (non injecté), ampèremètre de 1 µΩ. Le fusible fond quand même
  si on met l'ampèremètre en parallèle sur une source.
- **Ohmmètre** : source de test de 100 µA. Affiche « ERR » dès que la composante connexe mesurée
  contient une source active. Une pile reste « active » : il faut la débrancher.
