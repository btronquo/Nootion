# Journal des modifications (français)

Traduction des notes de version de [CHANGELOG.md](../CHANGELOG.md), affichée dans la fenêtre « Quoi de neuf dans Nootion » après
une mise à jour. Une version absente de ce fichier s'affiche en anglais.

## [6.5.0] - 2027-01-01

### Added

- Les onglets de vues d'une base peuvent montrer une autre base : le « + » après les onglets ouvre une grille de
  dispositions, puis *Autre source de données*, pour ajouter un onglet qui montre une base existante de l'espace, ou
  une nouvelle créée à côté. Sur un tel onglet, la grille crée des vues de la base qu'il montre, nommée en haut du menu.
  L'onglet a sa propre disposition, son icône, ses filtres et ses tris ; ses lignes et ses colonnes sont celles de
  l'autre base, modifiées avec les droits qu'on y a. Les personnes qui ne peuvent pas ouvrir cette base ne voient pas
  l'onglet, qui se cache aussi tant que cette base est à la corbeille et sur les liens publics qui ne la publient pas.
  L'API REST (`sourceId`, `newSource`) et les outils MCP (`dataSource`) le font aussi.
- Les assistants connectés en MCP peuvent ajouter des fichiers à une page (#153) : l'outil `attach_file` envoie une
  image, une capture d'écran, un PDF, un son ou tout document, en base64 ou en URL `data:`, et l'affiche à la fin de la
  page (une image, un lecteur ou un bloc fichier), ou se contente de l'envoyer et renvoie le Markdown pour le placer
  ailleurs. La taille maximale d'envoi du serveur s'applique, et les connexions en lecture seule n'ont pas l'outil.
- Les assistants connectés en MCP peuvent réparer leurs erreurs (#154) : `list_trash` et `restore_page` ramènent une
  page, une base ou une ligne mise à la corbeille, avec ses sous-pages ; `list_page_history` liste les versions d'une
  page, `read_page` en lit une ancienne avec son `versionId`, et `restore_page_version` la remet. Le contenu actuel est
  d'abord gardé dans l'historique, et la version remise porte le nom de l'agent. Par l'API REST, les jetons peuvent
  lister la corbeille d'un espace (`GET /api/workspaces/:id/trash`), et la lecture d'une version la donne aussi en
  Markdown.
- Les assistants connectés en MCP peuvent participer à une relecture avec des commentaires (#154) : `list_comments` lit
  les fils d'une page, `add_comment` commente une page ou répond dans un fil, et `resolve_comment` en résout un, ce que
  les agents ne font que sur demande, pour qu'une remarque ne disparaisse pas avant que vous ayez vérifié la
  modification. Un commentaire écrit ou un fil résolu avec un jeton affiche *via Claude* (le nom du jeton) à côté du nom
  de la personne, dans l'application et par l'API (`agent`, `resolvedByAgent`).
- Les assistants connectés en MCP peuvent remodeler une base, pas seulement la remplir (#155) : `add_column` ajoute une
  colonne (avec ses options, sa description, sa formule ou son préfixe), `update_column` en renomme une, change sa
  description ou sa formule, et ajoute, renomme ou recolore des options en gardant les autres et les cellules qui les
  utilisent ; `create_view`, `update_view` et `delete_view` gèrent les vues avec leurs filtres, tris, regroupements et
  colonnes masquées, donnés par noms de colonnes et d'options, et `get_database` montre désormais ces réglages.
  `duplicate_row` copie une ligne juste après elle, `move_database_row` réordonne les lignes et `add_database_row`
  accepte la ligne après laquelle placer la nouvelle. Une base verrouillée garde ses colonnes et ses vues.
- Les assistants connectés en MCP peuvent supprimer une colonne (`delete_column`), changer son type ou retirer des
  options (`update_column`), ce qui peut effacer des valeurs pour de bon (#155). L'outil refuse d'abord et dit combien
  de cellules seraient vidées ou converties, et les agents doivent vous demander avant de rappeler avec
  `confirm: true` ; une colonne sans valeurs part tout de suite. Par l'API REST, `PATCH` et
  `DELETE /api/databases/:id/properties/:propId` acceptent un essai à blanc qui dit la même chose sans rien changer.
- Sur téléphone, les cellules ouvrent leurs choix dans un panneau qui monte du bas de l'écran (#157) : les cellules de
  sélection, sélection multiple, statut, personne et relation montrent une liste pleine largeur aux grandes lignes, sans
  ouvrir le clavier d'abord. Un appui choisit une option unique et ferme le panneau ; Terminé ferme une sélection
  multiple. La recherche n'apparaît qu'à partir de 9 options, et une ligne « Nouvelle option » en crée une. Les
  relations gardent leur recherche visible, sans focus. Les cellules de date et de fichier s'ouvrent dans le même
  panneau, avec de grandes lignes et de grands boutons, et le sélecteur de date du téléphone ne s'ouvre qu'au toucher
  d'une date. Rien ne change sur ordinateur et tablette.
- Bases de données : une colonne de fichiers peut donner sa couverture à chaque ligne (#164). Cochez *Utiliser comme
  couverture* dans le menu de la colonne, et la première image de la cellule de chaque ligne devient la couverture de
  sa page, de sa carte de galerie et de sa page publique ; les PDF et autres fichiers sont ignorés. La couverture suit
  la colonne chaque fois que l'image change. Une ligne dont la cellule n'a pas d'image garde la couverture mise sur sa
  page (ou, dans une galerie, la première image de son contenu), et décocher l'option ramène toutes les couvertures
  mises à la main. Une seule colonne de fichiers au plus porte l'option.
- Bases de données : un modèle de ligne peut s'appliquer à des lignes qui existent déjà (#165), par exemple des lignes
  importées depuis d'autres outils. Une ligne vide propose les modèles de sa base sous ses propriétés, celui par défaut
  en premier ; une ligne qui a du contenu les trouve dans le menu de sa page ou de la ligne, et le contenu du modèle se
  place après le sien, sans rien retirer. Plusieurs lignes cochées peuvent recevoir un modèle d'un coup depuis la barre
  de sélection. Le modèle ne remplit que les cellules vides : les valeurs, titres, icônes et couvertures déjà mis sont
  gardés. Les lignes verrouillées et celles en lecture seule sont ignorées.
- Les raccourcis clavier de l'application se changent (Mon compte › Raccourcis) : recherche et commandes (Ctrl+K),
  afficher ou masquer le panneau latéral (Ctrl+\\), la note du jour (Ctrl+Alt+J) et la saisie rapide (Ctrl+Alt+N).
  Cliquez sur un raccourci et appuyez sur les nouvelles touches, Suppr l'enlève, et la flèche remet celui par défaut.
  Ils sont gardés avec le compte, donc vous suivent sur chaque ordinateur, et les menus et astuces montrent les vôtres.
  Ctrl+P peut remplacer Ctrl+K, comme dans d'autres outils ; les raccourcis de l'éditeur (Ctrl+B, Ctrl+Z…) ne peuvent
  pas être pris.
- La recherche trouve une phrase exacte entre guillemets droits : `"tarte aux pommes"` ne trouve que les pages où ces
  mots se suivent, dans cet ordre, tandis que `tarte pommes` trouve toujours toutes les pages qui ont les deux mots. Un
  guillemet laissé ouvert pendant la saisie cherche déjà la phrase ; les guillemets courbes et « » marchent aussi. Cela
  vaut aussi pour la recherche des mini-sites.
- Les Favoris, les espaces et « Partagé avec moi » du panneau latéral se replient et se déplient d'un clic sur leur
  nom, et restent ainsi sur cet appareil.
- Bases de données : les onglets de vues se glissent à une nouvelle place, et chaque vue peut avoir sa propre icône (un
  emoji, une icône de la bibliothèque ou une icône envoyée), choisie à côté de son nom dans le menu de l'onglet, qui a
  aussi *Déplacer vers la gauche* et *Déplacer vers la droite*. Par l'API, `PUT /api/databases/:id/views/order` met les
  vues dans un nouvel ordre.
- Bases de données : un clic sur Filtrer ou Trier masque la barre des filtres et des tris sous les onglets, puis la
  réaffiche, sans les désactiver ; les boutons restent bleus tant qu'ils s'appliquent. Les tris de la vue apparaissent
  en pastille dans cette barre.
- Mon compte › Langue › **Devise par défaut** : les colonnes de devise que vous créez démarrent dans cette devise, au
  lieu de l'euro. Les colonnes de devise proposent 25 devises.
- Un quatrième niveau de titres, *Très petit titre* : depuis le menu « / », `####` suivi d'une espace, Ctrl+Alt+4, ou le
  menu « Transformer en » d'un bloc, avec aussi un titre dépliable de niveau 4. Le Markdown et le HTML importés (imports
  depuis d'autres outils, API, MCP) gardent leurs titres de quatrième niveau, qui devenaient de niveau 3, et les plus
  profonds deviennent de niveau 4.
- Plusieurs blocs sélectionnés peuvent être transformés d'un coup : le menu de leur poignée propose désormais
  « Transformer en », pour du texte, des titres, des listes, des citations, des blocs mis en évidence ou du code, en une
  étape qu'annule Ctrl+Z. Transformés en liste, ils deviennent les éléments d'une seule liste ; chacun garde sa couleur
  et ses liens, et ils restent sélectionnés.
- Une base dans une page peut être transformée en tableau simple, depuis le menu de son bloc (**Transformer en tableau
  simple**) : une ligne d'en-tête avec les noms des colonnes, puis une ligne par ligne de la base avec le texte de ses
  cellules, dans l'ordre et avec les colonnes de la vue affichée. C'est confirmé d'abord, car les vues, les filtres, les
  types de colonnes et le contenu de la page de chaque ligne ne suivent pas, et la base part à la corbeille, où elle
  peut être restaurée. Une vue liée devient aussi un tableau, mais laisse sa base où elle est.

### Changed

- Sur téléphone, une ligne de base s'ouvre en page, au lieu d'un panneau latéral qui couvrait tout l'écran avec moins
  que la page (#156). Un lien copié sur ordinateur avec `?peek=` ouvre aussi la page de la ligne, avec la base derrière,
  pour que le retour y ramène.

### Fixed

- Transformer une colonne de texte en colonne de date n'efface plus les dates qu'elle ne savait pas lire (#163). Les
  dates écrites en toutes lettres, comme d'autres outils les exportent (« 18 octobre 2018 », « October 18, 2018 3:00
  PM »), sont comprises dans les cinq langues de l'interface, avec un jour de la semaine, une heure ou la fin d'une
  période ; « 03/15/2026 » se lit mois en premier quand les dates de la colonne ne se lisent que comme ça. Rien n'est
  inventé sans année. Avant tout changement de type, la confirmation dit maintenant combien de valeurs, sur combien, ne
  peuvent pas être converties et seraient effacées. Les tableurs importés en bases lisent leurs dates de la même façon.
- L'icône d'une colonne de devise suit sa devise ($, £, ¥…) au lieu de toujours montrer €.
- Un texte surligné sur plusieurs lignes ne revient plus à une seule ligne quand on clique sur la poignée (⋮⋮) de l'une
  d'elles : les blocs qu'il couvre sont sélectionnés, et le menu agit sur tous.
- Le panneau latéral, où une ligne de base s'ouvre à côté de sa page, revient aussi là où vous l'aviez laissé (#131) :
  en reculant ou en avançant, d'une ligne à l'autre, après un rechargement et en changeant d'onglet dans la barre
  d'onglets. Il revenait en haut. Une ligne ouverte depuis sa base démarre toujours en haut.
- Un bloc qu'on glisse peut aller en haut ou en bas d'une longue page : la page défile quand le pointeur approche de
  son haut ou de son bas, d'autant plus vite qu'il en est proche, et avec la molette de la souris quand le navigateur
  la laisse passer.
- Blocs de code : *Retour à la ligne* montre son libellé dans la barre du bloc, la barre de défilement horizontale d'un
  long bloc apparaît tant que la souris est sur le code, et sélectionner au-delà de son bord gauche ou droit le fait
  défiler.

## [6.4.0] - 2026-12-27

### Added

- Bases de données : l'action **Modifier** de la barre de sélection change aussi les colonnes de relation et de personne
  sur toutes les lignes sélectionnées : ajouter des lignes liées ou des personnes à celles de chaque ligne, en retirer,
  les remplacer ou les vider ; une relation dans les deux sens suit de l'autre côté (#150).
- Mon compte › Apparence › **Créer les pages en pleine largeur** : les pages, bases de données, lignes de base, notes de
  la boîte de réception et notes du jour que vous créez démarrent en pleine largeur, au lieu d'activer Pleine largeur
  page après page (#146). Chaque page reste réglable dans son menu.
- Assistants connectés en MCP : un outil `whoami` indique au nom de quel utilisateur agit la connexion (id, nom, rôle)
  et ce qu'elle peut atteindre, pour se mettre dans une colonne Personne ou filtrer une recherche par auteur (#147).
  `update_page` change aussi la pleine largeur, la police et la description d'une base, et les outils d'écriture
  acceptent le JSON de l'éditeur (`content`) pour ce que le Markdown ne sait pas dire ; `read_page` le donne avec
  `format: "json"`.
- API : la liste des pages d'un espace donne pour chaque page `fullWidth`, `locked`, `font` et `description`, et une
  nouvelle ligne de base accepte `content` (le JSON de l'éditeur) en plus de `markdown`.

### Fixed

- Appli de bureau sur macOS : l'espace sur cet ordinateur s'ouvre au lancement au lieu d'afficher
  `{"error":"not_found","message":"Not found"}` (#151).
- Le Markdown envoyé par l'API et les outils MCP garde les blocs mis en évidence (`> [!note]`, ou une citation qui
  commence par un emoji), les blocs dépliables `<details>`, le `==surlignage==` et le `<u>soulignement</u>`, comme
  l'import de fichiers le faisait déjà : une page exportée en Markdown puis renvoyée garde sa mise en page (#145).
- MCP : `read_page` montre les valeurs de n'importe quelle ligne de base ; dans une base de plus de 1000 lignes, celles
  au-delà du millier ressemblaient à des pages ordinaires (#148).

## [6.3.1] - 2026-12-25

### Fixed

- Ouvrir une page ne supprime plus jamais les blocs que l'appli ne connaît pas. Une fenêtre ouverte avant l'installation
  (ou la mise à jour) d'un plugin supprimait ses blocs de la page, pour tout le monde, dès qu'elle l'affichait ; elle
  recharge maintenant les plugins et les affiche. Les blocs d'un plugin désinstallé sont gardés en attente au lieu
  d'être supprimés, et les blocs d'une version plus récente de Nootion laissent la page en lecture seule jusqu'à son
  rechargement. De même dans les blocs synchronisés.
- Glisser un bloc mis en évidence, un bloc de citation ou un bloc dépliable par la poignée de sa première ligne déplace
  le bloc entier. Cette ligne sortait seule du bloc, en texte simple : le bloc mis en évidence disparaissait alors, et le
  titre d'un bloc dépliable laissait derrière lui un bloc dépliable sans titre.
- Sortir le seul bloc d'une colonne supprime la colonne qu'il laisse vide ; s'il ne reste qu'une colonne, ses blocs
  prennent la place des colonnes, comme Retour arrière dans une colonne vide le faisait déjà.
- La recherche du menu **Transformer en** trouve aussi chaque type de bloc par son nom anglais et d'autres mots, comme
  le menu « / » (« callout » trouve le bloc mis en évidence), et ignore les accents.
- Téléphones : les cartes de la vue tableau peuvent être sélectionnées (#143). Un appui long coche une carte, puis un
  toucher coche ou décoche les autres au lieu de les ouvrir, et la barre de sélection (modifier, tout sélectionner,
  supprimer) s'affiche au-dessus.

## [6.3.0] - 2026-12-24

### Added

- Des blocs sous un bloc de texte (#139) : Tab place n'importe quel bloc sous le bloc de texte au-dessus, Maj+Tab l'en
  ressort, pour écrire ses notes en plan. Le parent ressemble à du texte ordinaire et emmène ses enfants quand on le
  déplace, le copie ou le supprime ; transformer un enfant en un autre bloc (code, titre, liste) le garde sous son
  parent. La flèche à gauche d'un parent (ou Ctrl+Entrée dedans) replie ses enfants ; comme pour les blocs dépliables,
  ce choix est retenu sur chaque appareil et ne change pas la page pour les autres. Les pages importées depuis d'autres
  outils gardent leurs blocs indentés.
- Modifier plusieurs lignes à la fois (#133) : les lignes cochées dans une vue ont une action **Modifier**, pour leur
  donner à toutes la même valeur dans une colonne. Les cases à cocher, sélections et statuts sont remplacés, les
  sélections multiples peuvent ajouter, retirer ou remplacer des options, et toutes peuvent être vidées. Les
  automatisations se lancent pour chaque ligne.
- Sélectionner aussi les cartes des vues Kanban, galerie, liste, calendrier et chronologie (#134) : une case au survol,
  un appui long sur écran tactile, ou Maj+clic, avec la même barre de sélection que les tableaux (modifier, tout
  sélectionner, supprimer, Échap pour annuler).
- Automatisations sur une page (#132) : une page qui n'est pas une base, comme la boîte de réception, a ses
  automatisations (⋯ › Automatisations) avec le déclencheur « Une page est ajoutée sous celle-ci » : créée là, capturée
  dans la boîte de réception (capture rapide, partage vers l'appli, API, assistant) ou déplacée là. Sur la boîte de
  réception, elle envoie chaque note capturée vers un autre service dès son arrivée (n8n, Zapier, Home Assistant…).
  `{{page.content}}` donne le contenu de la page en Markdown, et un webhook sans corps l'envoie aussi.
- Webhooks signés : une case **Signer la requête** dans l'étape webhook ajoute les en-têtes [Standard
  Webhooks](https://www.standardwebhooks.com) (`webhook-id`, `webhook-timestamp`, `webhook-signature`). Les
  administrateurs créent, remplacent ou retirent le secret de signature dans Administration › Sécurité ; il est chiffré
  sur le serveur et n'apparaît jamais dans un bouton. Une étape qui demande une signature échoue quand le serveur n'a
  pas de secret, au lieu d'envoyer une requête non signée.
- Colonnes des tableaux, depuis leur menu : **Figer jusqu'à cette colonne** garde les premières colonnes visibles quand
  le tableau défile vers la droite, **Insérer à gauche / à droite** ajoute une colonne à côté, et **Dupliquer la
  propriété** la copie avec ses réglages et ses valeurs (la copie d'une relation à double sens est une relation simple).
  **Renvoyer à la ligne** affiche tout le contenu d'une colonne sur plusieurs lignes. Figer et renvoyer à la ligne se
  règlent par vue.
- Description des propriétés : le ⓘ à côté du nom d'une propriété dit à quoi elle sert ; la description s'affiche au
  survol de l'en-tête de la colonne et de la propriété sur la page d'une ligne.
- Les encadrés prennent n'importe quelle icône : un clic sur l'icône ouvre le sélecteur des icônes de page, avec les
  emojis, les images importées sur le serveur, un nouvel onglet **Icônes** de près de 300 icônes au trait, sobres, à la
  couleur du texte de l'encadré, ou pas d'icône du tout.
- Des barres de défilement fines, arrondies et aux couleurs du thème, qui s'affichent quand la souris est sur ce qui
  défile. Mon compte › Apparence › Barres de défilement propose « Au survol » (par défaut), « Toujours visibles » ou «
  Masquées ». Téléphones et tablettes gardent les leurs.
- En laissant la souris sur un lien, on voit où il mène : l'adresse d'un lien web, ou la page (icône, titre et pages
  au-dessus) d'un lien vers une page, avec un bouton pour copier l'adresse et, sur une page modifiable, un pour modifier
  le lien.

### Changed

- L'en-tête de la page reste en haut au défilement (#135), sur ordinateur aussi : le fil d'Ariane et les boutons de la
  page ne partent plus avec le contenu.
- Les colonnes case à cocher ne sont pas plus larges que leur case (#136), avec seulement l'icône dans leur en-tête (le
  nom s'affiche au survol) et des cases centrées. Les colonnes dont la largeur était déjà réglée la gardent.
- Les liens prennent la couleur du texte qui les entoure, avec un soulignement doux, au lieu du bleu vif ; les liens
  vers des pages ne soulignent que leur titre.
- La page Tâches et son widget de l'accueil ne listent que les tâches prévues : celles qui ont une date, une répétition
  ou une mention de vous (ou d'un de vos groupes). Une ligne dit combien de cases sont laissées de côté, et l'option
  **Toutes les cases**, retenue sur l'appareil, les affiche toutes à nouveau. `GET /api/tasks?planned=1` fait de même
  pour les scripts.
- Réordonner les options d'une sélection ou d'un statut : les poignées sont toujours visibles, et l'option soulevée suit
  le pointeur pendant que les autres s'écartent, comme les colonnes des tableaux. Une option de statut peut se poser en
  tête ou en fin de n'importe quelle catégorie, même vide.
- La barre d'outils des vues de base peut n'afficher que les icônes (décocher « Afficher le nom des outils » dans le
  menu ⋯ de la vue), et le bouton « N masquées » de l'en-tête d'un tableau peut être retiré, puis remis depuis le menu
  Propriétés de la vue.
- Une appli restée ouverte pendant la mise à jour du serveur (un onglet du navigateur, l'appli de bureau ou Android) ne
  peut plus modifier les pages : elle demande à être rechargée. Son ancien éditeur aurait supprimé les sortes de blocs
  qu'il ne connaît pas encore. L'appli de bureau et le serveur avec lequel elle se synchronise doivent maintenant être à
  jour tous les deux : le plus ancien est refusé, avec un message qui dit lequel.

### Fixed

- Ouvrir une page avec des centaines de blocs de code ne fige plus l'éditeur (#137) : chaque langage n'est chargé qu'une
  fois pour toute la page, et un langage qui ne peut pas être téléchargé (hors ligne) n'est plus redemandé sans fin.
- La recherche plein texte trouve les mots des listes imbriquées, citations, cellules de tableau et encadrés (#138) :
  leur texte était collé à celui des blocs qu'ils contiennent (« Start » + « 0001 » donnait « Start0001 »). Les pages
  existantes sont réindexées en arrière-plan après la mise à jour.
- Appli Android : un serveur du réseau local (un NAS à 192.168.1.20:3000, par exemple) ne répondait plus sous Android
  17, alors que le navigateur du téléphone y arrivait. Android 17 demande désormais aux applis la permission Appareils à
  proximité (réseau local) : l'appli la demande au premier lancement.
- Précédent et Suivant (#131), un rechargement de l'appli ou un changement d'onglet dans la barre d'onglets retrouvent
  une page là où on l'avait laissée. Elle revenait en haut, ou défilée comme la page que l'on quittait. Un lien ouvre
  toujours la page en haut.
- Le titre d'une page ne perd plus de lettres quand la connexion est lente : la réponse à un enregistrement précédent
  remettait l'ancien titre par-dessus ce qui venait d'être tapé. Le titre d'une ligne modifié juste avant de fermer son
  panneau latéral est lui aussi enregistré.
- Fermer une ligne ouverte à côté de la page ne laisse plus d'étape dans l'historique : un seul retour arrière quitte la
  page, au lieu de deux.
- La barre latérale retient les pages dépliées après un rechargement, et se déplie jusqu'à la page ouverte depuis un
  lien ou la recherche.
- Précédent et Suivant ferment la fenêtre ouverte par-dessus la page (recherche, visionneuse d'images ou de PDF,
  confirmation…), qui restait sur la page suivante. Une capture rapide déjà commencée reste ouverte.
- En revenant sur une page, la recherche tapée dans ses vues de base est retrouvée. Une nouvelle visite repart sans
  recherche.

### Security

- Les formulaires publics de boutons n'exécutent plus que les étapes validées. Un formulaire agit avec les droits de la
  personne qui a créé son lien ; ce lien garde désormais une empreinte des étapes et des questions validées. Si
  quelqu'un d'autre les change, le formulaire est suspendu (« Ce formulaire n'existe pas ou n'est plus ouvert ») jusqu'à
  ce qu'une personne revalide les étapes depuis les réglages du bouton ; il agit alors avec les droits de cette
  personne. Enregistrer son propre bouton valide ses étapes, donc rien ne change pour vous. Les réglages du lien
  indiquent avec les droits de qui les réponses s'exécutent. Seule cette personne peut retirer le mot de passe ou la
  date de fin sans revalider les étapes, et les invités ne peuvent plus créer, revalider ni supprimer le lien public
  d'un formulaire. Les liens existants valident les étapes de leur bouton au premier démarrage après la mise à jour.
- Les pages publiques et la galerie de modèles du serveur n'affichent un bloc synchronisé venant d'une autre page que si
  toutes les personnes qui peuvent modifier la page publiée peuvent le lire. Sinon, « Pas d'accès à ce contenu »
  s'affiche à sa place.
- Une invitation ne fonctionne plus si son auteur a perdu le droit de la créer (accès à la page retiré, compte
  désactivé, rôle d'administrateur retiré). Les invitations en attente d'un compte désactivé ou rétrogradé sont
  supprimées.
- Dupliquer une ligne, ou en créer une depuis un modèle de ligne, ne garde ses liens de relation à double sens que vers
  les bases que vous pouvez modifier.
- Un modèle récurrent ou une automatisation ne copie plus un modèle dans une page que certains éditeurs du modèle ne
  peuvent pas modifier : l'exécution s'arrête et les nomme, et une telle récurrence ne peut pas être enregistrée.
- En édition en direct, une mention est toujours attribuée à la personne qui l'a écrite, et on ne peut plus programmer
  un rappel pour quelqu'un d'autre.
- La mise à jour est recommandée.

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
