'use strict';
// Promotion/info bubble: round floating button bottom-left (SITE_ANNOUNCEMENT env overrides default text) + live chat widget bottom-right.
(function(){
 const PROMO={fr:'Saison des impôts ouverte — envoyez vos documents en quelques clics, paiement Interac, travail dès réception du paiement.',
 en:'Tax season is open — send your documents in a few clicks, pay by Interac e-Transfer, work starts as soon as payment is received.'};
 let announcement='';
 const promo=document.createElement('div');promo.className='promo-wrap';
 promo.innerHTML=`<div class="promo-bubble" hidden>
  <div class="promo-head"><b>📣 LIGNE 15000</b><button type="button" class="promo-close" aria-label="Fermer / Close">×</button></div>
  <p class="promo-text"></p>
 </div><button type="button" class="promo-fab" aria-label="Information / Promotion" aria-expanded="false">📣</button>`;
 document.body.appendChild(promo);
 const promoBubble=promo.querySelector('.promo-bubble'),promoFab=promo.querySelector('.promo-fab');
 function promoText(){promo.querySelector('.promo-text').textContent=announcement||PROMO[document.documentElement.lang==='en'?'en':'fr'];}
 promoText();
 fetch('/api/config').then(r=>r.json()).then(c=>{if(c.announcement){announcement=c.announcement;promoText();}}).catch(()=>{});
 promoFab.onclick=()=>{promoBubble.hidden=!promoBubble.hidden;promoFab.setAttribute('aria-expanded',String(!promoBubble.hidden));if(!promoBubble.hidden)promoText();};
 promo.querySelector('.promo-close').onclick=()=>{promoBubble.hidden=true;promoFab.setAttribute('aria-expanded','false');};
 ['frBtn','enBtn'].forEach(id=>{const b=document.getElementById(id);if(b)b.addEventListener('click',()=>setTimeout(promoText,0));});
 const T={fr:{title:'💬 LIGNE 15000',sub:'Questions sur nos services, prix ou documents ?',warn:'⚠️ Ne mettez jamais votre NAS dans ce clavardage.',ph:'Écrivez votre question…',send:'Envoyer',hello:'Bonjour ! Posez-moi vos questions sur nos services, prix, documents ou le paiement Interac.',expired:'Conversation expirée. Écrivez un nouveau message.'},
 en:{title:'💬 LIGNE 15000',sub:'Questions about our services, prices or documents?',warn:'⚠️ Never put your SIN in this chat.',ph:'Type your question…',send:'Send',hello:'Hello! Ask me about our services, prices, documents or Interac payment.',expired:'Conversation expired. Type a new message.'}};
 const lang=()=>document.documentElement.lang==='en'?'en':'fr';
 const wrap=document.createElement('div');wrap.className='chat-wrap';
 wrap.innerHTML=`<div class="chat-panel" hidden>
  <div class="chat-head"><b class="chat-title"></b><button type="button" class="chat-close" aria-label="Fermer / Close">×</button></div>
  <p class="chat-sub"></p><p class="chat-warn"></p>
  <div class="chat-msgs" aria-live="polite"></div>
  <form class="chat-form"><label class="hp" aria-hidden="true">Site web<input class="chat-hp" name="website" tabindex="-1" autocomplete="off"></label><input class="chat-input" maxlength="1000" autocomplete="off"><button type="submit" class="chat-send"></button></form>
 </div><button type="button" class="chat-fab" aria-label="Clavardage / Chat">💬</button>`;
 document.body.appendChild(wrap);
 const panel=wrap.querySelector('.chat-panel'),msgs=wrap.querySelector('.chat-msgs'),input=wrap.querySelector('.chat-input');
 let session=null,lastCount=0,poll=null;
 function labels(){const t=T[lang()];wrap.querySelector('.chat-title').textContent=t.title;wrap.querySelector('.chat-sub').textContent=t.sub;wrap.querySelector('.chat-warn').textContent=t.warn;input.placeholder=t.ph;wrap.querySelector('.chat-send').textContent=t.send;}
 function render(list){
  msgs.innerHTML=list.map(m=>`<div class="chat-msg ${m.from==='client'?'me':'them'}">${m.from!=='client'?'<b>LIGNE 15000</b><br>':''}${String(m.text).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]))}</div>`).join('');
  msgs.scrollTop=msgs.scrollHeight;lastCount=list.length;
 }
 function greet(){render([{from:'robot',text:T[lang()].hello}]);}
 labels();greet();
 wrap.querySelector('.chat-fab').onclick=()=>{panel.hidden=!panel.hidden;labels();if(!panel.hidden){input.focus();startPoll();}else stopPoll();};
 wrap.querySelector('.chat-close').onclick=()=>{panel.hidden=true;stopPoll();};
 function startPoll(){stopPoll();poll=setInterval(async()=>{
  if(!session||panel.hidden)return;
  try{const r=await fetch('/api/chat/'+session);if(r.ok){const c=await r.json();if(c.messages.length!==lastCount)render(c.messages);}}catch(e){}
 },3000);}
 function stopPoll(){if(poll)clearInterval(poll);poll=null;}
 wrap.querySelector('.chat-form').onsubmit=async e=>{
  e.preventDefault();const text=input.value.trim();if(!text)return;input.value='';
  try{
   const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session_id:session,message:text,lang:lang(),website:wrap.querySelector('.chat-hp').value})});
   const d=await r.json();if(!r.ok)throw new Error(d.error||'error');
   session=d.session_id;render(d.messages);startPoll();
  }catch(err){render([{from:'robot',text:T[lang()].expired}]);session=null;}
 };
})();
