// Liste des thèmes disponibles.
//
// Pour ajouter un thème :
//   1. créez public/css/themes/<id>.css (copiez un thème existant et changez les couleurs) ;
//   2. ajoutez <link rel="stylesheet" href="css/themes/<id>.css"> dans index.html ;
//   3. ajoutez une entrée ci-dessous.

export const THEMES = [
  {
    id: 'steampunk',
    label: 'Horlogerie',
    subtitle: 'L’Horlogerie des Roses',
  },
  {
    id: 'blackpink',
    label: 'Black Pink',
    subtitle: 'Live · Noir & Rose',
  },
];

export const DEFAULT_THEME = THEMES[0].id;

export function applyTheme(id) {
  const theme = THEMES.find((t) => t.id === id) || THEMES[0];
  document.documentElement.dataset.theme = theme.id;
  const sub = document.getElementById('brand-sub');
  if (sub) sub.textContent = theme.subtitle;
  document.title = `Gomoku · ${theme.subtitle}`;
  const color = getComputedStyle(document.documentElement).getPropertyValue('--theme-color').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta && color) meta.setAttribute('content', color);
  return theme;
}
