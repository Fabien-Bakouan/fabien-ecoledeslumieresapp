// ⚙️  Seul fichier à modifier dans le code.
// Ces deux valeurs sont publiques par conception (la sécurité est assurée par la base de données).
// Tu les trouves dans Supabase > Project Settings > API.
export const SUPABASE_URL = 'https://goccsmugyxyygcpqhfhq.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_LqyqlQ0KKHohv3qNmgNRvA_lyUnMhAQ';

// Fuseau horaire de référence pour les réunions (nom IANA).
// Les heures saisies par l'administrateur et affichées à tous sont dans ce fuseau.
export const TIMEZONE = 'Africa/Ouagadougou';
export const TIMEZONE_LABEL = 'heure de Ouagadougou (GMT)';

// Réunion hebdomadaire habituelle : samedi (6) de 21h à 23h.
export const WEEKLY = { weekday: 6, start: '21:00', end: '23:00' };

// Pour les personnes qui veulent intégrer l'École : elles peuvent signaler leur inscription (gratuite) ici.
export const CONTACT_WHATSAPP = ['+226 54 96 20 72', '+226 62 19 02 70'];
export const CONTACT_EMAIL = 'ecoledeslumieresm516@gmail.com';

/** Clé publique des notifications (Web Push / VAPID). La clé privée reste côté serveur. */
export const VAPID_PUBLIC_KEY = 'BDu7TbCjdmFvjf0jLLQ-smZn3VFUJKupBacvdvGU-VSgJgDHFomDLzAAtUcMLEPgyHUyRpB0WvQeQE1o4cE08cE';

// Logo de l'École. Pour le changer : remplace ces fichiers dans le dossier assets/ (même nom, image carrée),
// ou mets ici le chemin d'une autre image. Voir LOGO.md.
export const LOGO = 'assets/logo.png';        // 512 × 512
export const LOGO_SMALL = 'assets/logo-192.png'; // 192 × 192
