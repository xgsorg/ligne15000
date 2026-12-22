'use strict';
let pw='',token='',chats=[],current=null;
const $=id=>document.getElementById(id),esc=s=>String(s).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]));
// Direct reply link from the notification email: ?token=...&conv=...
// Keep the token only for this browser session and strip it from the URL.
try{
 const params=new URLSearchParams(location.search);
 const urlToken=params.get('token'),urlConv=params.get('conv');
 if(urlToken){sessionStorage.setItem('ligne15000_admin_token',urlToken);token=urlToken;}
 else token=sessionStorage.getItem('ligne15000_admin_token')||'';
 if(urlConv){sessionStorage.setItem('ligne15000_admin_conv',urlConv);current=urlConv;}
 else current=sessionStorage.getItem('ligne15000_admin_conv')||null;
 if(urlToken||urlConv)history.replaceState(null,'',location.pathname);
}catch(e){}
async function api(path,opts={}){const r=await fetch(path,{...opts,headers:{'Content-Type':'application/json','x-admin-password':pw,'x-admin-token':token,...(opts.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||r.status);return d;}
async function refresh(){
 const st=await api('/api/admin/stats');$('visits').textContent=st.visits;$('convCount').textContent=st.conversations;
 chats=await api('/api/admin/chats');
 $('list').innerHTML=chats.length?chats.map(c=>{const last=c.messages[c.messages.length-1];return `<button data-id="${c.id}" class="${c.id===current?'on':''}"><b>${new Date(c.updated).toLocaleTimeString('fr-CA')}</b> · ${c.messages.length} message(s)<br>${esc(last?last.text.slice(0,70):'')}</button>`;}).join(''):'<p>Aucune conversation pour le moment.</p>';
 document.querySelectorAll('#list button').forEach(b=>b.onclick=()=>{current=b.dataset.id;try{sessionStorage.setItem('ligne15000_admin_conv',current);}catch(e){}refresh();});
 const c=chats.find(x=>x.id===current);
 if(c)$('msgs').innerHTML=c.messages.map(m=>`<div class="chat-msg ${m.from==='client'?'them':'me'}"><b>${m.from==='client'?'Client':m.from==='admin'?'LIGNE 15000 (vous)':'LIGNE 15000 (robot)'}</b><br>${esc(m.text)}</div>`).join('');
 else if(current)$('msgs').innerHTML='<p>Cette conversation est expirée (2 heures après le dernier message). Choisissez une conversation active à gauche.</p>';
}
let polling=null;
async function enterPanel(){await refresh();$('loginCard').hidden=true;$('panel').hidden=false;if(!polling)polling=setInterval(()=>refresh().catch(()=>{}),3000);}
$('loginBtn').onclick=async()=>{pw=$('pw').value;try{await enterPanel();}catch(e){$('loginErr').textContent=e.message;}};
// Auto-authenticate from the notification-email link (or this session's token).
if(token)enterPanel().catch(()=>{token='';try{sessionStorage.removeItem('ligne15000_admin_token');}catch(e){}$('loginErr').textContent='Lien expiré ou invalide — entrez le mot de passe admin, ou attendez le prochain courriel de notification.';});
$('pw').onkeydown=e=>{if(e.key==='Enter')$('loginBtn').click();};
async function send(){const text=$('reply').value.trim();if(!text||!current)return;$('reply').value='';await api('/api/admin/chats/'+current+'/reply',{method:'POST',body:JSON.stringify({text})});refresh();}
$('sendBtn').onclick=()=>send().catch(e=>alert(e.message));
$('reply').onkeydown=e=>{if(e.key==='Enter')send().catch(err=>alert(err.message));};
