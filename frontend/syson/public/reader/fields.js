// SPDX-License-Identifier: EPL-2.0
// Resolve project-local object ids through the SysML REST id, never by label.
export function fieldSource(pid){
 const base='/api/rest/projects/'+encodeURIComponent(pid);
 async function get(path){
   const r=await fetch(base+path,{cache:'no-store'});
   if(!r.ok)throw Error('SysON HTTP '+r.status);
   return r.json();
 }
 async function head(){
   const [p,branches]=await Promise.all([get(''),get('/branches')]);
   const id=branches.find(b=>b['@id']===p.defaultBranch?.['@id'])?.head?.['@id'];
   if(!id)throw Error('当前项目没有默认版本');
   return '/commits/'+encodeURIComponent(id)+'/elements/';
 }
 let prefix;
 const cache=new Map();
 return async id=>{
   if(!id)throw Error('没有 SysML 标识');
   if(!cache.has(id)){
     prefix??=head().catch(e=>{prefix=null;throw e;});
     cache.set(id,prefix.then(url=>get(url+encodeURIComponent(id))).then(data=>{
       if(data['@id']!==id)throw Error('返回的元素标识不一致');
       return data;
     }).catch(e=>{cache.delete(id);throw e;}));
   }
   return cache.get(id);
 };
}

const labels={
 '@type':'元模型类型','@id':'对象标识',elementId:'元素标识',declaredName:'声明名称',declaredShortName:'声明简称',name:'名称',shortName:'简称',qualifiedName:'限定名',
 owner:'所有者',owningNamespace:'命名空间',owningRelationship:'所属关系',owningMembership:'所属成员关系',member:'成员',membership:'成员关系',feature:'特征',
 type:'类型',definition:'定义',partDefinition:'部件定义',requirementDefinition:'需求定义',portDefinition:'端口定义',actionDefinition:'动作定义',
 multiplicity:'多重性',direction:'方向',visibility:'可见性',isAbstract:'抽象',isComposite:'组合',isReference:'引用',isUnique:'唯一',isDerived:'派生',isOrdered:'有序',isIndividual:'个体',
 isConstant:'常量',isVariable:'变量',isVariation:'变体点',isPortion:'部分',isEnd:'端特征',isLibraryElement:'库元素',
 input:'输入',output:'输出',source:'源端',target:'目标端',client:'客户',supplier:'供应者',result:'结果',text:'正文',documentation:'说明',guard:'守卫条件',
 attribute:'属性',port:'端口',ownedElement:'所含元素',ownedMember:'直接成员',ownedRelationship:'所属关系集合',ownedAttribute:'直接属性',inheritedFeature:'继承特征',nestedPort:'嵌套端口'
};
const primary=['declaredShortName','definition','type','inheritedFeature','direction','multiplicity','visibility','isReference','isComposite','isAbstract','isDerived','isOrdered','isUnique'];
export function renderFields(host,data,refs,{esc,button,typeName}){
 const value=v=>{
   if(v==null)return '<span class="empty">未设置</span>';
   if(Array.isArray(v))return v.length?v.map(value).join(' '):'<span class="empty">空列表</span>';
   if(typeof v==='boolean')return v?'是':'否';
   if(typeof v!=='object')return v===''?'空字符串':esc(v);
   const id=v['@id'],r=refs.get(id);
   if(r?.id)return button('select:'+r.id,r.name,'','ref');
   if(r)return '<span title="'+esc(id)+'">'+esc(typeName(r.type))+(r.name?' · '+esc(r.name):'')+'</span>';
   return esc(id||JSON.stringify(v));
 };
 const row=(k,technical=false)=>'<div class="kv"><dt title="'+esc(k)+'">'+esc(labels[k]||k)+(technical&&labels[k]?'<small>'+esc(k)+'</small>':'')+'</dt><dd>'+value(data[k])+'</dd></div>';
 const keys=Object.keys(data);
 host.innerHTML='<dl>'+primary.filter(k=>!(k==='type'&&JSON.stringify(data.type)===JSON.stringify(data.definition))&&data[k]!=null&&(!Array.isArray(data[k])||data[k].length)).map(k=>row(k)).join('')+'</dl>'+
   '<details><summary>全部字段 · '+keys.length+'</summary><input class="field" type="search" placeholder="按中文、字段名或值筛选" aria-label="筛选模型字段"><dl class="allFields"></dl>'+
   '<details><summary>原始 JSON</summary><pre></pre></details></details>';
 const field=host.querySelector('input'),list=host.querySelector('.allFields');
 let built=false;
 function render(){
   const q=field.value.trim().toLowerCase();
   list.innerHTML=keys.filter(k=>(k+' '+(labels[k]||'')+' '+JSON.stringify(data[k])+' '+value(data[k]).replace(/<[^>]+>/g,'')).toLowerCase().includes(q)).map(k=>row(k,true)).join('')||'无匹配字段';
 }
 field.oninput=render;
 host.querySelector('details').ontoggle=e=>{
   if(e.target.open&&!built){
     built=true;render();host.querySelector('pre').textContent=JSON.stringify(data,null,2);
   }
 };
}
