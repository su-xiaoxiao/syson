// SPDX-License-Identifier: EPL-2.0
const paths={
 panel:'M3 4h18v16H3ZM15 4v16',code:'m7 7-5 5 5 5M17 7l5 5-5 5M14 4l-4 16',
 cube:'M12 2 3 7v10l9 5 9-5V7L12 2Zm0 20V12l9-5M3 7l9 5M7.5 4.5l9 5',
 flag:'M5 22V3m0 1c5-5 10 5 16 0v11c-6 5-11-5-16 0',
 flow:'M3 3h7v6H3zM14 15h7v6h-7zM6 9v9h8m4-6V6h-5m2-2-2 2 2 2',
 db:'M4 6a8 3.5 0 1 0 16 0 8 3.5 0 1 0-16 0v12a8 3.5 0 0 0 16 0V6m0 6a8 3.5 0 0 1-16 0',
 check:'M12 2 3 6c0 8 1 12 9 16 8-4 9-8 9-16L12 2ZM8 12l3 3 5-6',
 zoom:'M10 3a7 7 0 1 1 0 14 7 7 0 1 1 0-14Zm5 12 6 6',
 close:'m6 6 12 12M18 6 6 18',more:'M12 5v14M5 12h14',less:'M5 12h14',
 menu:'M3 4h18v16H3ZM9 4v16',fit:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M8 9h8v6H8Z',
 reset:'M4 10a8 8 0 1 1 1 7M4 4v6h6',pen:'m4 16 12-12a3 3 0 0 1 4 4L8 20l-5 1 1-5Zm10-10 4 4',
 branch:'M10 4h4v4h-4zM3 16h6v5H3zm12 0h6v5h-6zM12 8v4m-6 4v-4h12v4',
 arrow:'M4 12h16m-6-6 6 6-6 6', grid:'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
 focus:'M12 1v6m0 10v6M1 12h6m10 0h6M12 4a8 8 0 1 1 0 16 8 8 0 1 1 0-16ZM12 11v2',
 layers:'M12 2 2 7l10 5 10-5L12 2ZM2 12l10 5 10-5M2 17l10 5 10-5',
 info:'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 11v5m0-9v.5'
};
export function icon(name,size=17){
 return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';
}
