'use client';
import {useRef,useState} from 'react';
import {FileUp} from 'lucide-react';
import {money} from '@/lib/demo';
import {formatDurationMinutes,type SupplyUse} from '@/lib/pricing';
import {isSupplyCompatible,type SupplyCategory} from '@/lib/supply-category';
import {importedSupply,materialType,parseSlicerFile,summarizePlates,type SlicerImport} from '@/lib/slicer-import';

type Supply={id:string;nome:string;categoria:SupplyCategory|null;valor_compra:number;quantidade_compra:number;unidade_medida:string;por_lote_orcamento:boolean;ativo:boolean};
export function SlicerImportPanel({catalog,disabled,onApply}:{catalog:Supply[];disabled:boolean;onApply:(minutes:number,materials:SupplyUse[])=>boolean}){
 const [file,setFile]=useState('');
 const [data,setData]=useState<SlicerImport|null>(null);
 const [plate,setPlate]=useState('all');
 const [mapping,setMapping]=useState<Record<string,string>>({});
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const [applied,setApplied]=useState(false);
 const generation=useRef(0);
 const input=useRef<HTMLInputElement>(null);
 const summary=summarizePlates(data?.plates.filter(p=>plate==='all'||p.id===plate)??[]);
 const candidates=(type:string)=>catalog.filter(s=>s.ativo&&isSupplyCompatible(s.categoria,false)&&!s.por_lote_orcamento&&['g','kg'].includes(s.unidade_medida)&&Number(s.quantidade_compra)>0&&Number.isFinite(Number(s.valor_compra))&&Number(s.valor_compra)>=0&&materialType(s.nome)===type);
 const selected=(type:string)=>{const choices=candidates(type);return choices.find(s=>s.id===mapping[type])??(choices.length===1?choices[0]:undefined)};
 const minutes=Math.max(1,Math.ceil(summary.seconds/60));
 const ready=summary.materials.length>0&&summary.materials.every(m=>selected(m.type));
 function reset(){generation.current++;setData(null);setFile('');setError('');setApplied(false);setLoading(false);setPlate('all');setMapping({});if(input.current)input.current.value=''}
 async function read(upload:File){
  const id=++generation.current;setLoading(true);setError('');setData(null);setFile(upload.name);setPlate('all');setMapping({});setApplied(false);
  try{
   if(upload.size>256*1024*1024)throw new Error('Arquivo acima de 256 MB. Exporte uma mesa por vez.');
   const result=parseSlicerFile(upload.name,new Uint8Array(await upload.arrayBuffer()));
   if(id===generation.current)setData(result);
  }catch(e){if(id===generation.current)setError(e instanceof Error?e.message:'Não foi possível ler o arquivo. Verifique se ele está fatiado.')}
  finally{if(id===generation.current)setLoading(false)}
 }
 function apply(){
  if(!ready||disabled||loading)return;
  const materials=summary.materials.map(m=>importedSupply(m,selected(m.type)!));
  if(onApply(minutes,materials)){reset();setApplied(true)}
 }
 return <section className="panel slicer-import"><h2><FileUp size={20}/> Importar projeto 3D</h2><p className="muted">Importe um arquivo fatiado do Bambu Studio ou Snapmaker Orca. O consumo é agrupado por tipo de filamento, sem separar cores.</p>
  <div className="slicer-upload"><label htmlFor="slicer-file">Arquivo fatiado (.3mf ou .gcode)<input id="slicer-file" ref={input} type="file" accept=".3mf,.gcode" disabled={disabled||loading} onChange={e=>{const f=e.target.files?.[0];if(f)void read(f)}}/></label><small>Até 256 MB. A leitura é feita neste navegador.</small></div>
  {loading&&<p role="status">Lendo dados do fatiamento…</p>}{error&&<p role="alert" className="field-error">{error}</p>}{applied&&<p role="status" className="callout">Tempo e insumos aplicados à ficha. Confira a impressora e a quantidade de peças do lote.</p>}
  {data&&<div className="slicer-preview"><strong className="slicer-filename">{file}</strong>{data.printer&&<p className="muted">Modelo do arquivo: {data.printer}. Selecione a máquina utilizada na ficha.</p>}
   {data.warnings.length>0&&<div role="alert" className="callout"><strong>Importação parcial</strong>{data.warnings.map(w=><p key={w}>{w}</p>)}<p>Os totais abaixo incluem somente as mesas reconhecidas.</p></div>}
   {data.plates.length>1&&<label>Mesa(s) a importar<select value={plate} onChange={e=>setPlate(e.target.value)}><option value="all">Todas as {data.plates.length} mesas reconhecidas</option>{data.plates.map(p=><option key={p.id} value={p.id}>Mesa {p.id}</option>)}</select></label>}
   <div className="slicer-totals"><div><small>Tempo de impressão</small><strong>{formatDurationMinutes(minutes)}</strong></div><div><small>Consumo total</small><strong>{summary.materials.reduce((s,m)=>s+m.grams,0).toLocaleString('pt-BR',{maximumFractionDigits:3})} g</strong></div></div>
   <p className="muted">Tempo arredondado para cima ao minuto. Confirme os totais com o fatiador.</p>
   {summary.materials.map(m=>{const choices=candidates(m.type),s=selected(m.type);return <div className="slicer-material" key={m.type}><strong>{m.type} — {m.grams.toLocaleString('pt-BR',{maximumFractionDigits:3})} g</strong><label>Insumo cadastrado<select value={s?.id??''} onChange={e=>setMapping(old=>({...old,[m.type]:e.target.value}))}><option value="">{choices.length?'Selecione o insumo':'Nenhum insumo compatível'}</option>{choices.map(c=><option key={c.id} value={c.id}>{c.nome} — {money(Number(c.valor_compra)/Number(c.quantidade_compra))}/{c.unidade_medida}</option>)}</select></label>{!choices.length&&<p className="field-error">Cadastre um insumo {m.type} em g ou kg, sem a opção de cobrança por orçamento inteiro.</p>}</div>})}
   <p className="muted">A importação atualiza o tempo e os filamentos importados. Outros insumos, preço, perdas e quantidade de peças permanecem na ficha.</p>
   <div className="actions"><button type="button" disabled={!ready||disabled} onClick={apply}>Aplicar dados à precificação</button><button type="button" className="secondary" onClick={reset}>Cancelar importação</button></div>
  </div>}
 </section>;
}
