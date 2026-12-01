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

## Paillasse et interface

- **Pièces à bornes + câbles** (pas de breadboard à grille) : c'est ainsi qu'on travaille au labo
  (fiches bananes empilables). Plusieurs câbles peuvent arriver sur une même borne. Un **bornier**
  (4 bornes reliées) sert de nœud.
- **Échelle 1 de la paillasse** : le `viewBox` suit la taille réelle du conteneur (1 unité = 1 px,
  zoom 50–130 %). Avec un viewBox fixe, les bornes devenaient trop petites pour être cliquées
  (constaté au test dans le navigateur).
- **Réglages dans un « dock »** sous la paillasse (alimentations, appareils) plutôt que de petits
  boutons dans le SVG : plus lisible et plus accessible au clavier.
- **Les résistances de l'armoire n'affichent que leur code couleur**, jamais leur valeur
  (ni dans l'infobulle, ni dans l'inspecteur).
- **Potentiomètre sans graduation** : le curseur se règle « à l'aveugle » et se mesure.
- **Rendu de Recharts chargé à la demande** (`React.lazy`) : bundle initial 307 kB au lieu de 720 kB.

## Gameplay

- **Vérification obligatoire** : la sortie d'une alimentation ne s'allume que si la signature
  topologique actuelle (hors appareils de mesure) est celle qui a été vérifiée.
- **Recâblage sous tension** : modifier la topologie après vérification invalide la vérification
  (il faudra la refaire pour rallumer) et affiche un avertissement, mais **ne coupe pas la source**.
  Au départ je coupais la source automatiquement, mais un ampèremètre branché en parallèle change
  la topologie réduite, donc la source était coupée *avant* que le fusible puisse fondre : le scénario
  pédagogique central du cahier des charges devenait impossible.
- **Fluke : borne A = borne mA** (calibres 60 mA / 400 mA, fusible 440 mA). Avec une borne 10 A, un
  ampèremètre en parallèle sur une Topward limitée à 1 A ne faisait pas fondre le fusible
  (physiquement exact, mais contraire au scénario demandé). Tous les courants des labos sont ≤ 200 mA.
  Le Wavetek garde un calibre 10 A.
- **Correction d'une mesure** : on cherche sur la paillasse l'appareil qui mesure *réellement* la
  grandeur demandée (voltmètre aux bornes des bons nœuds, ampèremètre en série dans la branche :
  chaîne de nœuds de degré 2). L'appareil doit être **branché au moment de la saisie**. La réponse est
  validée si l'intervalle contient la valeur affichée (tolérance 1e-4·ΔX pour l'aiguille pile sur une
  graduation) et si ΔX est exactement 1 digit (digital) ou ½ graduation (analogique, avec Xmin et Xmax
  sur des graduations).
- **Repli de localisation** : si le montage complet ne correspond pas au schéma, on essaie quand même
  chaque pièce compatible (utile pour mesurer une résistance isolée sans monter les autres).
- **Compétences** (badge acquis une fois pour toutes) :
  courant / tension / résistance = une question de ce type réussie **du premier coup**, avec le
  **calibre adapté** et **aucun incident** (fusible, disjoncteur, ampoule) pendant la manipulation ;
  montage = toutes les manipulations du labo qui exigent une vérification, validées du premier coup.
- **QCM** : les propositions sont mélangées une fois pour toutes à la génération (graine fixe), pour
  que la bonne réponse ne soit pas toujours la première.
- **Pas de pénalité de score chiffrée** : le cahier des charges parle de compétences, pas de points.
  Les incidents sont comptés par manipulation et affichés dans l'onglet Compétences.

## Contenu des labos

- Les JSON des labos ont été **générés par un script Python** (dans mon espace de travail
  temporaire) pour garder des coordonnées de schéma cohérentes. **Les JSON sont la source de vérité** ;
  le script n'est pas versionné pour éviter deux sources concurrentes.
- **Labos 1 à 4 jouables** (20 manipulations) ; **5 à 10** : schémas et questions présents,
  marqués « À venir » (non testés en jeu, mais validés structurellement par les tests).
- Valeurs choisies quand l'énoncé ne les donnait pas : labo 6b (R1 = 1 kΩ, R2 = 2,2 kΩ, R3 = 470 Ω),
  labo 7a (100 Ω + 220 Ω sous 10 V), ampoule 6 V – 0,1 A partout.
- La résistance de 5 Ω (labo 7, amont/aval) a été ajoutée à l'armoire, en plus des valeurs listées.
