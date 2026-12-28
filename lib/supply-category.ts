export type SupplyCategory='impressao_3d'|'grafica_rapida'|'ambas';
export const supplyCategories:Record<SupplyCategory,string>={impressao_3d:'Impressão 3D',grafica_rapida:'Gráfica Rápida',ambas:'Ambas'};
export function isSupplyCategory(value:unknown):value is SupplyCategory{
 return typeof value==='string'&&Object.prototype.hasOwnProperty.call(supplyCategories,value);
}
export function isSupplyCompatible(category:SupplyCategory|null|undefined,graphic:boolean){
 // Keep unclassified legacy supplies available until an administrator reviews them.
 return category==null||category==='ambas'||category===(graphic?'grafica_rapida':'impressao_3d');
}
