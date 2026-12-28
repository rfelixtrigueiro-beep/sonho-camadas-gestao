export type SupplyUse={supplyId:string;name:string;quantity:string;unit:string;costPerUnit:string;quoteLot?:boolean;imported3mf?:boolean};
export type Sheet={mode?:'3d'|'graphic';graphicPrintProfile?:string;graphicPrintMinutes?:string;graphicCutProfile?:string;cutterId?:string;cutterName?:string;cutterWatts?:string;cutterKwh?:string;cutterHourly?:string;cutMinutes?:string;designCost?:string;name:string;batch:string;supplies:SupplyUse[];hours:string;printerId:string;printerName:string;printerWatts:string;printerKwh:string;printerHourly:string;minutes:string;labor:string;loss:string;commission:string;payment:string;tax:string;fixed:string;shipping:string;margin:string;price:string;productionDays:string;quoteQuantity?:string;quoteNotes?:string;quoteDiscountType?:string;quoteDiscountValue?:string;printDuration?:string;quoteDeadlineManual?:boolean;quoteHoursPerWorkday?:string};

export const blank:Sheet={name:'',batch:'',supplies:[],hours:'',printerId:'',printerName:'',printerWatts:'',printerKwh:'',printerHourly:'',minutes:'0',labor:'0',loss:'0',commission:'0',payment:'0',tax:'0',fixed:'0',shipping:'0',margin:'0',price:'0',productionDays:'0'};
export const example:Sheet={name:'Vaso Aurora (exemplo)',batch:'10',supplies:[],hours:'6',printerId:'',printerName:'',printerWatts:'',printerKwh:'',printerHourly:'',minutes:'30',labor:'24',loss:'5',commission:'0',payment:'0',tax:'0',fixed:'0',shipping:'0',margin:'35',price:'20',productionDays:'0'};

export function number(v:string){
 if(!/^\d+(?:[.,]\d+)?$/.test(v.trim()))return NaN;
 return Number(v.trim().replace(',','.'));
}

export function printMinutes(duration:string){
 const parts=/^(\d+):([0-5]\d)$/.exec(duration.trim());
 const minutes=parts?Number(parts[1])*60+Number(parts[2]):NaN;
 return Number.isSafeInteger(minutes)?minutes:NaN;
}

export function formatPrintDuration(hours:string){
 const minutes=Math.round(number(hours)*60);
 return Number.isSafeInteger(minutes)?formatDurationMinutes(minutes):'';
}

export function formatDurationMinutes(minutes:number){
 return `${String(Math.floor(minutes/60)).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}`;
}

export const graphicPrintProfiles=[{id:'draft',label:'Rascunho',minutes:0.5},{id:'normal',label:'Normal',minutes:1},{id:'high',label:'Alta qualidade',minutes:3},{id:'photo',label:'Fotográfica',minutes:5}] as const;
export const graphicCutProfiles=[{id:'simple',label:'Simples',minutes:2},{id:'medium',label:'Média',minutes:5},{id:'complex',label:'Complexa',minutes:10}] as const;

export function graphicPrintMinutesValue(sheet:Sheet){
 if(typeof sheet.graphicPrintMinutes==='string')return sheet.graphicPrintMinutes;
 const minutes=number(sheet.hours)*60;
 return Number.isFinite(minutes)?String(Number(minutes.toFixed(8))):'';
}
export function formatGraphicMinutes(minutes:number){
 if(!Number.isFinite(minutes)||minutes<0)return '—';
 const seconds=Math.round(minutes*60),hours=Math.floor(seconds/3600),mins=Math.floor(seconds%3600/60),secs=seconds%60;
 return [hours?hours+'h':'',mins?mins+'min':'',secs?secs+'s':''].filter(Boolean).join(' ')||'0min';
}
export function estimateGraphicTimes(sheet:Sheet,quantity:number,hoursPerWorkday:number){
 const capacity=number(sheet.batch),printing=number(graphicPrintMinutesValue(sheet)),cutting=number(sheet.cutMinutes??''),manual=number(sheet.minutes);
 const sheets=Number.isSafeInteger(quantity)&&quantity>0&&Number.isSafeInteger(capacity)&&capacity>0?Math.ceil(quantity/capacity):null;
 const printTotal=sheets!==null&&Number.isFinite(printing)&&printing>0?sheets*printing:null;
 const cutTotal=sheets!==null&&Number.isFinite(cutting)&&cutting>0?sheets*cutting:null;
 const machineTotal=printTotal!==null&&cutTotal!==null?printTotal+cutTotal:null;
 const manualTotal=sheets!==null&&Number.isFinite(manual)&&manual>=0?sheets*manual:null;
 const totalMinutes=machineTotal!==null&&manualTotal!==null?machineTotal+manualTotal:null;
 const days=totalMinutes!==null&&validQuoteHoursPerWorkday(hoursPerWorkday)?Math.ceil(totalMinutes/(hoursPerWorkday*60)):null;
 return {sheets,printing,cutting,printTotal,cutTotal,machineTotal,manualTotal,totalMinutes,days};
}
export const defaultQuoteHoursPerWorkday=8;

export function validQuoteHoursPerWorkday(hours:number){
 return Number.isFinite(hours)&&hours>0&&hours<=24;
}

export function estimateQuoteProduction(quoteQuantity:number,batchQuantity:number,batchMinutes:number,hoursPerWorkday:number){
 if(![quoteQuantity,batchQuantity,batchMinutes].every(value=>Number.isSafeInteger(value)&&value>0))return null;
 if(!validQuoteHoursPerWorkday(hoursPerWorkday))return null;
 const batches=Math.ceil(quoteQuantity/batchQuantity);
 const totalMinutes=batches*batchMinutes;
 const days=Math.ceil(totalMinutes/(hoursPerWorkday*60));
 return Number.isSafeInteger(totalMinutes)&&Number.isSafeInteger(days)?{batches,totalMinutes,days}:null;
}

export function calculate(s:Sheet){
 const graphic=s.mode==='graphic';
 const errors:Record<string,string>={};
 const n:Record<string,number>={};
 if(!s.name.trim())errors.name='Informe o nome do produto.';
 for(const k of ['batch','hours','printerWatts','printerKwh','printerHourly','minutes','labor','loss','commission','payment','tax','fixed','shipping','margin']){
  n[k]=number(s[k as keyof Sheet] as string);
  if(!Number.isFinite(n[k])||n[k]<0)errors[k]='Informe um número válido. Use 0 se não houver custo.';
 }
 if(graphic){
  for(const k of ['cutterWatts','cutterKwh','cutterHourly','cutMinutes','designCost']){n[k]=number(String(s[k as keyof Sheet]??''));if(!Number.isFinite(n[k])||n[k]<0)errors[k]='Informe um número válido (0 se não houver custo).';}
  if(!s.cutterId||!s.cutterName?.trim())errors.cutterId='Selecione a máquina de recorte.';
  else if(s.cutterId===s.printerId)errors.cutterId='Selecione equipamentos diferentes para impressão e recorte.';
  if(n.hours<=0)errors.hours='Informe o tempo de impressão por folha.';
  if(n.cutMinutes<=0)errors.cutMinutes='Informe o tempo de corte por folha.';
  if(!s.supplies.some(item=>!item.quoteLot))errors.supplies='Adicione pelo menos um insumo por folha.';
 }
 if(!s.printerId||!s.printerName.trim())errors.printerId='Selecione a impressora utilizada.';
 if(errors.hours)errors.hours=graphic?'Informe o tempo de impressão por folha em minutos (maior que zero).':'Informe o tempo em horas e minutos, no formato HH:MM (ex.: 04:54).';
 if(!Number.isInteger(n.batch)||n.batch<1)errors.batch='Informe uma quantidade inteira maior que zero.';
 for(const k of ['loss','commission','payment','tax','margin'])if(n[k]>=100)errors[k]='Informe um percentual de 0 a menos de 100%.';
 const rates=(n.commission+n.payment+n.tax)/100;
 const margin=n.margin/100;
 if(rates+margin>=1)errors.margin='Margem + comissão + pagamento + impostos devem somar menos de 100%.';

 let supplies=0,quoteLotCost=0;
 s.supplies.forEach((item,i)=>{
  const quantity=number(item.quantity);
  const costPerUnit=number(item.costPerUnit);
  if(!item.supplyId||!item.name.trim())errors[`s${i}supply`]='Selecione um insumo cadastrado.';
  if(!Number.isFinite(quantity)||quantity<=0)errors[`s${i}quantity`]='Informe uma quantidade maior que zero.';
  if(!Number.isFinite(costPerUnit)||costPerUnit<0)errors[`s${i}cost`]='O valor do insumo precisa ser válido.';
  if(item.quoteLot===true)quoteLotCost+=quantity*costPerUnit;else supplies+=quantity*costPerUnit;
 });

 if(s.price.trim()&&number(s.price)!==0&&(!Number.isFinite(number(s.price))||number(s.price)<0))errors.price='Informe um preço válido ou use 0 quando não houver valor definido.';
 if(s.productionDays.trim()&&number(s.productionDays)!==0&&(!Number.isInteger(number(s.productionDays))||number(s.productionDays)<1))errors.productionDays='Informe uma quantidade inteira de dias ou use 0 quando o prazo estiver a combinar.';
 if(Object.keys(errors).length)return {errors,result:null};
 const parts=[
  ['Insumos',supplies/n.batch],
  ['Reserva de perdas dos insumos',graphic?0:supplies*n.loss/100/n.batch],
  ['Energia',n.hours*n.printerWatts/1000*n.printerKwh/n.batch],
  ['Máquina',n.hours*n.printerHourly/n.batch],
  ['Trabalho manual',n.minutes/60*n.labor/n.batch],
 ] as [string,number][];
 if(graphic){
  parts.push(['Energia de recorte',n.cutMinutes/60*n.cutterWatts/1000*n.cutterKwh/n.batch],['Máquina de recorte',n.cutMinutes/60*n.cutterHourly/n.batch]);
  parts.splice(1,1,['Reserva de perdas da produção',parts.reduce((sum,p)=>sum+p[1],0)*n.loss/100]);
 }
 const unit=parts.reduce((sum,p)=>sum+p[1],0);
 const expenses=n.fixed+n.shipping;
 const suggested=(unit+expenses)/(1-rates-margin);
 const informedPrice=s.price.trim()?number(s.price):0;
 const price=informedPrice>0?informedPrice:null;
 const contribution=price===null?null:price*(1-rates)-unit-expenses;
 if(![unit,suggested,quoteLotCost,...parts.map(p=>p[1])].every(Number.isFinite))return {errors:{batch:'Valores muito grandes para calcular. Revise a ficha.'},result:null};
 return {errors,result:{quoteLotCost,unit,batch:unit*n.batch,parts,suggested:Math.ceil(suggested*100-1e-9)/100,price,contribution,actualMargin:price===null?null:contribution!/price*100,rates,expenses}};
}

function legacySupplies(source:Record<string,unknown>):SupplyUse[]{
 const current=Array.isArray(source.supplies)?source.supplies:[];
 const result=current.filter(item=>item&&typeof item==='object'&&['supplyId','name','quantity','unit','costPerUnit'].every(k=>typeof (item as Record<string,unknown>)[k]==='string')) as SupplyUse[];
 if(Array.isArray(source.materials))source.materials.forEach((item,index)=>{
  if(!item||typeof item!=='object')return;
  const material=item as Record<string,unknown>;
  if(typeof material.name!=='string'||typeof material.grams!=='string'||typeof material.kgPrice!=='string'||!material.name.trim()||!Number.isFinite(number(material.grams))||!Number.isFinite(number(material.kgPrice)))return;
  result.push({supplyId:`legacy-material-${index}`,name:`${material.name} (ficha anterior)`,quantity:material.grams,unit:'g',costPerUnit:(number(material.kgPrice)/1000).toString()});
 });
 const batch=typeof source.batch==='string'?number(source.batch):NaN;
 for(const [key,name] of [['finish','Acabamento (ficha anterior)'],['pack','Embalagem (ficha anterior)']] as const){
  const value=typeof source[key]==='string'?number(source[key] as string):NaN;
  if(Number.isFinite(value)&&value>0&&Number.isFinite(batch)&&batch>0)result.push({supplyId:`legacy-${key}`,name,quantity:String(batch),unit:'un',costPerUnit:String(value)});
 }
 return result.slice(0,50);
}

export function normalizeSheet(v:unknown):Sheet|null{
 if(!v||typeof v!=='object')return null;
 const source=v as Record<string,unknown>;
 const scalarKeys=['name','batch','hours','minutes','labor','loss','commission','payment','tax','fixed','shipping','margin','price'];
 if(!scalarKeys.every(k=>typeof source[k]==='string'))return null;
 const supplies=legacySupplies(source);
 const hasNewPrinter=['printerId','printerName','printerWatts','printerKwh','printerHourly'].every(k=>typeof source[k]==='string');
 const hasLegacyPrinter=['watts','kwh','machine'].every(k=>typeof source[k]==='string')&&Boolean(String(source.watts).trim()||String(source.kwh).trim()||String(source.machine).trim());
 const printer=hasNewPrinter?{
  printerId:source.printerId as string,printerName:source.printerName as string,printerWatts:source.printerWatts as string,printerKwh:source.printerKwh as string,printerHourly:source.printerHourly as string,
 }:hasLegacyPrinter?{
  printerId:'legacy-printer',printerName:'Configuração anterior',printerWatts:source.watts as string,printerKwh:source.kwh as string,printerHourly:source.machine as string,
 }:{printerId:'',printerName:'',printerWatts:'',printerKwh:'',printerHourly:''};
 const productionDays=typeof source.productionDays==='string'?source.productionDays:blank.productionDays;
 const quoteQuantity=typeof source.quoteQuantity==='string'?source.quoteQuantity:'';
 const quoteDiscountType=source.quoteDiscountType==='percent'?'percent':'value';
 const quoteDiscountValue=typeof source.quoteDiscountValue==='string'?source.quoteDiscountValue:'';
 const quoteNotes=typeof source.quoteNotes==='string'?source.quoteNotes:'';
 const printDuration=typeof source.printDuration==='string'?source.printDuration:undefined;
 const quoteDeadlineManual=typeof source.quoteDeadlineManual==='boolean'?source.quoteDeadlineManual:number(productionDays)>0;
 const quoteHoursPerWorkday=typeof source.quoteHoursPerWorkday==='string'?source.quoteHoursPerWorkday:undefined;
 const graphic=source.mode==='graphic'?{mode:'graphic' as const,...Object.fromEntries(['cutterId','cutterName','cutterWatts','cutterKwh','cutterHourly','cutMinutes','designCost'].map(k=>[k,typeof source[k]==='string'?source[k]:''])),graphicPrintProfile:typeof source.graphicPrintProfile==='string'?source.graphicPrintProfile:undefined,graphicCutProfile:typeof source.graphicCutProfile==='string'?source.graphicCutProfile:undefined,graphicPrintMinutes:typeof source.graphicPrintMinutes==='string'?source.graphicPrintMinutes:undefined}:{mode:'3d' as const};
 const normalized=Object.assign({},blank,Object.fromEntries(scalarKeys.map(k=>[k,source[k]])),printer,{supplies,productionDays,quoteQuantity,quoteNotes,quoteDiscountType,quoteDiscountValue,printDuration,quoteDeadlineManual,quoteHoursPerWorkday},graphic) as Sheet;
 for(const key of ['minutes','labor','loss','commission','payment','tax','fixed','shipping','margin','price','productionDays'] as const)if(!normalized[key].trim())normalized[key]='0';
 return normalized;
}

export function validSheet(v:unknown):v is Sheet{return normalizeSheet(v)!==null;}

/** Quote graphics by complete sheets, not fractional production batches. */
export function calculateGraphicQuote(s:Sheet,quantity:number){
 if(s.mode!=='graphic'||!Number.isSafeInteger(quantity)||quantity<1)return null;
 const {result}=calculate(s);
 const capacity=number(s.batch);
 const design=number(s.designCost??'');
 const margin=number(s.margin)/100;
 if(!result||!Number.isSafeInteger(capacity)||capacity<1)return null;
 const sheets=Math.ceil(quantity/capacity);
 const cost=sheets*result.batch+design+quantity*result.expenses+result.quoteLotCost;
 const base=sheets*result.batch+quantity*result.expenses;
 const denominator=1-result.rates-margin;
 // Existing whole-quote supplies remain a single, unmarked-up surcharge.
 const suggestedCents=Math.ceil((base+design)/denominator*100-1e-9)+Math.round(result.quoteLotCost*100);
 const manualCents=result.price===null?null:Math.round((quantity*result.price+design/denominator)*100)+Math.round(result.quoteLotCost*100);
 const totalCents=manualCents??suggestedCents;
 if(![sheets,sheets*capacity,suggestedCents,totalCents].every(Number.isSafeInteger)||!Number.isFinite(cost))return null;
 return {sheets,capacity:sheets*capacity,cost,design,suggestedCents,totalCents};
}

/** Existing 3D pricing and complete-sheet graphics pricing in one multi-item quote. */
export function quoteItemCents(sheet:Sheet,quantity:number):number|null{
 if(!Number.isSafeInteger(quantity)||quantity<1)return null;
 if(sheet.mode==='graphic')return calculateGraphicQuote(sheet,quantity)?.totalCents??null;
 const {result}=calculate(sheet);
 if(!result)return null;
 const cents=quantity*Math.round((result.price??result.suggested)*100)+Math.round(result.quoteLotCost*100);
 return Number.isSafeInteger(cents)&&cents>=0?cents:null;
}
