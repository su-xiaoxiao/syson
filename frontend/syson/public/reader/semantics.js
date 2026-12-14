// SPDX-License-Identifier: EPL-2.0
// The matching Python evaluator is sysml-modeler/scripts/model_rules.py.
import rules from './model-rules.js?v=6.10';

const ancestors=new Map();
function lineage(type){
 if(!ancestors.has(type)){
   const result=new Set([type]);ancestors.set(type,result);
   for(const base of rules.bases[type]||[])for(const t of lineage(base))result.add(t);
 }
 return ancestors.get(type);
}
export const isKind=(type,base)=>Object.hasOwn(rules.bases,type)&&lineage(type).has(base);
export const isPackage=type=>isKind(type,'Package');
const aliases={Subject:'SubjectMembership',Actor:'ActorMembership',Stakeholder:'StakeholderMembership'};
export function allowsOwner(owner,choice){
 if(!owner)return false;
 const type=Object.hasOwn(aliases,choice)?aliases[choice]:choice;
 // Native tools can expose extensions absent from the bundled metamodel.
 if(!Object.hasOwn(rules.bases,type)||!Object.hasOwn(rules.bases,owner.type))return true;
 for(const t of lineage(type)){
   if(rules.owners[t]&&!rules.owners[t].some(k=>isKind(owner.type,k)))return false;
   const count=owner.counts?.[t]||0;
   if(count>=rules.limits[t])return false;
 }
 return true;
}
export function allowsPair(kind,a,b){
 if(![kind,a?.type,b?.type].every(k=>Object.hasOwn(rules.bases,k)))return true;
 for(const t of lineage(kind)){
   const pair=rules.pairs[t];
   if(pair&&(!isKind(a.type,pair[0])||!isKind(b.type,pair[1])))return false;
 }
 if(isKind(kind,'Succession')||kind==='TransitionUsage'){
   if(a.outgoing>=rules.degrees[a.type]?.outgoing||b.incoming>=rules.degrees[b.type]?.incoming)return false;
 }
 return true;
}
export function memberCounts(relationships){
 const counts={};
 for(const r of relationships){
   for(const x of [r,...r.data?.ownedRelatedElement||[]]){
     const kind=x.eClass?.split(':').pop();
     if(Object.hasOwn(rules.limits,kind))counts[kind]=(counts[kind]||0)+1;
   }
 }
 return counts;
}
