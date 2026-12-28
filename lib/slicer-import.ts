import { unzipSync, strFromU8 } from 'fflate';
import type {SupplyUse} from './pricing';

export type FilamentUsage={type:string;grams:number};
export type SlicerPlate={id:string;seconds:number;materials:FilamentUsage[]};
export type SlicerImport={plates:SlicerPlate[];printer:string;warnings:string[]};
const LIMIT=256*1024*1024;
const numeric=(s:unknown)=>typeof s==='string'&&/^\d+(?:\.\d+)?$/.test(s.trim())?Number(s):NaN;

export function materialType(value:string){
 const input=value.trim().toUpperCase();
 const match=input.match(/(?:^|[^A-Z0-9])(PETG|PLA|ABS|ASA|TPU|PVA|HIPS|PA|PC|PET|PCTG|PP)(?=$|[^A-Z0-9])/);
 return match?.[1]??'';
}
export function groupMaterials(materials:FilamentUsage[]):FilamentUsage[]{
 const totals=new Map<string,number>();
 for(const {type,grams} of materials)totals.set(type,(totals.get(type)??0)+grams);
 return [...totals].map(([type,grams])=>({type,grams})).sort((a,b)=>a.type.localeCompare(b.type));
}
export function summarizePlates(plates:SlicerPlate[]){
 return {seconds:plates.reduce((total,p)=>total+p.seconds,0),materials:groupMaterials(plates.flatMap(p=>p.materials))};
}
export function importedSupply(usage:FilamentUsage,supply:{id:string;nome:string;unidade_medida:string;valor_compra:number;quantidade_compra:number}):SupplyUse{
 return {supplyId:supply.id,name:supply.nome,quantity:String(Number((usage.grams/(supply.unidade_medida==='kg'?1000:1)).toFixed(8))),unit:supply.unidade_medida,costPerUnit:String(Number(supply.valor_compra)/Number(supply.quantidade_compra)),quoteLot:false,imported3mf:true};
}
export function mergeImportedSupplies(existing:SupplyUse[],materials:SupplyUse[]){
 const types=new Set(materials.map(item=>materialType(item.name)).filter(Boolean));
 const replace=(item:SupplyUse)=>item.imported3mf===true||materials.some(m=>m.supplyId===item.supplyId)||(!item.quoteLot&&['g','kg'].includes(item.unit)&&types.has(materialType(item.name)));
 return {replaced:existing.filter(replace),supplies:[...existing.filter(item=>!replace(item)),...materials]};
}
function attributes(tag:string){
 return Object.fromEntries([...tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m=>[m[1],m[2]??m[3]]));
}
function projectPrinter(text:string){
 try{const config=JSON.parse(text);return typeof config.printer_model==='string'?config.printer_model:typeof config.printer_settings_id==='string'?config.printer_settings_id:''}catch{return ''}
}
export function readSliceInfo(xml:string):SlicerImport{
 const plates:SlicerPlate[]=[],warnings:string[]=[];
 for(const [i,block] of [...xml.matchAll(/<plate\b[^>]*>([\s\S]*?)<\/plate\s*>/gi)].entries()){
  const meta=Object.fromEntries([...block[1].matchAll(/<metadata\b[^>]*>/gi)].map(tag=>{const a=attributes(tag[0]);return [a.key,a.value]}));
  const id=meta.index||String(i+1),seconds=numeric(meta.prediction);
  const filaments=[...block[1].matchAll(/<filament\b[^>]*>/gi)].map(tag=>{const a=attributes(tag[0]);return {type:materialType(a.type??''),grams:numeric(a.used_g)}});
  const total=filaments.reduce((sum,f)=>sum+f.grams,0),weight=numeric(meta.weight);
  // Never silently omit a positive consumption or estimate an unknown material.
  if(!Number.isFinite(seconds)||seconds<=0||!filaments.length||filaments.some(f=>!Number.isFinite(f.grams)||f.grams<0||(f.grams>0&&!f.type))||total<=0||(Number.isFinite(weight)&&Math.abs(total-weight)>Math.max(.1,weight*.005))){warnings.push(`Mesa ${id}: tempo ou consumo por material incompleto/inconsistente. Não importada.`);continue}
  if(plates.some(p=>p.id===id)){warnings.push(`Mesa ${id}: identificação duplicada. Não importada novamente.`);continue}
  plates.push({id,seconds,materials:groupMaterials(filaments.filter(f=>f.grams>0))});
 }
 return {plates,printer:'',warnings};
}
function duration(value:string){
 const parts=[...value.matchAll(/(\d+)\s*([dhms])\b/gi)];
 return parts.reduce((sum,m)=>sum+Number(m[1])*({d:86400,h:3600,m:60,s:1}[m[2].toLowerCase()]??0),0);
}
export function readGcode(text:string,id='1'):SlicerPlate|null{
 const value=(key:RegExp)=>key.exec(text)?.[1]?.trim()??'';
 const seconds=duration(value(/;\s*total estimated time\s*:\s*([^\n;]+)/i)||value(/^;\s*estimated printing time\s*\(normal mode\)\s*=\s*([^\n;]+)/im));
 const weights=value(/^;\s*filament used\s*\[g\]\s*[:=]\s*([^\n;]+)/im).split(',').map(numeric);
 const types=value(/^;\s*filament_type\s*=\s*([^\n]+)/im).split(';').map(materialType);
 const totalWeight=numeric(value(/^;\s*total filament used\s*\[g\]\s*[:=]\s*([^\n;]+)/im));
 const total=weights.reduce((s,g)=>s+g,0);
 if(!seconds||!Number.isFinite(total)||total<=0||weights.some((g,i)=>g<0||(g>0&&!types[i]))||(Number.isFinite(totalWeight)&&Math.abs(total-totalWeight)>Math.max(.1,totalWeight*.005)))return null;
 return {id,seconds,materials:groupMaterials(weights.flatMap((grams,i)=>grams>0?[{type:types[i],grams}]:[]))};
}
export function parseSlicerFile(name:string,data:Uint8Array):SlicerImport{
 if(data.length>LIMIT)throw new Error('Arquivo acima do limite de 256 MB. Exporte uma mesa por vez.');
 if(/\.gcode$/i.test(name)){
  const text=strFromU8(data),plate=readGcode(text);
  if(!plate)throw new Error('O G-code não contém tempo e consumo em gramas por tipo de material reconhecíveis.');
  return {plates:[plate],printer:/^;\s*printer_model\s*=\s*([^\n;]+)/im.exec(text)?.[1]?.trim()??'',warnings:[]};
 }
 if(!/\.3mf$/i.test(name))throw new Error('Selecione um arquivo .3mf ou .gcode fatiado.');
 let totalSize=0;
 const files=unzipSync(data,{filter:file=>{
  if(!/^metadata\/(?:slice_info\.config|project_settings\.config|plate_\d+\.gcode)$/i.test(file.name))return false;
  totalSize+=file.originalSize;
  if(totalSize>LIMIT)throw new Error('Dados fatiados acima do limite de 256 MB. Exporte uma mesa por vez.');
  return true;
 }});
 const entries=Object.entries(files),find=(name:string)=>entries.find(([path])=>path.toLowerCase()===name)?.[1];
 const slice=find('metadata/slice_info.config'),project=find('metadata/project_settings.config');
 const result=slice?readSliceInfo(strFromU8(slice)):{plates:[],printer:'',warnings:[]} as SlicerImport;
 if(project)result.printer=projectPrinter(strFromU8(project));
 // Use the per-plate summary in preference to G-code, never count both.
 for(const [path,bytes] of entries){
  const id=/^metadata\/plate_(\d+)\.gcode$/i.exec(path)?.[1];
  if(!id||result.plates.some(p=>p.id===id))continue;
  const plate=readGcode(strFromU8(bytes),id);
  if(plate){result.plates.push(plate);result.warnings=result.warnings.filter(w=>!w.startsWith(`Mesa ${id}:`))}
  else if(!result.warnings.some(w=>w.startsWith(`Mesa ${id}:`)))result.warnings.push(`Mesa ${id}: dados de fatiamento não reconhecidos. Não importada.`);
 }
 if(!result.plates.length)throw new Error('Nenhuma mesa com estimativa completa foi encontrada. Fatie o projeto e exporte o arquivo fatiado (.gcode.3mf).');
 result.plates.sort((a,b)=>Number(a.id)-Number(b.id));
 return result;
}
