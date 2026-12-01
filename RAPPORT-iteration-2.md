# Rapport — CircuitLab, itération 2

## En bref

Tout le périmètre demandé est livré : **mode entraînement** (calcul et labo), **les 10 labos jouables**,
**matériel réaliste** (Topward 3303DS, plaque expérimentale, rhéostat à curseur, platine d'ampoule, ampèremètre
Pekly, code couleur), **sauvegarde de la paillasse** avec reprise au rechargement, **modale maison**,
**annuler / rétablir** et nouvelle règle de la compétence « montage ».
**230 tests au vert** (110 à l'itération 1), build de production OK, aucune erreur dans la console.

La section « Mes retours de test » du cahier des charges était vide : il n'y avait rien de précis à corriger.

## Lancer le projet

```bash
npm install          # sous Windows avec os=linux dans la config npm : npm install --os=win32 --cpu=x64
npm run dev          # puis ouvrir http://localhost:5173
npm test             # 230 tests
npm run build        # types + build de production
python tools/gen_levels.py src/levels   # régénérer les JSON des labos après modification du générateur
```

## Ce qui est fait

### 1. Mode entraînement (carte « Entraînement » du menu)
- Générateur de circuits à 2 sources et 3 résistances E12 (100 Ω – 8,2 kΩ, sources 2 – 12 V), 3 niveaux :
  facile (valeurs rondes), moyen, difficile (sources opposées ou 3 sources). Seuls des circuits jouables sont
  produits (courants entre 0,05 et 50 mA, ¼ W maximum par résistance).
- **Calcul** : saisie de i1, i2, i3 en mA (tolérance 1 %, le signe compte, l'erreur de signe est signalée).
  Choix de la méthode ; en cas d'erreur, **correction détaillée** selon la méthode : équations, étapes, résultat
  (Kirchhoff avec Cramer, superposition source par source, Thévenin vu de la branche commune).
- **Labo** : le même circuit s'ouvre sur la paillasse (Topward + alimentation grise), avec vérification du
  montage et mesure des trois courants **signés selon les flèches** dans le carnet.
- **Statistiques** sauvegardées : circuits réussis par méthode, réussis du premier coup, circuits mesurés au labo.
- **Exercices du syllabus** A.1, A.5, A.12, A.13, A.18, A.28 sélectionnables ; ils redonnent les réponses
  officielles. Pour A.18 et A.28, la topologie décrite était ambiguë : une recherche exhaustive a trouvé la seule
  configuration qui reproduit les réponses (documentée dans DECISIONS.md).

### 2–3. Labos 5 à 10 jouables
| Labo | Contenu |
| ---- | ------- |
| 5 Superposition | 5a deux sources (courants signés) · 5b E2 remplacée par un fil · 5c E1 remplacée par un fil + sommes algébriques · 5d mode réaliste : l'ampèremètre fausse i3, mesure indirecte U3/R3 |
| 6 Kirchhoff | 6a une maille, sources opposées, loi d'Ohm généralisée, somme des tensions · 6b deux mailles : loi des nœuds et deux lois des mailles, « nulles aux erreurs de mesure près » (|Σ| ≤ ΣΔX) |
| 7 Puissance | 7a bilan de puissance · 7b r = f(calibre) de l'ampèremètre, graphique en échelle log · 7c/7d montages amont et aval avec 1 MΩ et 5 Ω |
| 8 Pile | 8a droite U(I), r = −pente · 8b deux piles en série, r = (E − U)/I |
| 9 Adaptation | 9a courbe P(X) en échelle log (le carnet calcule X = U/I et P = U·I), analyse du maximum · 9b méthode U = E/2 et rendement |
| 10 Thévenin | 10a circuit chargé · 10b ETH à vide · 10c RTH sources court-circuitées · 10d générateur équivalent et comparaison de UNG · 10e transfert maximal de puissance · 10f diviseur de tension en charge (expérience 10.3) |

Le moteur a gagné ce qu'il fallait pour ces labos : mesures signées, références entre manipulations (`5b/i1`),
somme algébrique avec tolérance ΣΔX, mode réaliste par manipulation, grandeurs « calibre » et « résistance
interne » d'un appareil, analyse « maximum », transformation « puissance », axe logarithmique, pente signée,
r = (E − U)/I, calibre 600 µA du Fluke.

### 4. Matériel réaliste
- **Topward 3303DS** : afficheurs `09.9` V et `0.17` A (résolution 10 mA), voyants CV/CC, bornes noire (−),
  verte (terre), rouge (+). QCM ajouté au labo 3a sur l'afficheur à 0.00 / 0.01 A.
- **Plaque expérimentale** : 8 bornes indépendantes en 2 rangées (paires noir, jaune, vert, rouge) ; une
  résistance posée entre deux bornes s'y enclenche.
- **Câbles** rouge, noir, bleu ; fiches empilables (plusieurs câbles par borne).
- **Rhéostat à curseur** (tube bobiné, curseur glissé à la souris) pour le 55 Ω et le 10 Ω – 2 A ;
  avertissement de surchauffe au-delà de 2 A.
- **Platine d'ampoule** transparente, douille au centre, bornes rouge et noire.
- **Calibrage de l'ampoule** : le modèle donnait déjà 0,166 A au point du labo (0,17 A attendu, ±15 %) ;
  paramètres inchangés, test ajouté.
- **Ampèremètre Pekly** (procédure « Ajouter un appareil » suivie) : boîtier noir incliné, COM + 5 bornes
  (10 mA … 1 A), double échelle noire/rouge, shunt par calibre, aiguille en butée, **un fusible par calibre**,
  carte d'identité, zoom sur le cadran.
- **Code couleur** : 3 anneaux + tolérance (or ±5 %, argent ±10 % pour 5 Ω et 1 MΩ) ; affiche consultable
  depuis l'armoire.

### 5. Sauvegarde de la paillasse
- Paillasse (pièces, câbles, réglages des sources et appareils) sauvegardée **par manipulation** ; au
  rechargement, retour au même labo, à la même manipulation, paillasse restaurée (alimentations éteintes par
  sécurité). Bouton **« Recommencer la manipulation »** (avec confirmation).

### 6. Petits correctifs
- **Modale de confirmation maison** à la place des `window.confirm`.
- **Compétence « montage »** : 3 montages validés du premier coup dans des manipulations différentes (un
  message indique 1/3, 2/3).
- **Annuler / rétablir** (Ctrl+Z / Ctrl+Y, boutons ↶ ↷ dans la barre de la paillasse).

## Ce qui a été vérifié

### Tests automatiques (230)
- **Entraînement** : les 6 exercices du syllabus redonnent les réponses officielles (solveur et trois
  méthodes) ; pour chaque niveau, 100 circuits aléatoires (graine fixe) sont jouables et les trois corrections
  détaillées retrouvent les valeurs du solveur MNA ; au labo, chaque courant se mesure avec son signe, et un
  ampèremètre branché à l'envers déclenche le message d'erreur de signe.
- **Parties automatiques** : toutes les questions de mesure des 10 labos sont réalisables (bon appareil,
  réponse construite à partir de l'affichage, validée) ; toutes les questions de calcul sont calculables à
  partir des mesures ; les lois de Kirchhoff donnent bien |Σ| ≤ ΣΔX ; la superposition redonne les courants à
  deux sources ; en mode réaliste, l'ampèremètre diminue i3 ; le générateur de Thévenin redonne la tension du
  circuit d'origine (à 3 % près, résistances réelles à ±5 %).
- **Séries** : pente de la pile ≈ −r ; maximum de P(X) encadré autour de 100 Ω ; r·C ≈ 0,25 V pour
  l'Avometer sur 4 calibres.
- **Matériel** : Pekly (calibre par borne, shunt, butée, fusible par calibre indépendant), plaque (bornes
  indépendantes, contacts), code couleur or/argent, calibrage de l'ampoule.
- **Stores** : annuler / rétablir, enclenchement sur la plaque, sauvegarde et restauration par manipulation,
  « Recommencer », règle de la compétence « montage ».

### Dans le navigateur (Chrome, serveur de dev)
Montages posés par script, interactions à la souris et au clavier :
- entraînement, Calcul : schéma avec flèches, réponses fausses, correction détaillée Kirchhoff affichée ;
- entraînement, Labo (exercice A.5) : montage vérifié du premier coup, deux sources allumées, Topward qui
  affiche 0.00 A pour quelques mA, Fluke à l'envers qui affiche +197,2 µA : la réponse positive est refusée
  (« le signe est faux »), la réponse négative est validée ;
- rechargement de la page : retour au labo 5, manipulation 5b, paillasse restaurée ;
- Suppr puis Ctrl+Z / Ctrl+Y ; modale « Recommencer » fermée par Échap ;
- curseur du rhéostat glissé à la souris (la pièce ne bouge pas) ; enclenchement d'une résistance sur la plaque ;
- Pekly sur le calibre 10 mA traversé par ≈ 100 mA : fusible du 10 mA fondu, message, bouton de remplacement ;
- labo 9 : graphique P(X) en échelle log et analyse du maximum validée ;
- relecture des nouveaux schémas (5, 7, 8, 10) ;
- aucune erreur dans la console.

Défauts trouvés et corrigés pendant ces tests : flèches de courant trop petites, étiquettes coupées au bord
droit des schémas (y compris un défaut de l'itération 1 au labo 3), polarité des piles dessinée à l'envers
(8a, 8b), libellé brut des fusibles du Pekly (« 10m »), message de vérification inexact.

À la fin, j'ai effacé du `localStorage` de Chrome les données créées par mes tests.

## Après ton retour : schémas fidèles au cours

Tu as signalé que les schémas de l'entraînement n'étaient pas ceux du cours et ajouté `annex.pdf`.
- Les 28 figures de l'annexe utilisent **5 dispositions** (échelle, diagonale, pont, triangle, trois sources) ;
  chacune est redessinée d'après le PDF, dans le style du cours (résistances en zigzag, + / − dans les sources,
  masse, flèches sur les fils, valeurs seules en étiquette).
- **Les 28 exercices** sont maintenant disponibles (au lieu de 6). Pour chacun, une seule polarité des sources
  reproduit les réponses officielles, et c'est celle dessinée dans le PDF.
- Les circuits aléatoires sont dessinés dans ces mêmes dispositions ; les corrections détaillées suivent les
  flèches de chaque disposition.
- Le même style de symboles s'applique aux schémas des labos.
- Vérifié : 369 tests au vert (les 28 exercices × solveur × 3 méthodes, et leur mesure signée au labo) et
  comparaison visuelle des 5 dispositions avec le PDF dans le navigateur.
- J'avais conclu à tort que A.18 et A.28 étaient ambigus : la figure est claire, c'était l'ordre du texte qui
  trompait. Corrigé dans DECISIONS.md.

## Ce qui reste à faire
Détail dans [TODO.md](TODO.md). Principalement :
- la vérification ne distingue pas les montages amont et aval (labo 7c/7d) ;
- pas de troisième alimentation : l'entraînement à 3 sources n'existe qu'en calcul ;
- générateur de signaux, ohmmètre de l'Avometer ;
- tests de bout en bout automatisés dans un navigateur, accessibilité du câblage au clavier, tactile.

## Décisions importantes
Toutes sont justifiées dans [DECISIONS.md](DECISIONS.md) (section « Itération 2 »). Les plus structurantes :
- topologie de A.18 et A.28 trouvée par recherche exhaustive ;
- le signe attendu d'une mesure vient de la simulation du montage, orienté par la vérification ;
- les lois de Kirchhoff sont validées « aux erreurs de mesure près » (|Σ| ≤ ΣΔX) ;
- le générateur des labos est désormais versionné (`tools/gen_levels.py`) et devient la source de vérité ;
- à la reprise, les alimentations sont éteintes et la vérification est à refaire.

## Historique git (itération 2)
Un commit par étape : moteur d'entraînement → écran d'entraînement → labos 5, 6, 10 → labos 7, 8, 9 →
matériel → sauvegarde et petits correctifs → corrections après test navigateur → documentation.
