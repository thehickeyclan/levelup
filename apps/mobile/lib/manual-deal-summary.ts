/** Never present an unknown tax amount as a zero or numeric estimate. */
export const destinationTaxNotice='Estimated tax is based on your delivery address. Final applicable tax will be shown before you confirm payment.';
export function manualTaxDisclosure(cents:number|null){
 return cents===null?{label:'Estimated tax',cents:null,notice:destinationTaxNotice}:{label:'Applicable tax',cents,notice:null};
}
export function exactManualTotal(d:{itemCents:number;postageCents:number|null;taxCents:number|null;totalCents:number|null}){
 return d.postageCents!==null&&d.postageCents>0&&d.taxCents!==null&&d.taxCents>=0&&d.totalCents===d.itemCents+d.postageCents+d.taxCents?d.totalCents:null;
}

export type BuyerTaxEstimate={status:'pending'|'estimated';cents:number|null;revision:number;expiresAt?:number};
/** A pending or stale estimate is never the final tax. */
export function buyerTaxEstimateCents(estimate:BuyerTaxEstimate|null,revision:number|undefined,now:number){
 return estimate?.status==='estimated'&&estimate.revision===revision&&typeof estimate.expiresAt==='number'&&estimate.expiresAt>now&&typeof estimate.cents==='number'&&Number.isSafeInteger(estimate.cents)&&estimate.cents>=0?estimate.cents:null;
}

export function manualPreReservationNotice(role:'buyer'|'seller'){
 return role==='seller'?'Shipping is paid by the buyer. You’ll provide a shipping quote based on their location before they pay.':destinationTaxNotice;
}
