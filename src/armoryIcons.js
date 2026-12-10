// Unified Industrial Survival SVG Icon System for BLACKOUT SHIFT Armory,
// Operators, Connected Talent Trees, Rigs, Blueprints, Stash, and Black Market.
// Replaces generic Unicode symbols and emoji with consistent geometric game iconography.

const SVG_NS = 'http://www.w3.org/2000/svg';

const ICON_PATHS = {
  // Tiered Currencies
  credit:
    '<polygon points="12,2 21,7 21,17 12,22 3,17 3,7" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
    '<path d="M12 5.5v13M15 8.8c0-1.3-1.3-2.1-3-2.1s-3 .8-3 2c0 1.4 1.4 1.8 3 2.2 1.6.4 3 .9 3 2.3 0 1.3-1.3 2.1-3 2.1s-3-.8-3-2.1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  scrap:
    '<path d="M10.2 2.6h3.6l.6 2.5a7.3 7.3 0 0 1 1.9.8l2.2-1.3 2.5 2.5-1.3 2.2c.3.6.6 1.2.8 1.9l2.5.6v3.6l-2.5.6a7.3 7.3 0 0 1-.8 1.9l1.3 2.2-2.5 2.5-2.2-1.3a7.3 7.3 0 0 1-1.9.8l-.6 2.5h-3.6l-.6-2.5a7.3 7.3 0 0 1-1.9-.8l-2.2 1.3-2.5-2.5 1.3-2.2a7.3 7.3 0 0 1-.8-1.9L1 13.8v-3.6l2.5-.6c.2-.7.5-1.3.8-1.9L3 5.5 5.5 3l2.2 1.3c.6-.3 1.2-.6 1.9-.8l.6-2.5z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<circle cx="12" cy="12" r="3.4" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  core:
    '<polygon points="12,2 20.5,12 12,22 3.5,12" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
    '<polygon points="12,6.5 16.5,12 12,17.5 7.5,12" fill="currentColor"/>',

  // Primary Armory Navigation
  nav_featured:
    '<path d="M12 2.5l2.6 5.4 6 .8-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6L3.4 8.7l6-.8L12 2.5z" fill="currentColor" fill-opacity="0.15" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  nav_operators:
    '<path d="M12 3a4.2 4.2 0 1 1 0 8.4A4.2 4.2 0 0 1 12 3zm-7.5 17.5c.6-3.9 3.6-6.3 7.5-6.3s6.9 2.4 7.5 6.3" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
    '<path d="M9 7.2h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  nav_talents:
    '<circle cx="12" cy="12" r="3.2" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.8"/>' +
    '<circle cx="5" cy="6" r="2" fill="none" stroke="currentColor" stroke-width="1.7"/>' +
    '<circle cx="19" cy="6" r="2" fill="none" stroke="currentColor" stroke-width="1.7"/>' +
    '<circle cx="5" cy="18" r="2" fill="none" stroke="currentColor" stroke-width="1.7"/>' +
    '<circle cx="19" cy="18" r="2" fill="none" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M6.7 7.4l2.9 2.4M17.3 7.4l-2.9 2.4M6.7 16.6l2.9-2.4M17.3 16.6l-2.9-2.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  nav_rigs:
    '<path d="M7.5 3.5h9l3 4-2.5 2v10.5H7V9.5L4.5 7.5l3-4z" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
    '<path d="M9.5 11h5M9.5 15h5M12 3.5v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  nav_market:
    '<rect x="3" y="6.5" width="18" height="13.5" rx="2" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M3 11h18M8 6.5V4.5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M10 14.5h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',

  // General Affordances & States
  lock:
    '<rect x="5" y="10.5" width="14" height="10" rx="2" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8"/>' +
    '<path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
    '<circle cx="12" cy="15.3" r="1.4" fill="currentColor"/>',
  check:
    '<path d="M4.5 12.5l5 5 10-10.5" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>',
  reroll:
    '<path d="M20 7.5A8.5 8.5 0 0 0 5.4 6.5M4 16.5A8.5 8.5 0 0 0 18.6 17.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
    '<polyline points="20,3.5 20,7.8 15.8,7.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<polyline points="4,20.5 4,16.2 8.2,16.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  pack:
    '<path d="M12 4v11m0 0l-4-4m4 4l4-4M4.5 19h15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  unpack:
    '<path d="M12 16V5m0 0l-4 4m4-4l4 4M4.5 19h15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  dismantle:
    '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3-3a5.5 5.5 0 0 1-7.4 7.4l-6.6 6.6a1.8 1.8 0 0 1-2.6-2.6l6.6-6.6a5.5 5.5 0 0 1 7.4-7.4l-3.4 2.6z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  sell:
    '<path d="M3 12l7.8-7.8A2 2 0 0 1 12.2 3.6H19a1.5 1.5 0 0 1 1.5 1.5v6.8a2 2 0 0 1-.6 1.4L12 21.1a1.5 1.5 0 0 1-2.1 0L3 14.2a1.5 1.5 0 0 1 0-2.2z" fill="currentColor" fill-opacity="0.15" stroke="currentColor" stroke-width="1.7"/>' +
    '<circle cx="15.8" cy="8.2" r="1.4" fill="currentColor"/>',
  shield:
    '<path d="M12 2.5L4.5 5.8v5.5c0 5 3.3 8.8 7.5 10.2 4.2-1.4 7.5-5.2 7.5-10.2V5.8L12 2.5z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  insurance:
    '<path d="M12 2.5L4.5 5.8v5.5c0 5 3.3 8.8 7.5 10.2 4.2-1.4 7.5-5.2 7.5-10.2V5.8L12 2.5z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>' +
    '<path d="M8.8 12.2l2.3 2.3 4.3-4.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  bounty:
    '<circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.7"/>' +
    '<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
    '<path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  crate:
    '<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5v-9z" fill="currentColor" fill-opacity="0.15" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
    '<path d="M3.5 7.5L12 12l8.5-4.5M12 12v9M7.5 5.3l8.5 4.5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  scrap_lot:
    '<polygon points="6,4 13,4 16,10 13,16 6,16 3,10" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<circle cx="9.5" cy="10" r="2.2" fill="none" stroke="currentColor" stroke-width="1.5"/>' +
    '<polygon points="14,11 19,11 21,15.5 19,20 14,20 12,15.5" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  male:
    '<circle cx="10" cy="14" r="5" fill="none" stroke="currentColor" stroke-width="1.9"/>' +
    '<path d="M13.6 10.4L19.5 4.5M15 4.5h4.5V9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  female:
    '<circle cx="12" cy="9.2" r="5" fill="none" stroke="currentColor" stroke-width="1.9"/>' +
    '<path d="M12 14.2V21M9 18h6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  chevron_right:
    '<polyline points="9,5 16,12 9,19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  warning:
    '<path d="M12 3L2.5 20h19L12 3z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
    '<path d="M12 9.5v4.5M12 17h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  blueprint:
    '<rect x="3.5" y="4" width="17" height="16" rx="1.8" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M7.5 4v16M3.5 9.5h17M11 14h6M11 17h4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',

  // Operator Stats
  stat_speed:
    '<path d="M13.5 2.5L4.5 13.5h6.5l-1 8 9.5-11.5h-6.5l.5-7.5z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  stat_stealth:
    '<path d="M2.5 12s3.8-6 9.5-6 9.5 6 9.5 6-3.8 6-9.5 6-9.5-6-9.5-6z" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.7"/>' +
    '<circle cx="12" cy="12" r="2.8" fill="currentColor"/>' +
    '<path d="M4 20L20 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  stat_shield:
    '<path d="M12 2.5L4.5 5.8v5.5c0 5 3.3 8.8 7.5 10.2 4.2-1.4 7.5-5.2 7.5-10.2V5.8L12 2.5z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  stat_battery:
    '<rect x="4" y="6.5" width="14.5" height="11" rx="2" fill="currentColor" fill-opacity="0.15" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M20.5 10v4M11.8 9.2L9.5 12.2h3l-1.3 2.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',

  // 6 Operator Class Crests
  op_scavenger:
    '<path d="M7 9.5h10v9.5a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9.5z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M9.5 9.5V6.5a2.5 2.5 0 0 1 5 0v3M12 13v4M10 15h4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  op_medic:
    '<path d="M12 2.5L4.5 5.8v5.5c0 5 3.3 8.8 7.5 10.2 4.2-1.4 7.5-5.2 7.5-10.2V5.8L12 2.5z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M12 8v8M8 12h8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  op_engineer:
    '<polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.7"/>' +
    '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/>' +
    '<path d="M12 6.5V9M12 15v2.5M6.5 12H9M15 12h2.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  op_hazmat:
    '<circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M12 12l-4-6.5M12 12l4-6.5M12 12v7.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>' +
    '<circle cx="12" cy="12" r="2.4" fill="currentColor"/>',
  op_ghost:
    '<path d="M5 12c0-4.4 3.1-8 7-8s7 3.6 7 8v8l-3.5-2.2L12 20l-3.5-2.2L5 20v-8z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
    '<path d="M8.5 11.5h2.5M13 11.5h2.5" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>',
  op_specops:
    '<polygon points="12,2.5 21,9 17.5,20.5 6.5,20.5 3,9" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
    '<path d="M8 11l4-3.5L16 11M8 15l4-3.5L16 15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',

  // 36 Unique Operator Talent Ability Icons
  // VEX (Scavenger)
  scav_1a:
    '<rect x="6" y="7" width="12" height="13" rx="2" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M9 7V5a3 3 0 0 1 6 0v2M6 12h12M12 12v8" stroke="currentColor" stroke-width="1.6"/>',
  scav_1b:
    '<path d="M12 3v4M6 6l2.5 2.5M18 6l-2.5 2.5M10 10h4l1 11H9l1-11z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  scav_2a:
    '<circle cx="10.5" cy="10.5" r="5.5" fill="currentColor" fill-opacity="0.15" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M15 15l5.5 5.5M10.5 8v5M8 10.5h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  scav_2b:
    '<path d="M4 17l5-5 3 2 7-8M14 6h5v5M3 20h18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  scav_3a:
    '<path d="M7.5 9h3l.8 11H6.7L7.5 9zM13.5 9h3l.8 11h-4.6L13.5 9zM9 4v3M15 4v3" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
  scav_3b:
    '<polygon points="12,3 20,8 17,20 7,20 4,8" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M9 12.5h6M12 9.5v6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',

  // DR. KIRA (Medic)
  med_1a:
    '<path d="M3.5 12h4l2.2-5 3.3 10 2.3-5h5.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  med_1b:
    '<path d="M12 3L5 6v5.5c0 4.5 3 8 7 9.5 4-1.5 7-5 7-9.5V6l-7-3z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M13 7.5L9.5 12h3l-1 4.5 3.5-4.5h-3l1-4.5z" fill="currentColor"/>',
  med_2a:
    '<path d="M17.5 4.5l2 2M15.5 6.5l2 2M7 15l8.5-8.5 2 2L9 17l-4 1.5L6.5 14.5z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  med_2b:
    '<rect x="4" y="6" width="16" height="13" rx="2" fill="currentColor" fill-opacity="0.15" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M9 6V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V6M12 9.5v6M9 12.5h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  med_3a:
    '<polygon points="12,2.5 20.5,7 20.5,17 12,21.5 3.5,17 3.5,7" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.8"/>' +
    '<polygon points="12,6.5 16.5,9 16.5,15 12,17.5 7.5,15 7.5,9" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  med_3b:
    '<path d="M12 20.5S4.5 15.2 4.5 9.5A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 7.5 2.5c0 5.7-7.5 11-7.5 11z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M12.5 8.5l-2 3.5h2.5l-1.5 3.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',

  // JAX (Engineer)
  eng_1a:
    '<path d="M4 17l6-6M10 11l4-4 3 3-4 4M14 14l6 6M6 6l3 3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<circle cx="17.5" cy="6.5" r="2.2" fill="currentColor"/>',
  eng_1b:
    '<circle cx="12" cy="12" r="2.2" fill="currentColor"/>' +
    '<path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.5 4.5a10.6 10.6 0 0 0 0 15M19.5 4.5a10.6 10.6 0 0 1 0 15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  eng_2a:
    '<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3M10 12h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  eng_2b:
    '<circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.6" stroke-dasharray="3 2"/>' +
    '<path d="M13 5.5L8 12.5h4.2L11 18.5l5-7h-4.2L13 5.5z" fill="currentColor"/>',
  eng_3a:
    '<circle cx="7.5" cy="12" r="3" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.7"/>' +
    '<circle cx="16.5" cy="12" r="3" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M7.5 6v3M16.5 6v3M10.5 12h3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  eng_3b:
    '<path d="M4 15h16l-2 5H6l-2-5z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
    '<path d="M8 15V7l4-3 4 3v8M12 8v4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',

  // DR. SATO (Hazmat)
  haz_1a:
    '<path d="M4 9l10-4v14L4 15V9z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
    '<path d="M16.5 7l4-1.5M16.5 12h4.5M16.5 17l4 1.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  haz_1b:
    '<path d="M6 4h6v8l5 2.5a2 2 0 0 1 1 1.7V19H5v-3.5L6 4z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
    '<path d="M5 16.5h13" stroke="currentColor" stroke-width="1.6"/>',
  haz_2a:
    '<rect x="6" y="4.5" width="12" height="16" rx="2" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M9.5 2.5h5M12.5 8.5L9.5 13h3l-1 4 3-4.5h-3l1-4z" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>',
  haz_2b:
    '<circle cx="12" cy="12" r="8" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.7"/>' +
    '<circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
    '<path d="M12 12l5.5-5.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  haz_3a:
    '<rect x="4" y="6" width="6.5" height="13" rx="1.4" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.6"/>' +
    '<rect x="13.5" y="6" width="6.5" height="13" rx="1.4" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.6"/>' +
    '<path d="M6 4h2.5M15.5 4H18M10.5 12.5h3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  haz_3b:
    '<circle cx="12" cy="12" r="7.5" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M12 6.5L8.5 13h3.2L11 17.5l4.5-6.5h-3.2L12 6.5z" fill="currentColor"/>',

  // NYX (Ghost)
  gho_1a:
    '<path d="M3 12c2.5-4 5.5-4 8 0s5.5 4 8 0" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>' +
    '<path d="M5 17L19 7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  gho_1b:
    '<path d="M14 4.5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM6 19l4-5 3 2 3-4-4-2-4 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  gho_2a:
    '<path d="M7.5 17.5h9.5a3.5 3.5 0 0 0 .5-7 5 5 0 0 0-9.6-1.2A3.8 3.8 0 0 0 7.5 17.5z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  gho_2b:
    '<path d="M6 18L18 6M13 6h5v5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>' +
    '<circle cx="7" cy="17" r="2.2" fill="currentColor"/>',
  gho_3a:
    '<path d="M12 3.5c4.2 0 7.5 3.3 7.5 7.5v8.5l-3.7-2.2-3.8 2.2-3.8-2.2-3.7 2.2V11c0-4.2 3.3-7.5 7.5-7.5z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.7"/>' +
    '<circle cx="9.5" cy="11" r="1.2" fill="currentColor"/><circle cx="14.5" cy="11" r="1.2" fill="currentColor"/>',
  gho_3b:
    '<rect x="4.5" y="7" width="6" height="12.5" rx="2" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.6"/>' +
    '<rect x="13.5" y="7" width="6" height="12.5" rx="2" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.6"/>' +
    '<path d="M6.5 4.5h2M15.5 4.5h2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',

  // CMDR. KANE (Spec-Ops)
  ops_1a:
    '<path d="M4 17l5-5-5-5M11 17l5-5-5-5M18 17l3-5-3-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  ops_1b:
    '<polygon points="12,2.5 19.5,7 19.5,17 12,21.5 4.5,17 4.5,7" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M13 6.5L8.5 12.5h4l-1 5 4.5-6h-4l1-5z" fill="currentColor"/>',
  ops_2a:
    '<rect x="3" y="8" width="18" height="8" rx="1.8" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M8 8v8M16 8v8M11 12h2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  ops_2b:
    '<circle cx="12" cy="12" r="7.5" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.7"/>' +
    '<path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4M9.5 9.5l5 5M14.5 9.5l-5 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  ops_3a:
    '<rect x="4" y="6.5" width="7" height="11" rx="1.5" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.6"/>' +
    '<rect x="13" y="6.5" width="7" height="11" rx="1.5" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.6"/>' +
    '<path d="M7.5 9.5v5M16.5 9.5v5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  ops_3b:
    '<path d="M12 2.5L4 6v6c0 5.2 3.4 9.1 8 10.5 4.6-1.4 8-5.3 8-10.5V6l-8-3.5z" fill="currentColor" fill-opacity="0.2" stroke="currentColor" stroke-width="1.8"/>' +
    '<path d="M8 10.5l4 2.5 4-2.5M8 14.5l4 2.5 4-2.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',

  // Safe Room Navigation Icons
  nav_vault:
    '<polygon points="12,2.5 20.5,7.4 20.5,16.6 12,21.5 3.5,16.6 3.5,7.4" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.7"/>' +
    '<polygon points="12,7 16,12 12,17 8,12" fill="currentColor" fill-opacity="0.72"/>',
  nav_intel:
    '<path d="M5 3.5h9l5 5v12H5z" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>' +
    '<path d="M14 3.5v5h5M8.5 12h7M8.5 15.5h5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  nav_specimens:
    '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
    '<path d="M12 4v3M12 17v3M4 12h3M17 12h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>' +
    '<circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.35" stroke="currentColor" stroke-width="1.5"/>',
  nav_customize:
    '<path d="M12 3l2.6 5.4L20.5 9l-4.2 4 1 5.8L12 16l-5.3 2.8 1-5.8-4.2-4 5.9-.6z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
};

export const RIG_ART_MAP = {
  lens: './assets/rig_lens.jpg',
  boots: './assets/rig_boots.jpg',
  exo: './assets/rig_exo.jpg',
  belt: './assets/rig_belt.jpg',
  decoys: './assets/rig_decoys.jpg',
  sonar: './assets/rig_sonar.jpg',
};

export const GADGET_ART_MAP = {
  flare: './assets/gadget_flare.png',
  emp: './assets/gadget_emp.png',
  cell: './assets/gadget_cell.png',
  adrenaline: './assets/gadget_adrenaline.png',
  sensor: './assets/gadget_sensor.png',
  smoke: './assets/gadget_smoke.png',
};

export const RELIC_ART_MAP = {
  omega_blackbox: './assets/relic_omega_blackbox.jpg',
  null_prism: './assets/relic_null_prism.jpg',
  cryo_resonator: './assets/relic_cryo_resonator.jpg',
  warden_cipher: './assets/relic_warden_cipher.jpg',
  aegis_prototype: './assets/relic_aegis_prototype.jpg',
  site09_ledger: './assets/relic_site09_ledger.jpg',
};

export const MARKET_ART_MAP = {
  scrap_lot: './assets/market_scrap_lot.jpg',
  insurance: './assets/market_insurance.jpg',
  bounty: './assets/market_bounty.jpg',
};

export const OPERATOR_THEME_META = {
  scavenger: {
    rarity: 'STARTER',
    rarityKey: 'uncommon',
    bg: './assets/bg_bunker.webp',
    accent: '#e5a93c',
    accentSoft: 'rgba(229, 169, 60, 0.22)',
    crest: 'op_scavenger',
    tagline: 'Veteran salvage runner engineered for high-load corridor extraction.',
    signatureTitle: 'Salvage Rig & Flare',
  },
  medic: {
    rarity: 'STARTER',
    rarityKey: 'uncommon',
    bg: './assets/bg_hospital.webp',
    accent: '#ef4444',
    accentSoft: 'rgba(239, 68, 68, 0.22)',
    crest: 'op_medic',
    tagline: 'Field trauma specialist wearing reinforced reactive bio-plates.',
    signatureTitle: 'Trauma Exo-Plates',
  },
  engineer: {
    rarity: 'RARE',
    rarityKey: 'rare',
    bg: './assets/bg_bunker.webp',
    accent: '#fb923c',
    accentSoft: 'rgba(251, 146, 60, 0.22)',
    crest: 'op_engineer',
    tagline: 'Site-09 electrical sapper who strips traps into bonus Credits & Scrap.',
    signatureTitle: 'Overclocked Bypass',
  },
  hazmat: {
    rarity: 'RARE',
    rarityKey: 'rare',
    bg: './assets/bg_reactor.webp',
    accent: '#2dd4bf',
    accentSoft: 'rgba(45, 212, 191, 0.22)',
    crest: 'op_hazmat',
    tagline: 'Containment bio-tech insulated against reactor surges and drain.',
    signatureTitle: 'Cryo-Cell Insulation',
  },
  ghost: {
    rarity: 'EPIC',
    rarityKey: 'epic',
    bg: './assets/bg_subway.webp',
    accent: '#38bdf8',
    accentSoft: 'rgba(56, 189, 248, 0.22)',
    crest: 'op_ghost',
    tagline: 'Deep-black recon operative built for zero-alert stealth extractions.',
    signatureTitle: 'Acoustic Dampening',
  },
  specops: {
    rarity: 'LEGENDARY',
    rarityKey: 'legendary',
    bg: './assets/bg_reactor.webp',
    accent: '#f43f5e',
    accentSoft: 'rgba(244, 63, 94, 0.24)',
    crest: 'op_specops',
    tagline: 'Apex tactical breacher equipped to hunt Wardens on Threat V shifts.',
    signatureTitle: 'Apex Assault Rig',
  },
};

export const CONSUMABLE_CATEGORY_META = {
  flare: { category: 'tactical', rarity: 'UNCOMMON', rarityKey: 'uncommon', statA: '18s BURN', statB: '150px LIGHT' },
  emp: { category: 'tactical', rarity: 'EPIC', rarityKey: 'epic', statA: '4.5s STUN', statB: '220px BLAST' },
  cell: { category: 'utility', rarity: 'COMMON', rarityKey: 'common', statA: '+65% BEAM', statB: 'INSTANT' },
  adrenaline: { category: 'utility', rarity: 'RARE', rarityKey: 'rare', statA: '6s STAMINA', statB: '+25% SPEED' },
  sensor: { category: 'stealth', rarity: 'RARE', rarityKey: 'rare', statA: '45s RADAR', statB: '120px PING' },
  smoke: { category: 'stealth', rarity: 'RARE', rarityKey: 'rare', statA: '9s CLOUD', statB: 'BREAKS GAZE' },
};

export function hasIcon(name) {
  return Boolean(ICON_PATHS[name]);
}

export function createIconEl(name, className = '') {
  const span = document.createElement('span');
  span.className = `arm-ico${className ? ` ${className}` : ''}`;
  span.setAttribute('aria-hidden', 'true');
  const markup = ICON_PATHS[name] || ICON_PATHS.core;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  svg.setAttribute('focusable', 'false');
  svg.innerHTML = markup;
  span.appendChild(svg);
  return span;
}

export function createCurrencyChip(type, amount, className = '') {
  const wrap = document.createElement('span');
  wrap.className = `arm-curr arm-curr-${type}${className ? ` ${className}` : ''}`;
  wrap.appendChild(createIconEl(type, 'arm-curr-ico'));
  const val = document.createElement('span');
  val.className = 'arm-curr-val';
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  val.textContent = type === 'credit' ? `$${n.toLocaleString('en-US')}` : `${n.toLocaleString('en-US')}`;
  wrap.appendChild(val);
  return wrap;
}

export function createTriCostRow(cash = 0, scrap = 0, cores = 0, className = '') {
  const row = document.createElement('span');
  row.className = `arm-cost-row${className ? ` ${className}` : ''}`;
  if (cash > 0) row.appendChild(createCurrencyChip('credit', cash));
  if (scrap > 0) row.appendChild(createCurrencyChip('scrap', scrap));
  if (cores > 0) row.appendChild(createCurrencyChip('core', cores));
  return row;
}
