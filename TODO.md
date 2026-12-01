# À faire / limites connues

Rien n'a été réellement bloquant. Voici ce qui reste, par ordre de priorité.

## Fonctionnel

- [ ] **Labos 5 à 10 jouables** : les JSON existent (schémas, questions) mais il manque :
  - l'analyse « maximum » d'une série (courbe P(X) du labo 9) et l'axe en échelle logarithmique ;
  - une grandeur « résistance interne d'un appareil selon son calibre » (graphique r = f(C), labo 7) ;
  - un vrai test de jouabilité pour chacun (comme `playthrough.test.ts` pour les labos 1 à 4).
- [ ] **Mode entraînement** : générateur de circuits à 2 sources et 3 résistances E12 (carte « À venir » dans le menu).
- [ ] **Générateur de signaux** (résistance interne 50 Ω), annoncé « plus tard » dans le cahier des charges.
- [ ] **Ohmmètre de l'Avometer** (échelle non linéaire) : non simulé, l'Avometer n'a que V et A.
- [ ] **Rhéostat 10 Ω – 2 A** : la limite de 2 A n'est pas surveillée (pas de surchauffe simulée).
- [ ] **Sauvegarde de la paillasse** : seul le carnet et les compétences sont persistés ; un
  rechargement de page vide la paillasse.
- [ ] Remplacer les `window.confirm` (« Tout ranger », « Réinitialiser la progression ») par une modale maison.
- [ ] Compétence « montage » : au labo 2, une seule manipulation exige une vérification (2e), donc le
  badge s'obtient avec un seul montage. Conforme à la règle, mais peut-être trop facile : à discuter.

## Qualité / technique

- [ ] Tests de bout en bout dans un vrai navigateur (Playwright) : les parcours ont été testés à la
  main (voir RAPPORT.md), pas automatisés.
- [ ] Accessibilité : le câblage nécessite une souris (pas d'équivalent clavier pour tirer un câble).
- [ ] Interface pensée pour un écran d'ordinateur (≥ 1200 px) ; tablette / tactile non testés.
- [ ] Pas d'annuler / rétablir sur la paillasse.
- [ ] Configuration npm de la machine : `os=linux` dans la config globale fait installer les mauvais
  binaires natifs sous Windows (contourné avec `npm i --os=win32 --cpu=x64`, voir README).
