# Frostfall Royale

Un mini battle royale d'hiver original, jouable dans le navigateur.

## Partie solo

Télécharge `Frostfall.html` depuis la dernière version publique et ouvre le fichier dans un navigateur récent.

## Salon en ligne

Le salon permet de choisir un pseudo Frostfall, de chercher les joueurs connectés, d'inviter un joueur dans un groupe de deux et de démarrer la partie en équipe. Les deux joueurs doivent se connecter au même serveur public.

Pour lancer le serveur de salon :

1. Installe Node.js 18 ou plus récent sur la machine qui héberge le jeu.
2. Dans ce dossier, lance `node server.js`.
3. Ouvre `http://localhost:4173` pour jouer localement. Pour inviter un ami à distance, le serveur doit être accessible à travers une adresse HTTPS publique.

Le serveur garde les joueurs connectés et les salons en mémoire; ils sont réinitialisés au redémarrage.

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
