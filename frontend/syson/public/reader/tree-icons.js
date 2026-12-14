// SPDX-License-Identifier: EPL-2.0
import rules from './model-rules.js?v=6.10';
import {isKind} from './semantics.js?v=6.10';

// Use the same type-specific images as the SysON creation palette. A few
// metaclasses lack an image or share an identical asset with another type.
const symbols={
 Element:'M3 3h14v14H3zM7 7h6v6H7z',
 Relationship:'M2 13h5v5H2zM13 2h5v5h-5zM7 13l6-6',
 Expose:'M10 4H3v12h7M7 10h11m-4-4 4 4-4 4',
 ControlNode:'M10 2l8 8-8 8-8-8zM10 8v4M8 10h4',
 LoopActionUsage:'M5 5a7 7 0 1 1-1 9M5 1v5h5M8 9l4 2-4 2z',
 ConnectorAsUsage:'M2 6h4v4H2zM14 11h4v4h-4zM6 8h4v5h4',
 ConnectionUsage:'M8 6H6a4 4 0 1 0 0 8h2m4 0h2a4 4 0 1 0 0-8h-2M7 10h6',
 InstantiationExpression:'M2 6l7-4 7 4-7 4zM2 6v8l7 4v-8m3 4h6m-3-3v6',
 ConstructorExpression:'M6 3H3v14h3M14 3h3v14h-3M7 10h6m-3-3v6',
 IndexExpression:'M6 3H3v14h3M14 3h3v14h-3M10 9v5m0-9v.5',
 CrossSubsetting:'M2 5h3c4 0 6 10 10 10h3l-3-3m0 6 3-3M2 15h3l2-2m6-6 2-2h3l-3-3m0 6 3-3',
 Subclassification:'M10 2l6 8H4zM10 10v8'
};

function glyph(path){
 return '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
}

export function treeIcon(type){
 const known=Object.hasOwn(rules.bases,type);
 const defined=known&&isKind(type,'Definition');
 const key=type==='ConnectionDefinition'?'ConnectionUsage':type;
 const image=!known?glyph('M3 4h14v12H3zM6 8h8M6 12h5'):
   Object.hasOwn(symbols,key)?glyph(symbols[key]):
   '<img alt="" width="18" height="18" loading="lazy" decoding="async" src="/api/images/icons/full/obj16/'+type+'.svg">';
 return '<span aria-hidden="true" class="typeIcon'+(defined?' definition':'')+'">'+image+'</span>';
}

export function fallbackIcon(event){
 const img=event.target;
 if(img.matches?.('.typeIcon > img'))img.outerHTML=glyph(symbols.Element);
}
