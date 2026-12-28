import assert from 'node:assert/strict';
import {blank,calculate,calculateGraphicQuote,normalizeSheet,quoteItemCents} from '../lib/pricing.ts';
const graphic={...blank,mode:'graphic',name:'Etiquetas',batch:'36',hours:'0.1',printerId:'epson',printerName:'Vi�va Negra',printerWatts:'100',printerKwh:'1',printerHourly:'4',cutterId:'brother',cutterName:'ScanNCut',cutterWatts:'100',cutterKwh:'1',cutterHourly:'4',cutMinutes:'6',designCost:'10',minutes:'5',labor:'30',loss:'10',commission:'10',margin:'40',supplies:[{supplyId:'p',name:'Papel',quantity:'1',unit:'un',costPerUnit:'1.5'},{supplyId:'i',name:'Tinta',quantity:'1',unit:'un',costPerUnit:'0.4'},{supplyId:'d',name:'Desgaste',quantity:'1',unit:'un',costPerUnit:'0.3'},{supplyId:'extra',name:'Insumo por lote',quantity:'1',unit:'un',costPerUnit:'2',quoteLot:true}]};
const r=calculate(graphic);assert.equal(r.result?.batch.toFixed(3),'6.072');
const q=calculateGraphicQuote(graphic,150);assert.equal(q.sheets,5);assert.equal(q.capacity,180);assert.equal(q.cost.toFixed(2),'42.36');assert.equal(q.totalCents,8272);assert.equal(quoteItemCents(graphic,150),8272);
assert.equal(calculateGraphicQuote(graphic,36).sheets,1);assert.equal(calculateGraphicQuote(graphic,37).sheets,2);
assert.equal(calculateGraphicQuote(graphic,0),null);assert.equal(calculateGraphicQuote(graphic,1.5),null);assert.equal(calculateGraphicQuote({...graphic,cutterId:'epson'},150),null);assert.equal(calculateGraphicQuote({...graphic,margin:'90'},150),null);assert.equal(calculateGraphicQuote({...graphic,designCost:'-1'},150),null);
assert.equal(normalizeSheet(graphic).mode,'graphic');assert.equal(normalizeSheet(graphic).cutterId,'brother');
const three={...blank,name:'3D',batch:'10',hours:'2',printerId:'a1',printerName:'Hulk',printerWatts:'100',printerKwh:'1',printerHourly:'2',margin:'30',commission:'10',supplies:[{supplyId:'p',name:'PLA',quantity:'10',unit:'g',costPerUnit:'0.12'}]};
assert.equal(calculate(three).result.batch.toFixed(2),'5.40');assert.equal(quoteItemCents(three,10),900);assert.equal(normalizeSheet(three).mode,'3d');
assert.equal(quoteItemCents(three,10)+quoteItemCents(graphic,150),9172);
console.log('OK: 15 assertions; complete sheets, cost/margin, validation, legacy 3D and hybrid total.',q);

