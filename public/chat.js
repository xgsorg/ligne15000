'use strict';
// Announcement banner (SITE_ANNOUNCEMENT env, empty = hidden) + live chat widget.
(function(){
 fetch('/api/config').then(r=>r.json()).then(c=>{
  if(c.announcement){const b=document.getElementById('announcement');if(b){b.textContent='📣 '+c.announcement;b.hidden=false;}}
 }).catch(()=>{});
 const T={fr:{title:'💬 LIGNE 15000',sub:'Questions sur nos services, prix ou documents ?',warn:'⚠️ Ne mettez jamais votre NAS dans ce clavardage.',ph:'Écrivez votre question…',send:'Envoyer',hello:'Bonjour ! Posez-moi vos questions sur nos services, prix, documents ou le paiement Interac.',expired:'Conversation expirée. Écrivez un nouveau message.'},
 en:{title:'💬 LIGNE 15000',sub:'Questions about our services, prices or documents?',warn:'⚠️ Never put your SIN in this chat.',ph:'Type your question…',send:'Send',hello:'Hello! Ask me about our services, prices, documents or Interac payment.',expired:'Conversation expired. Type a new message.'}};
 const lang=()=>document.documentElement.lang==='en'?'en':'fr';
 const wrap=document.createElement('div');wrap.className='chat-wrap';
 wrap.innerHTML=`<div class="chat-panel" hidden>
  <div class="chat-head"><b class="chat-title"></b><button type="button" class="chat-close" aria-label="Fermer / Close">×</button></div>
  <p class="chat-sub"></p><p class="chat-warn"></p>
  <div class="chat-msgs" aria-live="polite"></div>
  <form class="chat-form"><input class="chat-input" maxlength="1000" autocomplete="off"><button type="submit" class="chat-send"></button></form>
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
   const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({session_id:session,message:text,lang:lang()})});
   const d=await r.json();if(!r.ok)throw new Error(d.error||'error');
   session=d.session_id;render(d.messages);startPoll();
  }catch(err){render([{from:'robot',text:T[lang()].expired}]);session=null;}
 };
})();
