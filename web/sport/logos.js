// Leichtathletik-Symbole für Team-Logos (Auswahl in web/views/ui.js, gespeichert als „sym:<Name>:<Farbe>“ in managers.logo)
// Linien im 24er-Raster wie im App-Logo (offener Kopf, gleiche Strichstärke); Namen nur Kleinbuchstaben (höchstens 12), wie set_team_logo sie prüft
export const SPORT_LOGOS = {
  laeufer: '<circle cx="15.6" cy="3.4" r="2.1"/><path d="M14.2 7 L11.6 12.4 M14.2 7.4 L17 9.2 L19.4 7.2 M14 7.6 L11 9 L9.6 12 M11.6 12.4 L16 14 L15 19 M11.6 12.4 L9.4 16.6 L4.8 19"/>',
  huerde: '<circle cx="13.4" cy="3.6" r="2.1"/><path d="M11.8 6.8 L8 11 M11.8 7.2 L14.8 8.2 L17.4 8.8 M11.6 7 L8.6 5.8 L6.2 6.6 M8 11 L13.4 10.6 L18.8 11.4 M8 11 L4.4 12 L3.4 15.2"/><path d="M12 17h8M13 17v5M19 17v5"/>',
  stab: '<circle cx="12.4" cy="11.4" r="2.1"/><path d="M9.4 4.4 L11.6 8 M11.6 8 L14.2 3.4 M14.2 3.4 L17 1.6 M14.2 3.4 L18.4 4.2"/><path d="M3 22Q4.5 11 9.4 4.4M16 9h7M22 9v13"/>',
  hoch: '<circle cx="6.4" cy="11.6" r="2.1"/><path d="M8.4 9.8 L12.6 5.6 M12.6 5.6 L16.6 6.4 L19 9.6 M8.4 9.8 L10 12.2"/><path d="M2.5 9v13M21.5 9v13M2.5 14.5h19"/>',
  weit: '<circle cx="7.6" cy="4.4" r="2.1"/><path d="M8.6 7.6 L10.4 12 M8.8 7.8 L12.8 6.2 L16.2 7 M10.4 12 L14.6 11 L19.2 13"/><path d="M9 20h13M2 20h3"/>',
  speer: '<circle cx="12.4" cy="4" r="2.1"/><path d="M11.8 7.2 L10.8 12.6 M11.8 7.6 L8.8 8.2 L5.8 9.4 M11.8 7.6 L14.6 8.6 L16 11 M10.8 12.6 L14.6 16 L16.6 20.6 M10.8 12.6 L8.8 16.6 L5.6 20"/><path d="M1.5 11 22 3.5"/>',
  kugel: '<circle cx="9.6" cy="4.4" r="2.1"/><path d="M10.6 7.6 L10.8 13 M10.6 7.8 L13.4 8.6 L15 6.6 M10.4 8 L7.6 9.4 L5.6 8 M10.8 13 L8.2 17 L6.2 21 M10.8 13 L14 17 L15.2 21"/><circle cx="17" cy="5.4" r="2.6" fill="currentColor" stroke="none"/>',
  diskus: '<circle cx="10.6" cy="4.2" r="2.1"/><path d="M10.8 7.4 L11 13 M10.8 7.8 L15 8.4 L18.4 9.4 M10.6 7.8 L7.4 9.4 L5 11.6 M11 13 L8.4 17 L7 21 M11 13 L14 17 L15.4 21"/><ellipse cx="20.4" cy="9.8" rx="2.4" ry="1.4" fill="currentColor" stroke="none"/>',
  spikes: '<path d="M3 15c0-3 1-6 2-8h4l2 3 5 1c3 .5 5 2 5 4z"/><path d="M3 15h18M6 15v3M10 15v3M14 15v3M18 15v3"/>',
  stoppuhr: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M10 2h4M12 2v3M19 6l1.5-1.5"/>',
  bahn: '<rect x="2" y="6" width="20" height="12" rx="6"/><rect x="6" y="9.5" width="12" height="5" rx="2.5"/>',
  medaille: '<circle cx="12" cy="15" r="6"/><path d="M8.5 10 6 3h4l2 4 2-4h4l-2.5 7M12 13v4"/>',
};
