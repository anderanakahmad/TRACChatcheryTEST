/** Owner-controlled settings: no build system required. */
export const SITE = {
  DATA_SOURCE: 'demo', // demo, json, supabase
  DATA_FILE: './data/nests.json',
  DEMO_FILE: './data/demo-nests.json',
  SUPABASE_URL: '',
  SUPABASE_PUBLISHABLE_KEY: '', // browser-safe public key; NEVER a service-role key
  ORGANIZATION_NAME: 'TRACC',
  WEBSITE_URL: 'https://tracc.org/',
  // Optional artist-supplied illustration paths. Leave blank to keep original artwork/icons.
  HERO_ART_URL: './assets/illustrations/tracc-main-turtle.webp?v=art-20261220-b', // e.g. './assets/illustrations/community-turtle.png'
  STATUS_ICONS: { incubating: '', emergence_soon: '', awaiting_update: '', emerged: '', excavated: '' },
  CARD_ART_URLS: { incubating: './assets/illustrations/tracc-incubating-eggs.webp?v=incubating-v14', emergence_soon: './assets/illustrations/tracc-emerging-hatchling.webp?v=art-20261220-b', awaiting_update: './assets/illustrations/tracc-emerging-hatchling.webp', emerged: './assets/illustrations/tracc-emerged-hatchling.webp?v=art-20261220-b', excavated: './assets/illustrations/tracc-emerged-hatchling.webp' },
  INSTAGRAM_URL: 'https://www.instagram.com/traccborneo/',
};
