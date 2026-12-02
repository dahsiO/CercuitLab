# Rapport — itération 3

## Fait
- **Bloc 0** : README et DECISIONS à jour.
- **Bloc 1** : les points étaient déjà corrigés dans des commits antérieurs. Revérifiés dans le navigateur, avec le message de fin du montage automatique aligné.
- **Bloc 2** : sur la plaque, le minimum de câbles passe d'abord et la convention de couleur seulement si elle ne coûte rien. Croisements calculés sur les courbes dessinées. Contraintes de paillasse par manipulation, avec 0d (résistances empilées) et 0d2 (reliées par des câbles).
- **Bloc 3** : schémas alignés sur les figures du syllabus. Manipulations concernées : 2e, 3a–3d, 4f, 6b, 7a, 7c, 7d, 8a, 8b, 10a–10f. Détail dans DECISIONS.md.
- **Bloc 4** : tuteur de calcul pas à pas.
  - **Moteur** (`src/engine/tutor/`) :
    - Analyse d'équations linéaires.
    - Vérificateur qui accepte les formes équivalentes.
    - Diagnostics des erreurs courantes.
    - Étapes Kirchhoff, superposition et Thévenin, plus 14 questions de calcul des labos.
  - **Interface** (`src/components/tutor/`) :
    - Schéma animé.
    - Équation à trous ou libre, avec palette, clic sur le schéma et raccourcis clavier.
    - Rendu KaTeX.
    - Aide en 3 niveaux.
    - Fiches de formules (`src/content/formulas.ts`).
    - Tableau des équations et récapitulatif.
  - **Intégration** :
    - Sous-mode « Pas à pas » de l'entraînement.
    - Bouton « 🧮 Résoudre pas à pas » sur les questions de calcul couvertes du carnet.
    - Statistiques par méthode.
    - La compétence « Comprendre » compte les tuteurs finis sans aide de niveau 3.

## Vérifié
- 1138 tests au vert ; tsc et build propres.
- Les 28 exercices de l'annexe et 100 circuits aléatoires (graine fixe), pour chacune des 3 méthodes : l'enchaînement des réponses attendues redonne le solveur MNA et les réponses officielles.
- Vérificateur : au moins 10 variantes acceptées par type d'équation, erreurs de signe rejetées, chaque diagnostic testé. L'insertion par clic est testée aussi.
- Navigateur :
  - Schémas des labos 2, 3, 4, 6, 8 et 10.
  - Tuteur Kirchhoff (choix, équation à trous, diagnostic de signe, équation construite au clic).
  - Tuteur superposition (animation source → fil, fusion parallèle, diagnostic « parallèle additionné », fiche de formule).

## Limites
- Le bouton des labos n'a pas été testé dans le navigateur, et le tuteur n'a pas été parcouru en entier jusqu'au récapitulatif. Ces chemins sont seulement couverts par les tests du moteur.
- Le tuteur de labo ne couvre que les questions à valeur théorique constante, pas celles calculées à partir des mesures (U/I, U·I).
- Thévenin : la charge est toujours la branche de i3.
- L'aide au montage ne déplace pas une résistance mal posée pour satisfaire une contrainte de 0d/0d2.
- `pdftoppm` est absent : les figures ont été comparées dans le lecteur PDF de Chrome.

## À tester toi-même
- Le tuteur sur téléphone : boutons tactiles, pavé numérique, équation à trous.
- « 🧮 Résoudre pas à pas » dans les labos 4, 6, 9 et 10.
- Un parcours complet jusqu'au récapitulatif, puis « Refaire avec une autre méthode ».
- La lisibilité des nouveaux schémas (6b, 8a, 10a, 10f) et les textes des énoncés modifiés.
