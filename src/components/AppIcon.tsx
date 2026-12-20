import React from 'react';
import { Platform } from 'react-native';
import Svg, { Circle, Path, Rect, Line, G } from 'react-native-svg';

/* ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

—-

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// Ink & Jade: exact vector nodes from the approved Lucide sheet.
const glyphs = {
  'shield-check': <><Path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><Path d="m9 12 2 2 4-4" /></>,
  'chevron-left': <><Path d="m15 18-6-6 6-6" /></>,
  'chevron-right': <><Path d="m9 18 6-6-6-6" /></>,
  'euro': <><Path d="M4 10h12" /><Path d="M4 14h9" /><Path d="M19 6a7.7 7.7 0 0 0-5.2-2A7.9 7.9 0 0 0 6 12c0 4.4 3.5 8 7.8 8 2 0 3.8-.8 5.2-2" /></>,
  'utensils': <><Path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" /><Path d="M7 2v20" /><Path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" /></>,
  'briefcase-business': <><Path d="M12 12h.01" /><Path d="M16 6V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" /><Path d="M22 13a18.15 18.15 0 0 1-20 0" /><Rect width="20" height="14" x="2" y="6" rx="2" /></>,
  'car-front': <><Path d="m21 8-2 2-1.5-3.7A2 2 0 0 0 15.646 5H8.4a2 2 0 0 0-1.903 1.257L5 10 3 8" /><Path d="M7 14h.01" /><Path d="M17 14h.01" /><Rect width="18" height="8" x="3" y="10" rx="2" /><Path d="M5 18v2" /><Path d="M19 18v2" /></>,
  'house': <><Path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" /><Path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></>,
  'shopping-bag': <><Path d="M16 10a4 4 0 0 1-8 0" /><Path d="M3.103 6.034h17.794" /><Path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z" /></>,
  'heart-pulse': <><Path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5" /><Path d="M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27" /></>,
  'graduation-cap': <><Path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z" /><Path d="M22 10v6" /><Path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5" /></>,
  'music': <><Path d="M9 18V5l12-2v13" /><Circle cx="6" cy="18" r="3" /><Circle cx="18" cy="16" r="3" /></>,
  'plane': <><Path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" /></>,
  'receipt-text': <><Path d="M13 16H8" /><Path d="M14 8H8" /><Path d="M16 12H8" /><Path d="M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z" /></>,
  'shapes': <><Path d="M8.3 10a.7.7 0 0 1-.626-1.079L11.4 3a.7.7 0 0 1 1.198-.043L16.3 8.9a.7.7 0 0 1-.572 1.1Z" /><Rect x="3" y="14" width="7" height="7" rx="1" /><Circle cx="17.5" cy="17.5" r="3.5" /></>,
  'arrow-up-right': <><Path d="M7 7h10v10" /><Path d="M7 17 17 7" /></>,
  'arrow-down-left': <><Path d="M17 7 7 17" /><Path d="M17 17H7V7" /></>,
  'arrow-right-left': <><Path d="m16 3 4 4-4 4" /><Path d="M20 7H4" /><Path d="m8 21-4-4 4-4" /><Path d="M4 17h16" /></>,
  'banknote': <><Rect width="20" height="12" x="2" y="6" rx="2" /><Circle cx="12" cy="12" r="2" /><Path d="M6 12h.01M18 12h.01" /></>,
  'landmark': <><Path d="M10 18v-7" /><Path d="M11.12 2.198a2 2 0 0 1 1.76.006l7.866 3.847c.476.233.31.949-.22.949H3.474c-.53 0-.695-.716-.22-.949z" /><Path d="M14 18v-7" /><Path d="M18 18v-7" /><Path d="M3 22h18" /><Path d="M6 18v-7" /></>,
  'wallet': <><Path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" /><Path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" /></>,
  'home': <><Path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" /><Path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></>,
  'list': <><Path d="M3 5h.01" /><Path d="M3 12h.01" /><Path d="M3 19h.01" /><Path d="M8 5h13" /><Path d="M8 12h13" /><Path d="M8 19h13" /></>,
  'handshake': <><Path d="m11 17 2 2a1 1 0 1 0 3-3" /><Path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4" /><Path d="m21 3 1 11h-2" /><Path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3" /><Path d="M3 4h8" /></>,
  'chart-column': <><Path d="M3 3v16a2 2 0 0 0 2 2h16" /><Path d="M18 17V9" /><Path d="M13 17V5" /><Path d="M8 17v-3" /></>,
  'settings': <><Path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" /><Circle cx="12" cy="12" r="3" /></>,
  'layers': <><Path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" /><Path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" /><Path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" /></>,
  'piggy-bank': <><Path d="M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1z" /><Path d="M16 10h.01" /><Path d="M2 8v1a2 2 0 0 0 2 2h1" /></>,
  'chart-pie': <><Path d="M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z" /><Path d="M21.21 15.89A10 10 0 1 1 8 2.83" /></>,
  'repeat': <><Path d="m17 2 4 4-4 4" /><Path d="M3 11v-1a4 4 0 0 1 4-4h14" /><Path d="m7 22-4-4 4-4" /><Path d="M21 13v1a4 4 0 0 1-4 4H3" /></>,
  'archive': <><Rect width="20" height="5" x="2" y="3" rx="1" /><Path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8" /><Path d="M10 12h4" /></>,
  'file-spreadsheet': <><Path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><Path d="M14 2v5a1 1 0 0 0 1 1h5" /><Path d="M8 13h2" /><Path d="M14 13h2" /><Path d="M8 17h2" /><Path d="M14 17h2" /></>,
  'languages': <><Path d="m5 8 6 6" /><Path d="m4 14 6-6 2-3" /><Path d="M2 5h12" /><Path d="M7 2h1" /><Path d="m22 22-5-10-5 10" /><Path d="M14 18h6" /></>,
  'book-open': <><Path d="M12 7v14" /><Path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" /></>,
  'user-round': <><Circle cx="12" cy="8" r="5" /><Path d="M20 21a8 8 0 0 0-16 0" /></>,
  'circle-check': <><Circle cx="12" cy="12" r="10" /><Path d="m9 12 2 2 4-4" /></>,
  'lock-keyhole': <><Circle cx="12" cy="16" r="1" /><Rect x="3" y="10" width="18" height="12" rx="2" /><Path d="M7 10V7a5 5 0 0 1 10 0v3" /></>,
  'users': <><Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><Path d="M16 3.128a4 4 0 0 1 0 7.744" /><Path d="M22 21v-2a4 4 0 0 0-3-3.87" /><Circle cx="9" cy="7" r="4" /></>,
  'key-round': <><Path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z" /><Circle cx="16.5" cy="7.5" r="0.5" fill="currentColor" /></>,
  'coffee': <><Path d="M10 2v2" /><Path d="M14 2v2" /><Path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1" /><Path d="M6 2v2" /></>,
  'fuel': <><Path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5" /><Path d="M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16" /><Path d="M2 21h13" /><Path d="M3 9h11" /></>,
  'undo': <><Path d="M3 7v6h6" /><Path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13" /></>,
  'plus': <><Path d="M5 12h14" /><Path d="M12 5v14" /></>,
  'phone': <><Path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384" /></>,
  'sun': <><Circle cx="12" cy="12" r="4" /><Path d="M12 2v2" /><Path d="M12 20v2" /><Path d="m4.93 4.93 1.41 1.41" /><Path d="m17.66 17.66 1.41 1.41" /><Path d="M2 12h2" /><Path d="M20 12h2" /><Path d="m6.34 17.66-1.41 1.41" /><Path d="m19.07 4.93-1.41 1.41" /></>,
  'moon': <><Path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401" /></>,
  'smartphone': <><Rect width="14" height="20" x="5" y="2" rx="2" ry="2" /><Path d="M12 18h.01" /></>,
  'tablet': <><Rect width="16" height="20" x="4" y="2" rx="2" ry="2" /><Line x1="12" x2="12.01" y1="18" y2="18" /></>,
  'tablet-smartphone': <><Rect width="10" height="14" x="3" y="8" rx="2" /><Path d="M5 4a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2h-2.4" /><Path d="M8 18h.01" /></>,
  'eye-off': <><Path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" /><Path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" /><Path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" /><Path d="m2 2 20 20" /></>,
  'eye': <><Path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" /><Circle cx="12" cy="12" r="3" /></>,
  'layout-grid': <><Rect width="7" height="7" x="3" y="3" rx="1" /><Rect width="7" height="7" x="14" y="3" rx="1" /><Rect width="7" height="7" x="14" y="14" rx="1" /><Rect width="7" height="7" x="3" y="14" rx="1" /></>,
  'panels-top-left': <><Rect width="18" height="18" x="3" y="3" rx="2" /><Path d="M3 9h18" /><Path d="M9 21V9" /></>,
  'rotate-ccw': <><Path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><Path d="M3 3v5h5" /></>,
  'undo2': <><Path d="M9 14 4 9l5-5" /><Path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" /></>,
  'scan': <><Path d="M3 7V5a2 2 0 0 1 2-2h2" /><Path d="M17 3h2a2 2 0 0 1 2 2v2" /><Path d="M21 17v2a2 2 0 0 1-2 2h-2" /><Path d="M7 21H5a2 2 0 0 1-2-2v-2" /></>,
  'activity': <><Path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" /></>,
  'lock': <><Rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><Path d="M7 11V7a5 5 0 0 1 10 0v4" /></>,
  'arrow-right': <><Path d="M5 12h14" /><Path d="m12 5 7 7-7 7" /></>,
  'arrow-left': <><Path d="m12 19-7-7 7-7" /><Path d="M19 12H5" /></>,
  'edit': <><Path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><Path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z" /></>,
  'delete': <><Path d="M10 5a2 2 0 0 0-1.344.519l-6.328 5.74a1 1 0 0 0 0 1.481l6.328 5.741A2 2 0 0 0 10 19h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z" /><Path d="m12 9 6 6" /><Path d="m18 9-6 6" /></>,
  'save': <><Path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><Path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" /><Path d="M7 3v4a1 1 0 0 0 1 1h7" /></>,
  'signal': <><Path d="M2 20h.01" /><Path d="M7 20v-4" /><Path d="M12 20v-8" /><Path d="M17 20V8" /><Path d="M22 4v16" /></>,
  'wifi': <><Path d="M12 20h.01" /><Path d="M2 8.82a15 15 0 0 1 20 0" /><Path d="M5 12.859a10 10 0 0 1 14 0" /><Path d="M8.5 16.429a5 5 0 0 1 7 0" /></>,
  'battery-full': <><Path d="M10 10v4" /><Path d="M14 10v4" /><Path d="M22 14v-4" /><Path d="M6 10v4" /><Rect x="2" y="6" width="16" height="12" rx="2" /></>,
  'square-check': <><Rect width="18" height="18" x="3" y="3" rx="2" /><Path d="m9 12 2 2 4-4" /></>,
  'square': <><Rect width="18" height="18" x="3" y="3" rx="2" /></>,
  'chevron-up': <><Path d="m18 15-6-6-6 6" /></>,
  'chevron-down': <><Path d="m6 9 6 6 6-6" /></>,
  'calendar-clock': <><Path d="M16 14v2.2l1.6 1" /><Path d="M16 2v4" /><Path d="M21 7.5V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.5" /><Path d="M3 10h5" /><Path d="M8 2v4" /><Circle cx="16" cy="16" r="6" /></>,
  'zap': <><Path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z" /></>,
  'trash2': <><Path d="M10 11v6" /><Path d="M14 11v6" /><Path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><Path d="M3 6h18" /><Path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></>,
  'pencil': <><Path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" /><Path d="m15 5 4 4" /></>,
  'file-text': <><Path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><Path d="M14 2v5a1 1 0 0 0 1 1h5" /><Path d="M10 9H8" /><Path d="M16 13H8" /><Path d="M16 17H8" /></>,
  'paperclip': <><Path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551" /></>,
  'search': <><Path d="m21 21-4.34-4.34" /><Circle cx="11" cy="11" r="8" /></>,
  'sliders-horizontal': <><Path d="M10 5H3" /><Path d="M12 19H3" /><Path d="M14 3v4" /><Path d="M16 17v4" /><Path d="M21 12h-9" /><Path d="M21 19h-5" /><Path d="M21 5h-7" /><Path d="M8 10v4" /><Path d="M8 12H3" /></>,
  'merge': <><Path d="m8 6 4-4 4 4" /><Path d="M12 2v10.3a4 4 0 0 1-1.172 2.872L4 22" /><Path d="m20 22-5-5" /></>,
  'minus': <><Path d="M5 12h14" /></>,
  'target': <><Circle cx="12" cy="12" r="10" /><Circle cx="12" cy="12" r="6" /><Circle cx="12" cy="12" r="2" /></>,
  'ellipsis': <><Circle cx="12" cy="12" r="1" /><Circle cx="19" cy="12" r="1" /><Circle cx="5" cy="12" r="1" /></>,
  'archive-restore': <><Rect width="20" height="5" x="2" y="3" rx="1" /><Path d="M4 8v11a2 2 0 0 0 2 2h2" /><Path d="M20 8v11a2 2 0 0 1-2 2h-2" /><Path d="m9 15 3-3 3 3" /><Path d="M12 12v9" /></>,
  'bell': <><Path d="M10.268 21a2 2 0 0 0 3.464 0" /><Path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" /></>,
  'file-down': <><Path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" /><Path d="M14 2v5a1 1 0 0 0 1 1h5" /><Path d="M12 18v-6" /><Path d="m9 15 3 3 3-3" /></>,
  'calendar-days': <><Path d="M8 2v4" /><Path d="M16 2v4" /><Rect width="18" height="18" x="3" y="4" rx="2" /><Path d="M3 10h18" /><Path d="M8 14h.01" /><Path d="M12 14h.01" /><Path d="M16 14h.01" /><Path d="M8 18h.01" /><Path d="M12 18h.01" /><Path d="M16 18h.01" /></>,
  'refresh-cw': <><Path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><Path d="M21 3v5h-5" /><Path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" /><Path d="M8 16H3v5" /></>,
  'coins': <><Path d="M13.744 17.736a6 6 0 1 1-7.48-7.48" /><Path d="M15 6h1v4" /><Path d="m6.134 14.768.866-.5 2 3.464" /><Circle cx="16" cy="8" r="6" /></>,
  'play': <><Path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z" /></>,
  'folder-open': <><Path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" /></>,
  'history': <><Path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><Path d="M3 3v5h5" /><Path d="M12 7v5l4 2" /></>,
  'import': <><Path d="M12 3v12" /><Path d="m8 11 4 4 4-4" /><Path d="M8 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-4" /></>,
  'palette': <><Path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z" /><Circle cx="13.5" cy="6.5" r="0.5" fill="currentColor" /><Circle cx="17.5" cy="10.5" r="0.5" fill="currentColor" /><Circle cx="6.5" cy="12.5" r="0.5" fill="currentColor" /><Circle cx="8.5" cy="7.5" r="0.5" fill="currentColor" /></>,
  'info': <><Circle cx="12" cy="12" r="10" /><Path d="M12 16v-4" /><Path d="M12 8h.01" /></>,
  'triangle-alert': <><Path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><Path d="M12 9v4" /><Path d="M12 17h.01" /></>,
  'fingerprint': <><Path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4" /><Path d="M14 13.12c0 2.38 0 6.38-1 8.88" /><Path d="M17.29 21.02c.12-.6.43-2.3.5-3.02" /><Path d="M2 12a10 10 0 0 1 18-6" /><Path d="M2 16h.01" /><Path d="M21.8 16c.2-2 .131-5.354 0-6" /><Path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2" /><Path d="M8.65 22c.21-.66.45-1.32.57-2" /><Path d="M9 6.8a6 6 0 0 1 9 5.2v2" /></>,
  'lock-open': <><Rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><Path d="M7 11V7a5 5 0 0 1 9.9-1" /></>,
  'list-checks': <><Path d="M13 5h8" /><Path d="M13 12h8" /><Path d="M13 19h8" /><Path d="m3 17 2 2 4-4" /><Path d="m3 7 2 2 4-4" /></>,
  'shield-alert': <><Path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /><Path d="M12 8v4" /><Path d="M12 16h.01" /></>,
  'user-plus': <><Path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><Circle cx="9" cy="7" r="4" /><Line x1="19" x2="19" y1="8" y2="14" /><Line x1="22" x2="16" y1="11" y2="11" /></>,
  'settings2': <><Path d="M14 17H5" /><Path d="M19 7h-9" /><Circle cx="17" cy="17" r="3" /><Circle cx="7" cy="7" r="3" /></>,
  'log-out': <><Path d="m16 17 5-5-5-5" /><Path d="M21 12H9" /><Path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /></>,
  'type': <><Path d="M12 4v16" /><Path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2" /><Path d="M9 20h6" /></>,
  'currency': <><Circle cx="12" cy="12" r="8" /><Line x1="3" x2="6" y1="3" y2="6" /><Line x1="21" x2="18" y1="3" y2="6" /><Line x1="3" x2="6" y1="21" y2="18" /><Line x1="21" x2="18" y1="21" y2="18" /></>,
  'group': <><Path d="M3 7V5c0-1.1.9-2 2-2h2" /><Path d="M17 3h2c1.1 0 2 .9 2 2v2" /><Path d="M21 17v2c0 1.1-.9 2-2 2h-2" /><Path d="M7 21H5c-1.1 0-2-.9-2-2v-2" /><Rect width="7" height="5" x="7" y="7" rx="1" /><Rect width="7" height="5" x="10" y="12" rx="1" /></>,
  'circle': <><Circle cx="12" cy="12" r="10" /></>,
  'user': <><Path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><Circle cx="12" cy="7" r="4" /></>,
  'unlock': <><Rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><Path d="M7 11V7a5 5 0 0 1 9.9-1" /></>,
  'circle-alert': <><Circle cx="12" cy="12" r="10" /><Line x1="12" x2="12" y1="8" y2="12" /><Line x1="12" x2="12.01" y1="16" y2="16" /></>,
  'split': <><Path d="M16 3h5v5" /><Path d="M8 3H3v5" /><Path d="M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3" /><Path d="m15 9 6-6" /></>,
  'receipt': <><Path d="M12 17V7" /><Path d="M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8" /><Path d="M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z" /></>,
  'replace': <><Path d="M14 4a1 1 0 0 1 1-1" /><Path d="M15 10a1 1 0 0 1-1-1" /><Path d="M21 4a1 1 0 0 0-1-1" /><Path d="M21 9a1 1 0 0 1-1 1" /><Path d="m3 7 3 3 3-3" /><Path d="M6 10V5a2 2 0 0 1 2-2h2" /><Rect x="3" y="14" width="7" height="7" rx="1" /></>,
  'share2': <><Circle cx="18" cy="5" r="3" /><Circle cx="6" cy="12" r="3" /><Circle cx="18" cy="19" r="3" /><Line x1="8.59" x2="15.42" y1="13.51" y2="17.49" /><Line x1="15.41" x2="8.59" y1="6.51" y2="10.49" /></>,
};

const paths = {
  ...glyphs,
  'calendar': glyphs['calendar-days'],
  'transfer': glyphs['arrow-right-left'],
  'folder': glyphs['folder-open'],
  'key': glyphs['key-round'],
  'check': glyphs['circle-check'],
  'refresh': glyphs['refresh-cw'],
  'upload': glyphs['share2'],
  'download': glyphs['file-down'],
  'logout': glyphs['log-out'],
  'trash': glyphs['trash2'],
  'warning': glyphs['triangle-alert'],
  'shield': glyphs['shield-check'],
  'globe': glyphs['languages'],
  'bank': glyphs['landmark'],
  'attachment': glyphs['paperclip'],
  copy: <Path d="M8 8h13v13H8zM16 5V3H3v13h2" />,
  clock: <><Circle cx="12" cy="12" r="9" /><Path d="M12 6v6l4 2" /></>,
  close: <Path d="m6 6 12 12M6 18 18 6" />,
  'bell-off': <Path d="m3 3 18 18M6 9v6l-2 3h13M9 4a6 6 0 0 1 9 5v5M10 21h4" />,
  calculator: <Path d="M5 2h14v20H5zM8 5h8v4H8zM8 13h1m6 0h1m-8 4h1m6 0h1" />,
  'scan-face': <><Path d="M3 7V5a2 2 0 0 1 2-2h2" /><Path d="M17 3h2a2 2 0 0 1 2 2v2" /><Path d="M21 17v2a2 2 0 0 1-2 2h-2" /><Path d="M7 21H5a2 2 0 0 1-2-2v-2" /><Path d="M8 14s1.5 2 4 2 4-2 4-2" /><Path d="M9 9h.01" /><Path d="M15 9h.01" /></>,
};
export type AppIconName = keyof typeof paths;

/** Compatibility for existing decorative props only, never user-entered text. */
const legacyIcons: Record<string, AppIconName> = {
  '☕': 'coffee', '⛽': 'fuel', '⚡': 'zap', '📚': 'book-open', '🏡': 'house', '🎁': 'shopping-bag',
  '🎬': 'music', '🔁': 'repeat', '♻️': 'refresh-cw', '💡': 'zap', '🏷️': 'shapes', '🛍️': 'shopping-bag',
  '🏠': 'house', '🍔': 'utensils', '🍽️': 'utensils', '🚗': 'car-front', '🛒': 'shopping-bag',
  '💼': 'briefcase-business', '💊': 'heart-pulse', '🎓': 'graduation-cap', '🎵': 'music',
  '✈️': 'plane', '📦': 'shapes', '🤝': 'handshake', '🧩': 'layers', '🪙': 'coins',
  '📈': 'chart-column', '📉': 'activity', '📝': 'file-text', '💸': 'banknote',
  '📅': 'calendar-days', '🗂️': 'layers', '🔎': 'search', '🎉': 'circle-check',
  '👤': 'user-round', '👆': 'fingerprint', '🧑': 'user', '📑': 'file-text',
  '⇄': 'transfer', '💱': 'transfer', '✏️': 'edit', '📂': 'folder', '📁': 'folder',
  '📄': 'receipt', '🧾': 'receipt', '📊': 'chart-pie', '💳': 'wallet', '💵': 'wallet',
  '💰': 'wallet', '🏦': 'bank', '📱': 'phone', '🔍': 'search', '🎯': 'target',
  '＋': 'plus', '➕': 'plus', '+': 'plus', '➖': 'minus', '⌄': 'chevron-down',
  '🔐': 'lock', '🔒': 'lock', '🔓': 'unlock', '🗝️': 'key', '🔑': 'key',
  '👥': 'users', '🌐': 'globe', '☀️': 'sun', '🌙': 'moon', '⚙️': 'settings',
  '👁️': 'eye', '🙈': 'eye-off', '🔄': 'refresh', '⏳': 'clock', '⏱️': 'clock',
  '🔔': 'bell', '🔕': 'bell-off', '🛡️': 'shield', '⚠️': 'warning', 'ℹ️': 'info',
  '🗄️': 'archive', '📤': 'upload', '📥': 'download', '🚪': 'logout', '🗑️': 'trash',
  '📋': 'copy', '✓': 'check', '✕': 'close', '🎨': 'palette', '📎': 'attachment',
  '🧮': 'calculator', '🗓️': 'calendar',
};

export function resolveAppIconName(value: string): AppIconName {
  if (Object.prototype.hasOwnProperty.call(paths, value)) return value as AppIconName;
  return Object.prototype.hasOwnProperty.call(legacyIcons, value) ? legacyIcons[value] : 'shapes';
}

export function AppIcon({
  name,
  color,
  size = 24,
  strokeWidth = 1.75,
}: {
  name: AppIconName;
  color: string;
  size?: number;
  strokeWidth?: number;
}) {
  return (
    /*
     * v4.1.0 — `react-native-svg` forwards the `accessible` prop straight to the DOM <svg> on
     * web, and React DOM rejects a raw boolean there («Received `false` for a non-boolean
     * attribute»). The icon is decorative on every platform: on web it is hidden from the
     * accessibility tree by `aria-hidden`, and on native it keeps the boolean off-value so
     * TalkBack never announces it.
     */
    <Svg
      color={color}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      accessible={Platform.OS === 'web' ? undefined : false}
      aria-hidden
    >
      <G
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {paths[name]}
      </G>
    </Svg>
  );
}
