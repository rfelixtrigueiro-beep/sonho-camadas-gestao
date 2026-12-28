'use client';
import {useCallback,useEffect,useState} from 'react';
import {Box,PackagePlus,Printer,RefreshCw,UsersRound,X} from 'lucide-react';
import {money} from '@/lib/demo';
import {number} from '@/lib/pricing';
import {supabase} from '@/lib/supabase';
import {useSessionDraft} from '@/lib/session-draft';
import {supplyCategories,isSupplyCategory,type SupplyCategory} from '@/lib/supply-category';
import SellerRegistry,{type Seller,type SellerUser} from './seller-registry';
import CustomerRegistry from './customer-registry';
import './registries.css';

type Unit='un'|'g'|'kg'|'ml'|'l'|'cm'|'m';
type Supply={id:string;nome:string;categoria:SupplyCategory|null;valor_compra:number;quantidade_compra:number;unidade_medida:Unit;por_lote_orcamento:boolean;ativo:boolean};
type EquipmentCategory='impressao_3d'|'grafica_rapida'|'outros';
type PrinterItem={id:string;nome:string;categoria:EquipmentCategory|null;potencia_watts:number;tarifa_energia_kwh:number;custo_maquina_hora:number;ativo:boolean};
type SupplyForm={nome:string;categoria:SupplyCategory|'';valor_compra:string;quantidade_compra:string;unidade_medida:Unit;por_lote_orcamento:boolean};
type SupplyDraft={form:SupplyForm;editingId:string|null};
type SupplyErrors=Partial<Record<keyof SupplyForm,string>>;
type PrinterForm={nome:string;categoria:EquipmentCategory|'';potencia_watts:string;tarifa_energia_kwh:string;custo_maquina_hora:string};
type PrinterDraft={form:PrinterForm;editingId:string|null};
type RegistryTab='supplies'|'printers'|'sellers'|'customers';

const emptySupply:SupplyForm={nome:'',categoria:'',valor_compra:'',quantidade_compra:'',unidade_medida:'un',por_lote_orcamento:false};
const equipmentCategories:Record<EquipmentCategory,string>={impressao_3d:'Impressão 3D',grafica_rapida:'Gráfica Rápida',outros:'Outros'};
const isEquipmentCategory=(value:unknown):value is EquipmentCategory=>typeof value==='string'&&Object.prototype.hasOwnProperty.call(equipmentCategories,value);
const emptyPrinter:PrinterForm={nome:'',categoria:'',potencia_watts:'',tarifa_energia_kwh:'',custo_maquina_hora:''};
function readPrinterDraft(key:string):PrinterDraft|null{
 try{
  if(!key||typeof window==='undefined')return null;
  const raw=window.sessionStorage.getItem(key);if(!raw)return null;
  const draft=JSON.parse(raw) as PrinterDraft;
  if(!draft||!draft.form||!Object.keys(emptyPrinter).filter(field=>field!=='categoria').every(field=>typeof draft.form[field as keyof PrinterForm]==='string')||(draft.editingId!==null&&typeof draft.editingId!=='string'))return null;
  return {...draft,form:{...draft.form,categoria:isEquipmentCategory(draft.form.categoria)?draft.form.categoria:''}};
 }catch{return null}
}
const units:[Unit,string][]=[['un','Unidade'],['g','Grama'],['kg','Quilograma'],['ml','Mililitro'],['l','Litro'],['cm','Centímetro'],['m','Metro']];
const environment=import.meta.env.BASE_URL.includes('/desenvolvimento/')?'desenvolvimento':'producao';
const sortByStatusAndName=<T extends {ativo:boolean;nome:string}>(items:T[])=>items.sort((a,b)=>Number(b.ativo)-Number(a.ativo)||a.nome.localeCompare(b.nome,'pt-BR'));
const supplyQuantity=(value:string)=>/^\d{1,3}(?:\.\d{3})+$/.test(value.trim())?Number(value.replaceAll('.','')):number(value);

export default function Registries({userId,onCatalogChanged,customerVersion,onCustomerChanged}:{userId?:string;onCatalogChanged:()=>void;customerVersion:number;onCustomerChanged:()=>void}){
 const draftKey=userId?`farm.printerDraft.v1.${environment}.${userId}`:'';
 const [printerDraft,setPrinterDraft]=useState<PrinterDraft|null>(()=>readPrinterDraft(draftKey));
 const printerOpen=printerDraft!==null,printerForm=printerDraft?.form??emptyPrinter,editingPrinterId=printerDraft?.editingId??null;
 function changePrinterDraft(next:PrinterDraft|null){
  setPrinterDraft(next);
  if(draftKey)try{if(next)window.sessionStorage.setItem(draftKey,JSON.stringify(next));else window.sessionStorage.removeItem(draftKey)}catch{/* Keep the form usable if browser storage is disabled. */}
 }
 function setPrinterForm(form:PrinterForm){changePrinterDraft({form,editingId:editingPrinterId})}
 const [tab,setTab]=useState<RegistryTab>('supplies');
 const [supplies,setSupplies]=useState<Supply[]>([]),[printers,setPrinters]=useState<PrinterItem[]>([]),[sellers,setSellers]=useState<Seller[]>([]),[users,setUsers]=useState<SellerUser[]>([]);
 const [loading,setLoading]=useState(true),[status,setStatus]=useState('');
 const [supplyDraft,setSupplyDraft]=useSessionDraft<SupplyDraft|null>(userId?`farm.supplyDraft.v1.${environment}.${userId}`:'',null,value=>{
  const draft=value as SupplyDraft|null;
  if(!draft?.form||!Object.keys(emptySupply).every(field=>typeof draft.form[field as keyof SupplyForm]===typeof emptySupply[field as keyof SupplyForm])||(draft.editingId!==null&&typeof draft.editingId!=='string'))return null;
  return draft;
 });
 const supplyOpen=supplyDraft!==null,supplyForm=supplyDraft?.form??emptySupply,editingSupplyId=supplyDraft?.editingId??null;
 function setSupplyForm(form:SupplyForm){setSupplyDraft({form,editingId:editingSupplyId})}
 const [savingSupply,setSavingSupply]=useState(false),[savingPrinter,setSavingPrinter]=useState(false);
 const [supplyErrors,setSupplyErrors]=useState<SupplyErrors>({});

 const load=useCallback(async()=>{
  setLoading(true);setStatus('');
  const [suppliesResult,printersResult,sellersResult,usersResult]=await Promise.all([
   supabase.from('farm_supplies').select('id,nome,categoria,valor_compra,quantidade_compra,unidade_medida,por_lote_orcamento,ativo').order('nome'),
   supabase.from('farm_printers').select('id,nome,categoria,potencia_watts,tarifa_energia_kwh,custo_maquina_hora,ativo').order('nome'),
   supabase.from('farm_sellers').select('id,nome,telefone,email,usuario_id,ativo,modelo_comissao,percentual_comissao,forma_pagamento_comissao,observacoes_acordo').eq('ambiente',environment).order('nome'),
   supabase.from('farm_profiles').select('id,name,email').eq('role','vendedor').eq('active',true).order('name'),
  ]);
  if(suppliesResult.error||printersResult.error||sellersResult.error||usersResult.error)setStatus('Não foi possível carregar todos os cadastros. Tente atualizar.');
  setSupplies(sortByStatusAndName([...(suppliesResult.data||[])] as Supply[]));
  setPrinters(sortByStatusAndName([...(printersResult.data||[])] as PrinterItem[]));
  setSellers((sellersResult.data||[]) as Seller[]);setUsers((usersResult.data||[]) as SellerUser[]);setLoading(false);
 },[]);

 useEffect(()=>{const timer=window.setTimeout(()=>{const saved=sessionStorage.getItem('farm.registryTab') as RegistryTab|null;if(saved&&['supplies','printers','sellers','customers'].includes(saved))setTab(saved);void load()},0);return()=>window.clearTimeout(timer)},[load]);
 function chooseTab(next:RegistryTab){setTab(next);sessionStorage.setItem('farm.registryTab',next)}
 const costPerUnit=(supply:Supply)=>Number(supply.valor_compra)/Number(supply.quantidade_compra);
 function resetSupply(){setSupplyDraft(null);setSupplyErrors({})}
 function cancelSupply(){if(window.confirm('Descartar o rascunho do insumo?'))resetSupply()}
 function resetPrinter(){changePrinterDraft(null)}

 async function saveSupply(event:React.SyntheticEvent<HTMLFormElement>){
  event.preventDefault();
  const valorCompra=number(supplyForm.valor_compra),quantidadeCompra=supplyQuantity(supplyForm.quantidade_compra);
  const errors:SupplyErrors={};
  if(!supplyForm.nome.trim())errors.nome='Informe o nome do insumo.';
  if(!isSupplyCategory(supplyForm.categoria))errors.categoria='Selecione a categoria do insumo.';
  if(!Number.isFinite(valorCompra)||valorCompra<0)errors.valor_compra='Informe um valor válido. Você pode usar vírgula ou ponto.';
  if(!Number.isFinite(quantidadeCompra)||quantidadeCompra<=0)errors.quantidade_compra='Informe uma quantidade maior que zero.';
  setSupplyErrors(errors);
  if(Object.keys(errors).length){setStatus('Revise os campos destacados para salvar o insumo.');return}
  setSavingSupply(true);setStatus(editingSupplyId?'Atualizando insumo…':'Salvando insumo…');
  try{
   const values={nome:supplyForm.nome.trim(),categoria:supplyForm.categoria,valor_compra:valorCompra,quantidade_compra:quantidadeCompra,unidade_medida:supplyForm.unidade_medida,por_lote_orcamento:supplyForm.por_lote_orcamento,atualizado_em:new Date().toISOString()};
   const request=editingSupplyId?supabase.from('farm_supplies').update(values).eq('id',editingSupplyId):supabase.from('farm_supplies').insert(values);
   const {data,error}=await request.select('id,nome,categoria,valor_compra,quantidade_compra,unidade_medida,por_lote_orcamento,ativo').maybeSingle();
   if(error){setStatus(error.code==='23505'?'Já existe um insumo ativo com esse nome.':error.code==='23514'?'Um dos valores informados não é aceito. Revise valor, quantidade e unidade.':`Não foi possível salvar o insumo (${error.code||'erro do banco'}).`);return}
   if(!data){setStatus('O insumo não foi encontrado ou sua sessão não permite esta alteração. Atualize a página e tente novamente.');return}
   const wasEditing=Boolean(editingSupplyId);
   setSupplies(current=>sortByStatusAndName(wasEditing?current.map(item=>item.id===editingSupplyId?data as Supply:item):[...current,data as Supply]));
   resetSupply();setStatus(wasEditing?'Insumo atualizado.':'Insumo cadastrado e disponível na calculadora.');onCatalogChanged();
  }catch{setStatus('Não foi possível concluir a alteração. Verifique sua conexão e tente novamente.')}
  finally{setSavingSupply(false)}
 }
 async function savePrinter(event:React.SyntheticEvent<HTMLFormElement>){
  event.preventDefault();
  if(!isEquipmentCategory(printerForm.categoria)){setStatus('Selecione a categoria do equipamento.');return}
  setSavingPrinter(true);setStatus('Salvando equipamento…');
  const values={nome:printerForm.nome.trim(),categoria:printerForm.categoria,potencia_watts:number(printerForm.potencia_watts),tarifa_energia_kwh:number(printerForm.tarifa_energia_kwh),custo_maquina_hora:number(printerForm.custo_maquina_hora),updated_at:new Date().toISOString()};
  const request=editingPrinterId?supabase.from('farm_printers').update(values).eq('id',editingPrinterId):supabase.from('farm_printers').insert(values);
  try{
  const {data,error}=await request.select('id,nome,categoria,potencia_watts,tarifa_energia_kwh,custo_maquina_hora,ativo').single();
  if(error)setStatus(error.code==='23505'?'Já existe um equipamento ativo com esse nome.':'Não foi possível salvar o equipamento. Confira os dados.');
  else{setPrinters(current=>sortByStatusAndName(editingPrinterId?current.map(item=>item.id===editingPrinterId?data as PrinterItem:item):[...current,data as PrinterItem]));setStatus(editingPrinterId?'Equipamento atualizado.':'Equipamento cadastrado e disponível na calculadora.');resetPrinter();onCatalogChanged()}
  }catch{setStatus('Não foi possível salvar o equipamento. Verifique sua conexão e tente novamente.')}
  finally{setSavingPrinter(false)}
 }
 function editSupply(item:Supply){if(supplyOpen&&!window.confirm('Descartar o rascunho atual e editar este insumo?'))return;setSupplyDraft({form:{nome:item.nome,categoria:item.categoria??'',valor_compra:String(item.valor_compra),quantidade_compra:String(item.quantidade_compra),unidade_medida:item.unidade_medida,por_lote_orcamento:item.por_lote_orcamento===true},editingId:item.id});setSupplyErrors({});setStatus(`Editando ${item.nome}.`);window.setTimeout(()=>document.querySelector('.supply-form')?.scrollIntoView({behavior:'smooth',block:'center'}),0)}
 function editPrinter(item:PrinterItem){changePrinterDraft({form:{nome:item.nome,categoria:item.categoria??'',potencia_watts:String(item.potencia_watts),tarifa_energia_kwh:String(item.tarifa_energia_kwh),custo_maquina_hora:String(item.custo_maquina_hora)},editingId:item.id});window.setTimeout(()=>document.querySelector('.printer-form')?.scrollIntoView({behavior:'smooth',block:'center'}),0)}
 async function toggleSupply(item:Supply){const ativo=!item.ativo;const {data,error}=await supabase.from('farm_supplies').update({ativo,atualizado_em:new Date().toISOString()}).eq('id',item.id).select('id,nome,categoria,valor_compra,quantidade_compra,unidade_medida,por_lote_orcamento,ativo').single();if(error)setStatus(error.code==='23505'?'Já existe outro insumo ativo com esse nome.':'Não foi possível alterar o status do insumo.');else{setSupplies(current=>sortByStatusAndName(current.map(currentItem=>currentItem.id===item.id?data as Supply:currentItem)));setStatus(`Insumo ${ativo?'ativado':'desativado'}.`);onCatalogChanged()}}
 async function togglePrinter(item:PrinterItem){const ativo=!item.ativo;const {data,error}=await supabase.from('farm_printers').update({ativo,updated_at:new Date().toISOString()}).eq('id',item.id).select('id,nome,categoria,potencia_watts,tarifa_energia_kwh,custo_maquina_hora,ativo').single();if(error)setStatus(error.code==='23505'?'Já existe outro equipamento ativo com esse nome.':'Não foi possível alterar o status do equipamento.');else{setPrinters(current=>sortByStatusAndName(current.map(currentItem=>currentItem.id===item.id?data as PrinterItem:currentItem)));setStatus(`Equipamento ${ativo?'ativado':'desativado'}.`);onCatalogChanged()}}

 const tabs:[RegistryTab,string,typeof Box,number][]=[['supplies','Insumos',PackagePlus,supplies.length],['printers','Equipamentos',Printer,printers.length],['sellers','Vendedores',UsersRound,sellers.length]];
 return <section className="registries-module" aria-label="Cadastros da Farm">
  <div className="registry-overview" aria-label="Resumo dos cadastros">{tabs.map(([id,label,Icon,total])=><article key={id}><span><Icon size={20}/></span><div><small>{label}</small><strong>{loading?'—':total}</strong><em>{loading?'Carregando':`${id==='supplies'?supplies.filter(item=>item.ativo).length:id==='printers'?printers.filter(item=>item.ativo).length:sellers.filter(item=>item.ativo).length} em uso`}</em></div></article>)}</div>
  <section className="panel registry-workspace"><div className="registry-heading"><div><h2>Cadastros da Farm</h2><p className="muted">Escolha uma categoria para consultar, criar ou atualizar registros.</p></div><button className="secondary registry-refresh" disabled={loading} onClick={()=>void load()}><RefreshCw size={16}/>{loading?'Atualizando…':'Atualizar'}</button></div>
   <div className="registry-tabs" role="tablist" aria-label="Tipos de cadastro">{tabs.map(([id,label,Icon,total])=><button key={id} type="button" role="tab" aria-selected={tab===id} className={tab===id?'active':''} onClick={()=>chooseTab(id)}><Icon size={18}/><span>{label}</span><strong>{total}</strong></button>)}<button type="button" role="tab" aria-selected={tab==='customers'} className={tab==='customers'?'active':''} onClick={()=>chooseTab('customers')}><UsersRound size={18}/><span>Clientes</span></button></div>
   {status&&<output className="notice" aria-live="polite">{status}</output>}
   <div role="tabpanel" hidden={tab!=='supplies'} className="registry-tab-panel"><div className="section-title"><div><h3>Insumos</h3><p className="muted">Filamentos, argolas, colas, sacolas e outros materiais usados nos produtos.</p></div><button type="button" className="secondary" disabled={savingSupply} onClick={()=>{if(supplyOpen)cancelSupply();else{setSupplyErrors({});setSupplyDraft({form:emptySupply,editingId:null})}}}>{supplyOpen?<X size={17}/>:<PackagePlus size={17}/>} {supplyOpen?'Fechar':'Novo insumo'}</button></div>
    {supplyOpen&&<form className="supply-form registry-form" onSubmit={saveSupply} noValidate><label>Nome do insumo<input value={supplyForm.nome} disabled={savingSupply} onChange={event=>{setSupplyForm({...supplyForm,nome:event.target.value});setSupplyErrors(current=>({...current,nome:undefined}))}} maxLength={120} placeholder="Ex.: PLA dourado" aria-invalid={!!supplyErrors.nome}/>{supplyErrors.nome&&<span className="field-error">{supplyErrors.nome}</span>}</label><label>Categoria do insumo<select required value={supplyForm.categoria} disabled={savingSupply} onChange={event=>{setSupplyForm({...supplyForm,categoria:event.target.value as SupplyForm['categoria']});setSupplyErrors(current=>({...current,categoria:undefined}))}} aria-invalid={!!supplyErrors.categoria}><option value="">Selecione a categoria</option>{(Object.entries(supplyCategories) as [SupplyCategory,string][]).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>{supplyErrors.categoria&&<span className="field-error">{supplyErrors.categoria}</span>}</label><label>Valor pago (R$)<input type="text" inputMode="decimal" value={supplyForm.valor_compra} disabled={savingSupply} onChange={event=>{setSupplyForm({...supplyForm,valor_compra:event.target.value});setSupplyErrors(current=>({...current,valor_compra:undefined}))}} placeholder="0,00" aria-invalid={!!supplyErrors.valor_compra}/>{supplyErrors.valor_compra&&<span className="field-error">{supplyErrors.valor_compra}</span>}</label><label>Quantidade da embalagem<input type="text" inputMode="decimal" value={supplyForm.quantidade_compra} disabled={savingSupply} onChange={event=>{setSupplyForm({...supplyForm,quantidade_compra:event.target.value});setSupplyErrors(current=>({...current,quantidade_compra:undefined}))}} placeholder="Ex.: 1.000" aria-invalid={!!supplyErrors.quantidade_compra}/>{supplyErrors.quantidade_compra&&<span className="field-error">{supplyErrors.quantidade_compra}</span>}</label><label>Unidade de medida<select value={supplyForm.unidade_medida} disabled={savingSupply} onChange={event=>setSupplyForm({...supplyForm,unidade_medida:event.target.value as Unit})}>{units.map(([value,label])=><option value={value} key={value}>{label} ({value})</option>)}</select></label><label><input type="checkbox" checked={supplyForm.por_lote_orcamento} disabled={savingSupply} onChange={event=>setSupplyForm({...supplyForm,por_lote_orcamento:event.target.checked})}/> Insumo aplicado ao lote inteiro do orçamento</label><p className="field-hint supply-hint">{editingSupplyId?'Altere os dados e salve. Fichas anteriores mantêm o custo registrado.':'Para filamento, cadastre o rolo em gramas. Exemplo: R$ 120,00 por 1.000 g.'}</p><div className="registry-form-actions"><button type="submit" disabled={savingSupply}>{savingSupply?'Salvando…':editingSupplyId?'Salvar alterações':'Salvar insumo'}</button><button type="button" className="secondary" disabled={savingSupply} onClick={cancelSupply}>Cancelar</button></div></form>}
    <div className="supply-summary" aria-label="Insumos cadastrados">{supplies.length===0?<p className="muted">Nenhum insumo cadastrado.</p>:supplies.map(item=><article key={item.id} className={item.ativo?'':'registry-inactive'}><div className="registry-card-title"><strong>{item.nome}</strong><span className={`status-chip ${item.ativo?'active':'inactive'}`}>{item.ativo?'Ativo':'Inativo'}</span></div><span>{item.categoria?supplyCategories[item.categoria]:'Sem categoria'}</span><span>{money(Number(item.valor_compra))} por {Number(item.quantidade_compra).toLocaleString('pt-BR')} {item.unidade_medida}</span><small>{item.por_lote_orcamento?'Por orçamento (lote inteiro)':'Por lote de produção'}</small><small>{money(costPerUnit(item))} por {item.unidade_medida}</small><div className="registry-card-actions"><button type="button" className="secondary" disabled={savingSupply} onClick={()=>editSupply(item)}>Editar</button><button type="button" className="secondary" onClick={()=>void toggleSupply(item)}>{item.ativo?'Desativar':'Ativar'}</button></div></article>)}</div>
   </div>
   <div role="tabpanel" hidden={tab!=='printers'} className="registry-tab-panel"><div className="section-title"><div><h3>Equipamentos</h3><p className="muted">Cadastre impressoras 3D, impressoras gráficas e máquinas de recorte (ex.: Epson L1250 e Brother SDX85). Os custos serão aplicados automaticamente na calculadora.</p></div><button className="secondary" disabled={savingPrinter} onClick={()=>{if(printerOpen){if(window.confirm("Descartar o rascunho do equipamento?"))resetPrinter()}else changePrinterDraft({form:emptyPrinter,editingId:null})}}>{printerOpen?<X size={17}/>:<Printer size={17}/>} {printerOpen?'Fechar':'Novo equipamento'}</button></div>
    {printerOpen&&<form className="printer-form registry-form" onSubmit={savePrinter}><label>Nome do equipamento<input value={printerForm.nome} disabled={savingPrinter} onChange={event=>setPrinterForm({...printerForm,nome:event.target.value})} required maxLength={120} placeholder="Ex.: Bambu Lab A1, Viúva Negra ou Brother SDX85"/></label><label>Categoria do equipamento<select value={printerForm.categoria} disabled={savingPrinter} onChange={event=>setPrinterForm({...printerForm,categoria:event.target.value as PrinterForm['categoria']})} required><option value="">Selecione a categoria</option>{(Object.entries(equipmentCategories) as [EquipmentCategory,string][]).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><label>Potência média (W)<input type="number" inputMode="decimal" min="0" step="0.01" value={printerForm.potencia_watts} disabled={savingPrinter} onChange={event=>setPrinterForm({...printerForm,potencia_watts:event.target.value})} required/></label><label>Energia (R$/kWh)<input type="number" inputMode="decimal" min="0" step="0.0001" value={printerForm.tarifa_energia_kwh} disabled={savingPrinter} onChange={event=>setPrinterForm({...printerForm,tarifa_energia_kwh:event.target.value})} required/></label><label>Máquina sem energia (R$/hora)<input type="number" inputMode="decimal" min="0" step="0.01" value={printerForm.custo_maquina_hora} disabled={savingPrinter} onChange={event=>setPrinterForm({...printerForm,custo_maquina_hora:event.target.value})} required/></label><div className="registry-form-actions"><button disabled={savingPrinter}>{savingPrinter?'Salvando…':editingPrinterId?'Salvar alterações':'Salvar equipamento'}</button><button type="button" className="secondary" disabled={savingPrinter} onClick={()=>{if(window.confirm('Descartar o rascunho do equipamento?'))resetPrinter()}}>Cancelar</button></div></form>}
    <div className="printer-summary" aria-label="Equipamentos cadastrados">{printers.length===0?<p className="muted">Nenhum equipamento cadastrado.</p>:printers.map(item=><article key={item.id} className={item.ativo?'':'registry-inactive'}><div className="registry-card-title"><strong>{item.nome}</strong><span className={`status-chip ${item.ativo?'active':'inactive'}`}>{item.ativo?'Ativo':'Inativo'}</span></div><span>{item.categoria?equipmentCategories[item.categoria]:'Sem categoria'}</span><span>{Number(item.potencia_watts).toLocaleString('pt-BR')} W · {money(Number(item.tarifa_energia_kwh))}/kWh</span><small>{money(Number(item.custo_maquina_hora))} por hora de máquina</small><div className="registry-card-actions"><button className="secondary" disabled={savingPrinter} onClick={()=>{if(!printerOpen||window.confirm('Descartar o rascunho atual e editar este equipamento?'))editPrinter(item)}}>Editar</button><button className="secondary" onClick={()=>void togglePrinter(item)}>{item.ativo?'Desativar':'Ativar'}</button></div></article>)}</div>
   </div>
   <div role="tabpanel" hidden={tab!=='sellers'} className="registry-tab-panel"><SellerRegistry accountId={userId} sellers={sellers} users={users} onChanged={load}/></div>
   {tab==='customers'&&<div role="tabpanel" className="registry-tab-panel"><CustomerRegistry userId={userId} environment={environment} version={customerVersion} onChanged={onCustomerChanged}/></div>}
  </section>
 </section>;
}
