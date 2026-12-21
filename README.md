# Gomoku

Gomoku (cinq en ligne) dans le navigateur, avec deux thèmes au choix : « L'Horlogerie des Roses » (sombre, floral, steampunk) et « Black Pink » (noir et rose).

- **Duel au salon** : deux joueurs sur le même écran.
- **Contre l'automate** : une IA à trois niveaux (Apprenti, Artisan, Maître horloger), calculée dans un Web Worker.
- **Partie à distance** : un joueur crée une session, l'autre la rejoint avec un code à 5 caractères ou un lien. Reconnexion automatique, revanche (les couleurs s'échangent), petite discussion.
- Plateau 13×13, 15×15 ou 19×19, règle libre ou « cinq exactement », sons synthétisés, jouable au clavier (flèches + Entrée), interface responsive.

## Thèmes

Le joueur change de thème avec le bouton palette en haut à droite, ou dans **Réglages du plateau → Thème**. Son choix est mémorisé dans le navigateur.

Chaque thème est un simple fichier de variables CSS dans `public/css/themes/` : couleurs de la page, des cartes, des boutons, du plateau, des pierres, du décor et polices. Le reste de l'interface (`style.css`, le plateau SVG) ne contient aucune couleur en dur.

**Modifier un thème** : ouvrez `public/css/themes/steampunk.css` ou `blackpink.css` et changez les valeurs, par exemple `--accent` (couleur d'accent), `--board-1/2/3` (bois du plateau) ou `--stone-white-1..4` (dégradé des pierres blanches). Rechargez la page.

**Ajouter un thème** :

1. copiez un fichier existant, par exemple `public/css/themes/ocean.css`, et remplacez le sélecteur par `:root[data-theme="ocean"]` (gardez `:root,` seulement dans le thème par défaut) ;
2. ajoutez `<link rel="stylesheet" href="css/themes/ocean.css">` dans `public/index.html`, à côté des autres thèmes ;
3. déclarez-le dans `public/js/themes.js` : `{ id: 'ocean', label: 'Océan', subtitle: 'Sous la vague' }`.

Le premier thème de la liste dans `themes.js` est celui proposé par défaut. Les variables `--show-gears`, `--show-roses`, `--show-leaves`, `--show-hearts` et `--show-stage` (`block` ou `none`) choisissent le décor d’arrière-plan ; `--show-stage` active la scène de concert (projecteurs, paillettes, sol lumineux) du thème Black Pink.

## Lancer en local

Node.js 18 ou plus récent :

```bash
npm install
npm start          # http://localhost:3000
npm test           # règles, IA et serveur
```

Variables d'environnement : `PORT` (3000 par défaut) et `HOST` (`0.0.0.0` par défaut).

## Héberger sur votre serveur

Le serveur (`server.js`) sert l'interface **et** les sessions en ligne (WebSocket sur le chemin `/ws`) depuis un seul port. Une route `/healthz` répond `ok` pour la supervision.

### Avec Docker (recommandé)

Prérequis : Docker et le plugin Docker Compose sur le serveur.

```bash
git clone https://github.com/Zaneriis/gomoku.git
cd gomoku
docker compose up -d --build
```

Le jeu répond alors sur `http://<votre-serveur>:3000`. Commandes utiles :

| Action | Commande |
| --- | --- |
| Voir l'état (le conteneur passe à `healthy`) | `docker compose ps` |
| Suivre les journaux | `docker compose logs -f` |
| Mettre à jour après un `git pull` | `docker compose up -d --build` |
| Arrêter | `docker compose down` |

Pour exposer un autre port de l'hôte, créez un fichier `.env` à côté de `docker-compose.yml` :

```bash
echo "GOMOKU_PORT=8080" > .env
docker compose up -d
```

Le conteneur tourne avec l'utilisateur non privilégié `node`, un système de fichiers en lecture seule, un redémarrage automatique (`unless-stopped`), une vérification de santé sur `/healthz` et des journaux limités à 30 Mo. Il s'arrête proprement sur `docker stop`.

Sans Compose :

```bash
docker build -t gomoku .
docker run -d --name gomoku --restart unless-stopped -p 3000:3000 gomoku
```

### Sans Docker (systemd)

```ini
# /etc/systemd/system/gomoku.service
[Unit]
Description=Gomoku
After=network.target

[Service]
WorkingDirectory=/opt/gomoku
ExecStart=/usr/bin/node server.js
Environment=PORT=3000
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
```

```bash
cd /opt/gomoku && npm ci --omit=dev
sudo systemctl enable --now gomoku
```

### Derrière Nginx (HTTPS)

Le proxy doit laisser passer la mise à niveau WebSocket :

```nginx
server {
    server_name gomoku.example.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 3600s;
    }
}
```

En HTTPS, le navigateur se connecte automatiquement en `wss://`.

## Fonctionnement des sessions

- Le serveur fait autorité : il vérifie le tour et la validité de chaque coup avec le même moteur de règles que le navigateur (`public/js/gomoku.js`).
- Chaque joueur reçoit un jeton conservé dans l'onglet : en cas de rechargement ou de coupure réseau, il reprend sa place automatiquement.
- Les sessions sont gardées en mémoire ; une session sans joueur connecté est supprimée au bout de 30 minutes. Un redémarrage du serveur efface les sessions en cours.

## Structure

```
server.js            serveur HTTP + WebSocket
src/rooms.js         gestion des sessions en ligne
public/index.html    interface
public/css/style.css mise en page (sans couleurs)
public/css/themes/   un fichier par thème
public/js/themes.js  liste des thèmes
public/js/gomoku.js  règles (partagées avec le serveur)
public/js/ai.js      IA (négamax alpha-bêta, évaluation par fenêtres)
public/js/board.js   plateau SVG
public/js/app.js     modes de jeu et menus
public/js/online.js  client WebSocket
test/                tests (node --test)
```
