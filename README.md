# CircuitLab

Laboratoire virtuel d'électricité en courant continu, inspiré des labos d'une haute école.
Le joueur prend son matériel dans une **armoire**, le câble sur une **paillasse**, fait
**vérifier son montage** avant d'allumer la source, puis mesure avec de vrais appareils
(Fluke, Wavetek, Avometer, voltmètre analogique, ampèremètre Pekly) et note ses résultats dans un
**carnet de labo** sous la forme `X = (X̄ ± ΔX) unité`.

- **12 labos jouables** : labo 0 (tutoriel de la plaque expérimentale, défi « moins de câbles »), premier
  circuit, prise de mesures, loi d'Ohm, circuits de base, superposition, Kirchhoff, puissance et appareils
  réels, résistance interne d'une pile, adaptation d'impédance, Thévenin, et **labo 11 « Dépannage »**
  (6 montages déjà câblés avec une panne à trouver en mesurant).
- **Mode entraînement** : circuits à deux (ou trois) sources générés aléatoirement, à **calculer** (i1, i2, i3
  avec correction détaillée par Kirchhoff, superposition, Thévenin ou Millman), à **résoudre pas à pas** avec le tuteur
  de calcul, ou à **câbler et mesurer** au labo. Les 28 exercices de l'annexe A du cours (A.1 à A.28) sont
  disponibles, dessinés comme dans le cours.
- **Aide au montage** sur 3 niveaux (indice, étape suivante, montage automatique animé), plaque
  expérimentale avec disposition optimale des résistances, nœuds en surbrillance.
- **Pédagogie du « pourquoi »** : boutons « Pourquoi ? » (règle + mini-schéma), erreurs laissées faire puis
  expliquées (voltmètre en série, ohmmètre sous tension, fusible grillé…), « Prédis avant de mesurer »,
  questions « pourquoi » dans les carnets, fiche « Règles d'or », 5e compétence « Comprendre ».
- Paillasse sauvegardée **par manipulation**, reprise au rechargement, annuler / rétablir (Ctrl+Z / Ctrl+Y)
  avec toast « Annulé : … ».
- **URL** partageables (`/labo/1?m=1b`, `/entrainement`), bouton retour du navigateur, aperçu Open Graph,
  **responsive** (armoire et énoncé en tiroirs sous 1100 px, tap pour poser, tap-tap pour câbler).

<img width="1917" height="909" alt="image" src="https://github.com/user-attachments/assets/ed5690bd-17ba-4c67-b205-646d93bbb1c1" />
<img width="1896" height="858" alt="image" src="https://github.com/user-attachments/assets/d55911a1-934f-4aa5-8e26-27e079d8f681" />
<img width="1534" height="911" alt="image" src="https://github.com/user-attachments/assets/5f380e40-8678-4b5a-8abe-ab4188ca23bf" />

Stack : React 18 + TypeScript (strict) + Vite 8, Zustand 5, SVG, Recharts, Vitest.
Pas de backend : la progression est sauvegardée dans le `localStorage` du navigateur. Déploiement statique
(Vercel : `vercel.json` renvoie toutes les URL vers `index.html`).

## Lancer le projet

Prérequis : Node.js ≥ 20.19 ou ≥ 22.12 (Vite 8).

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # tests du moteur, des labos et des stores (Vitest)
npm run build      # vérification des types + build de production dans dist/
```

### Dépannage : « Cannot find native binding » (Windows)

Si `npm test` ou `npm run dev` échoue avec `Cannot find module '@rolldown/binding-…'`, c'est que
npm a installé les binaires natifs d'un autre système. Vérifie `npm config get os` : s'il affiche
`linux` sous Windows, réinstalle avec

```bash
rm -rf node_modules package-lock.json
npm install --os=win32 --cpu=x64
```

## Organisation du code

```
src/
  main.tsx, router.ts   Démarrage ; routage par URL (History API, sans dépendance)
  engine/        Moteur pur TypeScript, sans React (testé avec Vitest)
    linalg.ts        Élimination de Gauss avec pivot partiel, régression linéaire
    netlist.ts       Types de la netlist (sources, résistances, potentiomètres, fils, interrupteurs, ampoules)
    solver.ts        Analyse nodale modifiée, non-linéarités, diagnostics (court-circuit, circuit ouvert, nœuds flottants)
    bulb.ts          Modèle de l'ampoule au tungstène R(T), T = T0 + k·P^0,6
    instruments.ts   Appareils : bornes, modes, calibres, résistances internes, résolution, fusibles / disjoncteur, lecture
    simulation.ts    Simulation complète avec événements (fusible, disjoncteur, ampoule grillée, calibre auto)
    measure.ts       measure(netlist, probes, instrument) → valeur affichée + valeur vraie
    catalog.ts       Matériel de l'armoire (bornes, cartes d'identité), série E12, code couleur
    bench.ts         Paillasse (pièces + câbles) → netlist
    topology.ts      Vérification du montage : isomorphisme de graphe, diagnostics pédagogiques
    assembly.ts      Aide au montage : actions restantes (corrections, pose, câblage, appareils, vérification)
    plate.ts         Plaque expérimentale : géométrie, disposition optimale des résistances, règles expliquées
    improvements.ts  Montage correct mais améliorable : câble inutile ou évitable, convention de couleur, croisements
    nodes.ts         Nœuds de la paillasse et du dessin du schéma (surbrillance, « Voir les nœuds »)
    notation.ts      Lecture de « (X̄ ± ΔX) unité » et validation par rapport à l'appareil
    evaluation.ts    Quel appareil mesure quoi ? Signe selon le schéma, calculs, séries (maximum, puissance)
    experiment.ts    Types d'un labo (schéma, dessin, questions)
    equipment.ts     Matériel conseillé par manipulation, consigne des sources, couleur auto des câbles, alerte LEAD
    mistakes.ts      Erreurs de mesure détectées (voltmètre en série, ohmmètre sous tension / sur composant câblé)
    benchDiff.ts     Description d'une modification (toast « Annulé : … ») et géométrie de la vue (zoom, recadrage)
    training.ts      Mode entraînement : 5 dispositions du cours, générateur, solution, corrections, exercices A.1 à A.28
    trainingLab.ts   Dessin des 5 dispositions (relevé sur annex.pdf) et « labo » à câbler
  content/       Contenus pédagogiques : why.ts (« Pourquoi ? »), pedagogy.ts (questions « pourquoi »,
                 prédictions), depannage.ts (labo 11, montages en panne construits par l'aide au montage)
  store/         Stores Zustand : paillasse (+ annuler, sauvegarde), expérience, carnet, compétences,
                 entraînement, aide au montage, toasts, confirmation, interface
  components/    Armoire, Paillasse, Dock, Multimetre, CadranAnalogique, AlimentationTopward, Schema, CarnetLabo,
                 AideMontage, Why, Prediction, Competences, Entrainement…
  levels/        Un JSON par labo + validation à l'exécution + tests de jouabilité (« parties automatiques »)
tools/
  gen_levels.py  Générateur des JSON des labos (source de vérité du contenu)
docs/            Documents du cours, non versionnés (syllabus des labos, annexe des exercices)
```

## URL

| URL                     | Écran                                                   |
| ----------------------- | ------------------------------------------------------- |
| `/`                     | Liste des labos (ou reprise de la dernière session)     |
| `/labo/1?m=1b`          | Labo 1, manipulation 1b (le labo 11 est le Dépannage)   |
| `/entrainement`         | Mode entraînement                                       |
| `/entrainement/labo`    | Circuit d'entraînement câblé au labo                    |

## Sauvegarde dans le navigateur

| Clé `localStorage`      | Contenu                                                        |
| ----------------------- | -------------------------------------------------------------- |
| `circuitlab-notebook`   | Réponses du carnet, séries de mesures, aides au montage utilisées, règles de la plaque déjà expliquées |
| `circuitlab-progress`   | Compétences, manipulations terminées, mode réaliste            |
| `circuitlab-training`   | Réglages et statistiques du mode entraînement                  |
| `circuitlab-bench`      | Paillasse de chaque manipulation (`labo/manipulation`)         |
| `circuitlab-session`    | Dernier écran ouvert (labo, manipulation) pour la reprise       |

Le carnet contient aussi les prédictions (`predictions`) ; la progression, les réponses « comprises »
(`understood`) et les options « Afficher les valeurs » et son. Tout nouveau champ a une valeur par défaut : les
anciennes sauvegardes restent lisibles sans migration.

## Ajouter un labo

Les labos sont écrits dans `tools/gen_levels.py` (fonctions `lab`, `manip`, `C`, `meas`, `num`, `qcm`,
`series`…), qui génère les JSON :

```bash
python tools/gen_levels.py src/levels
```

On peut aussi écrire directement un JSON (mais il sera écrasé si l'on relance le générateur).

1. Ajoute un labo `L11 = lab(11, …)` dans le générateur (ou crée `src/levels/labo-11.json`). Structure :

   ```jsonc
   {
     "id": "labo-11", "number": 11, "title": "…", "status": "playable",   // ou "coming-soon"
     "summary": "…", "objectives": ["…"],
     "equipment": ["topward", "resistor", "fluke"],   // matériel mis en avant dans l'armoire
     "forceRealistic": false,                          // impose le mode réaliste (tout le labo)
     "manipulations": [{
       "id": "11a", "title": "…", "instructions": ["…"],
       "requiresVerification": true,                   // vérification obligatoire avant d'allumer
       "forceRealistic": false,                        // impose le mode réaliste (cette manipulation)
       "schema": {
         "components": [
           { "id": "E",  "type": "dc-source", "value": 10,   "nodes": ["A", "C"], "label": "E = 10 V" },
           { "id": "R1", "type": "resistor",  "value": 1000, "nodes": ["A", "B"], "label": "R1 = 1 kΩ" },
           { "id": "R2", "type": "resistor",  "value": 100,  "nodes": ["B", "C"] }
         ],
         "aliases": { "B2": "B" },                     // facultatif : deux étiquettes, même nœud
         "drawing": {                                  // facultatif : dessin du schéma normalisé
           "width": 400, "height": 250,
           "symbols": [{ "ref": "R1", "from": [140, 50], "to": [260, 50] }],
           "wires": [[60, 100, 60, 50, 140, 50]],
           "labels": [{ "text": "A", "at": [44, 44] }], "dots": [[200, 50]],
           "arrows": [{ "at": [100, 50], "dir": "right", "label": "I" }]   // flèches de courant
         }
       },
       "questions": [ … ]
     }]
   }
   ```

   - **Types de composants** : `dc-source`, `battery` (nœuds `[+, −]` ; le `from` du symbole est la borne +),
     `resistor`, `bulb`, `switch` (`[a, b]`), `potentiometer` (`[a, curseur, b]`, `null` = borne inutilisée,
     `value` 55, 2200 ou 10 pour le rhéostat), `ammeter` (`[entrée, COM]`), `voltmeter`.
     Les appareils de mesure du schéma sont ignorés lors de la vérification.
   - **Questions** :
     - `measure` : `quantity` = `voltage-across` / `current-through` / `resistance-of` (`component`),
       `voltage-between` / `resistance-between` (`nodes`), `meter-range` / `meter-resistance` (calibre et
       résistance interne de l'ampèremètre aux bornes duquel est branché un voltmètre) ; `unit` = `V`, `A` ou `Ω`.
       Options : `signed` (le signe compte : courant dans l'ordre des nœuds du composant, U = V(1) − V(2)),
       `genre` (`analog`/`digital`), `instruments`, `target` (réglage à atteindre),
       `requires` (interrupteur ouvert/fermé, ampoule vissée/dévissée).
     - `series` : points (x, y) mesurés, graphique ; `analysis` = `slope` (pente demandée), `maximum`
       (abscisse du maximum) ou `none` ; `logX` (abscisses en échelle log) ; `transform: "power"`
       (x = I et y = U mesurés, tracé de P = U·I en fonction de X = U/I).
     - `qcm` : `choices`, `answer` (indice), `explanation`.
     - `numeric` : `expected` = `constant`, `relative-precision`, `quotient`, `product`, `slope` (avec `scale`,
       ex. −1), `sum` (somme algébrique, tolérance = ΣΔX ; `zero` pour une loi de Kirchhoff), `measured`,
       `internal-resistance` ((E − U)/I), `filament-temperature` ; `tolerance` relative (0,05 = 5 %).
       Les identifiants désignent une question de la manipulation (`u1`) ou d'une autre (`5b/i1`).
2. Ajoute l'import dans `src/levels/index.ts` (liste `RAW`).
3. Lance `npm test` : le fichier est validé (`validate.ts`), chaque schéma câblé à
   l'identique doit être accepté par la vérification (`levels.test.ts`) et, pour les labos
   jouables, chaque question de mesure doit être réalisable de bout en bout et chaque calcul doit pouvoir
   être fait à partir des mesures (`playthrough.test.ts`).

## Ajouter un appareil de mesure

Exemple suivi pour l'ampèremètre Pekly (itération 2) :

1. Dans `src/engine/instruments.ts` :
   - ajoute l'identifiant au type `InstrumentModelId` ;
   - décris l'appareil dans une constante `InstrumentDefinition` : bornes, modes, calibres
     (`dr(...)` pour un digital : pleine échelle, unité, décimales, résistance interne ;
     `ar(...)` pour une aiguille : échelle imprimée et nombre de divisions), protection
     (`fuse` / `cutout` / `none`) et carte d'identité ;
   - ajoute-la à `INSTRUMENTS` et donne son état initial dans `defaultInstrumentState` ;
   - si son câblage interne est particulier, complète `expandInstrument` (éléments injectés
     dans la netlist) et `readInstrument` (calcul de la lecture) ; une protection particulière (fusible par
     calibre) se gère dans `simulation.ts`.
2. Dans `src/engine/catalog.ts`, ajoute sa géométrie dans `PART_SPECS` (taille, position des
   bornes) et dans `isInstrumentType`.
3. Dans `src/engine/topology.ts` (`buildBenchGraph`), indique quelles bornes en font un
   ampèremètre, un voltmètre ou un ohmmètre ; dans `measure.ts`, sa borne d'entrée par défaut.
4. Côté interface : son dessin sur la paillasse (`PartGraphic.tsx`), son panneau de commande
   (`Dock.tsx`, en réutilisant `Multimetre` ou `AppareilAnalogique` ; échelles dans `instrumentDisplay.ts`)
   et son tiroir dans `Armoire.tsx`.
5. Ajoute des tests dans `src/engine/measure.test.ts`.

## Modèles physiques (résumé)

- **MNA** sur des nœuds fusionnés par les fils (Union-Find), une masse par composante connexe,
  GMIN = 1e-12 S pour la robustesse.
- **Ampoule** 6 V – 0,1 A : R(T) = R0·(1 + 0,0047·(T − 20)), T = 20 + k·P^0,6, point fixe amorti ;
  elle grille au-delà de 7,8 V. Calibrée sur le labo réel : 2 ampoules en parallèle + 25 Ω sous 7,4 V → 0,17 A.
- **Alimentations** avec limitation de courant (passage en mode CC). Topward : afficheurs 09.9 V / 0.17 A.
- **Appareils** : voltmètre digital 10 MΩ, Avometer 20 kΩ/V, voltmètre analogique 1 kΩ/V,
  ampèremètres à shunt dépendant du calibre (Pekly : 0,1 V à pleine échelle, un fusible par calibre).
  Mode idéal (par défaut) : voltmètre infini, ampèremètre 1 µΩ ; mode réaliste : résistances internes injectées.

## Reprendre le projet

- Les choix de conception (à ne pas défaire sans raison) sont dans [DECISIONS.md](DECISIONS.md), par thème et
  par itération.
- Les rapports d'itération : [RAPPORT.md](RAPPORT.md), [RAPPORT-iteration-2.md](RAPPORT-iteration-2.md)
  (et les suivants).
- Ce qui reste à faire : [TODO.md](TODO.md).
- En développement, `window.circuitlab` (stores `bench`, `experiment`, `notebook`, `assist`, `training`) est
  accessible dans la console du navigateur.
- Fins de ligne : le dépôt mélange CRLF et LF selon les fichiers ; garder celles du fichier modifié.
- Les labos se modifient dans `tools/gen_levels.py`, puis `python tools/gen_levels.py src/levels`.

## Tuteur pas à pas (itération 3)
Entraînement → « Pas à pas » : Kirchhoff, superposition, Thévenin ou Millman, étape par étape (équations vérifiées, diagnostics, aide en 3 niveaux, fiches 📐 Formules). Dans les labos, « 🧮 Résoudre pas à pas » sur les questions de calcul couvertes. Moteur : `src/engine/tutor/`, interface : `src/components/tutor/`. Voir RAPPORT-iteration-3.md.
