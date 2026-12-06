((root) => {
  'use strict';

  const OpenStudy = (root.OpenStudy = root.OpenStudy || {});

  const SVG_PATHS = {
    bookOpen: '<path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H9a3 3 0 0 1 3 3v14a2.5 2.5 0 0 0-2.5-2.5H4.5A2.5 2.5 0 0 1 2 15V5.5Z"/><path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H15a3 3 0 0 0-3 3v14a2.5 2.5 0 0 1 2.5-2.5h5A2.5 2.5 0 0 0 22 15V5.5Z"/>',
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V20a1 1 0 0 0 1 1h4v-6h3v6h4a1 1 0 0 0 1-1V9.5"/>',
    layers: '<path d="m12 3 9 4.5-9 4.5L3 7.5 12 3Z"/><path d="m3 12 9 4.5 9-4.5"/><path d="m3 16.5 9 4.5 9-4.5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M16 3v4M8 3v4M3 10h18"/><path d="M8 14h2v2H8z"/>',
    chart: '<path d="M4 19.5h16"/><rect x="6" y="12" width="3" height="7.5" rx="1"/><rect x="10.5" y="7" width="3" height="12.5" rx="1"/><rect x="15" y="4" width="3" height="15.5" rx="1"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>',
    bell: '<path d="M6.5 16.5h11l-1.2-1.8a5 5 0 0 1-.8-2.7V10a3.5 3.5 0 1 0-7 0v2a5 5 0 0 1-.8 2.7l-1.2 1.8Z"/><path d="M10 19a2 2 0 0 0 4 0"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    moon: '<path d="M20.2 14.8A8 8 0 0 1 9.2 3.8a8.5 8.5 0 1 0 11 11Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
    arrowLeft: '<path d="M19 12H5"/><path d="m11 6-6 6 6 6"/>',
    arrowUpRight: '<path d="M7 17 17 7"/><path d="M8 7h9v9"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    more: '<circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none"/>',
    star: '<path d="m12 3.3 2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6-4.3-4.2 6-.9L12 3.3Z"/>',
    starFilled: '<path d="m12 3.3 2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.8-5.4 2.8 1-6-4.3-4.2 6-.9L12 3.3Z" fill="currentColor"/>',
    flame: '<path d="M12 2.8c.5 3.3-2.5 5-2.5 8 0 1.4 1 2.4 2.2 2.4 1.5 0 2.6-1.4 2.4-3.3 2.3 1.5 3.9 4 3.9 6.6A6 6 0 0 1 6 16.5c0-4 2.6-7.2 6-13.7Z"/>',
    zap: '<path d="M13 2.5 4.8 13.5H12l-1 8 8.2-11H12l1-8Z"/>',
    sparkles: '<path d="M12 3l1.7 4.7L18.5 9.5l-4.8 1.8L12 16l-1.7-4.7L5.5 9.5l4.8-1.8L12 3Z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/>',
    shield: '<path d="M12 3 4.5 6v5.8c0 4.6 3.1 8.5 7.5 9.7 4.4-1.2 7.5-5.1 7.5-9.7V6L12 3Z"/><path d="m9.2 12.2 2 2 3.8-4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12.3 2.3 2.3 4.7-4.8"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.3-4.9L3.5 8.5"/><path d="M3.5 4v4.5H8"/><path d="M4 13a8 8 0 0 0 14.3 4.9l2.2-2.4"/><path d="M20.5 20v-4.5H16"/>',
    shuffle: '<path d="M16 4h4v4"/><path d="m4 19 16-15"/><path d="M20 16v4h-4"/><path d="m14.5 14.5 5.5 5.5"/><path d="m4 5 5.5 5.5"/>',
    swap: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
    volume: '<path d="M11 5 6.5 9H3.5v6h3L11 19V5Z"/><path d="M15.5 8.8a4.5 4.5 0 0 1 0 6.4"/><path d="M18.5 6a8.5 8.5 0 0 1 0 12"/>',
    lightbulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.7 10.7c.7.6 1.2 1.4 1.3 2.3h4.8c.1-.9.6-1.7 1.3-2.3A6 6 0 0 0 12 3Z"/>',
    flag: '<path d="M5 21V4"/><path d="M5 4h11l-1.8 4L16 12H5"/>',
    flagFilled: '<path d="M5 21V4"/><path d="M5 4h11l-1.8 4L16 12H5" fill="currentColor"/>',
    edit: '<path d="M16.5 4.5a2.1 2.1 0 0 1 3 3L8.5 18.5 4 20l1.5-4.5 11-11Z"/>',
    trash: '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 3h9A1.5 1.5 0 0 1 14.5 4.5V6"/>',
    upload: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M4 17v2a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-2"/>',
    download: '<path d="M12 4v12"/><path d="m7 11 5 5 5-5"/><path d="M4 17v2a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-2"/>',
    printer: '<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v6H7z"/>',
    play: '<path d="m7 5 12 7-12 7V5Z" fill="currentColor" stroke-linejoin="round"/>',
    pause: '<rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/>',
    undo: '<path d="M4 9h10.5a4.5 4.5 0 1 1 0 9H11"/><path d="m8 5-4 4 4 4"/>',
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4.5" cy="6" r="1" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1" fill="currentColor" stroke="none"/>',
    eye: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/>',
    eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 6.2A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a16 16 0 0 1-3.4 4"/><path d="M6.4 8.2C4 10 2.5 12 2.5 12s3.5 6 9.5 6c1.4 0 2.7-.3 3.8-.8"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M7.5 14h9"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
    award: '<circle cx="12" cy="9" r="5.5"/><path d="M8.5 13.8 7 21l5-2.6L17 21l-1.5-7.2"/>',
    fileText: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8l-5-5Z"/><path d="M14 3v5h5"/><path d="M8.5 12.5h7M8.5 16h5"/>',
    quiz: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.4a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.2-2.5 3.7"/><circle cx="12" cy="17" r=".8" fill="currentColor" stroke="none"/>',
    type: '<path d="M4 7V5h16v2"/><path d="M12 5v14"/><path d="M9 19h6"/>',
    puzzle: '<path d="M4 10.5V7a2 2 0 0 1 2-2h3.5a2 2 0 1 1 4 0H17a2 2 0 0 1 2 2v3.5a2 2 0 1 1 0 4V18a2 2 0 0 1-2 2h-3.5a2 2 0 1 0-4 0H6a2 2 0 0 1-2-2v-3.5a2 2 0 1 0 0-4Z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.2a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.2a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 0 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.2a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.2a1.6 1.6 0 0 0-1.5 1Z"/>',
    // Subject icons
    leaf: '<path d="M5 19c2-7 8-12 15-13-1 8-6 13-13 13-1 0-1.5 0-2 0Z"/><path d="M5 19c3-3 7-6 11-8"/>',
    landmark: '<path d="m3 9 9-5 9 5H3Z"/><path d="M6 12v6M10 12v6M14 12v6M18 12v6"/><path d="M3 20h18"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3.5 12h17"/><path d="M12 3a13.5 13.5 0 0 1 0 18 13.5 13.5 0 0 1 0-18Z"/>',
    atom: '<circle cx="12" cy="12" r="1.4" fill="currentColor"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(35 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="3.8" transform="rotate(-35 12 12)"/>',
    calculator: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8.5 7h7"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01M8.5 15h.01M12 15h.01M15.5 15h.01M8.5 18h.01M12 18h3.5"/>',
    code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
    palette: '<circle cx="13.5" cy="7.5" r=".9" fill="currentColor"/><circle cx="17" cy="11" r=".9" fill="currentColor"/><circle cx="8.5" cy="8.5" r=".9" fill="currentColor"/><circle cx="7" cy="12.5" r=".9" fill="currentColor"/><path d="M12 3a9 9 0 0 0 0 18h1.5a2 2 0 0 0 1.4-3.4 1.8 1.8 0 0 1 1.3-3.1H18a3 3 0 0 0 3-3A8.8 8.8 0 0 0 12 3Z"/>',
    music: '<path d="M9 18V6l11-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    flask: '<path d="M9.5 3h5"/><path d="M10.5 3v5.5L5.2 18a2 2 0 0 0 1.7 3h10.2a2 2 0 0 0 1.7-3L13.5 8.5V3"/><path d="M7.8 14.5h8.4"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7"/><path d="M3 12.5h18"/>'
  };

  function icon(name, size = 18, className = '') {
    const body = SVG_PATHS[name] || SVG_PATHS.sparkles;
    const cls = className ? ` class="os-icon ${className}"` : ' class="os-icon"';
    return `<svg${cls} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  const SUBJECT_COLORS = [
    { id: 'mint', label: 'Salbei' },
    { id: 'peach', label: 'Aprikose' },
    { id: 'lilac', label: 'Lavendel' },
    { id: 'sky', label: 'Himmel' },
    { id: 'rose', label: 'Rosé' },
    { id: 'amber', label: 'Bernstein' },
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
