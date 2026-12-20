# Frostfall Royale

Un mini battle royale d'hiver original, jouable dans le navigateur.

## Partie solo

Télécharge `Frostfall.html` depuis la dernière version publique et ouvre le fichier dans un navigateur récent.

## Salon en ligne

Le salon permet de choisir un pseudo Frostfall, de chercher les joueurs connectés, d'inviter un joueur dans un groupe de deux et de démarrer la partie en équipe. Les deux joueurs doivent se connecter au même serveur public.

### Déployer le salon publiquement

1. Clique sur [Déployer Frostfall sur Render](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2Fronaldolapierre07-cyber%2Ffrostfall-winter-royale) et autorise Render à lire le dépôt public.
2. Render lit `render.yaml`, construit et démarre le serveur; attends que le déploiement indique qu'il est prêt.
3. Ouvre l'adresse HTTPS fournie par Render et envoie-la à ton ami.

Pour tester localement, installe Node.js 18 ou plus récent, puis lance `npm start` dans ce dossier et ouvre `http://localhost:4173`.

Le serveur garde les joueurs connectés et les salons en mémoire; ils sont réinitialisés au redémarrage. L'offre gratuite peut mettre le service en veille lorsqu'il n'est pas utilisé.

## Téléphone

Sur Android ou iPhone, ouvre le lien HTTPS du jeu en mode portrait ou paysage. Le mouvement utilise le joystick gauche, viser et tirer se font sur le côté droit, et les boutons permettent de recharger ou d'ouvrir un coffre. Pour installer l'application, utilise « Ajouter à l'écran d'accueil » dans le navigateur.

L'archive complète du projet : https://github.com/ronaldolapierre07-cyber/frostfall-winter-royale/archive/refs/heads/main.zip

## Commandes

- `W` : avancer
- `A` : aller à gauche
- `S` : reculer
- `D` : aller à droite
- Souris : viser
- Clic gauche : tirer
- `R` : recharger
- `E` près d'un coffre : obtenir une arme aléatoire
- Manette : stick gauche pour bouger, stick droit pour viser, gâchette droite pour tirer, `X` pour recharger, `Y` pour ouvrir un coffre

Les coffres peuvent donner quatre armes avec des raretés commune, rare, épique ou légendaire. Les armes rares font plus de dégâts.

Le jeu utilise ses propres personnages, décors et éléments visuels; il ne reprend pas les ressources propriétaires d'autres jeux.
