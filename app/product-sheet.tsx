'use client';
import {useEffect,useRef,useState} from 'react';
import {Archive,Box,Calculator,Clock3,Eraser,FileText,FolderOpen,Layers,Printer,Save,Search,Trash2} from 'lucide-react';
import {blank,example,calculate,calculateGraphicQuote,quoteItemCents,normalizeSheet,number,printMinutes,formatPrintDuration,formatDurationMinutes,estimateQuoteProduction,estimateGraphicTimes,formatGraphicMinutes,graphicPrintMinutesValue,graphicPrintProfiles,graphicCutProfiles,defaultQuoteHoursPerWorkday,validQuoteHoursPerWorkday,type Sheet,type SupplyUse} from '@/lib/pricing';
import {money} from '@/lib/demo';
import {supabase} from '@/lib/supabase';
import {jsPDF} from 'jspdf';
import {isSupplyCompatible,type SupplyCategory} from '@/lib/supply-category';
import {SlicerImportPanel} from './slicer-import';
import {mergeImportedSupplies} from '@/lib/slicer-import';
import './pricing-workspace.css';

type Unit='un'|'g'|'kg'|'ml'|'l'|'cm'|'m';
type CatalogSupply={id:string;nome:string;categoria:SupplyCategory|null;valor_compra:number;quantidade_compra:number;unidade_medida:Unit;por_lote_orcamento:boolean;ativo:boolean};
type CatalogPrinter={id:string;nome:string;categoria:'impressao_3d'|'grafica_rapida'|'outros'|null;potencia_watts:number;tarifa_energia_kwh:number;custo_maquina_hora:number;ativo:boolean};
type CalculationResult=NonNullable<ReturnType<typeof calculate>['result']>;
type CalculationSimulation={id:string;nome:string;sheet:Sheet;result:CalculationResult;created_at:string;updated_at:string};
type PdfImage={data:string;width:number;height:number};
const key='sonho-product-sheet-v1';
const environment=import.meta.env.BASE_URL.includes('/desenvolvimento/')?'desenvolvimento':'producao';
const sortByStatusAndName=<T extends {ativo:boolean;nome:string}>(items:T[])=>items.sort((a,b)=>Number(b.ativo)-Number(a.ativo)||a.nome.localeCompare(b.nome,'pt-BR'));
const groups=[
 {title:'Trabalho',hint:'Informe apenas o tempo de trabalho manual. Os materiais de acabamento e embalagem devem ser adicionados como insumos.',fields:[['minutes','Trabalho manual do lote (minutos)'],['labor','Mão de obra (R$/hora)'],['loss','Reserva de perdas dos insumos (%)']]},
 {title:'Canal de venda',hint:'Taxas percentuais incidem sobre o preço final efetivamente cobrado. Valores fixos e frete são por unidade vendida. Use 0 onde não se aplica.',fields:[['commission','Comissão (%)'],['payment','Taxa de pagamento (%)'],['tax','Impostos (%)'],['fixed','Tarifa fixa por unidade (R$)'],['shipping','Frete pago por você por unidade (R$)'],['margin','Margem desejada sobre a venda (%)'],['price','Preço final que pretende cobrar (R$) — opcional']]},
];

async function loadPdfImage(url:string):Promise<PdfImage|null>{
 try{const image=new Image();image.src=url;await image.decode();const maxSize=900,scale=Math.min(1,maxSize/Math.max(image.naturalWidth,image.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));const context=canvas.getContext('2d');if(!context)return null;context.fillStyle='#ffffff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);return{data:canvas.toDataURL('image/jpeg',.88),width:canvas.width,height:canvas.height}}catch{return null}
}

export default function ProductSheet({userId,catalogVersion=0}:{userId:string;catalogVersion?:number}){
 const draftKey=environment==='desenvolvimento'?`farm.productSheetDraft.${userId}.desenvolvimento`:`farm.productSheetDraft.${userId}`;
 const editingKey=`farm.productSheetEditingSimulation.${userId}.${environment}`;
 const [sheet,setSheet]=useState<Sheet>(blank);
 const [activeTab,setActiveTab]=useState<'calculator'|'simulations'|'hybrid'>('calculator');
 const [reviewAttempted,setReviewAttempted]=useState(false);
 const [touched,setTouched]=useState<Record<string,boolean>>({});
 const modeDraftKey=(mode:string)=>`${draftKey}.mode.${mode}`;
 const modePhotos=useRef<Partial<Record<'3d'|'graphic',PdfImage|null>>>({});
 const [catalog,setCatalog]=useState<CatalogSupply[]>([]);
 const [printers,setPrinters]=useState<CatalogPrinter[]>([]);
 const [loaded,setLoaded]=useState(false);
 const [status,setStatus]=useState('');
 const [saved,setSaved]=useState(false);
 const [saving,setSaving]=useState(false);
 const [simulations,setSimulations]=useState<CalculationSimulation[]>([]);
 const [simulationSearch,setSimulationSearch]=useState('');
 const [simulationsLoading,setSimulationsLoading]=useState(true);
 const [simulationSaving,setSimulationSaving]=useState(false);
 const [quoteGenerating,setQuoteGenerating]=useState(false);
 const [quotePhoto,setQuotePhoto]=useState<PdfImage|null>(null);
 const [quotePhotoState,setQuotePhotoState]=useState({loading:false,error:''});
 const quotePhotoRequest=useRef(0);
 const [editingSimulationId,setEditingSimulationId]=useState('');
 const [deletingSimulationId,setDeletingSimulationId]=useState('');
 const graphic=sheet.mode==='graphic';
 const {errors,result}=calculate(sheet);
 const showError=(field:string)=>Boolean(errors[field]&&(reviewAttempted||touched[field]));
 const touch=(field:string)=>setTouched(current=>({...current,[field]:true}));
 const busy=saving||simulationSaving||quoteGenerating;
 const rankedPrinters=[...printers].sort((a,b)=>Number(b.categoria===(graphic?'grafica_rapida':'impressao_3d'))-Number(a.categoria===(graphic?'grafica_rapida':'impressao_3d')));
 const [quoteAttempted,setQuoteAttempted]=useState(false);
 const quoteQuantityInput=sheet.quoteQuantity??'';
 const quoteQuantity=/^\d+$/.test(quoteQuantityInput.trim())?Number(quoteQuantityInput):NaN;
 const validQuoteQuantity=Number.isSafeInteger(quoteQuantity)&&quoteQuantity>0;
 const printDuration=sheet.printDuration??formatPrintDuration(sheet.hours);
 const batchQuantity=number(sheet.batch);
 const printTimeMinutes=printMinutes(printDuration);
 const hoursPerWorkdayInput=sheet.quoteHoursPerWorkday??String(defaultQuoteHoursPerWorkday);
 const hoursPerWorkday=number(hoursPerWorkdayInput);
 const hasValidWorkday=validQuoteHoursPerWorkday(hoursPerWorkday);
 const graphicTimes=graphic?estimateGraphicTimes(sheet,quoteQuantity,hoursPerWorkday):null;
 const estimate=graphic?(graphicTimes&&graphicTimes.sheets!==null&&graphicTimes.totalMinutes!==null&&graphicTimes.days!==null?{batches:graphicTimes.sheets,totalMinutes:graphicTimes.totalMinutes,days:graphicTimes.days}:null):estimateQuoteProduction(quoteQuantity,batchQuantity,printTimeMinutes,hoursPerWorkday);
 const deadlineInputs=[
  !validQuoteQuantity?'Quantidade de peças no orçamento':null,
  !Number.isSafeInteger(batchQuantity)||batchQuantity<1?'Peças produzidas no lote':null,
  graphic?(!graphicTimes||!Number.isFinite(graphicTimes.printing)||graphicTimes.printing<=0?'Tempo de impressão por folha':null):(!Number.isSafeInteger(printTimeMinutes)||printTimeMinutes<1?'Impressão do lote (HH:MM, maior que 00:00)':null),
  graphic&&(!graphicTimes||!Number.isFinite(graphicTimes.cutting)||graphicTimes.cutting<=0)?'Tempo de recorte por folha':null,
  !hasValidWorkday?'Horas de impressão por dia útil':null,
 ].filter(Boolean);
 const manualDeadline=sheet.quoteDeadlineManual??number(sheet.productionDays)>0;
 const quoteDeadline=manualDeadline?sheet.productionDays:String(estimate?.days??'');
 const quoteUnitCents=result?Math.round((result.price??result.suggested)*100):null;
 const quoteLotCents=result?Math.round(result.quoteLotCost*100):0;
 const graphicQuote=graphic&&validQuoteQuantity?calculateGraphicQuote(sheet,quoteQuantity):null;
 const quoteSubtotalCents=graphic?(graphicQuote?.totalCents??null):validQuoteQuantity&&quoteUnitCents!==null?quoteQuantity*quoteUnitCents+quoteLotCents:null;
 const discountType=sheet.quoteDiscountType==='percent'?'percent':'value';
 const discountInput=sheet.quoteDiscountValue??'';
 const discountValue=discountInput.trim()?number(discountInput):0;
 const discountError=!Number.isFinite(discountValue)||discountValue<0?'Informe um desconto válido.':discountType==='percent'&&discountValue>100?'O desconto não pode superar 100%.':discountType==='value'&&quoteSubtotalCents!==null&&Math.round(discountValue*100)>quoteSubtotalCents?'O desconto não pode superar o subtotal.':'';
 const discountCents=discountError||quoteSubtotalCents===null?0:Math.round(discountType==='percent'?quoteSubtotalCents*discountValue/100:discountValue*100);
 const quoteTotalCents=quoteSubtotalCents===null?null:quoteSubtotalCents-discountCents;
 const quoteQuantityError=!validQuoteQuantity?'Informe uma quantidade inteira maior que zero.':
  graphic&&result&&!graphicQuote?'Revise os dados e a capacidade das folhas.':quoteSubtotalCents!==null&&!Number.isSafeInteger(quoteSubtotalCents)?'O valor do orçamento é muito alto. Revise a quantidade ou o preço.':'';

 useEffect(()=>{let live=true;void (async()=>{
  setStatus('Carregando ficha, insumos e impressoras…');
  try{
   const [sheetResult,suppliesResult,printersResult]=await Promise.all([
    supabase.from('farm_product_sheets').select('sheet').eq('id',userId).maybeSingle(),
    supabase.from('farm_supplies').select('id,nome,categoria,valor_compra,quantidade_compra,unidade_medida,por_lote_orcamento,ativo').order('nome'),
    supabase.from('farm_printers').select('id,nome,categoria,potencia_watts,tarifa_energia_kwh,custo_maquina_hora,ativo').order('nome'),
   ]);
   if(sheetResult.error)throw sheetResult.error;
   if(live){
    setCatalog(suppliesResult.error?[]:sortByStatusAndName([...(suppliesResult.data||[])] as CatalogSupply[]));
    setPrinters(printersResult.error?[]:sortByStatusAndName([...(printersResult.data||[])] as CatalogPrinter[]));
   }
   const storedDraft=sessionStorage.getItem(draftKey);const draft=storedDraft?normalizeSheet(JSON.parse(storedDraft)):null;
   const storedEditingSimulation=sessionStorage.getItem(editingKey)||'';if(live)setEditingSimulationId(storedEditingSimulation);
   const restored=draft||normalizeSheet(sheetResult.data?.sheet);
   if(restored){if(live){setSheet(restored);setSaved(false);setStatus(draft?'Rascunho recuperado nesta janela.':suppliesResult.error||printersResult.error?'Ficha recuperada, mas algum cadastro não pôde ser carregado.':'Ficha, insumos e impressoras carregados.')}localStorage.removeItem(key)}
   else{const legacy=localStorage.getItem(key);const parsed=legacy?normalizeSheet(JSON.parse(legacy)):null;if(parsed&&live){setSheet(parsed);setStatus('Encontramos sua ficha anterior. Revise os dados antes de salvar.')}else if(live)setStatus('Preencha uma nova ficha.')}
  }catch{if(live)setStatus('Não foi possível carregar a ficha. Tente novamente.')}
  finally{if(live)setLoaded(true)}
 })();return()=>{live=false}},[userId,draftKey,editingKey,catalogVersion]);

 useEffect(()=>{if(loaded&&!saved)sessionStorage.setItem(draftKey,JSON.stringify(sheet))},[draftKey,loaded,saved,sheet]);
 useEffect(()=>{if(!loaded)return;if(editingSimulationId)sessionStorage.setItem(editingKey,editingSimulationId);else sessionStorage.removeItem(editingKey)},[editingKey,editingSimulationId,loaded]);

 useEffect(()=>{let live=true;void (async()=>{setSimulationsLoading(true);const {data,error}=await supabase.from('farm_calculation_simulations').select('id,nome,sheet,result,created_at,updated_at').eq('user_id',userId).eq('ambiente',environment).order('updated_at',{ascending:false});if(live){setSimulations(error?[]:(data||[]) as CalculationSimulation[]);setSimulationsLoading(false);if(error)setStatus('A calculadora foi carregada, mas não foi possível buscar as simulações salvas.')}})();return()=>{live=false}},[userId]);

 const change=(k:keyof Sheet,v:string)=>{setSheet(current=>({...current,[k]:v}));setSaved(false);setStatus('Alterações ainda não salvas.')};
 const changeSupplies=(supplies:SupplyUse[])=>{setSheet(current=>({...current,supplies}));setSaved(false);setStatus('Alterações ainda não salvas.')};
 const costPerUnit=(supply:CatalogSupply)=>Number(supply.valor_compra)/Number(supply.quantidade_compra);

 function applySlicerImport(minutes:number,materials:SupplyUse[]){
  if(graphic||!loaded||busy)return false;
  const {replaced,supplies}=mergeImportedSupplies(sheet.supplies,materials);
  if((replaced.length||sheet.hours.trim())&&!window.confirm(`Atualizar o tempo de impressão${replaced.length?' e substituir os seguintes insumos: '+replaced.map(s=>s.name).join(', '):''}? Os demais dados serão mantidos.`))return false;
  setSheet(current=>({...current,hours:String(minutes/60),printDuration:formatDurationMinutes(minutes),supplies}));
  setSaved(false);setTouched({});setStatus('Dados do fatiamento aplicados. Confira a quantidade de peças e a impressora utilizada.');
  return true;
 }

 function addSupply(supplyId:string){
  const supply=catalog.find(item=>item.id===supplyId&&item.ativo&&isSupplyCompatible(item.categoria,graphic));
  if(!supply||sheet.supplies.some(item=>item.supplyId===supply.id))return;
  changeSupplies([...sheet.supplies,{supplyId:supply.id,name:supply.nome,quantity:'',unit:supply.unidade_medida,costPerUnit:costPerUnit(supply).toString(),quoteLot:supply.por_lote_orcamento===true}]);
 }

 function selectMode(mode:'3d'|'graphic'){
  const currentMode=graphic?'graphic':'3d';
  if(mode===currentMode)return;
  try{
   if(saved)sessionStorage.removeItem(modeDraftKey(currentMode));
   else sessionStorage.setItem(modeDraftKey(currentMode),JSON.stringify({sheet,editingSimulationId}));
   modePhotos.current[currentMode]=quotePhoto;
   const raw=sessionStorage.getItem(modeDraftKey(mode));
   const stored=raw?JSON.parse(raw):null;
   const restored=normalizeSheet(stored?.sheet);
   const next:Sheet=restored&&((restored.mode==='graphic'?'graphic':'3d')===mode)?restored:mode==='graphic'?{...structuredClone(blank),mode,batch:'',quoteQuantity:'',cutMinutes:'',designCost:'0',cutterId:'',cutterName:'',cutterWatts:'',cutterKwh:'',cutterHourly:'',commission:'10'}:{...structuredClone(blank),mode};
   const nextEditing=typeof stored?.editingSimulationId==='string'&&restored?stored.editingSimulationId:'';
   clearQuotePhoto();setQuotePhoto(modePhotos.current[mode]??null);
   setEditingSimulationId(nextEditing);setSaved(false);setQuoteAttempted(false);setReviewAttempted(false);setTouched({});
   setSheet(next);sessionStorage.setItem(draftKey,JSON.stringify(next));if(nextEditing)sessionStorage.setItem(editingKey,nextEditing);else sessionStorage.removeItem(editingKey);
   sessionStorage.removeItem(modeDraftKey(mode));
   setStatus(restored?'Rascunho da modalidade recuperado.':'Nova ficha. O rascunho da modalidade anterior foi preservado.');
  }catch{setStatus('Não foi possível trocar a modalidade sem preservar a ficha. Tente novamente.')}
 }
 function updateGraphicPrint(value:string,profile='manual'){
  const minutes=number(value);
  setSheet(current=>({...current,graphicPrintProfile:profile,graphicPrintMinutes:value,printDuration:undefined,hours:Number.isFinite(minutes)?String(minutes/60):''}));
  setSaved(false);setStatus('Tempo de impressão por folha atualizado.');
 }
 function updateGraphicCut(value:string,profile='manual'){
  setSheet(current=>({...current,graphicCutProfile:profile,cutMinutes:value}));setSaved(false);setStatus('Tempo de recorte por folha atualizado.');
 }
 function selectGraphicPrintProfile(id:string){
  const profile=graphicPrintProfiles.find(item=>item.id===id);
  if(profile)updateGraphicPrint(String(profile.minutes),profile.id);
  else updateGraphicPrint(graphicPrintMinutesValue(sheet),'manual');
 }
 function selectGraphicCutProfile(id:string){
  const profile=graphicCutProfiles.find(item=>item.id===id);
  if(profile)updateGraphicCut(String(profile.minutes),profile.id);
  else updateGraphicCut(sheet.cutMinutes??'','manual');
 }
 function selectCutter(id:string){
  const cutter=printers.find(item=>item.id===id&&item.ativo);
  setSheet(current=>({...current,cutterId:cutter?.id??'',cutterName:cutter?.nome??'',cutterWatts:cutter?String(cutter.potencia_watts):'',cutterKwh:cutter?String(cutter.tarifa_energia_kwh):'',cutterHourly:cutter?String(cutter.custo_maquina_hora):''}));
  setSaved(false);setStatus('Equipamento de recorte atualizado.');
 }
 function selectPrinter(printerId:string){
  const printer=printers.find(item=>item.id===printerId&&item.ativo);
  setSheet(current=>printer?{...current,printerId:printer.id,printerName:printer.nome,printerWatts:String(printer.potencia_watts),printerKwh:String(printer.tarifa_energia_kwh),printerHourly:String(printer.custo_maquina_hora)}:{...current,printerId:'',printerName:'',printerWatts:'',printerKwh:'',printerHourly:''});
  setSaved(false);setStatus(printer?'Impressora selecionada. Potência e custos foram aplicados.':'Selecione a impressora utilizada.');
 }

 function clearQuotePhoto(){
  quotePhotoRequest.current++;
  setQuotePhoto(null);
  setQuotePhotoState({loading:false,error:''});
 }

 async function selectQuotePhoto(file:File){
  const request=++quotePhotoRequest.current;
  if((file.type&&!['image/jpeg','image/png','image/webp'].includes(file.type))||file.size>10*1024*1024){
   setQuotePhotoState({loading:false,error:'Selecione uma imagem JPG, PNG ou WebP de até 10 MB.'});
   return;
  }
  setQuotePhotoState({loading:true,error:''});
  const url=URL.createObjectURL(file);
  try{
   const photo=await loadPdfImage(url);
   if(request!==quotePhotoRequest.current)return;
   if(photo){
    setQuotePhoto(photo);
    setQuotePhotoState({loading:false,error:''});
   }else{
    setQuotePhotoState({loading:false,error:'Não foi possível abrir a foto. Escolha outra imagem.'});
   }
  }finally{URL.revokeObjectURL(url)}
 }

 function loadExample(){
  if(!window.confirm('Substituir a ficha atual pelos dados de exemplo?'))return;
  setReviewAttempted(false);setTouched({});setQuoteAttempted(false);
  clearQuotePhoto();
  const sample:Sheet=graphic?{...structuredClone(blank),mode:'graphic',name:'Etiquetas adesivas (exemplo)',batch:'36',quoteQuantity:'150',hours:'0.05',graphicPrintProfile:'high',graphicPrintMinutes:'3',graphicCutProfile:'medium',cutMinutes:'5',designCost:'0',minutes:'5',labor:'30',loss:'10',commission:'10',margin:'40'}:structuredClone(example);
  const printer=graphic?printers.find(p=>p.ativo&&/vi[uú]va|l1250/i.test(p.nome)):printers[0];
  const cutter=graphic?printers.find(p=>p.ativo&&/brother|sdx85|scan.?n.?cut/i.test(p.nome)):undefined;
  if(cutter)Object.assign(sample,{cutterId:cutter.id,cutterName:cutter.nome,cutterWatts:String(cutter.potencia_watts),cutterKwh:String(cutter.tarifa_energia_kwh),cutterHourly:String(cutter.custo_maquina_hora)});
  if(printer)Object.assign(sample,{printerId:printer.id,printerName:printer.nome,printerWatts:String(printer.potencia_watts),printerKwh:String(printer.tarifa_energia_kwh),printerHourly:String(printer.custo_maquina_hora)});
  setSheet(sample);setSaved(false);setEditingSimulationId('');sessionStorage.removeItem(editingKey);setStatus('Exemplo carregado. Adicione os insumos usados no lote.');
 }

 async function archiveSimulation(mode:'manual'|'product'){
  if(!result)return null;
  const {data,error}=await supabase.from('farm_calculation_simulations').insert({user_id:userId,ambiente:environment,nome:sheet.name.trim(),sheet,result,updated_at:new Date().toISOString()}).select('id,nome,sheet,result,created_at,updated_at').single();
  if(error||!data)return null;
  setSimulations(current=>[data as CalculationSimulation,...current]);
  if(mode==='manual')setStatus('Simulação salva. Nenhum produto foi criado no Portfólio ou no Estoque.');
  return data as CalculationSimulation;
 }

 async function saveSimulation(){
  if(!result||saving||simulationSaving)return;
  setSimulationSaving(true);setStatus('Salvando simulação…');
  const {error:sheetError}=graphic&&environment==='desenvolvimento'?{error:null}:await supabase.from('farm_product_sheets').upsert({id:userId,sheet,updated_at:new Date().toISOString()},{onConflict:'id'});
  if(sheetError){setStatus('Não foi possível salvar a ficha atual. Tente novamente.');setSimulationSaving(false);return}
  if(editingSimulationId){
   const {data,error}=await supabase.from('farm_calculation_simulations').update({nome:sheet.name.trim(),sheet,result,updated_at:new Date().toISOString()}).eq('id',editingSimulationId).eq('user_id',userId).eq('ambiente',environment).select('id,nome,sheet,result,created_at,updated_at').single();
   if(error||!data)setStatus('Não foi possível atualizar o cálculo salvo. Tente novamente.');
   else{setSimulations(current=>current.map(item=>item.id===editingSimulationId?data as CalculationSimulation:item).sort((a,b)=>new Date(b.updated_at).getTime()-new Date(a.updated_at).getTime()));setEditingSimulationId('');sessionStorage.removeItem(editingKey);setStatus('Cálculo salvo atualizado com sucesso. Nenhuma cópia foi criada.');}
   setSimulationSaving(false);return;
  }
  const savedSimulation=await archiveSimulation('manual');
  if(!savedSimulation)setStatus('Não foi possível arquivar a simulação. Tente novamente.');
  setSimulationSaving(false);
 }

 function openSimulation(simulation:CalculationSimulation){
  const restored=normalizeSheet(simulation.sheet);
  if(!restored){setStatus('Esta simulação não possui uma ficha válida.');return}
  if(!saved&&!window.confirm('Abrir esta simulação no lugar do rascunho atual?'))return;
  setActiveTab('calculator');setReviewAttempted(false);setTouched({});setQuoteAttempted(false);
  clearQuotePhoto();
  setSheet(restored);setSaved(false);setEditingSimulationId(simulation.id);sessionStorage.setItem(draftKey,JSON.stringify(restored));sessionStorage.setItem(editingKey,simulation.id);setStatus(`Cálculo “${simulation.nome}” aberto para edição. Altere os dados e clique em Salvar alterações.`);window.scrollTo({top:0,behavior:'smooth'});
 }

 function cancelSimulationEditing(){setEditingSimulationId('');sessionStorage.removeItem(editingKey);setStatus('Edição do cálculo cancelada. Os dados atuais continuam na calculadora como rascunho.')}

 async function deleteSimulation(simulation:CalculationSimulation){
  if(deletingSimulationId||!window.confirm(`Excluir permanentemente a simulação “${simulation.nome}”? Esta ação não pode ser desfeita.`))return;
  setDeletingSimulationId(simulation.id);setStatus('Excluindo simulação…');
  const {error}=await supabase.from('farm_calculation_simulations').delete().eq('id',simulation.id).eq('user_id',userId).eq('ambiente',environment);
  if(error)setStatus('Não foi possível excluir a simulação. Tente novamente.');
  else{setSimulations(current=>current.filter(item=>item.id!==simulation.id));if(editingSimulationId===simulation.id){setEditingSimulationId('');sessionStorage.removeItem(editingKey);setStatus('Simulação excluída. Os dados continuam na calculadora como rascunho.')}else setStatus('Simulação excluída do histórico.');}
  setDeletingSimulationId('');
 }

 async function saveProduct(){
  if(!result||saving)return;if(graphic&&environment==='desenvolvimento'){setStatus('Na homologação, salve como simulação para não criar produtos no catálogo compartilhado.');return;}setSaving(true);setStatus('Salvando produto…');
  const {error:sheetError}=await supabase.from('farm_product_sheets').upsert({id:userId,sheet,updated_at:new Date().toISOString()},{onConflict:'id'});
  if(sheetError){setStatus('Não foi possível salvar a ficha. Nenhum produto foi criado.');setSaving(false);return}
  const id=`farm_${crypto.randomUUID()}`;
  const price=result.price??result.suggested;
  const supplies=sheet.supplies.map(item=>item.name.trim()).filter(Boolean).join(', ');
  const notes=`Criado pela calculadora. Custo por unidade: ${money(result.unit)}. Lote calculado: ${sheet.batch} peça(s). Impressora: ${sheet.printerName}.${graphic?` Recorte: ${sheet.cutterName}.` : ''}${supplies?` Insumos: ${supplies}.`:''}`;
  const {error:productError}=await supabase.from('farm_portfolio_products').insert({airtable_record_id:id,nome:sheet.name.trim(),categoria:null,categoria_id:null,preco_venda:price,tempo_producao_h:graphic?number(sheet.hours)+number(sheet.cutMinutes??'')/60:number(sheet.hours),estoque:0,ativo:true,observacoes:notes,exibir_portfolio:false,foto_urls:[]});
  if(productError){setStatus('A ficha foi salva, mas o produto não pôde ser criado no Portfólio. Tente novamente.');setSaving(false);return}
  const calculationSaved=await archiveSimulation('product');
  localStorage.removeItem(key);sessionStorage.removeItem(draftKey);sessionStorage.removeItem(modeDraftKey(graphic?'graphic':'3d'));sessionStorage.removeItem(editingKey);setEditingSimulationId('');setSaved(true);setStatus(calculationSaved?'Produto salvo e cálculo arquivado. O produto foi criado no Portfólio como não publicado e no Estoque com saldo zero.':'Produto criado no Portfólio e no Estoque, mas o cálculo não pôde ser arquivado.');setSaving(false);
 }

 async function clearSheet(){
  if(saving||!window.confirm('Limpar os dados da modalidade atual? O rascunho da outra modalidade será preservado.'))return;
  setReviewAttempted(false);setTouched({});setQuoteAttempted(false);
  clearQuotePhoto();
  setSaving(true);const cleared:Sheet=graphic?{...structuredClone(blank),mode:'graphic',cutMinutes:'',designCost:'0',commission:'10'}:structuredClone(blank);setSheet(cleared);setSaved(false);setEditingSimulationId('');localStorage.removeItem(key);sessionStorage.setItem(draftKey,JSON.stringify(cleared));sessionStorage.removeItem(editingKey);
  const {error}=graphic&&environment==='desenvolvimento'?{error:null}:await supabase.from('farm_product_sheets').upsert({id:userId,sheet:cleared,updated_at:new Date().toISOString()},{onConflict:'id'});
  setStatus(error?'A tela foi limpa, mas a ficha anterior pode reaparecer ao entrar novamente. Nenhum produto foi criado.':'Calculadora limpa. Nenhum produto foi criado no Portfólio.');setSaving(false);
 }

 function validateCalculation(){
  setReviewAttempted(true);
  if(result)return true;
  setStatus('Revise os campos destacados para concluir a precificação.');
  window.setTimeout(()=>{const invalid=document.querySelector<HTMLElement>('#pricing-calculator [aria-invalid="true"]');invalid?.scrollIntoView({block:'center',behavior:'smooth'});invalid?.focus({preventScroll:true})},0);
  return false;
 }
 async function generateQuote(){
  if(quoteGenerating)return;
  setQuoteAttempted(true);setReviewAttempted(true);
  if(quotePhotoState.loading){
   setStatus('Aguarde a foto terminar de carregar para gerar o orçamento.');
   return;
  }
  if(quotePhotoState.error){
   setStatus('Revise a foto do orçamento ou remova o anexo.');
   document.getElementById('quote-photo')?.focus();
   return;
  }
  if(discountError){setStatus(discountError);document.getElementById('quote-discount')?.focus();return;}
  if(quoteQuantityError){
   setQuoteAttempted(true);
   setStatus(`Quantidade de peças no orçamento: ${quoteQuantityError}`);
   document.getElementById('quote-quantity')?.focus();
   return;
  }
  if(!hasValidWorkday){
   setQuoteAttempted(true);
   setStatus('Informe mais de 0 e até 24 horas de impressão por dia útil.');
   document.getElementById('quote-hours-per-workday')?.focus();
   return;
  }
  if(!result){
   const pending=Object.keys(errors).length;
   setStatus(`Para gerar o orçamento, revise ${pending} ${pending===1?'campo indicado':'campos indicados'} na calculadora.`);
   window.setTimeout(()=>{
    const firstInvalid=document.querySelector<HTMLElement>('#pricing-calculator [aria-invalid="true"]');
    firstInvalid?.scrollIntoView({behavior:'smooth',block:'center'});
    firstInvalid?.focus({preventScroll:true});
   },0);
   return;
  }
  if(quoteUnitCents===null||quoteTotalCents===null)return;
  setQuoteGenerating(true);setStatus('Gerando orçamento em PDF…');
  try{
   const doc=new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
   const pageWidth=doc.internal.pageSize.getWidth(),margin=16,contentWidth=pageWidth-margin*2;
   const today=new Date(),validUntil=new Date(today);validUntil.setDate(validUntil.getDate()+7);
   const quantity=quoteQuantity,total=quoteTotalCents/100,subtotal=(quoteSubtotalCents??0)/100;
   const logoUrl=new URL(`${import.meta.env.BASE_URL}brand/Logo_Otimizada_Preta.png`,window.location.origin).href;
   const logo=await loadPdfImage(logoUrl);
   if(logo){try{const logoSize=25,ratio=Math.min(logoSize/logo.width,logoSize/logo.height),width=logo.width*ratio,height=logo.height*ratio;doc.addImage(logo.data,'JPEG',margin+(logoSize-width)/2,13+(logoSize-height)/2,width,height,undefined,'FAST')}catch(error){console.warn('Orçamento: logo indisponível',error)}}
   doc.setTextColor(23,52,65);doc.setFont('helvetica','bold');doc.setFontSize(18);doc.text('ORÇAMENTO',margin+32,21);
   doc.setFontSize(11);doc.text('Sonho em Camadas 3D',margin+32,28);
   doc.setFont('helvetica','normal');doc.setFontSize(8.5);doc.setTextColor(86,101,115);doc.text('Ideias que ganham forma',margin+32,33);
   doc.setDrawColor(181,138,42);doc.setLineWidth(.7);doc.line(margin,42,pageWidth-margin,42);

   doc.setFontSize(9);doc.setTextColor(86,101,115);doc.text(`Emitido em: ${today.toLocaleDateString('pt-BR')}`,margin,51);doc.text(`Válido até: ${validUntil.toLocaleDateString('pt-BR')}`,pageWidth-margin,51,{align:'right'});
   doc.setFillColor(247,249,250);doc.setDrawColor(220,227,233);doc.roundedRect(margin,59,contentWidth,24,2,2,'FD');
   doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(86,101,115);doc.text('PRODUTO',margin+6,67);
   doc.setFont('helvetica','bold');doc.setFontSize(13);doc.setTextColor(23,52,65);doc.text(sheet.name.trim(),margin+6,75,{maxWidth:contentWidth-12});

   const tableY=94,colQuantity=112,colUnit=145,colTotal=pageWidth-margin;
   doc.setFillColor(23,52,65);doc.rect(margin,tableY,contentWidth,10,'F');doc.setTextColor(255,255,255);doc.setFont('helvetica','bold');doc.setFontSize(8);doc.text('DESCRIÇÃO',margin+4,tableY+6.5);doc.text('QTD.',colQuantity,tableY+6.5,{align:'right'});doc.text('VALOR UNIT.',colUnit,tableY+6.5,{align:'right'});doc.text('TOTAL',colTotal-4,tableY+6.5,{align:'right'});
   doc.setFillColor(255,255,255);doc.setDrawColor(220,227,233);doc.rect(margin,tableY+10,contentWidth,17,'FD');doc.setFont('helvetica','normal');doc.setFontSize(9);doc.setTextColor(23,52,65);doc.text(sheet.name.trim(),margin+4,tableY+20,{maxWidth:82});doc.text(quantity.toLocaleString('pt-BR'),colQuantity,tableY+20,{align:'right'});doc.text(money(subtotal/quantity),colUnit,tableY+20,{align:'right'});doc.setFont('helvetica','bold');doc.text(money(subtotal),colTotal-4,tableY+20,{align:'right'});

   if(discountCents>0){doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text(discountType==='percent'?`Desconto (${discountValue.toLocaleString('pt-BR')}%)`:'Desconto',margin+4,124);doc.text('- '+money(discountCents/100),colTotal-4,124,{align:'right'});}
   doc.setFillColor(237,245,244);doc.roundedRect(112,126,pageWidth-margin-112,22,2,2,'F');doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(18,100,84);doc.text('VALOR TOTAL',118,134);doc.setFont('helvetica','bold');doc.setFontSize(17);doc.text(money(total),pageWidth-margin-5,143,{align:'right'});
   let detailsY=165;
   if(quotePhoto){
    const photoY=126;
    const scale=Math.min(70/quotePhoto.width,36/quotePhoto.height);
    const width=quotePhoto.width*scale,height=quotePhoto.height*scale;
    try{doc.addImage(quotePhoto.data,'JPEG',margin,photoY,width,height,undefined,'FAST');detailsY=Math.max(detailsY,photoY+height+9)}catch(error){console.warn('Orçamento: foto indisponível',error);setStatus('Foto indisponível; gerando orçamento sem a imagem.')}
   }
   doc.setFont('helvetica','bold');doc.setFontSize(10);doc.setTextColor(23,52,65);doc.text('Informações do orçamento',margin,detailsY);
   doc.setFont('helvetica','normal');doc.setFontSize(9);doc.setTextColor(86,101,115);
   const productionDays=number(quoteDeadline);
   const deadline=productionDays>0?`${productionDays.toLocaleString('pt-BR')} ${productionDays===1?'dia útil':'dias úteis'}`:'a combinar';
   doc.text(`Prazo de produção: ${deadline}.`,margin,detailsY+9);
   doc.text('Condições de pagamento: a combinar.',margin,detailsY+15);
   const notes=sheet.quoteNotes?.trim();
   if(notes){
    const lines:string[]=doc.splitTextToSize(`Observação: ${notes}`,contentWidth);
    const startY=detailsY+23,lineHeight=5,lastLineY=266;
    if(startY+(lines.length-1)*lineHeight>lastLineY){
     setStatus('A observação não cabe em uma página. Encurte o texto e gere o orçamento novamente.');
     return;
    }
    lines.forEach((line,index)=>{if(line)doc.text(line,margin,startY+index*lineHeight)});
   }
   doc.setDrawColor(220,227,233);doc.line(margin,274,pageWidth-margin,274);
   doc.setFontSize(7.5);doc.setTextColor(113,131,142);
   doc.text('Orçamento gerado pelo sistema de gestão Sonho em Camadas 3D.',margin,280);
   doc.text('Valores calculados a partir da ficha atual.',pageWidth-margin,280,{align:'right'});
   const filename=sheet.name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'').toLowerCase()||'produto';
   doc.save(`orcamento-${filename}-${today.toISOString().slice(0,10)}.pdf`);setStatus('Orçamento gerado e baixado. A ficha e o estoque não foram alterados.');
  }catch(error){console.error('Falha ao gerar orçamento PDF',error);setStatus('Não foi possível gerar o orçamento em PDF. Consulte o console do navegador (F12) para identificar a falha.')}finally{setQuoteGenerating(false)}
 }

 function field(k:string,label:string){
  const isPrintDuration=k==='hours';
  function update(value:string){
   if(!isPrintDuration){
    change(k as keyof Sheet,value);
    return;
   }
   const minutes=printMinutes(value);
   setSheet(current=>({...current,printDuration:value,hours:Number.isFinite(minutes)?String(minutes/60):''}));
   setSaved(false);
   setStatus('Alterações ainda não salvas.');
  }
  return <label key={k} htmlFor={`field-${k}`}>{label}
   <input id={`field-${k}`} inputMode={isPrintDuration?'text':'decimal'}
    placeholder={isPrintDuration?'Ex.: 04:54':undefined}
    value={isPrintDuration?printDuration:String(sheet[k as keyof Sheet]??'')}
    onChange={event=>update(event.target.value)} onBlur={()=>touch(k)} aria-invalid={showError(k)}
    aria-describedby={showError(k)?`error-${k}`:undefined}/>
   {showError(k)&&<span className="field-error" id={`error-${k}`}>{errors[k]}</span>}
  </label>
 }

 return <div className="product-sheet pricing-workspace">
 <div className="pricing-toolbar"><nav className="pricing-tabs" aria-label="Precificação">{([['calculator','Calculadora',Calculator],['simulations','Simulações',Archive],['hybrid','Orçamento híbrido',Layers]] as const).map(([id,label,Icon])=><button type="button" key={id} className={activeTab===id?'pricing-tab-active':'secondary'} aria-current={activeTab===id?'page':undefined} onClick={()=>setActiveTab(id)}><Icon size={18}/>{label}</button>)}</nav>{activeTab==='calculator'&&<span className="badge">{saved?'Produto criado':editingSimulationId?'Editando cálculo':'Rascunho'}</span>}</div>
 <div id="pricing-calculator" hidden={activeTab!=='calculator'}>
 <div className="pricing-heading"><div><h2>Ficha de precificação</h2><p className="muted">Rascunhos ficam neste navegador. Salve a simulação para guardar a ficha na conta.</p></div><div className="pricing-utilities"><button type="button" className="secondary" disabled={!loaded||busy} onClick={loadExample}>Preencher exemplo</button><button type="button" className="secondary" disabled={!loaded||busy} onClick={()=>void clearSheet()}><Eraser size={16}/>Limpar</button></div></div>
 <div className="calculator-layout pricing-layout"><div className="calculator-fields pricing-inputs">
 <section className="panel pricing-mode"><h2>Modalidade de precificação</h2><div className="pricing-mode-options" role="group" aria-label="Modalidade de precificação"><button type="button" className={graphic?'secondary':'pricing-mode-active'} aria-pressed={!graphic} disabled={!loaded||busy} onClick={()=>selectMode('3d')}><Box size={25}/><span><strong>Impressão 3D</strong><small>Produção por lote</small></span></button><button type="button" className={graphic?'pricing-mode-active':'secondary'} aria-pressed={graphic} disabled={!loaded||busy} onClick={()=>selectMode('graphic')}><Printer size={25}/><span><strong>Gráfica Rápida</strong><small>Produção por folha A4</small></span></button></div></section>
 {!graphic&&<SlicerImportPanel catalog={catalog} disabled={!loaded||busy} onApply={applySlicerImport}/>}
 <section className="panel"><h2>Identificação do produto</h2><label htmlFor="product-name">Nome do produto<input id="product-name" placeholder={graphic?'Ex.: Etiquetas escolares':'Ex.: Chaveiro personalizado'} value={sheet.name} onChange={event=>change('name',event.target.value)} onBlur={()=>touch('name')} aria-invalid={showError('name')} aria-describedby={showError('name')?'name-error':undefined}/>{showError('name')&&<span className="field-error" id="name-error">{errors.name}</span>}</label><div className="fields pricing-quantity"><div>   <label htmlFor="quote-quantity">{graphic?'Quantidade de etiquetas no orçamento':'Quantidade de peças no orçamento'}
    <input id="quote-quantity" inputMode="numeric" value={quoteQuantityInput}
     onChange={event=>{
      const value=event.target.value;
      setSheet(current=>({...current,quoteQuantity:value}));
      setStatus('Quantidade do orçamento atualizada.');
     }}
     aria-invalid={quoteAttempted&&Boolean(quoteQuantityError)}
     aria-describedby={quoteAttempted&&quoteQuantityError?'quote-quantity-help quote-quantity-error':'quote-quantity-help'}/>
   </label>
   <p className="muted" id="quote-quantity-help">{graphic?'Informe o total solicitado. O custo cobre todas as folhas necessárias, inclusive folhas parciais.':'Informe o total de peças solicitado pelo cliente. As peças por lote são usadas para calcular o custo unitário.'}</p>
   {quoteAttempted&&quoteQuantityError&&<p className="field-error" id="quote-quantity-error">{quoteQuantityError}</p>}
</div><div>{field('batch',graphic?'Etiquetas por folha A4':'Peças produzidas no lote')}</div></div></section>
 <section className="panel"><h2>Equipamentos e impressão</h2><p className="muted">Selecione a impressora. A potência e os custos cadastrados serão usados automaticamente.</p><label className="printer-picker" htmlFor="printer-select">Impressora utilizada<select id="printer-select" value={sheet.printerId} onChange={event=>selectPrinter(event.target.value)} onBlur={()=>touch('printerId')} aria-invalid={showError('printerId')}><option value="">Selecione a impressora</option>{sheet.printerId&&!printers.some(item=>item.id===sheet.printerId&&item.ativo)&&<option value={sheet.printerId}>{sheet.printerName} · configuração da ficha</option>}{rankedPrinters.filter(printer=>printer.ativo).map(printer=><option key={printer.id} value={printer.id}>{printer.nome}</option>)}</select>{showError('printerId')&&<span className="field-error">{errors.printerId}</span>}</label>{sheet.printerId&&<div className="printer-values"><span><small>Potência</small><strong>{number(sheet.printerWatts).toLocaleString('pt-BR')} W</strong></span><span><small>Energia</small><strong>{money(number(sheet.printerKwh))}/kWh</strong></span><span><small>Máquina</small><strong>{money(number(sheet.printerHourly))}/hora</strong></span></div>}<div className="fields">{graphic?<><label htmlFor="graphic-print-profile">Qualidade de impressão<select id="graphic-print-profile" value={graphicPrintProfiles.some(p=>p.id===sheet.graphicPrintProfile)?sheet.graphicPrintProfile:'manual'} onChange={event=>selectGraphicPrintProfile(event.target.value)}><option value="manual">Tempo personalizado</option>{graphicPrintProfiles.map(p=><option key={p.id} value={p.id}>{p.label} · {formatGraphicMinutes(p.minutes)}/folha</option>)}</select></label><label htmlFor="graphic-print-minutes">Impressão por folha (minutos)<input id="graphic-print-minutes" inputMode="decimal" placeholder="Ex.: 0,5 ou 3" value={graphicPrintMinutesValue(sheet)} onChange={event=>updateGraphicPrint(event.target.value)} onBlur={()=>touch('hours')} aria-invalid={showError('hours')}/>{showError('hours')&&<span className="field-error">{errors.hours}</span>}</label></>:field('hours','Impressão do lote (HH:MM)')}</div></section>

    
 {graphic&&<section className="panel"><h2>Recorte e criação</h2><label htmlFor="cutter-select">Máquina de recorte<select id="cutter-select" value={sheet.cutterId??''} onChange={event=>selectCutter(event.target.value)} onBlur={()=>touch('cutterId')} aria-invalid={showError('cutterId')}><option value="">Selecione a máquina de recorte</option>{sheet.cutterId&&!printers.some(item=>item.id===sheet.cutterId&&item.ativo)&&<option value={sheet.cutterId}>{sheet.cutterName} · configuração da ficha</option>}{rankedPrinters.filter(item=>item.ativo&&item.id!==sheet.printerId).map(item=><option key={item.id} value={item.id}>{item.nome}</option>)}</select>{showError('cutterId')&&<span className="field-error">{errors.cutterId}</span>}</label>{sheet.cutterId&&<p className="muted">{sheet.cutterWatts} W · {money(number(sheet.cutterKwh??''))}/kWh · {money(number(sheet.cutterHourly??''))}/hora</p>}<div className="fields"><label htmlFor="graphic-cut-profile">Complexidade do recorte<select id="graphic-cut-profile" value={graphicCutProfiles.some(p=>p.id===sheet.graphicCutProfile)?sheet.graphicCutProfile:'manual'} onChange={event=>selectGraphicCutProfile(event.target.value)}><option value="manual">Tempo personalizado</option>{graphicCutProfiles.map(p=><option key={p.id} value={p.id}>{p.label} · {formatGraphicMinutes(p.minutes)}/folha</option>)}</select></label><label htmlFor="graphic-cut-minutes">Recorte por folha (minutos)<input id="graphic-cut-minutes" inputMode="decimal" placeholder="Ex.: 5" value={sheet.cutMinutes??''} onChange={event=>updateGraphicCut(event.target.value)} onBlur={()=>touch('cutMinutes')} aria-invalid={showError('cutMinutes')}/>{showError('cutMinutes')&&<span className="field-error">{errors.cutMinutes}</span>}</label>{field('designCost','Custo da arte para o pedido inteiro (R$)')}</div><p className="muted">Os perfis são estimativas iniciais por folha. Ajuste os tempos medidos das suas máquinas.</p></section>}
     
 <section className="panel calculator-supplies"><h2>{graphic?'Insumos por folha A4':'Insumos do lote'}</h2><p className="muted">{graphic?'Informe o adesivo, tinta, desgaste da lâmina e base de corte e outros insumos consumidos por folha. Insumos marcados por orçamento são cobrados apenas uma vez.':'Adicione quantos insumos forem necessários e informe o consumo total do lote.'}</p>{showError('supplies')&&<p className="field-error">{errors.supplies}</p>}<label className="supply-picker">Adicionar insumo<select value="" onChange={event=>{addSupply(event.target.value);event.target.value=''}}><option value="">Selecione um insumo</option>{catalog.filter(supply=>supply.ativo&&isSupplyCompatible(supply.categoria,graphic)&&!sheet.supplies.some(item=>item.supplyId===supply.id)).map(supply=><option key={supply.id} value={supply.id}>{supply.nome}{supply.categoria==null?' · Sem categoria':''} · {money(costPerUnit(supply))}/{supply.unidade_medida}</option>)}</select></label>{sheet.supplies.length===0?<p className="callout">Nenhum insumo adicionado. Selecione os materiais consumidos na produção.</p>:sheet.supplies.map((item,index)=><fieldset className="supply-use-card" key={item.supplyId}><legend>{item.name}</legend><p>{money(number(item.costPerUnit))} por {item.unit}</p><label>{item.quoteLot?'Quantidade para o orçamento inteiro':(graphic?'Quantidade usada por folha A4':'Quantidade usada no lote de produção')} ({item.unit})<input inputMode="decimal" value={item.quantity} onChange={event=>changeSupplies(sheet.supplies.map((old,itemIndex)=>itemIndex===index?{...old,quantity:event.target.value}:old))} onBlur={()=>touch(`s${index}quantity`)} aria-invalid={showError(`s${index}quantity`)}/>{showError(`s${index}quantity`)&&<span className="field-error">{errors[`s${index}quantity`]}</span>}</label><button className="secondary" onClick={()=>changeSupplies(sheet.supplies.filter((_,itemIndex)=>itemIndex!==index))}>Remover insumo</button></fieldset>)}</section>

    
 {groups.map(group=><section className="panel" key={group.title}><h2>{group.title==='Trabalho'?'Mão de obra e perdas':'Margem e taxas comerciais'}</h2><p className="muted">{group.hint}</p><div className="fields">{group.fields.map(([fieldName,label])=>field(fieldName,graphic&&fieldName==='minutes'?'Trabalho manual por folha (minutos)':graphic&&fieldName==='loss'?'Reserva de perdas da produção (%)':label))}</div>{group.title==='Trabalho'&&<p className="footnote">{graphic?'A reserva de perdas incide sobre os custos de produção de cada folha. A arte é cobrada uma vez com margem; insumos do orçamento inteiro são adicionados uma vez sem margem.':'A reserva de perdas é aplicada aos insumos do lote de produção; insumos do orçamento inteiro são adicionados uma única vez, sem margem.'} Preço sugerido = (custo unitário + tarifa fixa + frete) ÷ (1 − taxas percentuais − margem desejada).</p>}</section>)}
 </div>
 <section className="panel calculator-result" aria-live="polite"><p className="eyebrow">RESULTADO DA FICHA</p><h2>{sheet.name||'Seu produto'}</h2>{graphicTimes&&<div className="graphic-time-summary" aria-live="polite"><h3>Tempo estimado do pedido</h3><dl><div><dt>Folhas A4 necessárias</dt><dd>{graphicTimes.sheets===null?'—':graphicTimes.sheets.toLocaleString('pt-BR')}</dd></div><div><dt>Impressão</dt><dd>{graphicTimes.printTotal===null?'—':formatGraphicMinutes(graphicTimes.printTotal)}</dd></div><div><dt>Recorte</dt><dd>{graphicTimes.cutTotal===null?'—':formatGraphicMinutes(graphicTimes.cutTotal)}</dd></div><div className="graphic-machine-total"><dt>Tempo total de máquinas</dt><dd>{graphicTimes.machineTotal===null?'—':formatGraphicMinutes(graphicTimes.machineTotal)}</dd></div><div><dt>Trabalho manual</dt><dd>{graphicTimes.manualTotal===null?'—':formatGraphicMinutes(graphicTimes.manualTotal)}</dd></div><div><dt>Tempo total de produção</dt><dd>{graphicTimes.totalMinutes===null?'—':formatGraphicMinutes(graphicTimes.totalMinutes)}</dd></div></dl><small>Tempos somados, considerando etapas sequenciais.</small></div>}{!result?<><p className="muted">Os resultados aparecem automaticamente ao preencher os custos.</p>{reviewAttempted&&<p className="field-error">{Object.keys(errors).length} {Object.keys(errors).length===1?'campo precisa':'campos precisam'} de revisão.</p>}</>:<><div className="result-pair"><div><small>Custo por unidade</small><strong>{money(result.unit)}</strong></div><div><small>{graphic?'Preço unitário com folha cheia (sem arte)':'Preço mínimo para a margem desejada'}</small><strong>{money(result.suggested)}</strong></div></div>{quoteTotalCents!==null&&!discountError&&<div className="pricing-total"><small>Total do orçamento</small><strong>{money(quoteTotalCents/100)}</strong>{graphic&&graphicQuote&&<span>Custo total: {money(graphicQuote.cost)} · {graphicQuote.sheets} folha(s)</span>}</div>}<details className="pricing-breakdown"><summary>Detalhamento dos custos e margens</summary><dl>{result.parts.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{money(value)}</dd></div>)}<div><dt>Adicional único do orçamento (sem margem)</dt><dd>{money(result.quoteLotCost)}</dd></div><div><dt>{graphic?'Custo por folha A4':'Custo do lote'}</dt><dd>{money(result.batch)}</dd></div><div><dt>Tarifa fixa + frete por unidade</dt><dd>{money(result.expenses)}</dd></div>{result.price!==null&&<><div><dt>Preço informado</dt><dd>{money(result.price)}</dd></div><div><dt>Taxas no preço informado</dt><dd>{money(result.price*result.rates)}</dd></div><div><dt>Contribuição por unidade</dt><dd>{money(result.contribution!)}</dd></div><div><dt>Margem no preço informado</dt><dd>{result.actualMargin!.toLocaleString('pt-BR',{maximumFractionDigits:2})}%</dd></div></>}</dl></details>{result.contribution!==null&&result.contribution<0&&<p className="field-error">O preço informado não cobre os custos e as despesas desta ficha.</p>}<p className="footnote">Margem é a parcela da venda que sobra após os custos e taxas informados. A sugestão é arredondada para cima no centavo.</p></>}</section>
 <div className="pricing-finalization">   <section className="panel">
   <h2>Condições do orçamento</h2><p className="muted">Revise o desconto, prazo e informações do PDF antes de finalizar.</p>
   <label htmlFor="quote-hours-per-workday">{graphic?'Horas disponíveis de produção por dia útil':'Horas de impressão por dia útil'}
    <input id="quote-hours-per-workday" inputMode="decimal" value={hoursPerWorkdayInput} onChange={event=>{
     const value=event.target.value;
     setSheet(current=>({...current,quoteHoursPerWorkday:value}));
     setStatus('Horas disponíveis por dia útil atualizadas.');
    }} aria-invalid={quoteAttempted&&!hasValidWorkday} aria-describedby="quote-hours-per-workday-help"/>
   </label>
   <p className={hasValidWorkday||!quoteAttempted?'muted':'field-error'} id="quote-hours-per-workday-help">Informe mais de 0 e até 24 horas. Esse valor é usado para estimar o prazo.</p>
   <div className="fields"><label>Tipo de desconto<select value={discountType} onChange={event=>change('quoteDiscountType',event.target.value)}><option value="value">Valor (R$)</option><option value="percent">Percentual (%)</option></select></label><label>Desconto ({discountType==='percent'?'%':'R$'})<input id="quote-discount" inputMode="decimal" value={discountInput} onChange={event=>change('quoteDiscountValue',event.target.value)} placeholder="0" aria-invalid={quoteAttempted&&Boolean(discountError)}/></label></div>{quoteAttempted&&discountError&&<p className="field-error">{discountError}</p>}
   {!quoteQuantityError&&!discountError&&quoteTotalCents!==null&&quoteUnitCents!==null&&<p aria-live="polite">{graphic?<>Subtotal de {money((quoteSubtotalCents??0)/100)} para {graphicQuote?.sheets} folha(s)</>:<>{quoteQuantity.toLocaleString('pt-BR')} × {money(quoteUnitCents/100)}{quoteLotCents>0&&<> + {money(quoteLotCents/100)} (insumos do lote)</>}</>}{discountCents>0&&<> − {money(discountCents/100)} (desconto)</>} = <strong>{money(quoteTotalCents/100)}</strong></p>}
   {graphic&&graphicQuote&&quoteTotalCents!==null&&!discountError&&<div className="callout" aria-live="polite"><strong>{graphicQuote.sheets} folha(s) A4 · {graphicQuote.capacity} etiquetas de capacidade</strong><p>Custo total: {money(graphicQuote.cost)} · Arte: {money(graphicQuote.design)}</p><p>Preço sugerido do pedido: {money(graphicQuote.suggestedCents/100)}</p><p>Valor por etiqueta após desconto: {money(quoteTotalCents/100/quoteQuantity)}</p><p>Lucro estimado após taxas e desconto: {money(quoteTotalCents/100*(1-(result?.rates??0))-graphicQuote.cost)}</p>{quoteTotalCents/100*(1-(result?.rates??0))<graphicQuote.cost&&<p className="field-error">O valor final não cobre os custos informados.</p>}</div>}
   <label htmlFor="quote-deadline">Prazo de produção em dias úteis (opcional)
    <input id="quote-deadline" inputMode="numeric" value={quoteDeadline} onChange={event=>{
     const value=event.target.value;
     setSheet(current=>({...current,productionDays:value,quoteDeadlineManual:true}));
     setStatus('Prazo do orçamento atualizado.');
    }} aria-invalid={showError('productionDays')} aria-describedby={errors.productionDays?'quote-deadline-help quote-deadline-error':'quote-deadline-help'}/>
   </label>
   <div className="muted" id="quote-deadline-help" aria-live="polite">
    {estimate
     ?<p>Estimativa automática: {estimate.batches.toLocaleString('pt-BR')} {graphic?(estimate.batches===1?'folha':'folhas'):(estimate.batches===1?'lote':'lotes')} × {graphic&&graphicTimes?formatGraphicMinutes(graphicTimes.printing+graphicTimes.cutting+number(sheet.minutes)):formatDurationMinutes(printTimeMinutes)} = {graphic?formatGraphicMinutes(estimate.totalMinutes):formatDurationMinutes(estimate.totalMinutes)} {graphic?'de impressão, recorte e trabalho manual':'de impressão (HH:MM)'}. Prazo de {estimate.days.toLocaleString('pt-BR')} {estimate.days===1?'dia útil':'dias úteis'}, considerando {hoursPerWorkday.toLocaleString('pt-BR')} {hoursPerWorkday===1?'hora':'horas'} por dia útil.</p>
     :deadlineInputs.length>0
      ?<p>Para calcular o prazo, preencha: {deadlineInputs.join(', ')}.</p>
      :<p>Não foi possível estimar o prazo. Revise a quantidade e o tempo de impressão.</p>}
    <p>{manualDeadline?'O prazo foi ajustado manualmente. Use “Usar prazo automático” para voltar a acompanhar a estimativa.':'Você pode ajustar o prazo para o cliente ou informar 0 para exibir “a combinar”.'}</p>
   </div>
   {showError('productionDays')&&<p className="field-error" id="quote-deadline-error">{errors.productionDays}</p>}
   {manualDeadline&&<button type="button" className="secondary" onClick={()=>{
    setSheet(current=>({...current,productionDays:'0',quoteDeadlineManual:false}));
    setStatus('Prazo automático do orçamento restaurado.');
   }}>Usar prazo automático</button>}
   <label className="wide-field" htmlFor="quote-notes">Observação (opcional)
    <textarea id="quote-notes" className="quote-notes" rows={3} value={sheet.quoteNotes??''} onChange={event=>{
     const value=event.target.value;
     setSheet(current=>({...current,quoteNotes:value}));
     setStatus('Observação do orçamento atualizada.');
    }}/>
   </label>
   <label htmlFor="quote-photo">Foto do produto para o orçamento (opcional)
    <input id="quote-photo" type="file" accept="image/jpeg,image/png,image/webp" disabled={quoteGenerating}
     aria-describedby="quote-photo-help quote-photo-status" aria-invalid={Boolean(quotePhotoState.error)}
     onChange={event=>{
      const file=event.target.files?.[0];
      event.target.value='';
      if(file)void selectQuotePhoto(file);
     }}/>
   </label>
   <p className="muted" id="quote-photo-help">JPG, PNG ou WebP, até 10 MB. A foto é usada neste PDF. Anexe novamente se reabrir a ficha.</p>
   <div id="quote-photo-status" aria-live="polite">
    {quotePhotoState.loading&&<p>Preparando a foto…</p>}
    {quotePhotoState.error&&<p className="field-error">{quotePhotoState.error}</p>}
   </div>
   {/* oxlint-disable-next-line next/no-img-element -- shows a local image already resized for PDF export */}
   {quotePhoto&&<img className="quote-photo-preview" src={quotePhoto.data} alt="Prévia da foto do orçamento"/>}
   {(quotePhoto||quotePhotoState.error||quotePhotoState.loading)&&<button type="button" className="secondary" disabled={quoteGenerating} onClick={clearQuotePhoto}>Remover foto</button>}
  </section>

<section className="panel pricing-final-actions"><h2>Finalização</h2>{graphic&&environment==='desenvolvimento'&&<p className="muted">Na homologação, salve a simulação. A criação de produtos gráficos no catálogo compartilhado está desabilitada.</p>}{editingSimulationId&&<p className="muted">Salve as alterações para atualizar o cálculo existente.</p>}<div className="actions"><button disabled={!loaded||busy} onClick={()=>void generateQuote()}><FileText size={17}/>{quoteGenerating?'Gerando…':'Gerar orçamento'}</button><button className="secondary" disabled={!loaded||busy} onClick={()=>{if(validateCalculation())void saveSimulation()}}><Archive size={17}/>{simulationSaving?'Salvando…':editingSimulationId?'Salvar alterações':'Salvar simulação'}</button><button className="secondary" disabled={!loaded||busy||saved||(graphic&&environment==='desenvolvimento')} onClick={()=>{if(validateCalculation())void saveProduct()}}><Save size={17}/>{saving?'Salvando…':saved?'Produto salvo':'Salvar produto'}</button>{editingSimulationId&&<button className="secondary" disabled={busy} onClick={cancelSimulationEditing}>Cancelar edição</button>}</div><output className="notice" aria-live="polite">{status}</output></section></div></div>
 </div>
 <div hidden={activeTab!=='simulations'}><output className="notice" aria-live="polite">{status}</output> <section className="panel simulation-library"><div className="section-title"><div><p className="eyebrow">HISTÓRICO DE CÁLCULOS</p><h2>Simulações salvas</h2><p className="muted">Busque, edite, atualize ou exclua uma ficha de cálculo.</p></div><span className="badge">{simulations.length}</span></div><label className="simulation-search" htmlFor="simulation-search"><Search size={17}/><span>Buscar simulação</span><input id="simulation-search" value={simulationSearch} onChange={event=>setSimulationSearch(event.target.value)} placeholder="Nome do produto"/></label>{simulationsLoading?<p className="muted">Carregando simulações…</p>:simulations.length===0?<p className="callout">Nenhuma simulação salva neste ambiente.</p>:<div className="simulation-list">{simulations.filter(item=>item.nome.toLocaleLowerCase('pt-BR').includes(simulationSearch.trim().toLocaleLowerCase('pt-BR'))).map(item=><article key={item.id}><div><strong>{item.nome}</strong><span><Clock3 size={14}/>{new Date(item.updated_at).toLocaleString('pt-BR')}</span></div><dl><div><dt>Custo unitário</dt><dd>{money(Number(item.result.unit))}</dd></div><div><dt>Preço sugerido</dt><dd>{money(Number(item.result.suggested))}</dd></div></dl><div className="simulation-actions"><button type="button" className="secondary" disabled={editingSimulationId===item.id||Boolean(deletingSimulationId)} onClick={()=>openSimulation(item)}><FolderOpen size={16}/>{editingSimulationId===item.id?'Em edição':'Editar cálculo'}</button><button type="button" className="simulation-delete" disabled={Boolean(deletingSimulationId)} onClick={()=>void deleteSimulation(item)}><Trash2 size={16}/>{deletingSimulationId===item.id?'Excluindo…':'Excluir'}</button></div></article>)}</div>}</section></div>
 <div hidden={activeTab!=='hybrid'}><HybridQuote simulations={simulations}/></div>
 </div>;
}

/** Multi-item quotes use archived calculations, preserving the original modal prices. */
function HybridQuote({simulations}:{simulations:CalculationSimulation[]}){
 const [open,setOpen]=useState(false);
 const [items,setItems]=useState<{id:string;quantity:string}[]>([]);
 const [discountType,setDiscountType]=useState<'value'|'percent'>('value');
 const [discount,setDiscount]=useState('0');
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const rows=items.map(item=>{
  const simulation=simulations.find(entry=>entry.id===item.id);
  const sheet=normalizeSheet(simulation?.sheet);
  const quantity=number(item.quantity);
  const cents=sheet?quoteItemCents(sheet,quantity):null;
  return {...item,sheet,quantityNumber:quantity,cents,name:simulation?.nome??'Simulação não disponível'};
 });
 const subtotal=rows.reduce((sum,row)=>sum+(row.cents??0),0);
 const discountValue=discount.trim()?number(discount):0;
 const validDiscount=Number.isFinite(discountValue)&&discountValue>=0&&(discountType==='percent'?discountValue<=100:Math.round(discountValue*100)<=subtotal);
 const discountCents=validDiscount?Math.round(discountType==='percent'?subtotal*discountValue/100:discountValue*100):0;
 const total=subtotal-discountCents;
 const valid=rows.length>0&&rows.every(row=>row.cents!==null)&&Number.isSafeInteger(subtotal)&&validDiscount;
 async function download(){
  if(!valid||busy)return;
  setBusy(true);setMessage('');
  try{
   const {jsPDF}=await import('jspdf');
   const doc=new jsPDF({format:'a4',unit:'mm'});
   const logo=await loadPdfImage(new URL(`${import.meta.env.BASE_URL}brand/Logo_Otimizada_Preta.png`,window.location.origin).href);
   const today=new Date(),validUntil=new Date(today);validUntil.setDate(today.getDate()+7);
   if(logo){const scale=Math.min(23/logo.width,23/logo.height);doc.addImage(logo.data,'JPEG',16,13,logo.width*scale,logo.height*scale);}
   doc.setFont('helvetica','bold');doc.setFontSize(16);doc.text('ORÇAMENTO',46,22);
   doc.setFontSize(11);doc.text('Sonho em Camadas 3D',46,30);
   doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text(`Emitido: ${today.toLocaleDateString('pt-BR')}  |  Válido até: ${validUntil.toLocaleDateString('pt-BR')}`,16,47);
   const header=(y:number)=>{doc.setFillColor(23,52,65);doc.rect(16,y,178,9,'F');doc.setTextColor(255);doc.setFontSize(9);doc.text('PRODUTO',19,y+6);doc.text('QTD.',126,y+6,{align:'right'});doc.text('TOTAL',191,y+6,{align:'right'});doc.setTextColor(23,52,65);};
   let y=55;header(y);y+=14;
   for(const row of rows){
    const lines:string[]=doc.splitTextToSize(row.name,100);const height=Math.max(10,lines.length*5+4);
    if(y+height>265){doc.addPage();y=16;header(y);y+=14;}
    doc.setFontSize(10);doc.text(lines,19,y);doc.text(String(row.quantityNumber),126,y,{align:'right'});doc.text(money(row.cents!/100),191,y,{align:'right'});y+=height;doc.setDrawColor(220);doc.line(16,y-3,194,y-3);
   }
   if(y+38>280){doc.addPage();y=20;}
   doc.setFontSize(10);doc.text(`Subtotal: ${money(subtotal/100)}`,191,y+5,{align:'right'});
   if(discountCents>0)doc.text(`Desconto: -${money(discountCents/100)}`,191,y+13,{align:'right'});
   doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text(`Total: ${money(total/100)}`,191,y+23,{align:'right'});
   doc.setFont('helvetica','normal');doc.setFontSize(9);doc.text('Prazo e condições de pagamento: a combinar.',16,y+32);
   doc.save(`orcamento-hibrido-${today.toISOString().slice(0,10)}.pdf`);setMessage('Orçamento híbrido baixado.');
  }catch{setMessage('Não foi possível gerar o PDF. Tente novamente.');}finally{setBusy(false);}
 }
 return <section className="panel"><div className="section-title"><div><h2>Orçamento híbrido</h2><p className="muted">Combine simulações de impressão 3D e gráfica num único orçamento.</p></div><button type="button" className="secondary" onClick={()=>setOpen(!open)}>{open?'Fechar':'Montar orçamento'}</button></div>{open&&<><p className="muted">Salve primeiro as fichas individuais. O custo gráfico é recalculado para folhas inteiras conforme a quantidade solicitada.</p><label>Adicionar produto<select value="" disabled={busy||items.length>=30} onChange={event=>{const id=event.target.value;if(id&&!items.some(item=>item.id===id))setItems(current=>[...current,{id,quantity:'1'}]);}}><option value="">Selecione uma simulação</option>{simulations.filter(item=>!items.some(line=>line.id===item.id)).map(item=><option key={item.id} value={item.id}>{item.nome} · {item.sheet.mode==='graphic'?'Gráfica':'3D'}</option>)}</select></label>{rows.map(row=><fieldset className="supply-use-card" key={row.id}><legend>{row.name}</legend><label>Quantidade<input inputMode="numeric" value={row.quantity} disabled={busy} onChange={event=>setItems(current=>current.map(item=>item.id===row.id?{...item,quantity:event.target.value}:item))}/></label><p>{row.cents===null?'Revise a quantidade ou os dados da simulação.':money(row.cents/100)}</p><button type="button" className="secondary" disabled={busy} onClick={()=>setItems(current=>current.filter(item=>item.id!==row.id))}>Remover</button></fieldset>)}<div className="fields"><label>Tipo de desconto<select value={discountType} disabled={busy} onChange={event=>setDiscountType(event.target.value==='percent'?'percent':'value')}><option value="value">Valor (R$)</option><option value="percent">Percentual (%)</option></select></label><label>Desconto<input inputMode="decimal" value={discount} disabled={busy} onChange={event=>setDiscount(event.target.value)}/></label></div>{!validDiscount&&<p className="field-error">Informe um desconto entre zero e o limite do orçamento.</p>}<p>Subtotal: {money(subtotal/100)} · Desconto: {money(discountCents/100)}</p><p><strong>Total: {money(total/100)}</strong></p><button type="button" disabled={!valid||busy} onClick={()=>void download()}><FileText size={17}/>{busy?'Gerando…':'Gerar PDF híbrido'}</button><output className="notice">{message}</output></>}</section>;
}
