'use strict';
document.getElementById('checkBtn').onclick=async()=>{
 const pw=document.getElementById('pw').value;
 try{const r=await fetch('/api/admin/stats',{headers:{'x-admin-password':pw}});const d=await r.json();
 if(!r.ok)throw new Error(d.error||r.status);
 document.getElementById('visits').textContent=d.visits+' visite(s)';document.getElementById('err').textContent='';
 }catch(e){document.getElementById('err').textContent=e.message;}
};
