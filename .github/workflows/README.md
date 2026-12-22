# Workflows GitHub

- [node.js.yml](node.js.yml) : vérifications à chaque envoi et chaque PR (formatage, lint, build, tests unitaires, e2e et visuels).
- [publier-arbre.yml](publier-arbre.yml) : publie « Arbre familial » sur GitHub Pages à chaque fusion dans master.
- [maj-captures.yml](maj-captures.yml) : régénère les captures de référence des tests visuels quand un commit d'une branche contient `[maj-captures]`.

Les workflows hérités de Topola (CodeQL, Docker, WikiTree, aperçus de PR, sondes quotidiennes) ont été retirés : ils visaient les sites de Topola et échouaient sur ce fork.
