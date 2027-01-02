// Ícones SVG desenhados inline (v21/VS07): nenhum emoji-ícone na UI.
// Traço arredondado consistente (stroke 2.2, viewBox 24), cor herdada
// via currentColor. Uso: icon("build") retorna a string SVG.
const paths = {
  build: '<path d="M4 21V9l8-5 8 5v12"/><path d="M9 21v-6h6v6"/><path d="M2 21h20"/>',
  factory: '<path d="M3 21V10l6 4v-4l6 4V6h6v15z"/><path d="M7 17h.01M12 17h.01M17 17h.01"/>',
  missions: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
  settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  reset: '<path d="M4 5v5h5"/><path d="M4.5 10a8 8 0 1 1-1 6"/>',
  zoomIn: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M11 8v6M8 11h6"/>',
  zoomOut: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3M8 11h6"/>',
  soundOn: '<path d="M4 10v4h3l5 4V6l-5 4z"/><path d="M15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10"/>',
  soundOff: '<path d="M4 10v4h3l5 4V6l-5 4z"/><path d="M16 9l6 6M22 9l-6 6"/>',
  money: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M15 9.2c-.7-1-4.6-1.2-4.6 1 0 2.6 5.2 1.4 5.2 3.8 0 2.2-3.9 2-4.8.8"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  box: '<path d="M3 8l9-4 9 4v8l-9 4-9-4z"/><path d="M3 8l9 4 9-4M12 12v8"/>',
  check: '<path d="M4 12.5l5 5L20 6.5"/>',
  truck: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h8M8 13h5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>',
  bolt: '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
  wrench: '<path d="M14.5 6.5a4 4 0 0 1 5.6-3.6l-3 3 1.4 2.4 3.4-.6a4 4 0 0 1-5.3 4.3L7 21.5a2 2 0 0 1-2.8-2.8l9.5-9.6a4 4 0 0 1 .8-2.6z"/>',
  team: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 20c.6-3.2 2.7-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 15.2c2.3.3 3.8 1.9 4.2 4.3"/>',
  contract: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 12h6M9 16h6"/>',
  alert: '<path d="M12 3L2.5 20h19z"/><path d="M12 10v4.5M12 17.2h.01"/>',
  flask: '<path d="M10 3h4M10 3v5.5L5.2 17a2.4 2.4 0 0 0 2.1 3.6h9.4a2.4 2.4 0 0 0 2.1-3.6L14 8.5V3"/><path d="M7.5 14h9"/>',
  expand: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/><path d="M4 4l6 6M20 4l-6 6M4 20l6-6M20 20l-6-6"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
  megaphone: '<path d="M3 11v3l4 .5V10.5z"/><path d="M7 10.5L19 5v13l-12-3.5"/><path d="M9.5 15v4.5a1.8 1.8 0 0 0 3.6 0V16"/>',
  play: '<path d="M7 4.5l13 7.5-13 7.5z"/>',
  home: '<path d="M4 11l8-7 8 7"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>'
};

export const ICON_NAMES = Object.keys(paths);

export function icon(name, size = 20) {
  const body = paths[name];
  if (!body) return "";
  return `<svg class="fc-icon" width="${size}" height="${size}" viewBox="0 0 24 24" ` +
    `fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" ` +
    `stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`;
}

// Botão com ícone + rótulo (rótulo em span para o texto continuar
// legível/testável e nunca ser coberto pelo ícone).
export function iconLabel(name, label, size = 20) {
  return `${icon(name, size)}<span class="fc-btn-label">${label}</span>`;
}
