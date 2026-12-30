'use strict';
const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
const E = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const icons = {
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
  panel: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2M9 4v16',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  stack: 'm2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  todo: 'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9M8 10l4 4 9-10',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 6v6l4 2',
  plus: 'M5 12h14M12 5v14',
  close: 'm6 6 12 12M18 6 6 18',
  right: 'm9 6 6 6-6 6',
  left: 'm15 6-6 6 6 6',
  down: 'm6 9 6 6 6-6',
  updown: 'm8 9 4-4 4 4m-8 6 4 4 4-4',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  up: 'M12 20V4M5 11l7-7 7 7',
  more: 'M5 12h.1M12 12h.1M19 12h.1',
  check: 'm4 12 5 5L20 6',
  star: 'm12 2 3 6.4 7 1-5 5 .95 7-5.95-3.3-6 3.3 1-7-5-5 7-1Z',
  map: 'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a6 5 0 0 1 6-5h4a6 5 0 0 1 6 5v2',
  users:
    'M13 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M2 20v-1a6 5 0 0 1 6-5h3a6 5 0 0 1 6 5v1M16 5q6 3 0 6M19 15q3 1 3 5',
  box: 'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10',
  sort: 'M8 4v16m-4-4 4 4 4-4M16 20V4m-4 4 4-4 4 4',
  filter: 'M3 6h11m4 0h3M3 12h4m4 0h10M3 18h10m4 0h4M14 4v4m-7 2v4m10 2v4',
  stage: 'M12 3a9 9 0 1 1-9 9M4 8l.2-.3M7.5 4.5l.2-.1M12 7v5l4 2',
  book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  file: 'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h4',
  idea: 'M9 18c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9ZM10 21h4',
  chat: 'M21 11a9 8 0 0 1-12 8l-6 2 1.6-5.1A9 8 0 1 1 21 11zM8 10h8M8 13h5',
  edit: 'm4 16-1 5 5-1L21 7l-4-4zM14 6l4 4',
  exit: 'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  archive: 'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
  history: 'M3 5v5h5M3 10a9 9 0 1 1 2 8M12 7v5l3 3',
  circle: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
  spark: 'M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6M19 17v5m-2.5-2.5h5',
  flag: 'M5 22V4q4-3 8 0t7 0v10q-4 3-8 0t-7 0Z',
  copy: 'M8 8h12v13H8ZM16 5V3H4v13h1',
  folder: 'M2 6q0-2 2-2h5l2 3h9q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z',
  print: 'M6 8V3h12v5M6 17H3V8h18v9h-3M6 14h12v7H6ZM17 11h1',
  settings: 'M3 6h11M18 6h3M3 18h4m4 0h10M16 4a2 2 0 1 0 .01 0M9 16a2 2 0 1 0 .01 0',
  text: 'M4 6V4h16v2m-8-1v15m-4 0h8',
};
function I(key, sz) {
  return `<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" style="${sz ? '--isz:' + sz + 'px;' : ''}${key === 'more' ? 'stroke-width:3.6' : ''}"><path d="${icons[key] || icons.file}"/></svg>`;
}
const logo = `<svg class="logo" viewBox="0 0 32 32" aria-hidden="true"><rect x="1" y="1" width="30" height="30" rx="8" fill="#292926"/><path d="M16 5 6.5 20H16ZM18 9l7 11h-7ZM5 22h22l-4 4H9Z" fill="#fff"/></svg>`;
const boot = window.yunfan.load();
if (boot.error) throw new Error(boot.error);
let config = boot.config;
const people = boot.state?.people || ['我'],
  roles = boot.state?.roles || ['产品经理'];
icons.settings = 'M4 7h7m4 0h5M4 17h3m4 0h9M15 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0';
function av(i, n = 24) {
  let hair = [
    'M6 29Q2 20 8 10Q17 0 25 8Q34 16 29 31L22 28V14Q11 18 9 14V28Z',
    'M7 19Q1 10 9 7Q13 0 23 5Q33 7 28 17L24 19 9 18Z',
    'M6 29Q1 26 6 17Q3 8 12 7Q6-1 19 1Q23 1 22 6Q33 9 28 21L32 27Q21 37 6 29',
    'M6 17 3 10 8 11 7 5 11 6Q21 0 26 7L30 6 27 12 29 18Z',
  ][i % 4];
  return `<span class="avatar" style="--av:${n}px" title="${people[i]}"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="18" fill="${['#f5debd', '#d9e7e7', '#e8dccf', '#e0dbed', '#efd9db', '#dce5cd'][i % 6]}"/><g stroke="#272624" stroke-width="1.25" fill="#262521" stroke-linejoin="round"><path d="${hair}"/><path d="M5 38Q5 30 14 28V25Q8 21 9 13Q12 14 17 10Q20 14 26 13Q28 23 21 26V28Q32 30 32 38" fill="#fffdf5"/><path d="M8 37Q6 31 14 29Q18 35 22 29Q30 31 29 37Z" fill="${i % 2 ? '#fcfaf2' : '#272622'}"/><path d="m17 17-.6 3h1m-1 3q2 1 4-1" stroke-width=".9" fill="none"/><circle cx="14" cy="17" r=".6"/><circle cx="21.5" cy="17" r=".6"/>${i % 2 ? '<path d="M10 15h6v4h-6Zm9 0h6v4h-6Zm-3 1h3" fill="none"/>' : ''}</g></svg></span>`;
}
const team = (a) => `<span class="avatars">${a.map((i) => av(i)).join('')}</span>`;
function pic(k, n = 19) {
  const [ink, fill, d] = [
    ['#326aa7', '#c3defa', 'M12 7Q8 4 2.5 5.2v14Q8 18 12 21q4-3 9.5-1.8v-14Q16 4 12 7v14M6 9l3 1m6 0 3-1'],
    ['#b06a30', '#ffdbac', 'M6 3h12v18H6ZM3.5 7h4m-4 5h4m-4 5h4M11 8h4m-4 4h4m-4 4h2'],
    ['#387660', '#c6e7d7', icons.chat],
    ['#80579c', '#e4d2f4', icons.box],
    ['#956147', '#f5d5c4', icons.flag],
    ['#4f7586', '#c7dce8', icons.folder],
  ][k % 6];
  return `<svg aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" stroke="${ink}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="${fill}"><path d="${d}"/></svg>`;
}
