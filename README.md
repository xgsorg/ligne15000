# LIGNE 15000

Site professionnel de préparation d'impôts (fédéral + Québec), français par défaut avec bascule English.
Parcours client en 4 étapes : infos → feuillets à remplir → documents → envoi.

## Fonctionnalités
- Type de client : particulier, entreprise individuelle, corporation, employeur (paie/sommaires) ou mixte.
- Feuillets à remplir (particulier) : T4, RL-1, T4A, RL-31, T5/RL-3 (intérêts et dividendes),
  frais de garde (RL-24), frais médicaux, scolarité (T2202/RL-8), REER.
- Entreprise individuelle : T2125 détaillé (revenus, coût des marchandises, dépenses par catégorie,
  bureau à domicile, acomptes) et TPS/TVQ (ventes taxables, taxes perçues, CTI/RTI).
- Corporation : informations T2 (nom légal, NE, NEQ, constitution, fin d'exercice, revenus, dépenses,
  bilan, prêts aux actionnaires, dividendes versés/T5 émis, TPS/TVQ, acomptes, actionnaires).
  Le revenu de corporation n'est pas ajouté à l'estimation personnelle.
- Employeur : sommaires T4, T4A, Sommaire 1/RL-1 et T5/RL-3, plus section paie / retenues à la
  source (masse salariale, remises fédérales et Québec, soldes à remettre).
- Location T776 et gains en capital (PBR, produit de disposition, frais; 50 % imposable dans l'estimation).
- Totaux calculés côté serveur (`calculated_sections`) : net T2125/T776/T2, TPS/TVQ nette,
  soldes des sommaires T4/RL-1, remises de paie — inclus dans le courriel et l'admin.
- Téléversement de documents : photo (caméra/bibliothèque), PDF, Excel, CSV ou Word, 20 fichiers, 10 Mo chacun,
  stockés en base de données (survivent aux redéploiements si Postgres externe).
- Envoi au préparateur : courriel SMTP avec résumé, feuillets, estimation et documents en pièces jointes.
  Sans SMTP, la demande est enregistrée (admin) et le client voit un bouton courriel (mailto) de secours.
- Estimation 2025 fédéral + Québec (voir avertissement ci-dessous).
- Admin `/admin.html` : demandes, feuillets, téléchargement des documents, exports JSON/CSV.
- NAS jamais stocké en complet (3 derniers chiffres seulement si fourni).

## Important — conformité
- Ce site n'est **pas certifié par l'ARC**. NETFILE/EFILE exige une certification ARC et un logiciel homologué.
- Le site recueille les données client et une estimation; le préparateur transmet légalement avec
  son logiciel certifié, après autorisation/signature du client.
- Estimation seulement : paliers 2025, montants personnels de base, RRQ/AE/RQAP approximatifs.

## Variables d'environnement
- `DATABASE_URL` : Postgres externe séparé pour les données fiscales (ex. Neon). Sans : SQLite local `data/`.
- `ADMIN_PASSWORD` : protège `/admin.html` et les exports (choisi par le préparateur, jamais dans le chat).
- `PREPARER_EMAIL` : courriel de réception du préparateur.
- `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_SECURE` : envoi courriel.
  Sans SMTP : admin + bouton mailto de secours côté client.
- `PORT` : port HTTP.

## Lancer
```bash
npm install
ADMIN_PASSWORD=... PREPARER_EMAIL=... npm start
```
