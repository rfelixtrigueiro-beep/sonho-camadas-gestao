'use client';
import {useState} from 'react';
import {Pencil,Power,X} from 'lucide-react';
import {supabase} from '@/lib/supabase';
import {useSessionDraft} from '@/lib/session-draft';

export type Seller={id:string;nome:string;telefone:string|null;email:string|null;usuario_id:string|null;ativo:boolean;modelo_comissao:'fixa';percentual_comissao:number;forma_pagamento_comissao:string|null;observacoes_acordo:string|null};
export type SellerUser={id:string;name:string;email:string};

type SellerDraft={editingId:string|null;name:string;phone:string;email:string;linkUser:boolean;userId:string;commission:string;paymentMethod:string;agreementNotes:string};
const emptySeller:SellerDraft={editingId:null,name:'',phone:'',email:'',linkUser:false,userId:'',commission:'0',paymentMethod:'',agreementNotes:''};
const sellerEnvironment=import.meta.env.BASE_URL.includes('/desenvolvimento/')?'desenvolvimento':'producao';

export default function SellerRegistry({accountId,sellers,users,onChanged,onClose}:{accountId?:string;sellers:Seller[];users:SellerUser[];onChanged:()=>Promise<void>;onClose?:()=>void}){
 const [draft,setDraft]=useSessionDraft<SellerDraft|null>(accountId?`farm.sellerDraft.v1.${sellerEnvironment}.${accountId}`:'',null,value=>{
  const item=value as SellerDraft|null;
  return item&&Object.keys(emptySeller).filter(key=>key!=='editingId').every(key=>typeof item[key as keyof SellerDraft]===typeof emptySeller[key as keyof SellerDraft])&&(item.editingId===null||typeof item.editingId==='string')?item:null;
 });
 const {editingId,name,phone,email,linkUser,userId,commission,paymentMethod,agreementNotes}=draft??emptySeller;
 const [saving,setSaving]=useState(false),[message,setMessage]=useState('');
 const update=(values:Partial<SellerDraft>)=>setDraft(current=>({...(current??emptySeller),...values}));
 const usedUsers=new Set(sellers.filter(seller=>seller.usuario_id&&seller.id!==editingId).map(seller=>seller.usuario_id));

 function reset(){setDraft(null);setMessage('')}
 function cancel(){if(window.confirm('Descartar o rascunho do vendedor?'))reset()}
 function startEdit(seller:Seller){if(draft&&!window.confirm('Descartar o rascunho atual e editar este vendedor?'))return;setDraft({editingId:seller.id,name:seller.nome,phone:seller.telefone||'',email:seller.email||'',linkUser:Boolean(seller.usuario_id),userId:seller.usuario_id||'',commission:String(seller.percentual_comissao||0),paymentMethod:seller.forma_pagamento_comissao||'',agreementNotes:seller.observacoes_acordo||''});setMessage('')}
 async function save(event:{preventDefault():void}){
  event.preventDefault();setMessage('');
  if(linkUser&&!userId){setMessage('Selecione o usuário que será vinculado ao vendedor.');return}
  setSaving(true);
  const values={nome:name.trim(),telefone:phone.trim()||null,email:email.trim()||null,usuario_id:linkUser?userId:null,modelo_comissao:'fixa' as const,percentual_comissao:Number(commission||0),forma_pagamento_comissao:paymentMethod.trim()||null,observacoes_acordo:agreementNotes.trim()||null,atualizado_em:new Date().toISOString()};
  try{
   const result=editingId?await supabase.from('farm_sellers').update(values).eq('id',editingId):await supabase.from('farm_sellers').insert({...values,ativo:true,ambiente:sellerEnvironment});
   if(result.error)setMessage(result.error.code==='23505'?'Este usuário já está vinculado a outro vendedor.':'Não foi possível salvar o vendedor. Confira os dados.');else{reset();setMessage(editingId?'Vendedor atualizado.':'Vendedor cadastrado.');await onChanged()}
  }catch{setMessage('Não foi possível salvar o vendedor. Tente novamente.')}
  finally{setSaving(false)}
 }

 async function toggle(seller:Seller){
  const {error}=await supabase.from('farm_sellers').update({ativo:!seller.ativo,atualizado_em:new Date().toISOString()}).eq('id',seller.id);
  if(error)setMessage('Não foi possível alterar o vendedor.');else{setMessage(seller.ativo?'Vendedor desativado.':'Vendedor reativado.');await onChanged()}
 }

 return <section className={onClose?'panel seller-registry':'seller-registry'}>
  <div className="orders-title"><div><h3>Vendedores</h3><p className="muted">Defina aqui o percentual de comissão de cada vendedor. O vínculo com um usuário permite que ele acesse os próprios pedidos.</p></div>{onClose&&<button className="secondary" onClick={onClose}><X size={16}/> Fechar</button>}</div>
  <form className="seller-form" onSubmit={save}>
   <label>Nome do vendedor<input value={name} disabled={saving} onChange={event=>update({name:event.target.value})} required maxLength={120}/></label>
   <label>Telefone ou WhatsApp<input value={phone} disabled={saving} onChange={event=>update({phone:event.target.value})} inputMode="tel" maxLength={30}/></label>
   <label>E-mail<input value={email} disabled={saving} onChange={event=>update({email:event.target.value})} type="email" maxLength={180}/></label>
   <fieldset className="seller-link-choice"><legend>Vincular a um usuário?</legend><label><input type="radio" name="link-user" checked={linkUser} disabled={saving} onChange={()=>update({linkUser:true})}/> Sim</label><label><input type="radio" name="link-user" checked={!linkUser} disabled={saving} onChange={()=>update({linkUser:false,userId:''})}/> Não</label></fieldset>
   {linkUser&&<label className="seller-user-field">Usuário<select value={userId} disabled={saving} onChange={event=>update({userId:event.target.value})} required><option value="">Selecione um usuário vendedor</option>{users.map(user=><option key={user.id} value={user.id} disabled={usedUsers.has(user.id)}>{user.name||user.email}{usedUsers.has(user.id)?' — já vinculado':''}</option>)}</select></label>}
   <label>Comissão sobre o valor vendido (%)<input type="number" min="0" max="100" step="0.01" value={commission} disabled={saving} onChange={event=>update({commission:event.target.value})} required/></label>
   <label>Forma de pagamento do repasse<input value={paymentMethod} disabled={saving} onChange={event=>update({paymentMethod:event.target.value})} maxLength={120} placeholder="Ex.: Pix no 5º dia útil"/></label>
   <label className="seller-user-field">Observações do acordo<textarea rows={2} value={agreementNotes} disabled={saving} onChange={event=>update({agreementNotes:event.target.value})} maxLength={500}/></label>
   <div className="seller-form-actions"><button disabled={saving}>{saving?'Salvando…':editingId?'Salvar alterações':'Cadastrar vendedor'}</button>{draft&&<button type="button" className="secondary" disabled={saving} onClick={cancel}>Cancelar</button>}</div>
  </form>
  {message&&<output className="notice">{message}</output>}
  <div className="seller-list">{sellers.length===0?<p className="muted">Nenhum vendedor cadastrado neste ambiente.</p>:sellers.map(seller=><article className={seller.ativo?'seller-card':'seller-card seller-disabled'} key={seller.id}><div><strong>{seller.nome}</strong><span>{seller.telefone||seller.email||'Sem contato informado'}</span><small>{seller.usuario_id?'Vinculado a um usuário':'Sem usuário vinculado'} · {Number(seller.percentual_comissao).toLocaleString('pt-BR')}% sobre o valor vendido</small></div><span className={seller.ativo?'status-chip-active':'status-chip-disabled'}>{seller.ativo?'Ativo':'Desativado'}</span><div className="seller-card-actions"><button className="secondary" disabled={saving} onClick={()=>startEdit(seller)}><Pencil size={15}/> Editar</button><button className="secondary" onClick={()=>void toggle(seller)}><Power size={15}/> {seller.ativo?'Desativar':'Reativar'}</button></div></article>)}</div>
 </section>
}
