# Journal des modifications (français)

Traduction des notes de version de [CHANGELOG.md](../CHANGELOG.md), affichée dans la fenêtre « Quoi de neuf dans Nootion » après
une mise à jour. Une version absente de ce fichier s'affiche en anglais.

## [6.2.0] - 2026-12-22

### Added

- Clavier façon tableur dans les tableaux (#125) : les flèches passent d'une cellule à l'autre (Ctrl/Cmd + flèche
  jusqu'au bord), Début et Fin le long de la ligne, Entrée ou F2 modifie, Entrée enregistre et Échap annule sans quitter
  la cellule. Taper une lettre commence à modifier la cellule avec elle, ou cherche dans les options d'une cellule
  sélection, multi-sélection ou statut. Espace ou Entrée coche une case et appuie sur un bouton. Le tableau est un seul
  arrêt de tabulation : Tab avance le long de la ligne, puis passe à la suivante.
- Recopier une cellule en tirant sa poignée : une petite poignée bleue en bas à droite d'une cellule recopie sa valeur
  dans les cellules sur lesquelles on la tire, vers le haut ou le bas de la colonne, comme dans un tableur. Les cellules
  à remplir sont encadrées, Échap annule. Toutes les colonnes où l'on peut saisir en ont une, pas les colonnes calculées.
- Rechercher dans une vue (#126) : une loupe dans la barre d'outils de chaque vue de base filtre ses lignes au fil de la
  frappe, en plus des filtres et du tri de la vue, dans toutes les dispositions et sur téléphone. Elle cherche dans le
  titre, les colonnes texte, URL, e-mail et téléphone et le nom des options choisies ; chaque mot doit être trouvé,
  sans tenir compte des majuscules ni des accents. La recherche n'est pas enregistrée dans la vue.
- Réordonner les options d'une colonne sélection, multi-sélection ou statut (#123) : des flèches monter et descendre et
  une poignée dans les réglages de la colonne, et sur ordinateur une poignée sur chaque option du menu d'une cellule.
  Le nouvel ordre se retrouve partout (menus des cellules, groupes du Kanban, filtres) et les cellules gardent leur
  option. Une option de statut glissée dans une autre catégorie y passe.

- Appli Android : un bouton **Changer de serveur**, dans la barre latérale, sur la page de connexion et dans la palette
  de commandes, ramène à la liste des serveurs. Avant, seul le bouton retour du système le faisait. Le choix du serveur
  de l'appli Android ne parle plus que de serveurs.

### Changed

- Déplacer une colonne d'un tableau est fluide : toute la colonne se soulève et suit la souris, les autres s'écartent
  pour montrer où elle va se poser, et elle glisse à sa place au relâchement. Le tableau défile près de ses bords et
  Échap remet la colonne à sa place. Rien ne bouge quand le système demande de réduire les animations. Une colonne peut
  maintenant être posée à la dernière place.
- Menus des cellules sélection, multi-sélection et statut (#122) : les options déjà choisies sont en tête, les flèches
  parcourent les options jusqu'à « Créer », et Entrée coche celle en surbrillance ou crée ce qu'on a tapé. Le champ de
  recherche n'a plus de correcteur ni de correction automatique.
- Le champ de recherche du menu d'une cellule reste contre la cellule quand le menu s'ouvre au-dessus, sur les
  dernières lignes (#124).
- L'administration a une page par section (#121), chacune avec son adresse (`/admin/sso`, `/admin/backups`…) à mettre
  en favori ou à envoyer. `/admin` s'ouvre sur les utilisateurs, et les anciens liens (`/admin#sso`) mènent à la
  nouvelle page.

### Fixed

- Appli Android : la page ne passe plus sous la barre d'état ni sous la barre de navigation (#127). Depuis Android 15,
  l'en-tête se retrouvait sous l'heure et le bas des pages sous les boutons de navigation.
- Visionneuse d'images sur écran tactile : pincer une image loin de son centre garde l'endroit pincé entre les doigts, au
  lieu de faire glisser l'image (#120).

### Security

- Plusieurs contrôles d'accès du serveur ont été renforcés, autour des invités et des jetons d'API, de la
  synchronisation de l'application de bureau, de l'édition en direct, de la première installation et de la connexion
  unique. La mise à jour est recommandée.
- La connexion unique (SSO) retrouve et crée les comptes à partir de la revendication `email` seulement, plus à partir
  des identifiants de connexion comme `preferred_username` ou `upn`. Un fournisseur qui n'envoie pas d'`email` connecte
  toujours les comptes déjà liés, mais n'en crée plus de nouveaux.
- Une application connectée (un assistant IA, par exemple) qui ne fait rien pendant 90 jours doit être autorisée de
  nouveau.

## [6.1.0] - 2026-12-18

### Added

- Renommer un PDF depuis son aperçu (#112) : un crayon à côté de son nom, dans le bloc et en plein écran, renomme le
  fichier (le nom sous lequel il se télécharge) et le titre des blocs qui l'affichent, dans toutes les pages que vous
  pouvez modifier. Un bloc qui a reçu un titre à lui le garde. Entrée valide, Échap annule ; un nom vide est refusé et
  l'extension reste.
- Supprimer les fichiers joints (#115) : **Supprimer le fichier** dans le menu d'un bloc image, vidéo, audio, PDF ou
  fichier, et un bouton à côté de chaque fichier d'une cellule Fichiers, retirent le fichier du serveur avec le bloc
  (ou de la cellule), après confirmation. C'est refusé tant qu'une autre page, une couverture, un modèle… affiche encore
  le fichier : le message dit où. Les fichiers que plus rien n'affiche (blocs supprimés, cellules vidées, images
  déposées avant d'être placées) sont supprimés d'eux-mêmes au bout de 7 jours, sauf si une ancienne version d'une page
  les affiche encore.
- Bloc audio (#116) : `/audio`, ou un son envoyé, déposé ou collé dans une page, se lit dans la page avec lecture/pause,
  barre de progression, durée, volume, un bouton de vitesse (1× à 2×) et un bouton de téléchargement. MP3, M4A, WAV,
  OGG, Opus, AAC et FLAC. Les sons déjà présents dans des blocs fichier s'y lisent aussi, et les imports depuis d'autres
  outils, les balises `<audio>` et les sons liés seuls sur leur ligne deviennent des blocs audio.

### Fixed

- Téléphones et tablettes : un tap sur un lien dans une page modifiable l'ouvre (#110), comme un clic sur ordinateur
  (une page du site dans l'application, un autre site dans un nouvel onglet, un fichier joint dans sa visionneuse). Avant,
  le tap plaçait le curseur dans le lien et ouvrait le clavier. Un appui long place toujours le curseur pour modifier
  le lien.
- Visionneuse d'images sur écran tactile (#108) : deux doigts zooment sur l'image (jusqu'à 6×) et non plus sur toute la
  page, un doigt la déplace une fois zoomée, un double tap zoome sur l'endroit touché ou revient en arrière, et un
  glissement vers le bas ferme la visionneuse. Un tap sur une image l'ouvre (sur une page modifiable, un premier tap la
  sélectionne, un second l'ouvre).
- Les images s'ouvrent aussi en plein écran sur une page verrouillée (#109) : un clic pouvait n'ouvrir rien.
- Aperçu PDF sur téléphone (#114) : deux doigts zooment sur les pages (de 50 % à 300 %) autour de l'endroit pincé, et les
  boutons de zoom − et + sont affichés sur petit écran.
- Ouvrir un PDF ou une image en plein écran retire le curseur de la page (#111) : le clavier du téléphone ne reste plus
  par-dessus l'aperçu, et ce qu'on tape ne modifie plus la page derrière (Safari, Firefox et l'application macOS
  compris).
- Les liens vers des fichiers joints (`/api/attachments/…`) s'ouvrent comme le bloc du fichier (#113) : un PDF dans la
  visionneuse, une image dans la visionneuse d'images, les autres fichiers se téléchargent. Avant, ils renvoyaient
  l'application sur l'accueil et cassaient le bouton Retour (surtout dans l'application installée), ou ouvraient la page
  de connexion du navigateur depuis l'application de bureau.
- L'icône envoyée d'une page est de nouveau alignée avec le texte dans un lien vers cette page (#106).

## [6.0.1] - 2026-12-16

### Fixed

- Image Docker : l'image de la 6.0.0 n'a jamais été publiée, car sa construction plantait en émulant arm64. Chaque
  plateforme est maintenant construite sur une machine de son type, et la 6.0.1 apporte l'image amd64 et arm64.

## [6.0.0] - 2026-12-16

### Added

- Bloc valeur pour les tableaux de bord et les indicateurs (#97) : « /valeur » affiche un chiffre d'une base, en grand.
  Soit un calcul sur les lignes d'une vue (nombre, somme, moyenne, médiane, min, max, % cochés…, comme le pied d'un
  tableau), soit la valeur d'une propriété d'une ligne (formule ou rollup compris). Chaque tuile a un libellé, une
  icône, trois tailles, une couleur et des couleurs par seuil (par exemple rouge sous 0, vert à partir de 1 000). Avec
  une colonne de date, elle trace une petite courbe par jour, semaine, mois, trimestre ou année (en cumul si besoin,
  pour un solde) et l'évolution depuis la période précédente, en vert ou en rouge (une baisse peut être une bonne
  nouvelle). Les tuiles se mettent à jour en direct. La page de démo et le modèle Budget en montrent.
- La page de démo (« Découvrir Nootion ») existe maintenant aussi en allemand, en espagnol et en italien.
- Graphiques : moyenne, minimum ou maximum d'une colonne en plus de la somme, dates regroupées par jour, semaine,
  mois, trimestre ou année, cumul pour les courbes et les colonnes, et un titre à eux.
- Nommer une page dès sa création (#93) : une nouvelle page s'ouvre avec le curseur dans son titre, texte sélectionné,
  depuis la barre latérale, la palette de commandes, la galerie de modèles ou une nouvelle ligne de base ; la commande
  « /page » ouvre aussi la sous-page qu'elle crée. Réglage personnel, activé par défaut, dans Mon compte › Apparence
  et dans la visite guidée.
- Pages de base : masquer les propriétés d'une ligne ouverte en page (#98). Chaque propriété peut être *Toujours
  afficher*, *Masquer si vide* ou *Toujours masquer*, depuis son nom sur la page ou le menu de sa colonne ; celles
  masquées passent sous « N propriétés de plus ». Mon compte › Apparence et la visite guidée choisissent comment les
  propriétés s'affichent (visibles, repliées ou masquées), et la page d'une ligne peut choisir pour tout le monde
  depuis son menu ⋯. Les pages publiques suivent les mêmes choix.
- Bases de données : le menu Propriétés de chaque vue ajoute une propriété et ouvre les réglages de chacune (renommer,
  type, options, supprimer). Sur téléphone, où un tableau s'affiche en cartes sans en-tête, il n'y avait aucun moyen
  de le faire.
- Glisser des blocs dans une sous-page : un bloc, ou plusieurs blocs sélectionnés, glissés par leur poignée sur le
  lien d'une sous-page (ou de n'importe quelle page) partent à la fin de cette page. Ctrl+Z les ramène. Une page qui
  ne peut pas les prendre (pas le droit de la modifier, verrouillée, base de données) les laisse en place et dit
  pourquoi.
- Vidéos Nextcloud dans le bloc vidéo : collez un lien de partage public Nextcloud et la vidéo est lue directement
  depuis Nextcloud, pour toute personne qui ouvre la page, pages publiques comprises, avec n'importe quel serveur
  Nextcloud. Avec le plugin Nextcloud activé, son bouton dans un bloc vidéo vide choisit une vidéo et la copie dans la
  page. Pour les plugins, `registerFileSource` reçoit maintenant `accept` (« video/ » dans un bloc vidéo).
- Une appli Android pour les Googlebook (Intel et Arm), publiée avec les installateurs Windows, macOS et Linux : elle
  se connecte aux serveurs Nootion comme l'appli de bureau, en garde plusieurs et rouvre le dernier.
- La fenêtre « Quoi de neuf » affichée après une mise à jour est maintenant dans votre langue (français, allemand,
  espagnol ou italien), plus seulement en anglais. Les anciennes versions jamais traduites restent en anglais.
- Mon compte › Diagnostic : les 20 derniers démarrages de l'appli sur cet appareil (ouverte, rechargée, revenue après
  avoir été déchargée en arrière-plan), avec la page affichée et le dernier geste juste avant. Gardé sur l'appareil
  uniquement ; un bouton le copie pour le joindre à un signalement de bug.

### Fixed

- Téléphones : tirer pour actualiser ne recharge plus l'appli quand un doigt descend un peu en touchant le haut de la
  barre latérale ou d'une page (#95).
- Appli de bureau macOS : les confirmations (supprimer une colonne, une vue, des lignes, un commentaire…) s'ouvrent
  maintenant dans une fenêtre de l'appli. La fenêtre macOS n'affichait aucune boîte de dialogue et prenait cela pour
  un « Annuler », si bien que l'action n'avait jamais lieu (#103).

## [5.0.1] - 2026-12-14

### Fixed

- Graphe sur téléphone et tablette : deux doigts zooment sur le graphe et un doigt le déplace, sans zoomer toute la
  page (Firefox sur Android, appli installée comprise). Lever un doigt pendant un zoom continue le déplacement, et un
  zoom n'ouvre plus la page sous le doigt (#96).
- Barre latérale sur téléphone : toucher une page ou un favori ne recharge plus parfois toute l'appli au lieu de
  l'ouvrir (Firefox sur Android, appli installée comprise). Sur écran tactile, les lignes ne se glissent plus, et un
  lien de l'appli lâché là où rien ne le prend n'est plus ouvert par le navigateur. Les favoris s'y rangent avec des
  flèches monter et descendre. Les pages se déplacent toujours depuis leur menu « … » (#95).
- Bases de données sur téléphone : la rangée d'onglets de vue et la barre d'outils n'élargissent plus la page, qui
  défilait alors de côté ; chacune défile dans sa propre bande (#94).
