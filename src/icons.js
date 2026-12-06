((root) => {
  'use strict';

  const OpenStudy = (root.OpenStudy = root.OpenStudy || {});

  const SVG_PATHS = {
    bookOpen: '<path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H9a3 3 0 0 1 3 3v14a2.5 2.5 0 0 0-2.5-2.5H4.5A2.5 2.5 0 0 1 2 15V5.5Z"/><path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H15a3 3 0 0 0-3 3v14a2.5 2.5 0 0 1 2.5-2.5h5A2.5 2.5 0 0 0 22 15V5.5Z"/>',
    bookMarked: '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/><path d="m10 2 0 8 3-2.2L16 10V2"/>',
    home: '<path d="M3.5 10.5 12 3.5l8.5 7"/><path d="M6 9.8V20a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9.8"/><path d="M9.5 21v-6h5v6"/>',
    today: '<rect x="3.5" y="4.5" width="17" height="16" rx="2"/><path d="M8 3v3M16 3v3M3.5 9.5h17"/><circle cx="12" cy="15" r="2" fill="currentColor" stroke="none"/>',
    layers: '<path d="m12 3.5 8.5 4.25L12 12 3.5 7.75 12 3.5Z"/><path d="m3.5 12 8.5 4.25L20.5 12"/><path d="m3.5 16.25 8.5 4.25 8.5-4.25"/>',
    calendar: '<rect x="3.5" y="4.5" width="17" height="16" rx="2"/><path d="M16 3v3M8 3v3M3.5 9.5h17"/><path d="M8 13.5h3M13 13.5h3M8 17h3"/>',
    chart: '<path d="M4 19.5h16"/><path d="M7.5 19.5V12M12 19.5V7.5M16.5 19.5V4.5"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m19.8 19.8-3.8-3.8"/>',
    bell: '<path d="M6.5 16.5h11l-1.2-1.8a5 5 0 0 1-.8-2.7V10a3.5 3.5 0 1 0-7 0v2a5 5 0 0 1-.8 2.7l-1.2 1.8Z"/><path d="M10 19a2 2 0 0 0 4 0"/>',
    sun: '<circle cx="12" cy="12" r="3.8"/><path d="M12 2.5v2.2M12 19.3v2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M2.5 12h2.2M19.3 12h2.2M5.3 18.7l1.5-1.5M17.2 6.8l1.5-1.5"/>',
    moon: '<path d="M20 14.6A7.8 7.8 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6Z"/>',
    monitor: '<rect x="3" y="4" width="18" height="12.5" rx="2"/><path d="M8.5 20h7M12 16.5V20"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
    arrowLeft: '<path d="M19 12H5"/><path d="m11 6-6 6 6 6"/>',
    arrowUpRight: '<path d="M7 17 17 7"/><path d="M8.5 7H17v8.5"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    chevronRight: '<path d="m9 6 6 6-6 6"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    more: '<circle cx="6" cy="12" r="1.35" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.35" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.35" fill="currentColor" stroke="none"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    star: '<path d="m12 3.5 2.6 5.3 5.8.85-4.2 4.1 1 5.8L12 16.8l-5.2 2.75 1-5.8-4.2-4.1 5.8-.85L12 3.5Z"/>',
    starFilled: '<path d="m12 3.5 2.6 5.3 5.8.85-4.2 4.1 1 5.8L12 16.8l-5.2 2.75 1-5.8-4.2-4.1 5.8-.85L12 3.5Z" fill="currentColor"/>',
    flame: '<path d="M12 3c.5 3.2-2.4 4.9-2.4 7.8 0 1.4 1 2.4 2.2 2.4 1.4 0 2.5-1.3 2.3-3.2 2.2 1.5 3.8 3.9 3.8 6.4a5.9 5.9 0 0 1-11.8 0c0-3.9 2.5-7 5.9-13.4Z"/>',
    zap: '<path d="M13 2.8 5.2 13.2H12l-.9 8 7.8-10.4H12l1-8Z"/>',
    sparkles: '<path d="M12 3.5l1.5 4.3 4.3 1.5-4.3 1.5L12 15.1l-1.5-4.3-4.3-1.5 4.3-1.5L12 3.5Z"/><path d="M18.5 14.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2Z"/>',
    shield: '<path d="M12 3.2 4.8 6v5.6c0 4.5 3 8.3 7.2 9.5 4.2-1.2 7.2-5 7.2-9.5V6L12 3.2Z"/><path d="m9.2 12.2 2 2 3.8-4"/>',
    database: '<ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8v-13"/><path d="M4.5 12c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/>',
    coffee: '<path d="M17 8h1.5a3 3 0 0 1 0 6H17"/><path d="M4 8h13v6.5A3.5 3.5 0 0 1 13.5 18h-6A3.5 3.5 0 0 1 4 14.5V8Z"/><path d="M8 3.5v2M12 3.5v2"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    checkCircle: '<circle cx="12" cy="12" r="8.8"/><path d="m8.5 12.3 2.3 2.3 4.7-4.8"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.3-4.9L3.5 8.5"/><path d="M3.5 4v4.5H8"/><path d="M4 13a8 8 0 0 0 14.3 4.9l2.2-2.4"/><path d="M20.5 20v-4.5H16"/>',
    shuffle: '<path d="M16 4h4v4"/><path d="m4 19 16-15"/><path d="M20 16v4h-4"/><path d="m14.5 14.5 5.5 5.5"/><path d="m4 5 5.5 5.5"/>',
    swap: '<path d="m16 3.5 3.5 3.5L16 10.5"/><path d="M19.5 7H4.5"/><path d="M8 20.5 4.5 17 8 13.5"/><path d="M4.5 17h15"/>',
    volume: '<path d="M11 5.5 6.8 9H3.8v6h3L11 18.5v-13Z"/><path d="M15.2 9a4.2 4.2 0 0 1 0 6"/><path d="M18 6.5a8 8 0 0 1 0 11"/>',
    lightbulb: '<path d="M9.5 18h5M10.2 21h3.6"/><path d="M12 3.2a5.8 5.8 0 0 0-3.6 10.4c.7.6 1.1 1.4 1.2 2.4h4.8c.1-1 .5-1.8 1.2-2.4A5.8 5.8 0 0 0 12 3.2Z"/>',
    flag: '<path d="M5.5 20.5v-16"/><path d="M5.5 4.5h11l-1.8 3.8 1.8 3.8h-11"/>',
    flagFilled: '<path d="M5.5 20.5v-16"/><path d="M5.5 4.5h11l-1.8 3.8 1.8 3.8h-11" fill="currentColor"/>',
    edit: '<path d="M16.5 4.5a2.1 2.1 0 0 1 3 3L8.5 18.5 4 20l1.5-4.5 11-11Z"/>',
    penLine: '<path d="M12 20h8"/><path d="M16.5 3.8a2.1 2.1 0 0 1 3 3L7.5 18.8 4 19.8l1-3.5 11.5-12.5Z"/>',
    trash: '<path d="M4.5 7h15"/><path d="M10 11v5.5M14 11v5.5"/><path d="M6.5 7l.8 11.8a1.8 1.8 0 0 0 1.8 1.7h5.8a1.8 1.8 0 0 0 1.8-1.7L17.5 7"/><path d="M9.2 7V4.6c0-.6.5-1.1 1.1-1.1h3.4c.6 0 1.1.5 1.1 1.1V7"/>',
    copy: '<rect x="9" y="9" width="10.5" height="10.5" rx="1.8"/><path d="M5.5 15H4.8A1.8 1.8 0 0 1 3 13.2v-8.4A1.8 1.8 0 0 1 4.8 3h8.4A1.8 1.8 0 0 1 15 4.8v.7"/>',
    upload: '<path d="M12 15.5V4"/><path d="m7.5 8.5 4.5-4.5 4.5 4.5"/><path d="M4.5 17v1.8c0 .9.8 1.7 1.7 1.7h11.6c.9 0 1.7-.8 1.7-1.7V17"/>',
    download: '<path d="M12 4v11.5"/><path d="m7.5 11 4.5 4.5 4.5-4.5"/><path d="M4.5 17v1.8c0 .9.8 1.7 1.7 1.7h11.6c.9 0 1.7-.8 1.7-1.7V17"/>',
    printer: '<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="7.5" rx="1.8"/><path d="M7 14h10v6H7z"/>',
    play: '<path d="m7.5 5.2 11.2 6.8-11.2 6.8V5.2Z" fill="currentColor" stroke-linejoin="round"/>',
    pause: '<rect x="6.5" y="5.2" width="3.6" height="13.6" rx=".8" fill="currentColor"/><rect x="13.9" y="5.2" width="3.6" height="13.6" rx=".8" fill="currentColor"/>',
    undo: '<path d="M4.5 9h10a4.5 4.5 0 1 1 0 9H11"/><path d="m8.2 5.2-3.7 3.8 3.7 3.8"/>',
    grid: '<rect x="3.8" y="3.8" width="6.8" height="6.8" rx="1.2"/><rect x="13.4" y="3.8" width="6.8" height="6.8" rx="1.2"/><rect x="3.8" y="13.4" width="6.8" height="6.8" rx="1.2"/><rect x="13.4" y="13.4" width="6.8" height="6.8" rx="1.2"/>',
    list: '<path d="M8 6.5h12M8 12h12M8 17.5h12"/><circle cx="4.5" cy="6.5" r="1" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4.5" cy="17.5" r="1" fill="currentColor" stroke="none"/>',
    eye: '<path d="M2.5 12s3.5-5.8 9.5-5.8 9.5 5.8 9.5 5.8-3.5 5.8-9.5 5.8-9.5-5.8-9.5-5.8Z"/><circle cx="12" cy="12" r="2.4"/>',
    eyeOff: '<path d="M3.5 3.5l17 17"/><path d="M10.6 6.4A9.8 9.8 0 0 1 12 6.2c6 0 9.5 5.8 9.5 5.8a16 16 0 0 1-3.3 3.9"/><path d="M6.4 8.3C4 10 2.5 12 2.5 12s3.5 5.8 9.5 5.8c1.4 0 2.6-.3 3.8-.8"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M7.5 14h9"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
    award: '<circle cx="12" cy="9.2" r="5.3"/><path d="M8.6 13.8 7.2 20.8l4.8-2.5 4.8 2.5-1.4-7"/>',
    fileText: '<path d="M14 3.2H6.5A1.5 1.5 0 0 0 5 4.7v14.6a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V8.2l-5-5Z"/><path d="M14 3.2v5h5"/><path d="M8.5 12.5h7M8.5 16h5"/>',
    quiz: '<circle cx="12" cy="12" r="8.8"/><path d="M9.6 9.4a2.5 2.5 0 0 1 4.9.9c0 1.7-2.5 2.1-2.5 3.6"/><circle cx="12" cy="16.9" r=".85" fill="currentColor" stroke="none"/>',
    type: '<path d="M4.5 7V5h15v2"/><path d="M12 5v14"/><path d="M9 19h6"/>',
    puzzle: '<path d="M4.5 10.5V7a1.8 1.8 0 0 1 1.8-1.8h3.4a1.9 1.9 0 1 1 3.8 0h3.2A1.8 1.8 0 0 1 18.5 7v3.5a1.9 1.9 0 1 1 0 3.8v3.4a1.8 1.8 0 0 1-1.8 1.8h-3.2a1.9 1.9 0 1 0-3.8 0H6.3a1.8 1.8 0 0 1-1.8-1.8v-3.4a1.9 1.9 0 1 0 0-3.8Z"/>',
    settings: '<circle cx="12" cy="12" r="2.9"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.2a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.2a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 0 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.2a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.2a1.6 1.6 0 0 0-1.5 1Z"/>',
    // Subject icons
    leaf: '<path d="M5.5 18.8c2-6.8 7.8-11.6 14.5-12.6-1 7.8-5.8 12.6-12.5 12.6-.9 0-1.4 0-2 0Z"/><path d="M5.5 18.8c3-3 6.8-5.8 10.6-7.8"/>',
    landmark: '<path d="m3.5 9 8.5-4.8L20.5 9h-17Z"/><path d="M6.2 11.8v5.8M10 11.8v5.8M14 11.8v5.8M17.8 11.8v5.8"/><path d="M3.5 20h17"/>',
    globe: '<circle cx="12" cy="12" r="8.8"/><path d="M3.5 12h17"/><path d="M12 3.2a13.2 13.2 0 0 1 0 17.6 13.2 13.2 0 0 1 0-17.6Z"/>',
    atom: '<circle cx="12" cy="12" r="1.3" fill="currentColor"/><ellipse cx="12" cy="12" rx="8.8" ry="3.6" transform="rotate(35 12 12)"/><ellipse cx="12" cy="12" rx="8.8" ry="3.6" transform="rotate(-35 12 12)"/>',
    calculator: '<rect x="5" y="3.2" width="14" height="17.6" rx="2"/><path d="M8.5 7h7"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01M8.5 15h.01M12 15h.01M15.5 15h.01M8.5 18h.01M12 18h3.5"/>',
    code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5.2l-3 13.6"/>',
    palette: '<circle cx="13.5" cy="7.5" r=".9" fill="currentColor"/><circle cx="17" cy="11" r=".9" fill="currentColor"/><circle cx="8.5" cy="8.5" r=".9" fill="currentColor"/><circle cx="7" cy="12.5" r=".9" fill="currentColor"/><path d="M12 3.2a8.8 8.8 0 0 0 0 17.6h1.5a2 2 0 0 0 1.4-3.4 1.8 1.8 0 0 1 1.3-3.1H18a3 3 0 0 0 2.8-3A8.6 8.6 0 0 0 12 3.2Z"/>',
    music: '<path d="M9 17.8V6.2l10.5-2v11.6"/><circle cx="6.5" cy="17.8" r="2.4"/><circle cx="17" cy="15.8" r="2.4"/>',
    flask: '<path d="M9.5 3.2h5"/><path d="M10.5 3.2v5.3L5.4 17.8a1.9 1.9 0 0 0 1.7 2.9h9.8a1.9 1.9 0 0 0 1.7-2.9L13.5 8.5V3.2"/><path d="M7.8 14.5h8.4"/>',
    briefcase: '<rect x="3.2" y="7.2" width="17.6" height="12.6" rx="1.8"/><path d="M8.6 7.2V5.6c0-.8.6-1.4 1.4-1.4h4c.8 0 1.4.6 1.4 1.4v1.6"/><path d="M3.2 12.5h17.6"/>'
  };

  function icon(name, size = 18, className = '') {
    const body = SVG_PATHS[name] || SVG_PATHS.bookOpen;
    const cls = className ? ` class="os-icon ${className}"` : ' class="os-icon"';
    return `<svg${cls} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  const SUBJECT_COLORS = [
    { id: 'mint', label: 'Salbei' },
    { id: 'peach', label: 'Terrakotta' },
    { id: 'lilac', label: 'Pflaume' },
    { id: 'sky', label: 'Preußischblau' },
    { id: 'rose', label: 'Karmin' },
    { id: 'amber', label: 'Ocker' },
    { id: 'teal', label: 'Petrol' },
    { id: 'slate', label: 'Schiefer' }
  ];

  const SUBJECT_ICON_KEYS = [
    'leaf', 'landmark', 'globe', 'calculator', 'atom', 'flask', 'code', 'bookOpen', 'palette', 'music', 'briefcase', 'sparkles'
  ];

  const DEFAULT_SUBJECT_META = {
    Biologie: { icon: 'leaf', color: 'mint' },
    Geschichte: { icon: 'landmark', color: 'peach' },
    Englisch: { icon: 'globe', color: 'lilac' },
    Mathematik: { icon: 'calculator', color: 'sky' },
    Physik: { icon: 'atom', color: 'teal' },
    Chemie: { icon: 'flask', color: 'amber' },
    Informatik: { icon: 'code', color: 'slate' },
    Deutsch: { icon: 'bookOpen', color: 'rose' }
  };

  OpenStudy.icon = icon;
  OpenStudy.SUBJECT_COLORS = SUBJECT_COLORS;
  OpenStudy.SUBJECT_ICON_KEYS = SUBJECT_ICON_KEYS;
  OpenStudy.DEFAULT_SUBJECT_META = DEFAULT_SUBJECT_META;
})(typeof window !== 'undefined' ? window : globalThis);
