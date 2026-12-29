(function(){
  var btn=document.getElementById('stripePayBtn');
  if(!btn)return;
  btn.addEventListener('click',async function(){
    var amt=parseFloat(document.getElementById('stripeAmount').value);
    var reason=document.getElementById('stripeReason').value.trim();
    var msg=document.getElementById('stripeMsg');
    if(!amt||amt<1){msg.textContent='Entrez le montant exact à payer (minimum 1 $).';return;}
    btn.disabled=true;msg.textContent='Redirection vers Stripe…';
    try{
      var r=await fetch('/api/stripe-checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({amount:amt,reason:reason||'Préparation d\'impôts LIGNE 15000'})});
      var d=await r.json();
      if(d&&d.url){location.href=d.url;return;}
      msg.textContent=(d&&d.error)||'Stripe indisponible pour le moment. Utilisez le virement Interac ci-dessus.';
    }catch(e){msg.textContent='Erreur de connexion. Réessayez ou utilisez le virement Interac.';}
    btn.disabled=false;
  });
})();
