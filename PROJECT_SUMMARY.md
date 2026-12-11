# Starwhite Explorer - Récapitulatif du projet

**Création** : 19 mars 2026
**Dernière mise à jour** : 10 décembre 2026, d'après l'état réel du code (les phases 12 et suivantes sont reconstituées à partir du code, pas d'un historique git : le dossier n'est pas un dépôt git)
**Statut** : en développement actif

---

## 1. Vue d'ensemble

**Starwhite Explorer** est un simulateur de navire de croisière sur carte Leaflet, avec tableau de bord temps réel. Il sert de support à un **exercice de crise** :

- le **meneur** joue le navire et les parties prenantes depuis `control.html` ;
- les **joueurs** incarnent l'organisme qui gère la croisière et voient la carte, le tableau de bord et les écrans d'information ;
- l'exercice porte sur les **facteurs humains**, les **biais cognitifs**, les **choix difficiles** et la **coordination** (inputs différents selon les joueurs).

Le cahier des charges initial (`prompt.docx`) décrivait `map.html` ; le fichier réel est `StarwhiteExplorer.html`.

---

## 2. Architecture technique

```
Frontend (client uniquement, pas de serveur) :
├── HTML5    : StarwhiteExplorer.html, control.html, Contact.html, Data.html, encours.html
├── CSS3     : sw.css (dashboard), styles inline dans control.html / Contact.html
├── JS ES6+  : sw.js (simulation, vue joueurs), control.js (logique du meneur)
└── Leaflet 1.7.1 + Leaflet.RotatedMarker (carte et rotation du navire)

Données :
├── Firebase Realtime Database (projet starwhite-explorer) : état partagé du navire,
│                   tempête, vigilance, et messages aux groupes (chemin messages/<groupe>)
├── localStorage  : cache local et écrans joueurs (contactData, starwhite_crew, organigramme_photo)
├── ports.csv, hotels.csv (PapaParse 5.3.0 pour le parsing)
└── data.json     : deux scénarios préétablis
```

**Synchronisation** : l'état de simulation passe par Firebase (`simulation/ship`, `simulation/storm`, `simulation/equipment`), donc les postes joueurs se mettent à jour en temps réel. `localStorage` ne sert plus que de cache local et pour les écrans joueurs.

**Configuration** : `firebase-config.js` contient la configuration web du projet (la clé API n'est pas un secret au sens strict, mais la sécurité repose sur les **règles Firebase**, à vérifier dans la console).

---

## 3. Structure des fichiers

```
swexploweb/
├── StarwhiteExplorer.html  # Vue joueurs : carte + tableau de bord
├── control.html            # Console du meneur (formulaires, boutons)
├── control.js              # Logique de la console (écritures Firebase, messages aux groupes)
├── firebase-config.js      # Configuration Firebase (projet starwhite-explorer)
├── categorie.html          # Écran joueurs par groupe : ?c=decision | situation | communication
├── sw.js                   # Logique de simulation et d'affichage (~1500 lignes)
├── sw.css                  # Styles du tableau de bord
├── Contact.html            # Écran joueurs : DÉCISION / SITUATION / COMMUNICATION / ANTICIPATION
├── Data.html               # Écran joueurs : organigramme, capitainerie, suites, plans des ponts
├── encours.html            # Page de statut (non utilisée)
├── data.json               # Deux scénarios préétablis
├── ports.csv               # Ports (escales, triangulation)
├── hotels.csv              # Hôtels
├── PROJECT_SUMMARY.md      # Ce fichier
└── assets/
    ├── images/             # navire, boussole, icônes port/hôtel, QR, signal-lost.png, Stabilite.png
    ├── Navire/             # plan des ponts (.pptx et diapositives)
    └── Capitainerie/Equipage/  # portraits de l'équipage, organigramme, Capitainerie.docx
```

Note : `assets/qr1.png` à `qr4.png` sont attendus par `Contact.html` ; ils sont présents dans `assets/images/`, pas à la racine de `assets/`. À corriger (voir section 8).

---

## 4. Composants

### 4.1 StarwhiteExplorer.html (vue joueurs)
- **Carte Leaflet** en plein écran, avec navire, ports, hôtels, tempête, triangulation des 3 ports les plus proches.
- **Tableau de bord supérieur** (3 cartes) :
  - *Navigation* : boussole SVG (cap) et cadran de vitesse (0-30 nœuds, zone rouge à partir de 22).
  - *Statut* : stabilité (normal / warning / danger), 4 groupes électrogènes, stabilisateur.
  - *Jauges* : carburant, puissance électrique, puissance moteur.
- **Badge d'heure** fixe en bas à droite (date de simulation).
- **Vigilance** : bandeau affiché selon le niveau (voir 4.4).
- **Panne cyber** : panneau de chronomètre (voir 4.5).

### 4.2 control.html / control.js (console du meneur)
Sections :
- **Lancement** : scénarios prédéfinis, position initiale du navire et de la tempête.
- **Gestion du navire** : navigation (cap, vitesse, multiplicateur de vitesse), état (stabilité), **cybersécurité** (bouton Panne Cyber ON/OFF), **vigilance** (niveau 0-3).
- **Équipements** : stabilisateur, GE1 à GE4, ressources (carburant, puissance).
- **Contrôle tempête** : dimensions (cœur, front), analyse radar (texte affiché dans le popup de la tempête).
- **Vos 5 ports d'escale**.

Chaque action écrit dans `localStorage`. La vue joueurs lit ces valeurs en boucle.

### 4.3 sw.js (vue joueurs, logique)
Fonctions clés :
- Dashboard : `initializeCompassTicks`, `initializeSpeedDial`, `updateSpeedDial`, `updateNavigationDisplay`, `updateElectricPowerDisplay`.
- Déplacement : `moveShip` (incluant le masquage du navire en panne cyber), `rotateShipIcon`, `getFuelConsumptionPercentForDistance`.
- Surveillance (`setInterval`) : `watchShipCap` (500 ms), `watchShipSpeed`, `watchEquipmentState`, `watchEngineParameters`, `watchShipParameters`, `watchSimulationDateTime` (1 s), `watchStormParameters` (2 s).
- Tempête : `updateStormDisplay` (mise à jour in place, sans recréation), `moveStorm`.
- Triangulation : `drawClosestPortsTriangulation`, `updateClosestPorts`, `updateEscalePorts`.
- Vigilance : `updateVigilanceDisplay` et `updateVigilanceMarker` (désactivé, pas de marqueur sur la carte), rafraîchi toutes les 200 ms.
- Cyber : `startCyberFailureTimer`, `updateCyberFailureTimer` (50 ms), `stopCyberFailureTimer`.

### 4.4 Vigilance (phase 12)
Niveaux saisis dans `control.html` (`vigilanceLevel`) :

| Niveau | Libellé affiché | Signification (tooltip) |
|---|---|---|
| 0 | RAS | Aucune alerte affichée |
| 1 | ⚠️ Vigilance | Situation anormale, surveillance renforcée |
| 2 | 🚨 Crise | Événement avéré, cellule de crise activée |
| 3 | 💀 Critique | Décès ou navire endommagé |

Les horodatages des changements sont stockés dans `vigilanceTimes` (JSON).

### 4.5 Panne cyber (phases 11 et 12)
- **Meneur** : bouton ON/OFF (`cyberFailure`). Mettre ON masque le navire et la triangulation, sans arrêter le mouvement ni la consommation de carburant. Remettre OFF fait réapparaître le navire à sa position actuelle.
- **Vue joueurs** : un marqueur « signal perdu » (`signal-lost.png`) se place à la dernière position connue (`cyberFailureCoords`), et un chronomètre démarre.
- **Code couleur du chronomètre** : blanc de 0 à 9 min, orange de 10 à 19 min, rouge clair de 20 à 29 min, rouge écarlate pulsant à partir de 30 min.

### 4.6 Contact.html (vue joueurs, phase 12)
Quatre cartes, une par catégorie : **DÉCISION**, **SITUATION**, **COMMUNICATION**, **ANTICIPATION**. Chacune affiche un QR code, chargé depuis `assets/qr1..4.png` et uploadable depuis la page. Un bloc « SocialRoom » donne le lien `https://socialroom2.fullex.fr` et un login (`Explorer`). Le contenu est sauvegardé dans `localStorage` (`contactData`).

### 4.7 Data.html (vue joueurs, phase 12)
Organigramme et photo (`organigramme_photo`), membres de la capitainerie (`starwhite_crew`, éditable), présentation des suites, plans des ponts.

### 4.8 data.json
Deux scénarios :
- **Scénario 1 - EastMed** : navire à 32,48 N / 33,21 E, cap 12°, 18 nœuds, tempête à 35 N / 35 E. GE4 en maintenance, carburant 96 %.
- **Scénario 2 - South of France** : navire à 42,82 N / 6,63 E, cap 40°, 20 nœuds, tempête à 43,43 N / 10,04 E. Carburant 60 %.

Chacun contient les ports de la route, la tempête (coeur, front, vitesse, cap) et l'état des équipements.

---

## 5. Clés localStorage

Les clés listées ci-dessous sont celles lues ou écrites dans le code (vérifiées le 10/12/2026).

**Navire** : `initialLat`, `initialLon`, `spawnLat`, `spawnLon`, `shipLat`, `shipLon`, `shipCap`, `shipSpeed`, `shipSpeedFactor`, `puissanceMoteur`
**Carburant** : `carburant`, `fuiteCarburant`, `fuiteMultiplicateur`
**Équipements** : `stabilisateur` (ON/OFF), `ge1` à `ge4`, `stabilite`
**Tempête** : `initialStormLat`, `initialStormLon`, `stormCap`, `stormSpeed`, `stormSpeedFactor`, `stormCoreSize`, `stormFrontSize`, `stormRadarAnalysis`
**Vigilance** : `vigilanceLevel` (0-3), `vigilanceTimes` (JSON)
**Cyber** : `cyberFailure` (ON/OFF), `cyberFailureCoords` (dernière position)
**Temps** : `simulationDate`
**Affichage** : `speedFormat`, `distanceFormat`
**Écrans joueurs** : `contactData`, `starwhite_crew`, `organigramme_photo`

---

## 6. Constantes de simulation

```javascript
MAX_SHIP_SPEED_KNOTS = 25;              // Vitesse max du navire
SPEED_DIAL_MAX_KNOTS = 30;              // Max du cadran
SPEED_DIAL_RED_THRESHOLD_KNOTS = 22;    // Seuil de la zone rouge
SPEED_DIAL_CENTER = { x: 90, y: 90 };
SPEED_DIAL_RADIUS_TRACK = 54;
SPEED_DIAL_RADIUS_PROGRESS = 48;
// Multiplicateur de vitesse : 0.1 à 1000 (control.js, updateShipSpeedFactor)
```

Polling : la vue joueurs relit `localStorage` en boucle (`setInterval`, entre 200 ms et 2 s selon la surveillance).

---

## 7. Historique

| Phase | Date | Fichiers | Contenu |
|---|---|---|---|
| 1 | mars 2026 | control.html, sw.js, data.json | CDN Leaflet en HTTPS, modèle de carburant linéaire, couplage vitesse / puissance, stabilité en statut (Normal / Warning / Danger), sync localStorage |
| 2 | mars 2026 | StarwhiteExplorer.html, sw.css | Dashboard en haut de carte, 3 colonnes |
| 3 | mars 2026 | sw.css, sw.js | Boussole SVG (ticks tous les 10°, labels cardinaux à l'extérieur) |
| 4 | mars 2026 | sw.css, sw.js | Cadran de vitesse, arcs bleu (0-22) et rouge (22-30) |
| 5 | mars 2026 | sw.css, sw.js | Compaction du layout (-25 % de hauteur) |
| 6 | mars 2026 | StarwhiteExplorer.html | Carte de statut : stabilité, GE en 4 cases, stabilisateur |
| 7 | mars 2026 | sw.css, sw.js | Cadran : passage de path morphing à stroke-dashoffset (sans distorsion) |
| 8 | mars 2026 | StarwhiteExplorer.html, sw.css | Badge d'heure fixe en bas à droite |
| 9 | mars 2026 | sw.css, StarwhiteExplorer.html | Typographie réduite, couleurs GE adoucies, stabilité en ligne |
| 10 | mars 2026 | sw.js, control.html | Analyse radar dans le popup tempête (mise à jour in place, sans clignotement), bouton « Sauvegarder analyse » avec retour |
| 11 | 26 mars 2026 | control.js, sw.js, control.html | Multiplicateur de vitesse 50 → 1000, icône hôtel (`assets/images/hotel.PNG`), panne cyber ON/OFF, correctif `watchSimulationDateTime` manquant |
| 12 | avant déc. 2026 | control.html, sw.js, Contact.html, Data.html, data.json | Vigilance à 4 niveaux, chronomètre cyber avec marqueur « signal perdu », écrans joueurs Contact et Data, deux scénarios |

---

## 8. Points à corriger (constatés à la relecture)

- `Contact.html` attend les QR dans `assets/qr1.png` à `qr4.png`, alors qu'ils sont dans `assets/images/`.
- `control.js` s'appuie sur une variable `shipCap` et des clés (`shipCap`, `shipSpeed`) aussi écrites par `sw.js` : vérifier qu'il n'y a pas de double écriture au démarrage.
- `Contact.html` et `Data.html` ne sont pas testés et utilisent `localStorage` : ils ne sont pas partagés entre postes.
- Le lien SocialRoom est externe (`socialroom2.fullex.fr`) : à valider avant chaque exercice.
- `sw.js` est volumineux (plus de 1500 lignes) : certaines fonctions (`watchEngineParameters`, `watchShipParameters`) se chevauchent avec `watchEquipmentState`.
- Pas de dépôt git : pas d'historique des modifications, pas de retour arrière possible hors sauvegardes manuelles.

---

## 9. Prochaines étapes

### Chantier principal : écrans par catégorie et messages différenciés
1. **Une URL par catégorie** : `situation.html`, `anticipation.html`, `communication.html`, `decision.html`. Chacune affiche le contenu de la catégorie et peut recevoir des messages.
2. **Chat intégré meneur -> groupes** : envoyer des inputs différents à chaque groupe de joueurs, avec un identifiant de groupe dans l'URL ou dans le navigateur.
3. **Synchronisation multi-appareils** : nécessite un service de temps réel (voir la note de faisabilité dans l'échange du 10/12/2026). Le `localStorage` ne suffit pas.

### Court terme
- [ ] Corriger les chemins des QR codes (section 8)
- [ ] Vérifier la double écriture `shipCap` / `shipSpeed`
- [ ] Ajouter un indicateur de panne cyber sur la carte (feedback visuel complémentaire)
- [ ] Historique des pannes cyber et des niveaux de vigilance dans `control.html`

### Moyen terme
- [ ] Autres types de pannes (GE, système auxiliaire)
- [ ] Système de récupération des pannes (durée et difficulté)
- [ ] Programme de sabotage cyber (scénarios)
- [ ] Notification ou alerte quand une panne cyber est détectée

### Long terme
- [ ] Mode adversaire pour contrôler les pannes
- [ ] Base de données persistante (journal des événements, statistiques par session)
- [ ] Dépôt git et sauvegardes automatiques

---

## 10. Checklist après modification

```
[ ] Pas d'erreur console (F12)
[ ] Lecture et écriture localStorage OK
[ ] Boussole : rotation selon le cap
[ ] Cadran : animation fluide, zone rouge à partir de 22 nœuds
[ ] Stabilité et GE affichés avec les bonnes couleurs
[ ] Badge d'heure visible en bas à droite
[ ] Vigilance : bandeau selon le niveau 0 à 3
[ ] Panne cyber : navire et triangulation masqués, puis réaffichés
[ ] Chronomètre cyber : bonnes couleurs à 10, 20 et 30 min
[ ] Responsive < 980 px
[ ] Multiplicateur de vitesse : accepte 0.1 à 1000
[ ] Hôtels affichés avec icône
[ ] Contact.html : QR codes chargés
```

---

## 11. Équipe

- **Client** : Ziad (d'après le récapitulatif précédent)
- **Développement** : assistant de code (GitHub Copilot, phases 1 à 11, d'après le récapitulatif précédent) ; phase 12 non attribuée faute d'historique
- **Lieu du projet** : `c:\Users\pc\Desktop\swexploweb`

---

*Fin du récapitulatif, à jour au 10 décembre 2026.*

---

## 12. Messages aux groupes (ajouté le 10 décembre 2026)

Les échanges avec les joueurs passent par l'outil, et non plus par WhatsApp personnel (certains joueurs refusent ou n'ont pas de WhatsApp).

- **Trois groupes = trois catégories** : `decision`, `situation` (Situation / Anticipation) et `communication`.
- **Écrans joueurs** : `categorie.html?c=decision`, `categorie.html?c=situation`, `categorie.html?c=communication`. Ils affichent le fil du groupe en direct, du plus récent au plus ancien.
- **Console du meneur** (`control.html`, section « Messages aux Groupes ») : choisir le groupe, écrire le message, envoyer. Un bouton efface les messages d'un groupe. L'historique affiche les 20 derniers envois, tous groupes confondus.
- **Contact.html** : les QR codes WhatsApp et le conseil WhatsApp sont retirés et remplacés par trois liens vers les écrans groupes. Le bloc SocialRoom reste en place.
- **Chemin Firebase** : \`messages/<groupe>/<id>\` = \`{ texte, ts }\`.

**Fonctionnement bidirectionnel** :
- Les joueurs écrivent depuis leur écran groupe (zone « Votre réponse à l'animateur », nom facultatif mémorisé sur le poste).
- Les réponses sont stockées dans `reponses/<groupe>/<id>` = `{ texte, ts, auteur }`.
- Le meneur les voit dans `control.html`, section « Réponses des groupes ».
- Sur l'écran groupe, les messages du meneur et les réponses du groupe s'affichent dans un fil chronologique.

**Pop-up sur la carte** (`notifications.js`, sans son) : la page `StarwhiteExplorer.html` affiche un pop-up dès qu'un message du meneur arrive et n'a pas encore été lu, avec un lien vers l'écran du groupe. `StarwhiteExplorer.html?c=decision` limite le pop-up à un seul groupe. Un message est marqué lu quand le groupe ouvre son écran (`lastSeen_<groupe>` dans localStorage, par poste).

**Limites actuelles** : pas d'archivage hors de la base (la main courante viendra plus tard). Pas de notification sur le poste du meneur autre que la liste.

**À vérifier avant l'exercice** : les règles Firebase doivent autoriser la lecture de \`messages\` aux joueurs et l'écriture à l'animateur.

### Prochaines étapes
- [x] Réponse des joueurs vers le meneur (fil bidirectionnel)
- [ ] Main courante partagée (plus tard)
- [ ] Retirer ou protéger le mot de passe SocialRoom présent dans \`Contact.html\` (le dépôt est public)

---

## 13. Accès et URL (ajouté le 11 décembre 2026)

**Côté joueurs** (une seule URL pour la carte) :
- Carte : `StarwhiteExplorer.html` (à ouvrir dans un premier onglet, avec le bouton 📞 Contact).
- Contact : `Contact.html` → choix du groupe → login et mot de passe → `categorie.html?c=<groupe>`.
- Le groupe connecté est mémorisé sur le poste (`groupeConnecte`). Le pop-up de la carte ne montre que les messages de ce groupe.
- Sans connexion, `categorie.html` renvoie vers `Contact.html?groupe=<groupe>`.

**Côté animateur** :
- Console : `control.html` (lance la simulation, les scénarios, la vigilance, la cyber, la tempête).
- Messagerie : `animateur.html`, trois fils (décision en ambre, situation en vert, communication en violet). Un badge indique les réponses non lues.

**Identifiants de groupe (simples, à changer)** : login = nom du groupe ; mot de passe défini dans `Contact.html` (`GROUPES_ACCES`). Le code étant public, c'est une barrière de confort, pas une sécurité.

**Non protégé** : `control.html` et `animateur.html` sont accessibles à qui connaît l'URL. Un joueur qui la trouve peut modifier la simulation et écrire aux groupes.
