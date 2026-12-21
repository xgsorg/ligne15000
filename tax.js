'use strict';
// Estimation seulement - taux 2025 approximatifs, pas un calcul certifié ARC/Revenu Québec.
const FED=[[57375,.15],[114750,.205],[177882,.26],[253414,.29],[Infinity,.33]];
const QC=[[53255,.14],[106495,.19],[129590,.24],[Infinity,.2575]];
function bracketTax(income,brackets){let tax=0,prev=0;for(const[limit,rate]of brackets){if(income<=prev)break;tax+=(Math.min(income,limit)-prev)*rate;prev=limit;}return tax;}
function estimate(d){
 const income=Math.max(0,+d.employment_income||0)+Math.max(0,+d.other_income||0);
 const rrsp=Math.max(0,+d.rrsp||0);
 const taxable=Math.max(0,income-rrsp);
 const qpp=Math.min(Math.max(0,income-3500),71300-3500)*0.064;
 const ei=Math.min(income,65700)*0.0164;
 const qpip=Math.min(income,98000)*0.00494;
 let fed=bracketTax(taxable,FED);
 fed-=16129*0.15; // montant personnel de base fédéral 2025 approx
 fed-=(qpp+ei)*0.15;
 fed=Math.max(0,fed);
 let qc=bracketTax(taxable,QC);
 qc-=18571*0.14; // montant personnel de base Québec 2025 approx
 qc-=(qpp+ei+qpip)*0.14;
 qc=Math.max(0,qc);
 const withheld=(+d.tax_withheld||0);
 const total=fed+qc+qpp+ei+qpip;
 const balance=withheld-(fed+qc);
 const r=n=>Math.round(n*100)/100;
 return{income:r(income),taxable:r(taxable),federal_tax:r(fed),quebec_tax:r(qc),qpp:r(qpp),ei:r(ei),qpip:r(qpip),total_deductions:r(total),tax_withheld:r(withheld),estimated_balance:r(balance),type:balance>=0?'remboursement estimé':'solde estimé à payer',disclaimer:'Estimation seulement, pas un calcul certifié ARC/Revenu Québec. Crédits, déductions et situations particulières non inclus.'};
}
module.exports={estimate};
