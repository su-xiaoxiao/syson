// SPDX-License-Identifier: EPL-2.0
// Offline regression: pass a directory containing bat.zip, bat.json, open.zip and sem.json.
// JSON fixtures are SysON REST element arrays from the corresponding project revision.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {parseProject} from '../frontend/syson/public/reader/graph.js';
import {flow,arrangeFlow,isStep,performers,processPlan} from '../frontend/syson/public/reader/activity.js';
import {isControl,roleOf,expression,verificationLinks} from '../frontend/syson/public/reader/native.js';
import {hierarchy,packages,arrangePackages} from '../frontend/syson/public/reader/perspectives.js';
// A short-circuit operand can itself wrap a comparison in an owning membership.
const obj=(k,data)=>({eClass:'sysml:'+k,data});
const member=(k,x)=>obj(k,{ownedRelatedElement:[x]});
const arg=x=>member('ParameterMembership',obj('Feature',{ownedRelationship:[member('FeatureValue',x)]}));
const compare=obj('OperatorExpression',{operator:'==',ownedRelationship:[
 arg(obj('FeatureReferenceExpression',{ownedRelationship:[obj('Membership',{memberElement:'flag'})]})),
 arg(obj('LiteralBoolean',{}))
]});
const wrap=obj('FeatureReferenceExpression',{ownedRelationship:[member('FeatureMembership',compare)]});
assert.equal(expression(wrap,new Map([['flag',{name:'enabled'}]])),'(enabled == false)');
assert.equal(expression(wrap,new Map()),'(〔引用未解析〕 == false)');
const verify=member('RequirementVerificationMembership',obj('RequirementUsage',{ownedRelationship:[
 obj('ReferenceSubsetting',{referencedFeature:'requirement'})
]}));
verify.id='membership';
const objective=member('ObjectiveMembership',obj('RequirementUsage',{ownedRelationship:[verify]}));
const caseInfo=new Map([['case',{id:'case',type:'VerificationCaseUsage'}],['requirement',{id:'requirement',type:'RequirementUsage'}]]);
const objects=new Map([['case',obj('VerificationCaseUsage',{ownedRelationship:[objective]})]]);
assert.deepEqual(verificationLinks(objects,caseInfo),[{id:'membership',caseId:'case',requirement:'requirement'}]);
verify.eClass='sysml:Dependency';
assert.deepEqual(verificationLinks(objects,caseInfo),[]);
assert.equal(isStep({kind:'FlowUsage'}),false);
assert.equal(isStep({kind:'SuccessionAsUsage'}),true);
assert.equal(isStep({kind:'TransitionUsage',projected:true}),false);
assert.equal(roleOf('SatisfyRequirementUsage'),'other');
assert.equal(roleOf('RequirementVerificationMembership'),'other');
assert.equal(roleOf('ActionUsage'),'action');
assert.equal(roleOf('RequirementUsage'),'req');
console.log('PASS native semantic checks');
if(!process.argv[2])process.exit(0);
const read=file=>readFileSync(join(process.argv[2],file));
let total=0;
async function fixture(label,rows){
 const b=read(label+'.zip');
 const db=new Map((rows?JSON.parse(read(rows+'.json')):[]).map(x=>[x['@id'],x]));
 const views=await parseProject(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),true,async id=>db.get(id));
 for(const v of views){
   if(v.ns.length){
     const tree=hierarchy(v),g=packages(v,tree,new Set());
     arrangePackages(g,'auto');
     assert.equal(g.owner.size,v.ns.length);
   }
   if(!v.behavior)continue;
   assert.equal(v.unresolved,0,v.label);
   const one=x=>Array.isArray(x)?x[0]:x;
   for(const e of v.es){
     const row=db.get(views.info.get(e.semantic).elementId);
     assert.equal(row['@type'],e.kind);
     for(const [side,key] of [['source','a'],['target','b']]){
       const n=v.byId.get(e[key]);
       if(n.external)assert.equal(one(row[side]),undefined);
       else assert.equal(views.info.get(n.semantic).elementId,one(row[side])['@id']);
     }
   }
   for(const swim of ['none','package','part']){
     const plan=processPlan(v,performers(views),swim);
     for(const closed of [new Set(),new Set(plan.segments.map(x=>x.id))]){
       const g=flow(v,new Set(),{plan,closed});
       assert.equal(g.steps.length,v.es.length);
       for(const node of v.ns)if(isControl(node.kind))assert.equal(g.owner.get(node.id).fold,false);
       for(const mode of ['down','right']){
         await arrangeFlow(g,null,mode);
         assert.ok(g.bundles.every(e=>e.points.length>=2));total++;
         if(swim==='none'&&!closed.size){
           const tags=g.bundles.filter(l=>l.tagBox);
           for(const [i,a] of tags.entries())for(const b of tags.slice(i+1)){
             assert.ok(2*Math.abs(a.center.x-b.center.x)>=a.tagBox.w+b.tagBox.w||
                       2*Math.abs(a.center.y-b.center.y)>=a.tagBox.h+b.tagBox.h,v.label+' '+mode);
           }
         }
       }
     }
   }
   console.log(v.id,v.label,v.ns.length,v.es.length);
 }
 return views;
}
const bat=await fixture('bat','bat'),open=await fixture('open','sem');
const match=(vs,label)=>vs.find(v=>v.behavior&&v.label.endsWith(label));
const count=(v,type)=>v.ns.filter(n=>n.kind===type).length;
const drive=match(bat,'Drive Batmobile');
assert.equal(count(drive,'DecisionNode'),1);assert.equal(count(drive,'MergeNode'),1);
assert.deepEqual(drive.ns.filter(n=>n.external).map(n=>n.label).sort(),['done','start']);
assert.equal(drive.es.filter(e=>e.guard).length,2);
const control=match(open,'ControlNodeTest'),decision=match(open,'DecisionTest');
for(const type of ['ForkNode','JoinNode','MergeNode'])assert.equal(count(control,type),1);
assert.equal(count(decision,'DecisionNode'),2);
assert.equal(decision.es.filter(e=>e.guard==='false').length,1);
assert.ok(open.some(v=>v.label.startsWith('Flashlight')&&v.ns.length>0));
assert.equal(open.filter(v=>v.behavior&&v.label.includes('States')).length,4);
const operating=match(open,'Vehicle / vehicleStates / operatingStates');
const ignition=operating.es.find(e=>e.guard.includes('ignitionOnOff'));
assert.equal(ignition.guard,'(ignitionCmd.ignitionOnOff == on) and brakePedalDepressed');
assert.equal(ignition.trigger,'接收 ignitionCmd');
assert.equal(ignition.effect,'发送 StartSignal()');
console.log('PASS',total,'native behavior layouts');
