'use strict';
const express=require('express'),fs=require('fs'),path=require('path'),multer=require('multer'),crypto=require('crypto');
const {estimate}=require('./tax');
const adminDb=require('./admin-db').createAdminDb({site:'LIGNE 15000',dbUrl:process.env.LIGNE15000_DATABASE_URL||process.env.DATABASE_URL||''});adminDb.init();
const app=express(),PORT=process.env.PORT||3000;
app.set('trust proxy',false); // Client IPs are never read, logged, stored, or emailed.
const PREPARER_EMAIL='ligne15000@outlook.com'; // Dossiers are emailed here only; never stored in the site database.
const SERVICES={individual:{fr:'Particulier',en:'Individual',price:109.23},couple:{fr:'Couple',en:'Couple',price:172.46},student:{fr:'Étudiant',en:'Student',price:86.23},self_employed:{fr:'Travailleur autonome',en:'Self-employed',price:212.70},rental:{fr:'Revenus locatifs',en:'Rental income',price:103.48,addon:true},inactive_corporation:{fr:'Corporation inactive',en:'Inactive corporation',price:281.69},active_corporation:{fr:'Corporation active',en:'Active corporation',price:914.05},summaries_payroll_base:{fr:'Sommaires et paie — Base (1 à 5 employés)',en:'Summaries and payroll — Basic (1 to 5 employees)',price:339.18,price_before_taxes:295,option_fr:'Base',option_en:'Basic',employees_fr:'1 à 5 employés',employees_en:'1 to 5 employees'},summaries_payroll_elevated:{fr:'Sommaires et paie — Élevé (6 à 20 employés)',en:'Summaries and payroll — Advanced (6 to 20 employees)',price:684.10,price_before_taxes:595,option_fr:'Élevé',option_en:'Advanced',employees_fr:'6 à 20 employés',employees_en:'6 to 20 employees'},summaries_payroll_complex:{fr:'Sommaires et paie — Complexe (21 employés et plus / corrections)',en:'Summaries and payroll — Complex (21+ employees / corrections)',price:1144.00,price_before_taxes:995,option_fr:'Complexe',option_en:'Complex',employees_fr:'21 employés et plus / corrections',employees_en:'21+ employees / corrections'},gst_qst:{fr:'TPS/TVQ',en:'GST/QST',price:114.98},consultation_30:{fr:'Consultation 30 minutes',en:'30-minute consultation',price:86.23,price_before_taxes:75,unit_fr:'par 30 minutes',unit_en:'per 30 minutes',note_fr:'Consultation en ligne ou par téléphone; heure confirmée après réception du paiement',note_en:'Online or phone consultation; time confirmed after payment is received'},monthly_bookkeeping:{fr:'Comptabilité mensuelle (par mois)',en:'Monthly bookkeeping (per month)',price:224.20,price_before_taxes:195,unit_fr:'par mois',unit_en:'per month',note_fr:'Prix de départ par mois; premier mois payé avec l\'envoi, mois suivants payés avant le travail du mois',note_en:'Starting price per month; first month paid with submission, following months paid before that month\'s work'},incorporation:{fr:'Incorporation (frais gouvernementaux en sus)',en:'Incorporation (government fees extra)',price:454.15,price_before_taxes:395,unit_fr:'frais gouvernementaux en sus',unit_en:'government fees extra',note_fr:'Frais gouvernementaux en sus, payés avant le dépôt; convention entre actionnaires et avis juridique non inclus',note_en:'Government fees extra, paid before filing; shareholder agreement and legal advice not included'},gov_account_help:{fr:'Service supplémentaire en ligne — Accompagnement ouverture de comptes gouvernementaux (Mon dossier, Mon dossier entreprise, etc.)',en:'Online add-on service — Help opening government accounts (My Account, My Business Account, etc.)',price:68.98,addon:true}};
function paymentFor(d){const s=SERVICES[d.selected_service]||{fr:'Montant libre seulement',en:'Custom amount only',price:0};const rentals=SERVICES[d.selected_service]?Math.max(0,Math.min(100,parseInt(d.rental_properties)||0)):0;const rentalAddon=d.selected_service==='rental'?0:rentals*103.48;const startingTotal=d.selected_service==='rental'?s.price*Math.max(1,rentals):s.price+rentalAddon;const custom=Math.round((parseFloat(d.custom_amount)||0)*100)/100;const reason=String(d.custom_amount_reason||'').trim().slice(0,300);const year=String(d.custom_amount_year||'').trim().slice(0,10);const govHelp=!!d.gov_account_help&&d.selected_service!=='gov_account_help';const govAddon=govHelp?68.98:0;const finalTotal=Math.round((startingTotal+custom+govAddon)*100)/100;const amountToSend=finalTotal;return{service_id:d.selected_service||null,custom_only:!SERVICES[d.selected_service],service_fr:s.fr,service_en:s.en,starting_price:s.price,price_before_taxes:s.price_before_taxes??null,service_unit_fr:s.unit_fr||null,service_unit_en:s.unit_en||null,service_note_fr:s.note_fr||null,service_note_en:s.note_en||null,summaries_payroll_option_fr:s.option_fr||null,summaries_payroll_option_en:s.option_en||null,summaries_payroll_employees_fr:s.employees_fr||null,summaries_payroll_employees_en:s.employees_en||null,quote_required:false,rental_properties:rentals,rental_addon:Math.round(rentalAddon*100)/100,starting_total_taxes_included:Math.round(startingTotal*100)/100,gov_account_help:govHelp||d.selected_service==='gov_account_help',gov_account_help_price:68.98,gov_account_help_addon:govAddon,custom_amount:custom,custom_amount_reason:reason,custom_amount_year:year,final_total_taxes_included:finalTotal,amount_to_send_interac:amountToSend,taxes_included:true,tax_rate:0.14975,method:'Interac e-Transfer',interac_email:'ligne15000@outlook.com',autodeposit:true,note:'Nom complet + service choisi + raison/année du montant supplémentaire / Full name + selected service + reason/year for additional amount',rule:'Paiement en même temps que les documents; travail dès réception; seuls les services payés sont effectués. / Payment with documents; work starts on receipt; only paid services are provided.'};}

// --- Mandatory identity: main submission always; government-account box too when selected ---
const formatSin=v=>{const d=String(v||'').replace(/\D/g,'');return d.length===9?`${d.slice(0,3)}-${d.slice(3,6)}-${d.slice(6)}`:d;};
function validateIdentity(d){
 const sin=String(d.sin||'').replace(/\D/g,'');
 if(!/^\d{9}$/.test(sin))return'NAS complet requis (9 chiffres) / Full SIN required (9 digits)';
 const dob=String(d.date_of_birth||'').trim();const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
 const dt=m?new Date(Date.UTC(+m[1],+m[2]-1,+m[3])):null;
 if(!dt||dt.getUTCFullYear()!==+m[1]||dt.getUTCMonth()!==+m[2]-1||dt.getUTCDate()!==+m[3]||+m[1]<1900||dt.getTime()>Date.now())return'Date de naissance valide requise / Valid date of birth required';
 const address=String(d.address||'').trim(),city=String(d.city||'').trim(),province=String(d.province||'').trim();
 let postal=String(d.postal_code||'').trim().toUpperCase().replace(/[\s-]+/g,'');
 if(address.length<5||!city||!province||!/^[A-Z]\d[A-Z]\d[A-Z]\d$/.test(postal))return'Adresse complète inscrite à votre dossier gouvernemental requise (numéro et rue, ville, province, code postal valide) / Full address listed in your government file required (number and street, city, province, valid postal code)';
 postal=postal.slice(0,3)+' '+postal.slice(3);
 Object.assign(d,{sin:formatSin(sin),date_of_birth:dob,address,city,province,postal_code:postal,full_address:`${address}, ${city}, ${province} ${postal}`});
 return null;
}
function validateGovIdentity(d){
 if(!(d.gov_account_help||d.selected_service==='gov_account_help'))return null;
 const g={sin:d.gov_sin,date_of_birth:d.gov_date_of_birth,address:d.gov_address,city:d.gov_city,province:d.gov_province,postal_code:d.gov_postal_code};
 const err=validateIdentity(g);
 if(err)return'Comptes gouvernementaux : NAS complet (9 chiffres), date de naissance et adresse complète inscrite à votre dossier gouvernemental obligatoires dans la case du service / Government accounts: full SIN (9 digits), date of birth and full address listed in your government file required in the service box';
 Object.assign(d,{gov_sin:g.sin,gov_date_of_birth:g.date_of_birth,gov_address:g.address,gov_city:g.city,gov_province:g.province,gov_postal_code:g.postal_code,gov_full_address:g.full_address});
 return null;
}


// --- Security hardening -------------------------------------------------
// Raw client IPs are NEVER stored, logged or emailed. For rate limiting /
// intrusion detection only, the address is immediately turned into an HMAC
// hash with a random per-process salt; only that hash is kept, in memory,
// for a few minutes, then it expires. Restarting the server wipes it all.
app.disable('x-powered-by');
app.use((req,res,next)=>{
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'self'; frame-ancestors 'none'; object-src 'none'");
 res.setHeader('Strict-Transport-Security','max-age=31536000; includeSubDomains');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
 res.setHeader('Cross-Origin-Opener-Policy','same-origin');
 res.setHeader('Cross-Origin-Resource-Policy','same-origin');
 res.setHeader('X-Permitted-Cross-Domain-Policies','none');
 if(req.path.startsWith('/api/')||req.path.startsWith('/admin'))res.setHeader('Cache-Control','no-store');
 next();
});
const RATE_SALT=crypto.randomBytes(32);
function clientKey(req){
 // Rightmost X-Forwarded-For entry is the one appended by the hosting proxy
 // (leftmost entries can be spoofed by the client). The raw value lives only
 // in this local variable long enough to hash it; it is never kept.
 const xff=String(req.headers['x-forwarded-for']||'').split(',').map(v=>v.trim()).filter(Boolean);
 const raw=xff.length?xff[xff.length-1]:(req.socket&&req.socket.remoteAddress)||'unknown';
 return crypto.createHmac('sha256',RATE_SALT).update(raw).digest('hex');
}
const rateBuckets=new Map(),suspiciousByKey=new Map(),blockedUntil=new Map(),adminFails=new Map();
let lastSecurityAlertAt=0;
const SECURITY_GENERIC={error:'Requête refusée pour des raisons de sécurité. / Request refused for security reasons.'};
function pruneSecurityMaps(){
 const now=Date.now();
 for(const[k,v]of rateBuckets)if(now>v.resetAt)rateBuckets.delete(k);
 for(const[k,arr]of suspiciousByKey){const kept=arr.filter(t=>now-t<10*60*1000);if(kept.length)suspiciousByKey.set(k,kept);else suspiciousByKey.delete(k);}
 for(const[k,until]of blockedUntil)if(now>until)blockedUntil.delete(k);
 for(const[k,v]of adminFails)if(now>v.lockUntil&&now-v.lastAt>15*60*1000)adminFails.delete(k);
}
setInterval(pruneSecurityMaps,60*1000).unref();
// Intrusion alert to King: event type + count only. No IP, no client data,
// no message content, no path. At most one email per hour.
async function alertSecurity(type,count){
 const now=Date.now();
 if(now-lastSecurityAlertAt<60*60*1000)return;
 lastSecurityAlertAt=now;
 if(!emailConfigured())return;
 try{
  await deliverEmail({
   subject:'LIGNE 15000 — Alerte sécurité / Security alert',
   text:['Activité suspecte détectée sur le site LIGNE 15000 et bloquée temporairement.',
   `Type d'événement : ${type}`,`Nombre d'événements suspects (10 dernières minutes) : ${count}`,
   `Heure : ${new Date(now).toISOString()}`,'',
   'Aucune adresse IP et aucune donnée client ne sont conservées ni incluses dans cette alerte.',
   'Le blocage temporaire dure 30 minutes. Aucune action requise si le site fonctionne normalement.'].join('\n')});
 }catch(e){/* never let alerting break the site; nothing sensitive is logged */}
}
function recordSuspicious(req,type){
 const key=clientKey(req),now=Date.now();
 const arr=(suspiciousByKey.get(key)||[]).filter(t=>now-t<10*60*1000);
 arr.push(now);suspiciousByKey.set(key,arr);
 if(arr.length>=5){
  blockedUntil.set(key,now+30*60*1000); // temporary block of the hashed key only
  alertSecurity(type,arr.length).catch(()=>{});
 }
 return arr.length;
}
function isBlocked(req){const until=blockedUntil.get(clientKey(req));return !!(until&&Date.now()<until);}
app.use((req,res,next)=>{
 if(req.path.startsWith('/api/')&&isBlocked(req))
  return res.status(429).json({error:'Trop de requêtes suspectes. Réessayez plus tard. / Too many suspicious requests. Try again later.'});
 // Probe paths for known attack targets (env files, admin panels of other CMS…)
 let p=req.path;try{p=decodeURIComponent(p);}catch(e){}
 if(/(^|\/)(\.env|\.git|\.aws|wp-admin|wp-login|phpmyadmin|xmlrpc\.php|config\.php|etc\/passwd)/i.test(p)||/\.(php|asp|aspx|jsp|cgi|sh)$/i.test(p)){
  recordSuspicious(req,'path_probe');
  return res.status(404).json({error:'Introuvable / Not found'});
 }
 next();
});
function rateLimit(bucket,max,windowMs){
 return (req,res,next)=>{
  const key=bucket+':'+clientKey(req),now=Date.now();
  let b=rateBuckets.get(key);
  if(!b||now>b.resetAt){b={count:0,resetAt:now+windowMs};rateBuckets.set(key,b);}
  b.count++;
  if(b.count>max){
   recordSuspicious(req,'rate_limit');
   res.setHeader('Retry-After',String(Math.max(1,Math.ceil((b.resetAt-now)/1000))));
   return res.status(429).json({error:'Trop de requêtes. Attendez un moment puis réessayez. / Too many requests. Wait a moment and try again.'});
  }
  next();
 };
}
// Common attack patterns. Deliberately specific so normal French/English tax
// notes (apostrophes, "select", amounts…) are not refused.
const ATTACK_PATTERNS=[
 /<\s*(script|iframe|object|embed|svg|math|form|base|meta|link)\b/i,
 /<[^>]+\bon\w+\s*=/i,
 /\b(javascript|vbscript)\s*:/i,
 /data\s*:\s*text\/html/i,
 /\bunion\s+(all\s+)?select\b/i,
 /\bselect\b[^;]{0,200}\bfrom\b/i,
 /\b(insert\s+into|drop\s+table|delete\s+from|truncate\s+table|alter\s+table)\b/i,
 /\bupdate\b[^;]{0,120}\bset\b/i,
 /('\s*or\s*'?\d+'?\s*=\s*'?\d+|'\s*or\s*'[^']*'\s*=\s*')/i,
 /;\s*(drop|delete|insert|update|select)\b/i,
 /\b(xp_cmdshell|information_schema|pg_sleep|benchmark\s*\(|sleep\s*\(\s*\d)/i,
 /(\.\.[\/\\]|%2e%2e|\/etc\/passwd|boot\.ini)/i,
 /;\s*(rm|curl|wget|bash|sh|powershell|cmd)\b/i,
 /\|\s*(bash|sh|powershell)\b/i,
 /<\?php/i,
];
function containsAttack(value,depth){
 if(depth>8)return true;
 if(typeof value==='string'){
  if(value.includes('\0'))return true;
  let decoded=value;try{decoded=decodeURIComponent(value);}catch(e){}
  return ATTACK_PATTERNS.some(re=>re.test(value)||re.test(decoded));
 }
 if(Array.isArray(value))return value.some(v=>containsAttack(v,depth+1));
 if(value&&typeof value==='object'){
  for(const[k,v]of Object.entries(value)){
   if(k==='__proto__'||k==='constructor'||k==='prototype')return true;
   if(containsAttack(k,depth+1)||containsAttack(v,depth+1))return true;
  }
 }
 return false;
}
function rejectAttack(req,res,value){
 if(!containsAttack(value,0))return false;
 recordSuspicious(req,'attack_pattern');
 res.status(400).json(SECURITY_GENERIC);
 return true;
}
function honeypotTripped(req,res,obj){
 const v=obj&&(obj.website_url||obj.website||obj.company_website);
 if(!v||!String(v).trim())return false;
 recordSuspicious(req,'honeypot');
 res.status(400).json(SECURITY_GENERIC);
 return true;
}

app.use(express.json({limit:'256kb'}));
app.use(express.urlencoded({extended:false,limit:'32kb'}));
app.use('/api',(req,res,next)=>{if(req.body&&rejectAttack(req,res,req.body))return;next();});
app.use('/api',rateLimit('api',600,10*60*1000));
// Anonymous visit counter: count only, no IP/identity ever stored.
app.use((req,res,next)=>{if(req.method==='GET'&&req.path==='/')incrementVisit();next();});
app.use(express.static(path.join(__dirname,'public'),{dotfiles:'deny',fallthrough:true}));
const DB_URL=process.env.DATABASE_URL||process.env.LIGNE15000_DATABASE_URL;const USE_PG=!!DB_URL;let pool,sqlite;
if(USE_PG){const{Pool}=require('pg');pool=new Pool({connectionString:DB_URL,ssl:/sslmode=require|neon\.tech|railway|render|supabase/.test(DB_URL)?{rejectUnauthorized:false}:undefined});}
else{const{DatabaseSync}=require('node:sqlite');fs.mkdirSync(path.join(__dirname,'data'),{recursive:true});sqlite=new DatabaseSync(process.env.DB_PATH||path.join(__dirname,'data','ligne15000.db'));}
const toPg=s=>{let i=0;return s.replace(/\?/g,()=>'$'+(++i));};
async function q(sql,p=[]){if(USE_PG)return(await pool.query(toPg(sql),p)).rows;const st=sqlite.prepare(sql);return/^\s*SELECT/i.test(sql)?st.all(...p):(st.run(...p),[]);}
// Email-only handling: the tables are kept only so any rows saved by an older
// version are purged on startup. New submissions/documents are never inserted.
async function init(){
 await q(`CREATE TABLE IF NOT EXISTS submissions(id ${USE_PG?'SERIAL PRIMARY KEY':'INTEGER PRIMARY KEY AUTOINCREMENT'},created_at BIGINT,name TEXT,email TEXT,phone TEXT,data TEXT,estimate TEXT,status TEXT DEFAULT 'nouveau',emailed INTEGER DEFAULT 0)`);
 await q(`CREATE TABLE IF NOT EXISTS documents(id ${USE_PG?'SERIAL PRIMARY KEY':'INTEGER PRIMARY KEY AUTOINCREMENT'},submission_id INTEGER,filename TEXT,mime TEXT,size INTEGER,data ${USE_PG?'BYTEA':'BLOB'},created_at BIGINT)`);
 await q('DELETE FROM documents');
 await q('DELETE FROM submissions');
 try{await q('VACUUM');}catch(e){}
 // Visit counter persistence (count only) when DATABASE_URL is present.
 await q('CREATE TABLE IF NOT EXISTS site_counter(id INTEGER PRIMARY KEY,count BIGINT DEFAULT 0)');
 if(USE_PG)await q('INSERT INTO site_counter(id,count) VALUES(1,0) ON CONFLICT(id) DO NOTHING');
 else await q('INSERT OR IGNORE INTO site_counter(id,count) VALUES(1,0)');
 const rows=await q('SELECT count FROM site_counter WHERE id=1');
 if(rows[0])visits=Math.max(visits,Number(rows[0].count)||0);
}
let visits=0;
function incrementVisit(){visits++;adminDb.incVisit();if(USE_PG)q('UPDATE site_counter SET count=? WHERE id=1',[visits]).catch(()=>{});}
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024,files:20,fields:20,fieldSize:256*1024,parts:45}});
const ALLOWED_UPLOAD_EXT=new Set(['pdf','jpg','jpeg','png','gif','webp','heic','heif','xlsx','xls','csv','doc','docx','txt']);
const DANGEROUS_EXT=new Set(['exe','dll','bat','cmd','sh','bash','ps1','vbs','js','mjs','jar','msi','com','scr','html','htm','svg','xml','php','asp','aspx','jsp','py','rb','pl','zip','rar','7z','xlsm','docm','pptm','hta','lnk','reg','wsf','cpl','inf']);
function validUpload(f){
 const name=String(f.originalname||'');
 const parts=name.toLowerCase().split('.');
 const ext=parts.length>1?parts[parts.length-1]:'';
 if(!ALLOWED_UPLOAD_EXT.has(ext))return false;
 if(parts.slice(1,-1).some(p=>DANGEROUS_EXT.has(p)))return false; // double extension, e.g. t4.pdf.exe / t4.exe.pdf
 const b=f.buffer||Buffer.alloc(0);
 if(!b.length)return false;
 const head=b.subarray(0,4096);
 const headText=head.toString('latin1');
 // Executables / scripts / markup are refused whatever the extension says.
 if(b[0]===0x4d&&b[1]===0x5a)return false; // MZ executable
 if(b[0]===0x7f&&headText.startsWith('\x7fELF'))return false;
 if(/^\s*(#!|<\?php|<\s*script|<\s*html|<!doctype\s+html|<\s*svg)/i.test(headText))return false;
 const starts=(...bytes)=>bytes.every((v,i)=>b[i]===v);
 switch(ext){
  case 'pdf':return headText.startsWith('%PDF-');
  case 'jpg':case 'jpeg':return starts(0xff,0xd8,0xff);
  case 'png':return starts(0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a);
  case 'gif':return headText.startsWith('GIF87a')||headText.startsWith('GIF89a');
  case 'webp':return headText.startsWith('RIFF')&&headText.slice(8,12)==='WEBP';
  case 'heic':case 'heif':return headText.slice(4,8)==='ftyp'&&/^(heic|heix|hevc|mif1|mif2|heim|heis|hevm|hevs|avif)/.test(headText.slice(8,12));
  case 'xlsx':case 'docx':return starts(0x50,0x4b,0x03,0x04); // OOXML zip container
  case 'xls':case 'doc':return starts(0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1); // OLE compound file
  case 'csv':case 'txt':{
   if(b.includes(0))return false;
   const text=b.toString('utf8');
   return !/<\s*(script|html|svg|iframe)\b/i.test(text)&&!/^\s*#!/.test(text);
  }
  default:return false;
 }
}
function safeFilename(name){
 const base=String(name||'document').split(/[\\/]/).pop().replace(/[\r\n"]/g,'').trim().slice(0,180);
 return base||'document';
}
const uploadDocs=(req,res,next)=>{
 upload.array('documents',20)(req,res,err=>{
  if(err){
   const tooBig=err.code==='LIMIT_FILE_SIZE'||err.code==='LIMIT_FILE_COUNT'||err.code==='LIMIT_FIELD_VALUE';
   if(tooBig)recordSuspicious(req,'oversized_upload');
   return res.status(tooBig?413:400).json({error:tooBig?'Fichier trop volumineux (10 Mo max chacun) / File too large (10 MB max each)':'Téléversement refusé / Upload refused'});
  }
  const files=req.files||[];
  if(files.reduce((a,f)=>a+(f.size||0),0)>60*1024*1024){
   recordSuspicious(req,'oversized_upload');
   return res.status(413).json({error:'Documents trop volumineux au total / Documents too large in total'});
  }
  if(files.some(f=>!validUpload(f))){
   recordSuspicious(req,'bad_upload');
   return res.status(400).json({error:'Type de document refusé pour des raisons de sécurité (photo, PDF, Excel, CSV ou Word seulement) / Document type refused for security reasons (photo, PDF, Excel, CSV or Word only)'});
  }
  files.forEach(f=>{f.originalname=safeFilename(f.originalname);});
  next();
 });
};

app.get(['/health','/api/health'],(req,res)=>res.json({ok:true,name:'LIGNE 15000',business_name:process.env.STRIPE_BUSINESS_NAME||'LIGNE 15000',stripe_configured:!!process.env.STRIPE_SECRET_KEY,stripe_business_name:process.env.STRIPE_BUSINESS_NAME||'LIGNE 15000',db:USE_PG?'postgres':'sqlite',persistent:false,storage:'email_only',dossiers_stored:false,announcement:process.env.SITE_ANNOUNCEMENT||'',chat:true,netfile:false,email_configured:emailConfigured(),note:'NETFILE/EFILE requires CRA certification'}));
app.post('/api/stripe-checkout',rateLimit('stripe',20,10*60*1000),async(req,res)=>{try{const key=process.env.STRIPE_SECRET_KEY;if(!key)return res.status(503).json({error:'Stripe non configuré / Stripe not configured'});const amount=Math.round((parseFloat((req.body||{}).amount)||0)*100);if(!(amount>=100&&amount<=1000000))return res.status(400).json({error:'Montant invalide / Invalid amount'});const origin=(req.headers['x-forwarded-proto']||req.protocol)+'://'+req.get('host');const p=new URLSearchParams();p.set('mode','payment');p.set('success_url',origin+'/?paiement=stripe-ok');p.set('cancel_url',origin+'/?paiement=annule');p.set('line_items[0][quantity]','1');p.set('line_items[0][price_data][currency]','cad');p.set('line_items[0][price_data][unit_amount]',String(amount));p.set('line_items[0][price_data][product_data][name]',process.env.STRIPE_BUSINESS_NAME||'LIGNE 15000');p.set('line_items[0][price_data][product_data][description]',String((req.body||{}).description||'Préparation d\'impôts LIGNE 15000').slice(0,200));const r=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/x-www-form-urlencoded'},body:p});const d=await r.json().catch(()=>({}));if(!r.ok||!d.url)return res.status(502).json({error:(d.error&&d.error.message)||'Stripe checkout failed'});res.json({url:d.url});}catch(e){res.status(500).json({error:'Stripe checkout failed'});}}); app.get('/api/config',(req,res)=>res.json({announcement:process.env.SITE_ANNOUNCEMENT||'',preparer_email:PREPARER_EMAIL,email_configured:emailConfigured(),storage:'email_only',dossiers_stored:false,services:SERVICES,payment:{method:'Interac e-Transfer',email:'ligne15000@outlook.com',autodeposit:true}}));
app.post('/api/estimate',rateLimit('estimate',60,10*60*1000),(req,res)=>res.json(estimate(req.body||{})));
function derive(d){
 const s=d.slips||{};let inc=+d.employment_income||0,other=+d.other_income||0,wh=+d.tax_withheld||0,rrsp=+d.rrsp||0;
 const num=v=>Math.max(0,parseFloat(v)||0);const sum=(o,ks)=>ks.reduce((a,k)=>a+num(o&&o[k]),0);const r=n=>Math.round(n*100)/100;
 if(s.t4){inc=inc||num(s.t4.box14);wh+=num(s.t4.box22);}
 if(s.rl1){wh+=num(s.rl1.boxE);}
 if(s.t4a){other+=num(s.t4a.amount);wh+=num(s.t4a.tax);}
 if(s.t4e){other+=num(s.t4e.box14)+num(s.t4e.box15)+num(s.t4e.box17);wh+=num(s.t4e.box22);}
 if(s.t5007){other+=num(s.t5007.box10)+num(s.t5007.box11);wh+=num(s.t5007.box22);}
 if(s.t5){other+=num(s.t5.interest)+num(s.t5.eligible_dividends)+num(s.t5.noneligible_dividends)+num(s.t5.capital_gains_dividends)+num(s.t5.dividends);wh+=num(s.t5.tax);}
 const calc={};
 if(s.t2125){const exp=sum(s.t2125,['cogs','advertising','meals','insurance','interest','office','rent','salaries','supplies','professional','travel','vehicle','phone_internet','other_expenses']);calc.t2125_net=r(num(s.t2125.revenue)-exp);other+=calc.t2125_net;}
 if(s.self){other+=num(s.self.revenue)-num(s.self.expenses);}
 if(s.t776){const exp=sum(s.t776,['mortgage_interest','property_tax','insurance','maintenance','utilities','condo_fees','management','other_expenses']);calc.t776_net=r(num(s.t776.gross_rent)-exp);other+=calc.t776_net;}
 if(s.capital_gains){calc.capital_gain=r(num(s.capital_gains.proceeds)-num(s.capital_gains.acquisition_cost)-num(s.capital_gains.expenses));calc.taxable_capital_gain=r(Math.max(0,calc.capital_gain)*0.5);other+=calc.taxable_capital_gain;}
 if(s.gstqst){calc.gst_net=r(num(s.gstqst.gst_collected)-num(s.gstqst.gst_itc));calc.qst_net=r(num(s.gstqst.qst_collected)-num(s.gstqst.qst_itr));}
 if(s.t2){const exp=sum(s.t2,['cogs','salaries','rent','professional','insurance','interest','vehicle_travel','office_supplies','other_expenses']);calc.t2_net_before_tax=r(num(s.t2.revenue)-exp);calc.t2_gst_collected=r(num(s.t2.gst_collected));calc.t2_qst_collected=r(num(s.t2.qst_collected));}
 if(s.summary_t4)calc.summary_t4_balance=r(num(s.summary_t4.federal_tax)+num(s.summary_t4.cpp_qpp)+num(s.summary_t4.ei)+num(s.summary_t4.employer_cpp_qpp)+num(s.summary_t4.employer_ei)-num(s.summary_t4.remitted));
 if(s.summary_rl1)calc.summary_rl1_balance=r(num(s.summary_rl1.quebec_tax)+num(s.summary_rl1.qpp)+num(s.summary_rl1.qpip)+num(s.summary_rl1.employer_qpp)+num(s.summary_rl1.employer_qpip)+num(s.summary_rl1.health_contribution)-num(s.summary_rl1.remitted));
 if(s.payroll)calc.payroll_remitted_total=r(num(s.payroll.federal_remitted)+num(s.payroll.quebec_remitted));
 if(s.rrsp)rrsp=rrsp||num(s.rrsp.amount);
 if(s.t5013)calc.t5013_share=r(num(s.t5013.share_income));
 if(s.moving)calc.moving_expenses=r(sum(s.moving,['transport','lodging_meals','temporary_lodging','lease_cancel','other']));
 if(s.workhome)calc.workhome_expenses=r(sum(s.workhome,['rent','utilities','internet','supplies','other']));
 if(s.donations)calc.donations_total=r(num(s.donations.amount));
 if(s.consultation_30)calc.consultation_30_requested=true;
 if(s.monthly_bookkeeping){calc.monthly_bookkeeping_requested=true;calc.monthly_bookkeeping_transactions_per_month=num(s.monthly_bookkeeping.transactions_per_month);calc.monthly_bookkeeping_catchup_months=num(s.monthly_bookkeeping.catchup_months);}
 if(s.incorporation)calc.incorporation_requested=true;
 // Corporation, employer summaries and payroll are intentionally NOT added to the personal estimate.
 return{...d,payment:paymentFor(d),client_type:d.client_type||'individual',employment_income:inc,other_income:other,tax_withheld:wh,rrsp,calculated_sections:calc};
}
function msImapConfigured(){return !!(process.env.MS_CLIENT_ID&&process.env.MS_REFRESH_TOKEN);}
function msGraphConfigured(){return !!(process.env.MS_CLIENT_ID&&process.env.MS_CLIENT_SECRET&&process.env.MS_REFRESH_TOKEN);}
function emailjsConfigured(){return !!(process.env.EMAILJS_PUBLIC_KEY&&process.env.EMAILJS_SERVICE_ID&&process.env.EMAILJS_TEMPLATE_ID);}
function emailConfigured(){return !!(msImapConfigured()||msGraphConfigured()||emailjsConfigured()||(process.env.MAILJET_API_KEY&&process.env.MAILJET_SECRET_KEY)||process.env.RESEND_API_KEY||process.env.BREVO_API_KEY||process.env.SMTP_HOST);}
function mailTransport(){
 const nodemailer=require('nodemailer');
 return nodemailer.createTransport({host:process.env.SMTP_HOST,port:+(process.env.SMTP_PORT||587),secure:process.env.SMTP_SECURE==='true',connectionTimeout:20000,greetingTimeout:20000,socketTimeout:20000,auth:process.env.SMTP_USER?{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}:undefined});
}
// --- Professional HTML email -------------------------------------------------
// The plain-text dossier stays the fallback (template_params.message); the
// HTML version (template_params.html_message, template body {{{html_message}}})
// parses the same lines into ordered label/value tables: client first, then
// service/payment highlighted, then slip/estimate details (JSON flattened
// into rows, never raw JSON), then the documents list. Everything is escaped.
function escapeHtml(v){
 return String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  .replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}
function humanizeKey(k){
 const upper={t4:'T4',t4a:'T4A',t5:'T5',t2:'T2',t2125:'T2125',t776:'T776',rl1:'RL-1',rl31:'RL-31',rl3:'RL-3',rl24:'RL-24',rl8:'RL-8',t2202:'T2202',gst:'TPS',qst:'TVQ',itc:'CTI',itr:'RTI',cpp:'RPC',qpp:'RRQ',ei:'AE',qpip:'RQAP',net:'net',box:'case'};
 return String(k).split('_').map(w=>{
  if(upper[w.toLowerCase()])return upper[w.toLowerCase()];
  const box=/^box(.+)$/i.exec(w);if(box)return'Case '+box[1].toUpperCase();
  return w.charAt(0).toUpperCase()+w.slice(1);
 }).join(' ');
}
function flattenJsonRows(value,prefix,rows){
 if(value===null||value===undefined||value===''){rows.push({label:prefix,value:'—'});return;}
 if(Array.isArray(value)){
  if(!value.length){rows.push({label:prefix,value:'—'});return;}
  value.forEach((v,i)=>flattenJsonRows(v,prefix?prefix+' '+(i+1):String(i+1),rows));return;
 }
 if(typeof value==='object'){
  const entries=Object.entries(value);
  if(!entries.length){rows.push({label:prefix,value:'—'});return;}
  for(const[k,v]of entries)flattenJsonRows(v,prefix?prefix+' › '+humanizeKey(k):humanizeKey(k),rows);
  return;
 }
 rows.push({label:prefix,value:String(value)});
}
function parseEmailSections(text){
 const sections=[];let current={title:'Détails',rows:[]};sections.push(current);
 const lines=String(text||'').split(/\r?\n/);
 for(let i=0;i<lines.length;i++){
  const line=lines[i].trim();
  if(!line)continue;
  if(line.startsWith('{')||line.startsWith('[')){
   // Pretty-printed JSON block (slips / calculated sections / estimate):
   // collect until braces balance, then flatten into ordered rows.
   let block=line,depth=0,inStr=false,esc=false;
   const scan=s=>{for(const ch of s){if(esc){esc=false;continue;}if(ch==='\\'){esc=true;continue;}
    if(ch==='"')inStr=!inStr;else if(!inStr&&(ch==='{'||ch==='['))depth++;else if(!inStr&&(ch==='}'||ch===']'))depth--;}};
   scan(line);
   while(depth>0&&i+1<lines.length){i++;block+='\n'+lines[i];scan(lines[i]);}
   try{flattenJsonRows(JSON.parse(block),'',current.rows);}
   catch(e){current.rows.push({label:'Données',value:block});}
   continue;
  }
  if(/^https?:\/\/\S+$/.test(line)){current.rows.push({label:'Lien',value:line,link:true});continue;}
  const m=/^([^:]{2,110}):\s*(.*)$/.exec(line);
  if(m&&!/https?$/i.test(m[1].trim())){
   const label=m[1].trim(),value=m[2].trim();
   if(!value){current={title:label,rows:[]};sections.push(current);continue;}
   current.rows.push({label,value});continue;
  }
  if(!current.rows.length&&sections.length===1&&current.title==='Détails'){
   current.title=line;continue; // e.g. "Nouvelle demande LIGNE 15000"
  }
  current.rows.push({label:'',value:line});
 }
 return sections.filter(s=>s.rows.length);
}
const CLIENT_LABEL=/^(nom|courriel|téléphone|telephone|nas complet|date de naissance|adresse complète|province|année|annee|type de client)/i;
const PAYMENT_LABEL=/^(service choisi|option sommaires|prix de départ|service supplémentaire|comptes gouvernementaux|montant supplémentaire|total final|montant exact à envoyer|paiement|règle)/i;
const HIGHLIGHT_LABEL=/^(service choisi|total final|montant exact à envoyer)/i;
function renderEmailRows(rows){
 return rows.map((r,i)=>{
  const hot=HIGHLIGHT_LABEL.test(r.label);
  const bg=hot?'#e7f6ec':(i%2?'#f4f7fb':'#ffffff');
  let value=escapeHtml(r.value||'—').replace(/\n/g,'<br>');
  if(r.link)value=`<a href="${escapeHtml(r.value)}" style="color:#0b5fa5;font-weight:bold;">Ouvrir le lien</a>`;
  else if(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.value))value=`<a href="mailto:${escapeHtml(r.value)}" style="color:#0b5fa5;">${value}</a>`;
  const valueStyle=hot?'color:#0a6b35;font-weight:bold;font-size:16px;':'color:#1a2733;';
  if(!r.label)return `<tr><td colspan="2" style="padding:10px 14px;background:${bg};border-bottom:1px solid #dde5ee;font-size:14px;line-height:1.5;${valueStyle}">${value}</td></tr>`;
  return `<tr><td style="padding:9px 14px;background:${bg};border-bottom:1px solid #dde5ee;width:38%;vertical-align:top;font-size:13px;font-weight:bold;color:#33506e;">${escapeHtml(r.label)}</td>`+
   `<td style="padding:9px 14px;background:${bg};border-bottom:1px solid #dde5ee;vertical-align:top;font-size:14px;line-height:1.5;word-break:break-word;${valueStyle}">${value}</td></tr>`;
 }).join('');
}
function renderEmailSection(title,rows){
 if(!rows.length)return '';
 return `<h2 style="margin:22px 0 0;padding:9px 14px;background:#0b3d66;color:#ffffff;font-size:14px;letter-spacing:.4px;text-transform:uppercase;border-radius:8px 8px 0 0;">${escapeHtml(title)}</h2>`+
  `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;border:1px solid #dde5ee;border-top:none;">${renderEmailRows(rows)}</table>`;
}
function buildHtmlEmail(subject,text,attachments,skipped){
 const parsed=parseEmailSections(text);
 const client=[],payment=[],details=[],extraSections=[];
 let documentsCount=null;
 parsed.forEach((section,idx)=>{
  if(idx>0){extraSections.push(section);return;}
  for(const row of section.rows){
   if(/^documents joints$/i.test(row.label)){documentsCount=row.value;continue;}
   if(CLIENT_LABEL.test(row.label))client.push(row);
   else if(PAYMENT_LABEL.test(row.label))payment.push(row);
   else details.push(row);
  }
 });
 const files=attachments||[],skippedNames=new Set((skipped||[]).map(f=>f.filename));
 const docRows=[];
 if(documentsCount!==null)docRows.push({label:'Nombre de documents',value:documentsCount});
 files.forEach((f,i)=>{
  const kb=Math.max(1,Math.round(Buffer.from(f.content).length/1024));
  docRows.push({label:'Document '+(i+1),
   value:f.filename+' ('+kb+' Ko)'+(skippedNames.has(f.filename)?' — ⚠️ TROP GROS, NON JOINT : demander au client de le renvoyer':'')});
 });
 if(files.length&&!docRows.some(r=>r.label.startsWith('Document')))
  docRows.push({label:'Pièces jointes',value:files.map(f=>f.filename).join(', ')});
 const when=new Date().toLocaleString('fr-CA',{timeZone:'America/Toronto',dateStyle:'full',timeStyle:'short'});
 let body='';
 body+=renderEmailSection('👤 Client',client);
 body+=renderEmailSection('💳 Service et paiement',payment);
 body+=renderEmailSection('📋 Détails',details);
 for(const s of extraSections)body+=renderEmailSection('🧾 '+s.title,s.rows);
 body+=renderEmailSection('📎 Documents',docRows);
 if(!body)body=renderEmailSection('📋 Détails',[{label:'',value:String(text||'')}]);
 return `<div style="margin:0;padding:24px 12px;background:#eef3f8;font-family:Arial,Helvetica,sans-serif;">`+
  `<div style="max-width:680px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #d7e1ec;">`+
  `<div style="background:#0b3d66;padding:22px 24px;border-bottom:5px solid #1db954;">`+
  `<div style="color:#ffffff;font-size:26px;font-weight:bold;letter-spacing:1px;">LIGNE <span style="color:#1db954;">15000</span></div>`+
  `<div style="color:#cfe2f2;font-size:14px;margin-top:6px;line-height:1.5;">${escapeHtml(subject)}</div>`+
  `<div style="color:#8fb4d4;font-size:12px;margin-top:4px;">Reçu le ${escapeHtml(when)} (heure de Toronto)</div></div>`+
  `<div style="padding:4px 20px 22px;">${body}</div>`+
  `<div style="padding:14px 24px;background:#f4f7fb;border-top:1px solid #dde5ee;color:#5b7186;font-size:12px;line-height:1.6;">`+
  `Dossier transmis par courriel seulement — rien n'est conservé sur le site. Répondez à ce courriel pour écrire directement au client.`+
  `</div></div></div>`;
}
// --- Outlook IMAP APPEND ----------------------------------------------------
// Public-client OAuth (no client secret): MS_CLIENT_ID + MS_REFRESH_TOKEN
// with scope IMAP.AccessAsUser.All. The full MIME message (professional
// HTML + real clickable attachments) is APPENDed straight into the
// ligne15000@outlook.com INBOX over imap-mail.outlook.com:993 (TLS,
// XOAUTH2). Minimal IMAP client on node:net/node:tls — no new dependency.
// MS_IMAP_HOST / MS_IMAP_PORT / MS_IMAP_TLS=false exist only so tests can
// point at a fake IMAP server; production defaults are Outlook over TLS.
function mimeEncodeWord(value){
 const bytes=Buffer.from(String(value||''),'utf8');
 if(!bytes.length)return '';
 const words=[];
 for(let i=0;i<bytes.length;i+=45)words.push('=?UTF-8?B?'+bytes.subarray(i,i+45).toString('base64')+'?=');
 return words.join('\r\n ');
}
function mimeBase64(buffer){
 return Buffer.from(buffer).toString('base64').replace(/.{1,76}/g,'$&\r\n').replace(/\r\n$/,'');
}
function buildMimeMessage(subject,text,replyTo,attachments){
 const mixed='----=_LIGNE15000_mixed_'+crypto.randomBytes(12).toString('hex');
 const alternative='----=_LIGNE15000_alt_'+crypto.randomBytes(12).toString('hex');
 const validReply=replyTo&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(replyTo)?replyTo:null;
 const lines=[
  'From: LIGNE 15000 <'+PREPARER_EMAIL+'>',
  'To: LIGNE 15000 <'+PREPARER_EMAIL+'>',
  ...(validReply?['Reply-To: <'+validReply+'>']:[]),
  'Subject: '+mimeEncodeWord(subject),
  'Date: '+new Date().toUTCString(),
  'Message-ID: <'+crypto.randomBytes(16).toString('hex')+'@ligne15000>',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="'+mixed+'"',
  '',
  '--'+mixed,
  'Content-Type: multipart/alternative; boundary="'+alternative+'"',
  '',
  '--'+alternative,
  'Content-Type: text/plain; charset=utf-8',
  'Content-Transfer-Encoding: base64',
  '',
  mimeBase64(Buffer.from(String(text||''),'utf8')),
  '--'+alternative,
  'Content-Type: text/html; charset=utf-8',
  'Content-Transfer-Encoding: base64',
  '',
  mimeBase64(Buffer.from(buildHtmlEmail(subject,text,attachments),'utf8')),
  '--'+alternative+'--',
 ];
 for(const f of attachments||[]){
  const filename=safeFilename(f.filename);
  const ascii=filename.replace(/[^\x20-\x7e]/g,'_').replace(/"/g,'');
  const contentType=/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i.test(f.contentType||'')
   ?f.contentType:'application/octet-stream';
  lines.push(
   '--'+mixed,
   'Content-Type: '+contentType+'; name="'+ascii+'"; name*=UTF-8\'\''+encodeURIComponent(filename),
   'Content-Disposition: attachment; filename="'+ascii+'"; filename*=UTF-8\'\''+encodeURIComponent(filename),
   'Content-Transfer-Encoding: base64',
   '',
   mimeBase64(Buffer.from(f.content)),
  );
 }
 lines.push('--'+mixed+'--','');
 return Buffer.from(lines.join('\r\n'),'utf8');
}
async function msImapAccessToken(){
 // Microsoft documents the IMAP scope under outlook.office.com, but some
 // consumer tenants only accept the outlook.office365.com resource. Try
 // the documented scope first, then the office365 variant. Only the HTTP
 // status is ever put in errors — never the token response body.
 const scopes=[
  'https://outlook.office.com/IMAP.AccessAsUser.All offline_access',
  'https://outlook.office365.com/IMAP.AccessAsUser.All offline_access'];
 let lastError=null;
 for(const scope of scopes){
  const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),20000);
  try{
   const r=await fetch(process.env.MS_TOKEN_URL||'https://login.microsoftonline.com/common/oauth2/v2.0/token',{
    method:'POST',signal:ctrl.signal,headers:{'content-type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({client_id:process.env.MS_CLIENT_ID,
     refresh_token:process.env.MS_REFRESH_TOKEN,grant_type:'refresh_token',
     scope}).toString()});
   if(!r.ok)throw new Error('Outlook IMAP token HTTP '+r.status);
   const data=await r.json().catch(()=>null);
   if(!data||!data.access_token)throw new Error('Outlook IMAP token missing');
   return data.access_token;
  }catch(e){lastError=e;}
  finally{clearTimeout(timer);}
 }
 throw lastError||new Error('Outlook IMAP token missing');
}
async function deliverViaOutlookImap(subject,text,replyTo,attachments){
 // Stage tag (token/auth/append) so the caller can log where IMAP failed
 // without logging secrets or any server response content.
 let stage='token',accessToken;
 try{accessToken=await msImapAccessToken();}
 catch(e){e.imapStage=stage;throw e;}
 stage='auth';
 const mime=buildMimeMessage(subject,text,replyTo,attachments);
 const host=process.env.MS_IMAP_HOST||'imap-mail.outlook.com';
 const port=+(process.env.MS_IMAP_PORT||993);
 const useTls=process.env.MS_IMAP_TLS!=='false'&&process.env.MS_IMAP_TLS!=='0';
 const net=require('node:net'),tls=require('node:tls');
 const socket=useTls
  ?tls.connect({host,port,servername:host})
  :net.connect({host,port});
 socket.setTimeout(120000);
 let buffer=Buffer.alloc(0),waiters=[],failure=null;
 const fail=err=>{if(!failure)failure=err;const pending=waiters;waiters=[];pending.forEach(w=>w.reject(failure));};
 socket.on('data',chunk=>{buffer=Buffer.concat([buffer,chunk]);pump();});
 socket.on('error',()=>fail(new Error('Outlook IMAP connection failed')));
 socket.on('timeout',()=>{socket.destroy();fail(new Error('Outlook IMAP timeout'));});
 socket.on('close',()=>fail(new Error('Outlook IMAP connection closed')));
 function tryParseLine(){
  const idx=buffer.indexOf('\r\n');
  if(idx<0)return null;
  const line=buffer.subarray(0,idx).toString('latin1');
  const literal=/\{(\d+)\+?\}$/.exec(line);
  if(!literal){buffer=buffer.subarray(idx+2);return line;}
  // Untagged literal: consume the announced octets (plus trailing CRLF)
  // as part of this response before parsing the next line.
  const size=+literal[1],start=idx+2,end=start+size;
  if(buffer.length<end)return null;
  const content=buffer.subarray(start,end).toString('latin1');
  buffer=buffer.subarray(end);
  if(buffer.subarray(0,2).toString('latin1')==='\r\n')buffer=buffer.subarray(2);
  return line+'\n'+content;
 }
 function pump(){
  while(waiters.length){
   const line=tryParseLine();
   if(line===null)return;
   waiters.shift().resolve(line);
  }
 }
 const readLine=()=>failure?Promise.reject(failure)
  :new Promise((resolve,reject)=>{waiters.push({resolve,reject});pump();});
 const write=data=>new Promise((resolve,reject)=>{
  socket.write(data,err=>err?reject(new Error('Outlook IMAP write failed')):resolve());
 });
 let tagSeq=0;
 async function command(commandText,{onContinuation}={}){
  const tag='A'+String(++tagSeq).padStart(3,'0');
  await write(tag+' '+commandText+'\r\n');
  for(;;){
   const line=await readLine();
   if(line.startsWith('+')){
    if(onContinuation)await onContinuation(line);
    else await write('\r\n'); // e.g. XOAUTH2 error challenge: empty response ends it
    continue;
   }
   if(line.startsWith(tag+' ')){
    if(line.startsWith(tag+' OK'))return line;
    throw new Error('Outlook IMAP command refused');
   }
   if(line.startsWith('* BYE'))throw new Error('Outlook IMAP connection refused');
   // Other untagged responses (CAPABILITY, EXISTS, literals…) are skipped.
  }
 }
 try{
  await new Promise((resolve,reject)=>{
   const onReady=()=>{cleanup();resolve();};
   const onError=()=>{cleanup();reject(new Error('Outlook IMAP connection failed'));};
   const cleanup=()=>{socket.off(useTls?'secureConnect':'connect',onReady);socket.off('error',onError);};
   socket.once(useTls?'secureConnect':'connect',onReady);
   socket.once('error',onError);
  });
  const greeting=await readLine();
  if(!greeting.startsWith('* OK')&&!greeting.startsWith('* PREAUTH'))
   throw new Error('Outlook IMAP greeting refused');
  const authString=Buffer.from(
   'user='+PREPARER_EMAIL+'\x01auth=Bearer '+accessToken+'\x01\x01','utf8').toString('base64');
  await command('AUTHENTICATE XOAUTH2 '+authString);
  stage='append';
  await command('APPEND INBOX {'+mime.length+'}',{
   onContinuation:async()=>{await write(Buffer.concat([mime,Buffer.from('\r\n')]));},
  });
  // Best-effort LOGOUT: the message is already appended, never fail on it.
  try{await Promise.race([command('LOGOUT'),
   new Promise(resolve=>setTimeout(resolve,5000))]);}catch(e){}
 }catch(e){
  e.imapStage=stage;throw e;
 }finally{
  socket.destroy();
 }
}
// Priority: Outlook IMAP APPEND (public client, no secret; real clickable
// attachments in King's inbox), then Microsoft Graph, EmailJS, Mailjet,
// Resend, Brevo HTTPS APIs (Railway blocks outbound SMTP), then SMTP
// fallback. If IMAP fails, delivery falls through to the next configured
// provider instead of erroring. All mail goes to the preparer; replyTo is
// the client when known.
// Attachments: [{filename, content:Buffer, contentType}].
async function deliverEmail({subject,text,replyTo,attachments}){
 if(msImapConfigured()){
  try{
   await deliverViaOutlookImap(subject,text,replyTo,attachments);
   return;
  }catch(e){
   // IMAP is preferred (real clickable attachments) but must not lose the
   // dossier: log only the failing stage (token/auth/append — no secrets,
   // no server content) and fall through to the next configured provider
   // (Graph, then EmailJS, …) instead of failing the submission with 502.
   console.error('email imap failed stage='+((e&&e.imapStage)||'unknown')+' fallback=next_provider');
  }
 }
 if(msGraphConfigured()){
  // Delegated OAuth refresh-token flow for the ligne15000@outlook.com
  // mailbox (Mail.Send). Secrets stay in env vars; only HTTP status is
  // ever put in errors/logs. saveToSentItems:false so the dossier is not
  // duplicated in Sent Items — King keeps/deletes it from his inbox.
  const fetchTimeout=async(url,options)=>{
   const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),20000);
   try{return await fetch(url,{...options,signal:ctrl.signal});}finally{clearTimeout(timer);}
  };
  const tokenRes=await fetchTimeout(process.env.MS_TOKEN_URL||'https://login.microsoftonline.com/common/oauth2/v2.0/token',{
   method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams({client_id:process.env.MS_CLIENT_ID,client_secret:process.env.MS_CLIENT_SECRET,
    refresh_token:process.env.MS_REFRESH_TOKEN,grant_type:'refresh_token',
    scope:'https://graph.microsoft.com/Mail.Send offline_access'}).toString()});
  if(!tokenRes.ok)throw new Error('Microsoft Graph token HTTP '+tokenRes.status);
  const tokenData=await tokenRes.json().catch(()=>null);
  if(!tokenData||!tokenData.access_token)throw new Error('Microsoft Graph token missing');
  const message={subject,
   body:{contentType:'HTML',content:buildHtmlEmail(subject,text,attachments)},
   toRecipients:[{emailAddress:{address:PREPARER_EMAIL,name:'LIGNE 15000'}}]};
  if(replyTo&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(replyTo))
   message.replyTo=[{emailAddress:{address:replyTo}}];
  if(attachments&&attachments.length)
   message.attachments=attachments.map(f=>({'@odata.type':'#microsoft.graph.fileAttachment',
    name:f.filename,contentType:f.contentType||'application/octet-stream',
    contentBytes:Buffer.from(f.content).toString('base64')}));
  const r=await fetchTimeout(process.env.MS_GRAPH_URL||'https://graph.microsoft.com/v1.0/me/sendMail',{
   method:'POST',headers:{Authorization:'Bearer '+tokenData.access_token,'content-type':'application/json'},
   body:JSON.stringify({message,saveToSentItems:false})});
  if(!r.ok)throw new Error('Microsoft Graph sendMail HTTP '+r.status);
  return;
 }
 if(emailjsConfigured()){
  // EmailJS template must use {{subject}} and body {{{html_message}}}
  // (plain-text fallback stays in {{message}}; To Email =
  // ligne15000@outlook.com, Reply-To = {{email}}). Attachments: EmailJS
  // attaches template variables configured as "Attachment" in the template
  // (e.g. {{my_file}}, {{my_file_2}}, ...) when the value is a base64 data
  // URI. Free-plan attachment limit is ~500 KB/file, so larger files are
  // listed by name in the message instead of failing the whole send.
  const maxBytes=+(process.env.EMAILJS_MAX_ATTACHMENT_BYTES||500*1024);
  const files=attachments||[];
  const included=[],skipped=[];
  for(const f of files){(Buffer.from(f.content).length<=maxBytes?included:skipped).push(f);}
  let message=subject+'\n\n'+text;
  if(files.length)message+='\n\nPièces jointes / Attachments: '+files.map(f=>f.filename).join(', ');
  if(skipped.length)message+='\nATTENTION: fichier(s) trop gros pour EmailJS, non joint(s) — demander au client de les renvoyer: '+skipped.map(f=>f.filename).join(', ');
  const validReply=replyTo&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(replyTo)?replyTo:undefined;
  const params={name:'LIGNE 15000',email:validReply||PREPARER_EMAIL,reply_to:validReply||PREPARER_EMAIL,to_email:PREPARER_EMAIL,
   time:new Date().toISOString(),subject,message,html_message:buildHtmlEmail(subject,text,files,skipped)};
  included.forEach((f,i)=>{
   const dataUri='data:'+(f.contentType||'application/octet-stream')+';base64,'+Buffer.from(f.content).toString('base64');
   params[i===0?'my_file':'my_file_'+(i+1)]=dataUri;
  });
  if(included.length)params.attachments=included.map(f=>({name:f.filename,contentType:f.contentType||'application/octet-stream',data:Buffer.from(f.content).toString('base64')}));
  const payload={service_id:process.env.EMAILJS_SERVICE_ID,template_id:process.env.EMAILJS_TEMPLATE_ID,
   user_id:process.env.EMAILJS_PUBLIC_KEY,template_params:params};
  if(process.env.EMAILJS_PRIVATE_KEY)payload.accessToken=process.env.EMAILJS_PRIVATE_KEY;
  const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),20000);
  try{
   const r=await fetch(process.env.EMAILJS_API_URL||'https://api.emailjs.com/api/v1.0/email/send',{method:'POST',signal:ctrl.signal,
    headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
   if(!r.ok)throw new Error('EmailJS HTTP '+r.status);
  }finally{clearTimeout(timer);}
  return;
 }
 if(process.env.MAILJET_API_KEY&&process.env.MAILJET_SECRET_KEY){
  const message={From:{Email:PREPARER_EMAIL,Name:'LIGNE 15000'},To:[{Email:PREPARER_EMAIL,Name:'LIGNE 15000'}],Subject:subject,TextPart:text,HTMLPart:buildHtmlEmail(subject,text,attachments)};
  if(replyTo&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(replyTo))message.ReplyTo={Email:replyTo};
  if(attachments&&attachments.length)message.Attachments=attachments.map(f=>({ContentType:f.contentType||'application/octet-stream',Filename:f.filename,Base64Content:Buffer.from(f.content).toString('base64')}));
  const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),20000);
  try{
   const r=await fetch(process.env.MAILJET_API_URL||'https://api.mailjet.com/v3.1/send',{method:'POST',signal:ctrl.signal,
    headers:{Authorization:'Basic '+Buffer.from(process.env.MAILJET_API_KEY+':'+process.env.MAILJET_SECRET_KEY).toString('base64'),'content-type':'application/json'},
    body:JSON.stringify({Messages:[message]})});
   if(!r.ok)throw new Error('Mailjet HTTP '+r.status);
   // Mailjet can return HTTP 200 with a per-message error status.
   const data=await r.json().catch(()=>null);
   const status=data&&data.Messages&&data.Messages[0]&&data.Messages[0].Status;
   if(status&&status!=='success')throw new Error('Mailjet status '+status);
  }finally{clearTimeout(timer);}
  return;
 }
 if(process.env.RESEND_API_KEY){
  const payload={from:process.env.RESEND_FROM||'LIGNE 15000 <onboarding@resend.dev>',to:[PREPARER_EMAIL],subject,text,html:buildHtmlEmail(subject,text,attachments)};
  if(replyTo&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(replyTo))payload.reply_to=replyTo;
  if(attachments&&attachments.length)payload.attachments=attachments.map(f=>({filename:f.filename,content:Buffer.from(f.content).toString('base64')}));
  const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),20000);
  try{
   const r=await fetch(process.env.RESEND_API_URL||'https://api.resend.com/emails',{method:'POST',signal:ctrl.signal,
    headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'content-type':'application/json'},
    body:JSON.stringify(payload)});
   if(!r.ok)throw new Error('Resend HTTP '+r.status);
  }finally{clearTimeout(timer);}
  return;
 }
 if(process.env.BREVO_API_KEY){
  const payload={sender:{email:PREPARER_EMAIL,name:'LIGNE 15000'},to:[{email:PREPARER_EMAIL}],subject,textContent:text,htmlContent:buildHtmlEmail(subject,text,attachments)};
  if(replyTo&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(replyTo))payload.replyTo={email:replyTo};
  if(attachments&&attachments.length)payload.attachment=attachments.map(f=>({name:f.filename,content:Buffer.from(f.content).toString('base64')}));
  const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),20000);
  try{
   const r=await fetch(process.env.BREVO_API_URL||'https://api.brevo.com/v3/smtp/email',{method:'POST',signal:ctrl.signal,
    headers:{'api-key':process.env.BREVO_API_KEY,'content-type':'application/json',accept:'application/json'},
    body:JSON.stringify(payload)});
   if(!r.ok)throw new Error('Brevo HTTP '+r.status);
  }finally{clearTimeout(timer);}
  return;
 }
 if(!process.env.SMTP_HOST)throw new Error('email_not_configured');
 await mailTransport().sendMail({from:process.env.SMTP_FROM||process.env.SMTP_USER||PREPARER_EMAIL,to:PREPARER_EMAIL,
  replyTo:replyTo||undefined,subject,text,html:buildHtmlEmail(subject,text,attachments),
  attachments:(attachments||[]).map(f=>({filename:f.filename,content:f.content,contentType:f.contentType}))});
}
async function sendEmail(d,est,files){
 if(!emailConfigured())return{emailed:false,reason:'email_not_configured'};
 try{
  const lines=[`Nouvelle demande LIGNE 15000`,`Nom: ${d.name}`,`Courriel: ${d.email}`,`Téléphone: ${d.phone||''}`,`NAS complet: ${formatSin(d.sin)}`,`Date de naissance: ${d.date_of_birth||''}`,`Adresse complète inscrite à votre dossier gouvernemental: ${d.full_address||[d.address,d.city,d.province,d.postal_code].filter(Boolean).join(', ')}`,`Province: ${d.province||''}`,`Année: ${d.tax_year||''}`,`Type de client: ${d.client_type||''}`,`Service choisi: ${d.payment.service_fr} / ${d.payment.service_en}`,`Option sommaires/paie: ${d.payment.summaries_payroll_option_fr?d.payment.summaries_payroll_option_fr+' — '+d.payment.summaries_payroll_employees_fr+' — '+d.payment.price_before_taxes.toFixed(2)+' $ + taxes = '+d.payment.starting_price.toFixed(2)+' $ taxes incluses':'(sans objet)'}`,`Prix de départ taxes incluses: ${d.payment.starting_total_taxes_included.toFixed(2)+' $ taxes incluses'}`,`Détail du service: ${d.payment.price_before_taxes&&!d.payment.summaries_payroll_option_fr?d.payment.price_before_taxes.toFixed(2)+' $ + taxes = '+d.payment.starting_price.toFixed(2)+' $ taxes incluses'+(d.payment.service_unit_fr?' ('+d.payment.service_unit_fr+' / '+d.payment.service_unit_en+')':'')+(d.payment.service_note_fr?' — '+d.payment.service_note_fr+' / '+d.payment.service_note_en:''):'(sans objet)'}`,`Service supplémentaire accompagnement comptes gouvernementaux (Mon dossier, Mon dossier entreprise, etc.): ${d.payment.gov_account_help?'Oui — '+(d.payment.gov_account_help_addon?d.payment.gov_account_help_addon.toFixed(2)+' $ taxes incluses en supplément':'inclus comme service principal (68.98 $ taxes incluses)'):'Non'}`,`${d.payment.gov_account_help?`Comptes gouvernementaux — NAS complet: ${formatSin(d.gov_sin)} | Date de naissance: ${d.gov_date_of_birth||''} | Adresse complète inscrite à votre dossier gouvernemental: ${d.gov_full_address||''}`:'Comptes gouvernementaux — NAS/date de naissance/adresse: (service non choisi)'}`,`Montant supplémentaire exact (taxes incluses, tel qu'inscrit): ${d.payment.custom_amount?d.payment.custom_amount.toFixed(2)+' $':'(aucun)'}${d.payment.custom_amount_reason?' — Raison: '+d.payment.custom_amount_reason:''}${d.payment.custom_amount_year?' — Année concernée: '+d.payment.custom_amount_year:''}`,`Total final taxes incluses: ${d.payment.final_total_taxes_included.toFixed(2)+' $ taxes incluses'}`,`Montant exact à envoyer par Interac: ${d.payment.amount_to_send_interac.toFixed(2)+' $ taxes incluses'}`,`Paiement: Interac à ${d.payment.interac_email} (dépôt automatique), note = nom complet + service + raison/année du montant supplémentaire`,`Règle: ${d.payment.rule}`,'','Feuillets et sections entreprise/corporation/sommaires:',JSON.stringify(d.calculated_sections||{},null,2),'','Feuillets remplis:',JSON.stringify(d.slips||{},null,2),'','Estimation:',JSON.stringify(est,null,2),'',`Notes: ${d.notes||''}`,`Documents joints: ${files.length}`];
  await deliverEmail({replyTo:d.email,subject:`LIGNE 15000 — ${d.name} (${d.payment.service_fr}, ${d.tax_year||''})`,text:lines.join('\n'),attachments:files.map(f=>({filename:f.originalname,content:f.buffer,contentType:f.mimetype}))});
  return{emailed:true};
 }catch(e){console.error('email',e.message);return{emailed:false,reason:'email_error'};}
}
// If email delivery fails, nothing is stored as a fallback: the client must retry.
const EMAIL_FAIL={error:'L\'envoi par courriel a échoué et votre dossier n\'a pas été enregistré sur le site. Réessayez dans quelques minutes ou contactez ligne15000@outlook.com. / Email delivery failed and your file was not stored on this site. Please try again in a few minutes or contact ligne15000@outlook.com.'};
app.post('/api/submissions',rateLimit('submission',10,15*60*1000),uploadDocs,async(req,res)=>{
 if(honeypotTripped(req,res,req.body))return;
 let d={};try{d=JSON.parse(req.body.data||'{}');}catch(e){return res.status(400).json({error:'Données invalides / Invalid data'});}
 if(honeypotTripped(req,res,d))return;
 if(rejectAttack(req,res,d))return;
 delete d.website_url;delete d.website;delete d.company_website;
 if(!d.name||!d.email||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email))return res.status(400).json({error:'Nom et courriel valide requis / Name and valid email required'});
 const identityError=validateIdentity(d)||validateGovIdentity(d);if(identityError)return res.status(400).json({error:identityError});
 const _ca0=parseFloat(d.custom_amount);if(!SERVICES[d.selected_service]&&!(_ca0>0&&String(d.custom_amount_reason||'').trim()))return res.status(400).json({error:'Choisissez un service ou inscrivez un montant libre avec sa raison / Choose a service or enter a custom amount with its reason'});
 if(!d.payment_ack)return res.status(400).json({error:'Confirmation de la règle de paiement requise / Payment rule confirmation required'});
 const ca=parseFloat(d.custom_amount);if(d.custom_amount!==undefined&&d.custom_amount!==''&&(!isFinite(ca)||ca<0||ca>100000))return res.status(400).json({error:'Montant supplémentaire invalide (0 à 100 000 $) / Invalid additional amount (0 to $100,000)'});if(ca>0&&!String(d.custom_amount_reason||'').trim())return res.status(400).json({error:'Raison du montant supplémentaire requise / Reason for additional amount required'});
 if(!d.consent)return res.status(400).json({error:'Consentement requis / Consent required'});
 d=derive(d);const est=estimate(d);
 const files=req.files||[];
 const mail=await sendEmail(d,est,files);
 if(!mail.emailed)return res.status(502).json(EMAIL_FAIL);
 const payRef='LIGNE15000-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,6).toUpperCase();
 await adminDb.recordPayment({reference:payRef,email:d.email,name:d.name,items:d.payment.service_fr+(d.payment.custom_amount?' + montant libre '+d.payment.custom_amount.toFixed(2)+' $':''),totalCents:Math.round(d.payment.final_total_taxes_included*100),currency:'CAD',status:'pending',kind:d.selected_service==='monthly_bookkeeping'?'subscription':'payment'});
 res.json({ok:true,payment:d.payment,payment_reference:payRef,estimate:est,documents:files.length,emailed:true,stored:false,dossier_stored:false,payment_recorded:true,message:'Demande envoyée par courriel au préparateur. Elle n\'est pas conservée sur le site. / Request emailed to the preparer. It is not stored on this site.'});
});

async function sendDocumentEmail(d,files){
 if(!emailConfigured())return{emailed:false,reason:'email_not_configured'};
 try{
  const lines=[`Document(s) supplémentaire(s) — LIGNE 15000 (envoi direct, aucun service/paiement)`,`Nom: ${d.name||'(non indiqué)'}`,`Courriel: ${d.email||'(non indiqué)'}`,`Note: ${d.note||'(aucune)'}`,`Documents joints: ${files.length}`];
  await deliverEmail({replyTo:d.email||undefined,subject:`LIGNE 15000 — Document supplémentaire${d.name?' — '+d.name:''}`,text:lines.join('\n'),attachments:files.map(f=>({filename:f.originalname,content:f.buffer,contentType:f.mimetype}))});
  return{emailed:true};
 }catch(e){console.error('email',e.message);return{emailed:false,reason:'email_error'};}
}
// Standalone document send: forgotten / extra documents, no service or payment required.
app.post('/api/document-send',rateLimit('document-send',10,15*60*1000),uploadDocs,async(req,res)=>{
 if(honeypotTripped(req,res,req.body))return;
 if(rejectAttack(req,res,{name:req.body.name,email:req.body.email,note:req.body.note}))return;
 const name=String(req.body.name||'').trim().slice(0,200);
 const email=String(req.body.email||'').trim().slice(0,200);
 const note=String(req.body.note||'').trim().slice(0,1000);
 if(email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return res.status(400).json({error:'Courriel invalide / Invalid email'});
 const files=req.files||[];
 if(!files.length)return res.status(400).json({error:'Ajoutez au moins un document (photo, PDF, Excel, CSV ou Word) / Add at least one document (photo, PDF, Excel, CSV or Word)'});
 const d={kind:'document_only',name:name||'(sans nom)',email,phone:'',note,lang:req.body.lang==='en'?'en':'fr',client_type:'document_only',selected_service:null,slips:{},payment:null,consent:true};
 const mail=await sendDocumentEmail(d,files);
 if(!mail.emailed)return res.status(502).json(EMAIL_FAIL);
 res.json({ok:true,kind:'document_only',documents:files.length,emailed:true,stored:false,message:'Document(s) envoyé(s) par courriel au préparateur. Ils ne sont pas conservés sur le site. / Document(s) emailed to the preparer. They are not stored on this site.'});
});

// --- Live chat: robot answers ONLY about LIGNE 15000; King can reply as LIGNE 15000.
// Conversations live in memory only (never in DB), auto-expire after 2 hours.
const chats=new Map(),CHAT_TTL=2*60*60*1000;
function cleanChats(){const now=Date.now();for(const[id,c]of chats)if(now-c.updated>CHAT_TTL)chats.delete(id);}
setInterval(cleanChats,5*60*1000).unref();
// King is notified by email and replies from a direct link — no admin password
// to type. The link carries an HMAC token signed with ADMIN_PASSWORD (the
// password itself is never in the link), valid 7 days. Conversations still
// live in memory only and expire 2 hours after the last message, so the link
// only works while the conversation is alive.
const CHAT_NOTIFY_INTERVAL=15*60*1000,ADMIN_TOKEN_TTL=7*24*60*60*1000;
const SITE_URL=(process.env.BASE_URL||'https://ligne15000-production.up.railway.app').replace(/\/+$/,'');
const b64url=b=>Buffer.from(b).toString('base64url');
function makeAdminToken(){
 const pw=process.env.ADMIN_PASSWORD;if(!pw)return null;
 const payload=b64url(JSON.stringify({scope:'admin-chat',exp:Date.now()+ADMIN_TOKEN_TTL}));
 const sig=crypto.createHmac('sha256',pw).update(payload).digest('base64url');
 return payload+'.'+sig;
}
function verifyAdminToken(token){
 const pw=process.env.ADMIN_PASSWORD;if(!pw||!token)return false;
 const parts=String(token).split('.');if(parts.length!==2)return false;
 const expected=crypto.createHmac('sha256',pw).update(parts[0]).digest('base64url');
 const a=Buffer.from(parts[1]),b=Buffer.from(expected);
 if(a.length!==b.length||!crypto.timingSafeEqual(a,b))return false;
 try{const p=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'));
  return p.scope==='admin-chat'&&typeof p.exp==='number'&&p.exp>Date.now();}catch(e){return false;}
}
// At most one notification email per conversation per 15 minutes. The preview
// is the already-masked message (SIN-like numbers replaced with ***).
async function notifyChat(c,safeMessage,isNew){
 if(!emailConfigured()||!process.env.ADMIN_PASSWORD)return false;
 const now=Date.now();
 if(c.lastNotifiedAt&&now-c.lastNotifiedAt<CHAT_NOTIFY_INTERVAL)return false;
 const previous=c.lastNotifiedAt||0;
 c.lastNotifiedAt=now; // claim the slot before awaiting, so bursts send once
 try{
  const link=`${SITE_URL}/admin-chat.html?token=${encodeURIComponent(makeAdminToken())}&conv=${encodeURIComponent(c.id)}`;
  const lines=[
   isNew?'Un client vient de commencer un clavardage sur LIGNE 15000.':'Un client a écrit dans le clavardage LIGNE 15000.',
   '','Message du client :',String(safeMessage).slice(0,500),'',
   'Le robot a déjà répondu. Pour répondre toi-même comme LIGNE 15000, quand tu veux et sans mot de passe, clique ici :',
   link,'',
   'Attention : la conversation est en mémoire seulement et expire 2 heures après le dernier message — le lien fonctionne tant que la conversation est vivante (le lien lui-même est valide 7 jours).'
  ];
  await deliverEmail({subject:'LIGNE 15000 — Nouveau clavardage',text:lines.join('\n')});
  return true;
 }catch(e){console.error('chat notify',e.message);c.lastNotifiedAt=previous;return false;}
}
const norm=t=>String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const has=(t,...ws)=>ws.some(w=>t.includes(w));
function robotReply(raw,lang){
 const t=norm(raw),en=lang==='en'||has(t,'how much','price','hello','hi ','documents','payment','deadline','sin ','send','tax return','what do');
 const R=(fr,enTxt)=>en?enTxt:fr;
 if(/\d[\d -]{7,}\d/.test(raw)&&String(raw).replace(/\D/g,'').length>=9)
  return R("⚠️ Ne mettez jamais votre NAS dans le clavardage. Le NAS complet, la date de naissance et l'adresse complète inscrite à votre dossier gouvernemental se mettent seulement dans le formulaire du site, jamais ici.",
           "⚠️ Never put your SIN in this chat. Your full SIN, date of birth and full address listed in your government file go only in the site form, never here.");
 if(has(t,'bonjour','salut','allo','hello','hi','hey')&&t.length<30)
  return R("Bonjour ! Je suis l'assistant LIGNE 15000. Posez-moi vos questions sur nos services, prix, documents ou le paiement Interac.",
           "Hello! I'm the LIGNE 15000 assistant. Ask me about our services, prices, documents or Interac payment.");
 // Specific prices first
 const price=(fr,enTxt)=>R(fr,enTxt);
 if(has(t,'consultation','rendez-vous','rendez vous','30 min','appel conseil','phone consultation'))
  return price("Consultation 30 minutes (en ligne ou par téléphone) : 75 $ + taxes = 86,23 $ taxes incluses. Choisissez le service dans le formulaire, indiquez votre sujet et vos disponibilités; l'heure est confirmée après réception du paiement Interac.",
               "30-minute consultation (online or by phone): $75 + taxes = $86.23 taxes included. Choose the service in the form, give your topic and availability; the time is confirmed after the Interac payment is received.");
 if(has(t,'comptabilite','tenue de livres','bookkeeping','mensuel','monthly'))
  return price("Comptabilité mensuelle : dès 195 $/mois + taxes = 224,20 $/mois taxes incluses (tenue de livres, rapprochements bancaires, rapports mensuels). Le premier mois se paie avec l'envoi du formulaire; le rattrapage, la paie, la T2/CO-17 et les déclarations TPS/TVQ ne sont pas inclus sauf s'ils sont payés séparément.",
               "Monthly bookkeeping: from $195/month + taxes = $224.20/month taxes included (bookkeeping, bank reconciliations, monthly reports). The first month is paid with the form; catch-up work, payroll, T2/CO-17 and GST/QST returns are not included unless paid separately.");
 if(has(t,'incorporation','incorporer','creer une compagnie','nouvelle compagnie','registraire','incorporate'))
  return price("Incorporation (fédérale ou Québec) : dès 395 $ + taxes = 454,15 $ taxes incluses, frais gouvernementaux en sus (payés avant le dépôt). Inclut les statuts, l'organisation initiale et l'aide pour le NEQ et les comptes TPS/TVQ si applicable. Convention entre actionnaires et avis juridique non inclus.",
               "Incorporation (federal or Quebec): from $395 + taxes = $454.15 taxes included, government fees extra (paid before filing). Includes articles, initial organization and help with the NEQ and GST/QST accounts if applicable. Shareholder agreement and legal advice not included.");
 if(has(t,'sommaire','payroll','employes','employees','la paie','service de paie','t4 summary'))
  return price("Sommaires et paie, taxes incluses : Base 339,18 $ (1 à 5 employés), Élevé 684,10 $ (6 à 20), Complexe 1 144,00 $ (21+ / corrections).",
               "Summaries and payroll, taxes included: Basic $339.18 (1–5 employees), Advanced $684.10 (6–20), Complex $1,144.00 (21+ / corrections).");
 if(has(t,'corporation inactive','inactive corporation','inactive'))
  return price("Corporation inactive : dès 281,69 $ taxes incluses.","Inactive corporation: from $281.69 taxes included.");
 if(has(t,'corporation','t2','compagnie','entreprise incorporee','incorporated','company'))
  return price("Corporation active : dès 914,05 $ taxes incluses. Corporation inactive : dès 281,69 $ taxes incluses.",
               "Active corporation: from $914.05 taxes included. Inactive corporation: from $281.69 taxes included.");
 if(has(t,'autonome','self-employed','self employed','t2125','travailleur'))
  return price("Travailleur autonome : dès 212,70 $ taxes incluses.","Self-employed: from $212.70 taxes included.");
 if(has(t,'couple'))
  return price("Couple : dès 172,46 $ taxes incluses.","Couple: from $172.46 taxes included.");
 if(has(t,'etudiant','student'))
  return price("Étudiant : dès 86,23 $ taxes incluses.","Student: from $86.23 taxes included.");
 if(has(t,'locatif','location','rental','immeuble','t776','loyer'))
  return price("Revenus locatifs : +103,48 $ par immeuble, taxes incluses.","Rental income: +$103.48 per property, taxes included.");
 if(has(t,'tps','tvq','gst','qst'))
  return price("TPS/TVQ : dès 114,98 $ taxes incluses.","GST/QST: from $114.98 taxes included.");
 if(has(t,'mon dossier','compte gouvernement','government account','my account','accompagnement'))
  return price("Accompagnement ouverture de comptes gouvernementaux (Mon dossier, Mon dossier entreprise…) : 68,98 $ taxes incluses. Vous saisissez vous-même vos mots de passe, ne les partagez jamais.",
               "Help opening government accounts (My Account, My Business Account…): $68.98 taxes included. You enter your own passwords — never share them.");
 if(has(t,'montant libre','montant supplementaire','custom amount','autre annee','another year'))
  return price("Vous pouvez envoyer un montant exact supplémentaire (autre année, service de plus) avec la raison, taxes incluses tel qu'inscrit, même sans choisir d'autre service.",
               "You can send an exact additional amount (another year, extra service) with the reason, taxes included as entered, even without choosing another service.");
 if(has(t,'t3','fiducie','trust','t5013','societe de personnes','partnership'))
  return price("LIGNE 15000 ne fait pas les fiducies (T3/RL-16) ni les sociétés de personnes (T5013). Services offerts : particulier, couple, étudiant, travailleur autonome, locatif, corporations, sommaires/paie, TPS/TVQ, consultation 30 minutes, comptabilité mensuelle et incorporation.",
               "LIGNE 15000 does not handle trusts (T3/RL-16) or partnerships (T5013). Services offered: individual, couple, student, self-employed, rental, corporations, summaries/payroll, GST/QST, 30-minute consultation, monthly bookkeeping and incorporation.");
 if(has(t,'faillite','bankruptcy','non-resident','non resident','deces','decede','deceased','t4e','t5007','demenagement','moving','teletravail','t2200','don','donation'))
  return price("Ces feuillets et situations (faillite, non-résident, personne décédée, T4E, T5007/RL-5, déménagement, télétravail T2200/TP-64.3, dons) se remplissent dans leur catégorie de feuillets du formulaire, avec le service principal choisi ou le montant libre.",
               "These slips and situations (bankruptcy, non-resident, deceased person, T4E, T5007/RL-5, moving, work from home T2200/TP-64.3, donations) are filled in their slip category in the form, with the selected main service or the custom amount.");
 if(has(t,'prix','combien','tarif','coute','price','how much','cost','rate'))
  return price("Prix taxes incluses (TPS 5 % + TVQ 9,975 %) : Particulier dès 109,23 $, Couple dès 172,46 $, Étudiant dès 86,23 $, Travailleur autonome dès 212,70 $, Locatif +103,48 $/immeuble, Corporation inactive dès 281,69 $, Corporation active dès 914,05 $, TPS/TVQ dès 114,98 $, Sommaires/paie 339,18 $ / 684,10 $ / 1 144,00 $, Consultation 30 min 86,23 $, Comptabilité mensuelle dès 224,20 $/mois, Incorporation dès 454,15 $ (frais gouvernementaux en sus).",
               "Prices taxes included (GST 5% + QST 9.975%): Individual from $109.23, Couple from $172.46, Student from $86.23, Self-employed from $212.70, Rental +$103.48/property, Inactive corporation from $281.69, Active corporation from $914.05, GST/QST from $114.98, Summaries/payroll $339.18 / $684.10 / $1,144.00, 30-min consultation $86.23, Monthly bookkeeping from $224.20/month, Incorporation from $454.15 (government fees extra).");
 if(has(t,'interac','payer','paiement','payment','pay ','virement','e-transfer','etransfer'))
  return price("Paiement par virement Interac (dépôt automatique) à ligne15000@outlook.com, en même temps que l'envoi des documents. Inscrivez votre nom complet et le service choisi dans le message du virement. Le travail commence le jour où le paiement est reçu; seuls les services payés sont effectués.",
               "Payment by Interac e-Transfer (autodeposit) to ligne15000@outlook.com, at the same time as you send your documents. Put your full name and chosen service in the transfer message. Work starts the day payment is received; only paid services are provided.");
 if(has(t,'feuillet','slip','t4','rl-1','rl1','rl-31','t5','reer','rrsp'))
  return price("Feuillets acceptés sur le site : T4, RL-1, T4A, RL-31, T5/RL-3, garderie (RL-24), médical, scolarité (T2202/RL-8), REER, plus T2125, TPS/TVQ, T2, sommaires d'employeur, paie, T776 et gains en capital. Vous pouvez les remplir ou téléverser une photo/PDF.",
               "Slips accepted on the site: T4, RL-1, T4A, RL-31, T5/RL-3, childcare (RL-24), medical, tuition (T2202/RL-8), RRSP, plus T2125, GST/QST, T2, employer summaries, payroll, T776 and capital gains. Fill them in or upload a photo/PDF.");
 if(has(t,'document','photo','pdf','televers','upload','envoyer un','oublie','forgot'))
  return price("Téléversez vos documents en photo ou PDF dans le formulaire (étape 3). Document oublié ou supplémentaire ? Utilisez la case « Envoyer un document » au bas de la page, sans paiement requis.",
               "Upload your documents as a photo or PDF in the form (step 3). Forgot a document or have an extra one? Use the “Send a document” box at the bottom of the page, no payment required.");
 if(has(t,'nas','sin','assurance sociale','social insurance','date de naissance','date of birth','adresse','address'))
  return price("Dans le formulaire (jamais dans ce clavardage), le NAS complet, la date de naissance et l'adresse complète inscrite à votre dossier gouvernemental sont obligatoires pour préparer votre dossier.",
               "In the form (never in this chat), your full SIN, date of birth and full address listed in your government file are required to prepare your file.");
 if(has(t,'conserve','stocke','securite','confidentiel','prive','stored','privacy','secure','delete','supprim'))
  return price("Vos dossiers ne sont pas conservés sur le site : ils sont envoyés par courriel uniquement à ligne15000@outlook.com, et le préparateur les supprime une fois votre dossier terminé.",
               "Your files are not stored on this site: they are emailed only to ligne15000@outlook.com, and the preparer deletes them once your file is completed.");
 if(has(t,'delai','combien de temps','quand','deadline','how long','when','rapide','fast'))
  return price("Le travail commence le jour où le paiement Interac et les documents sont reçus. Le préparateur vous confirme le délai exact selon votre dossier. Écrivez à ligne15000@outlook.com pour un délai précis.",
               "Work starts the day your Interac payment and documents are received. The preparer confirms the exact turnaround for your file. Email ligne15000@outlook.com for a precise timeline.");
 if(has(t,'arc','cra','netfile','efile','certifie','certified','soumission','transmet','file my','submit'))
  return price("Le site recueille vos renseignements et documents; il n'est pas certifié par l'ARC. Votre préparateur transmet votre déclaration fédéral et Québec avec son logiciel certifié, après votre autorisation.",
               "The site collects your information and documents; it is not CRA-certified. Your preparer files your federal and Quebec returns with his certified software, after your authorization.");
 if(has(t,'federal','quebec','provinc'))
  return price("Oui, LIGNE 15000 prépare les impôts fédéral et Québec.","Yes, LIGNE 15000 prepares federal and Quebec taxes.");
 if(has(t,'comment','commencer','etape','how do i','how to','start','fonctionne','marche'))
  return price("C'est simple : 1) remplissez vos infos et feuillets, 2) téléversez vos documents en photo ou PDF, 3) envoyez le formulaire et le paiement Interac à ligne15000@outlook.com en même temps.",
               "It's simple: 1) fill in your info and slips, 2) upload your documents as a photo or PDF, 3) send the form and the Interac payment to ligne15000@outlook.com at the same time.");
 if(has(t,'contact','courriel','email','telephone','phone','joindre','reach'))
  return price("Vous pouvez écrire à ligne15000@outlook.com.","You can email ligne15000@outlook.com.");
 if(has(t,'merci','thank'))
  return price("Avec plaisir ! Autre question sur nos services, prix ou documents ?","You're welcome! Any other question about our services, prices or documents?");
 if(has(t,'impot','tax','declaration','retour','remboursement','refund','service'))
  return price("LIGNE 15000 prépare les impôts fédéral et Québec pour particuliers, travailleurs autonomes, entreprises et corporations. Demandez-moi un prix précis, les documents requis ou comment payer par Interac.",
               "LIGNE 15000 prepares federal and Quebec taxes for individuals, self-employed, businesses and corporations. Ask me for a specific price, required documents or how to pay by Interac.");
 return R("Je peux seulement répondre aux questions sur LIGNE 15000 : services, prix, feuillets, documents, paiement Interac et envoi de votre dossier. Pour autre chose, écrivez à ligne15000@outlook.com.",
          "I can only answer questions about LIGNE 15000: services, prices, slips, documents, Interac payment and sending your file. For anything else, email ligne15000@outlook.com.");
}
function getChat(id){cleanChats();let c=id&&chats.get(id);if(!c){c={id:crypto.randomUUID(),created:Date.now(),updated:Date.now(),messages:[]};chats.set(c.id,c);}return c;}
const pubChat=c=>({id:c.id,created:c.created,updated:c.updated,messages:c.messages});
app.post('/api/chat',rateLimit('chat',20,60*1000),(req,res)=>{
 if(honeypotTripped(req,res,req.body||{}))return;
 if(rejectAttack(req,res,String((req.body||{}).message||'')))return;
 const message=String((req.body||{}).message||'').trim().slice(0,1000);
 if(!message)return res.status(400).json({error:'Message requis / Message required'});
 const rawSession=(req.body||{}).session_id;
 const sessionId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(rawSession||''))?rawSession:null;
 cleanChats();
 const isNew=!(sessionId&&chats.has(sessionId));
 const c=getChat(sessionId);
 const recentClient=c.messages.filter(m=>m.from==='client'&&Date.now()-m.at<60*1000);
 if(c.messages.length>=200||recentClient.filter(m=>m.text===message.replace(/\d[\d -]{7,}\d/g,'***')).length>=5){
  recordSuspicious(req,'chat_spam');
  return res.status(429).json({error:'Trop de messages. Attendez un moment. / Too many messages. Wait a moment.'});
 }
 const safe=message.replace(/\d[\d -]{7,}\d/g,'***'); // never keep a SIN-like number in chat memory
 c.messages.push({from:'client',text:safe,at:Date.now()});
 const reply=robotReply(message,(req.body||{}).lang);
 c.messages.push({from:'robot',text:reply,at:Date.now()});
 c.updated=Date.now();
 notifyChat(c,safe,isNew).catch(()=>{}); // email King a reply link; never block the client
 res.json({session_id:c.id,reply,messages:c.messages});
});
app.get('/api/chat/:id',(req,res)=>{cleanChats();const c=chats.get(req.params.id);if(!c)return res.status(404).json({error:'Conversation expirée / Conversation expired'});res.json(pubChat(c));});
function adminOk(req){
 const pw=process.env.ADMIN_PASSWORD;if(!pw)return false;
 // Direct reply link from the notification email: HMAC token, no password typed.
 const bearer=String(req.headers.authorization||'').replace(/^Bearer\s+/i,'');
 const token=req.headers['x-admin-token']||bearer||(req.body||{}).token||(req.query||{}).token;
 if(token&&verifyAdminToken(token))return true;
 const given=String(req.headers['x-admin-password']||(req.body||{}).password||'');
 const a=Buffer.from(given),b=Buffer.from(pw);
 return a.length===b.length&&crypto.timingSafeEqual(a,b);
}
function requireAdmin(req,res,next){
 if(!process.env.ADMIN_PASSWORD)return res.status(503).json({error:'ADMIN_PASSWORD non configuré / not configured'});
 const key=clientKey(req),now=Date.now(),fail=adminFails.get(key);
 if(fail&&now<fail.lockUntil)
  return res.status(429).json({error:'Trop de tentatives. Réessayez dans 15 minutes. / Too many attempts. Try again in 15 minutes.'});
 if(!adminOk(req)){
  const entry=fail||{count:0,lockUntil:0,lastAt:0};
  entry.count++;entry.lastAt=now;
  if(entry.count>=5){entry.lockUntil=now+15*60*1000;entry.count=0;}
  adminFails.set(key,entry);
  recordSuspicious(req,'admin_auth_fail');
  return res.status(entry.lockUntil>now?429:401).json({error:entry.lockUntil>now?'Trop de tentatives. Réessayez dans 15 minutes. / Too many attempts. Try again in 15 minutes.':'Lien expiré ou mot de passe incorrect / Expired link or wrong password'});
 }
 adminFails.delete(key);
 next();
}
const adminStatsHandler=async(req,res)=>{cleanChats();const st=await adminDb.stats();res.json({...st,visits:Math.max(visits,st.visits),announcement:process.env.SITE_ANNOUNCEMENT||'',conversations:chats.size});};
app.get('/api/admin/stats',requireAdmin,adminStatsHandler);
app.post('/api/admin/stats',requireAdmin,adminStatsHandler);
app.get('/admin-stats',(req,res)=>res.sendFile(path.join(__dirname,'public','admin-stats.html')));
app.get('/api/admin/chats',requireAdmin,(req,res)=>{cleanChats();res.json([...chats.values()].sort((a,b)=>b.updated-a.updated).map(pubChat));});
app.post('/api/admin/chats/:id/reply',requireAdmin,(req,res)=>{
 cleanChats();const c=chats.get(req.params.id);
 if(!c)return res.status(404).json({error:'Conversation expirée / Conversation expired'});
 if(rejectAttack(req,res,String((req.body||{}).text||'')))return;
 const text=String((req.body||{}).text||'').trim().slice(0,2000);
 if(!text)return res.status(400).json({error:'Texte requis / Text required'});
 c.messages.push({from:'admin',text,at:Date.now()});c.updated=Date.now();
 res.json(pubChat(c));
});

// Generic errors only: never leak stack traces or internals to clients.
app.use((err,req,res,next)=>{
 if(res.headersSent)return next(err);
 const tooBig=err&&(err.type==='entity.too.large'||err.code==='LIMIT_FILE_SIZE');
 if(tooBig)recordSuspicious(req,'oversized_request');
 if(err&&(err.type==='entity.parse.failed'||err instanceof SyntaxError))
  return res.status(400).json({error:'Données invalides / Invalid data'});
 return res.status(tooBig?413:500).json({error:tooBig?'Requête trop volumineuse / Request too large':'Erreur interne / Internal error'});
});
app.use((req,res)=>res.status(404).json({error:'Introuvable / Not found'}));
init().then(()=>app.listen(PORT,()=>console.log(`LIGNE 15000 on ${PORT}, db ${USE_PG?'Postgres':'SQLite'}, email ${msImapConfigured()?'Outlook IMAP APPEND':msGraphConfigured()?'Microsoft Graph':emailjsConfigured()?'EmailJS HTTPS':(process.env.MAILJET_API_KEY&&process.env.MAILJET_SECRET_KEY)?'Mailjet HTTPS':process.env.RESEND_API_KEY?'Resend HTTPS':process.env.BREVO_API_KEY?'Brevo HTTPS':process.env.SMTP_HOST?'SMTP':'NOT CONFIGURED'}, storage email-only (dossiers not stored)`))).catch(e=>{console.error(e);process.exit(1);});
