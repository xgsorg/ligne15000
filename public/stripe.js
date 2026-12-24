'use strict';
(function(){
var btn=document.getElementById('stripePayBtn');
if(!btn)return;
btn.addEventListener('click',async function(){
var msg=document.getElementById('stripeMsg');
var amount=parseFloat(document.getElementById('stripeAmount').value);
var description=document.getElementById('stripeReason').value.trim();
if(!(amount>=1)){msg.textContent='Entrez un montant exact valide (minimum 1 $).';return;}
btn.disabled=true;msg.textContent='Redirection vers Stripe…';
try{
var r=await fetch('/api/stripe-checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({amount:amount,description:description})});
var d=await r.json().catch(function(){return{};});
if(!r.ok||!d.url)throw new Error(d.error||'Stripe non disponible pour le moment. Utilisez le virement Interac ci-dessus.');
window.location.href=d.url;
}catch(e){btn.disabled=false;msg.textContent=e.message;}
});
})();
