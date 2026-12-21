'use strict';
const express=require('express'),crypto=require('crypto'),fs=require('fs'),path=require('path'),multer=require('multer');
const {estimate}=require('./tax');
const app=express(),PORT=process.env.PORT||3000;
const PREPARER_EMAIL=process.env.PREPARER_EMAIL||'ligne15000@outlook.com';
const SERVICES={individual:{fr:'Particulier',en:'Individual',price:109.23},couple:{fr:'Couple',en:'Couple',price:172.46},student:{fr:'Étudiant',en:'Student',price:86.23},self_employed:{fr:'Travailleur autonome',en:'Self-employed',price:212.70},rental:{fr:'Revenus locatifs',en:'Rental income',price:103.48,addon:true},inactive_corporation:{fr:'Corporation inactive',en:'Inactive corporation',price:281.69},active_corporation:{fr:'Corporation active',en:'Active corporation',price:914.05},summaries_payroll_base:{fr:'Sommaires et paie — Base (1 à 5 employés)',en:'Summaries and payroll — Basic (1 to 5 employees)',price:339.18,price_before_taxes:295,option_fr:'Base',option_en:'Basic',employees_fr:'1 à 5 employés',employees_en:'1 to 5 employees'},summaries_payroll_elevated:{fr:'Sommaires et paie — Élevé (6 à 20 employés)',en:'Summaries and payroll — Advanced (6 to 20 employees)',price:684.10,price_before_taxes:595,option_fr:'Élevé',option_en:'Advanced',employees_fr:'6 à 20 employés',employees_en:'6 to 20 employees'},summaries_payroll_complex:{fr:'Sommaires et paie — Complexe (21 employés et plus / corrections)',en:'Summaries and payroll — Complex (21+ employees / corrections)',price:1144.00,price_before_taxes:995,option_fr:'Complexe',option_en:'Complex',employees_fr:'21 employés et plus / corrections',employees_en:'21+ employees / corrections'},gst_qst:{fr:'TPS/TVQ',en:'GST/QST',price:114.98},gov_account_help:{fr:'Service supplémentaire en ligne — Accompagnement ouverture de comptes gouvernementaux (Mon dossier, Mon dossier entreprise, etc.)',en:'Online add-on service — Help opening government accounts (My Account, My Business Account, etc.)',price:68.98,addon:true}};
function paymentFor(d){const s=SERVICES[d.selected_service]||{fr:'Montant libre seulement',en:'Custom amount only',price:0};const rentals=SERVICES[d.selected_service]?Math.max(0,Math.min(100,parseInt(d.rental_properties)||0)):0;const rentalAddon=d.selected_service==='rental'?0:rentals*103.48;const startingTotal=d.selected_service==='rental'?s.price*Math.max(1,rentals):s.price+rentalAddon;const custom=Math.round((parseFloat(d.custom_amount)||0)*100)/100;const reason=String(d.custom_amount_reason||'').trim().slice(0,300);const year=String(d.custom_amount_year||'').trim().slice(0,10);const govHelp=!!d.gov_account_help&&d.selected_service!=='gov_account_help';const govAddon=govHelp?68.98:0;const finalTotal=Math.round((startingTotal+custom+govAddon)*100)/100;const amountToSend=finalTotal;return{service_id:d.selected_service||null,custom_only:!SERVICES[d.selected_service],service_fr:s.fr,service_en:s.en,starting_price:s.price,price_before_taxes:s.price_before_taxes??null,summaries_payroll_option_fr:s.option_fr||null,summaries_payroll_option_en:s.option_en||null,summaries_payroll_employees_fr:s.employees_fr||null,summaries_payroll_employees_en:s.employees_en||null,quote_required:false,rental_properties:rentals,rental_addon:Math.round(rentalAddon*100)/100,starting_total_taxes_included:Math.round(startingTotal*100)/100,gov_account_help:govHelp||d.selected_service==='gov_account_help',gov_account_help_price:68.98,gov_account_help_addon:govAddon,custom_amount:custom,custom_amount_reason:reason,custom_amount_year:year,final_total_taxes_included:finalTotal,amount_to_send_interac:amountToSend,taxes_included:true,tax_rate:0.14975,method:'Interac e-Transfer',interac_email:'ligne15000@outlook.com',autodeposit:true,note:'Nom complet + service choisi + raison/année du montant supplémentaire / Full name + selected service + reason/year for additional amount',rule:'Paiement en même temps que les documents; travail dès réception; seuls les services payés sont effectués. / Payment with documents; work starts on receipt; only paid services are provided.'};}

// --- Mandatory identity: main submission always; government-account box too when selected ---
const formatSin=v=>{const d=String(v||'').replace(/\D/g,'');return d.length===9?`${d.slice(0,3)}-${d.slice(3,6)}-${d.slice(6)}`:d;};
const maskSin=v=>{const d=String(v||'').replace(/\D/g,'');return d.length>=3?'***-***-'+d.slice(-3):'';};
const SIN_SECRET=process.env.SIN_ENCRYPTION_KEY||process.env.DATA_ENCRYPTION_KEY||process.env.ADMIN_PASSWORD||'';
const sinKey=()=>crypto.createHash('sha256').update(String(SIN_SECRET)).digest();
function encryptSinValue(v){const iv=crypto.randomBytes(12);const c=crypto.createCipheriv('aes-256-gcm',sinKey(),iv);const enc=Buffer.concat([c.update(formatSin(v),'utf8'),c.final()]);return{alg:'aes-256-gcm',iv:iv.toString('base64'),tag:c.getAuthTag().toString('base64'),data:enc.toString('base64')};}
function decryptSinValue(e){const dec=crypto.createDecipheriv('aes-256-gcm',sinKey(),Buffer.from(e.iv,'base64'));dec.setAuthTag(Buffer.from(e.tag,'base64'));return Buffer.concat([dec.update(Buffer.from(e.data,'base64')),dec.final()]).toString('utf8');}
function protectSinForStorage(d){const out={...d};if(SIN_SECRET){for(const k of['sin','gov_sin']){if(out[k]){out[k+'_encrypted']=encryptSinValue(out[k]);delete out[k];}}}return out;}
function revealSin(data){const out={...data};for(const k of['sin','gov_sin']){if(!out[k]&&out[k+'_encrypted']&&SIN_SECRET){try{out[k]=decryptSinValue(out[k+'_encrypted']);}catch(err){out[k]='';}}if(out[k])out[k]=formatSin(out[k]);delete out[k+'_encrypted'];}return out;}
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
if(!SIN_SECRET)console.warn('WARNING: set SIN_ENCRYPTION_KEY (or ADMIN_PASSWORD) so full SINs are encrypted at rest.');

app.use(express.json({limit:'2mb'}));app.use(express.static(path.join(__dirname,'public')));
const DB_URL=process.env.DATABASE_URL||process.env.LIGNE15000_DATABASE_URL;const USE_PG=!!DB_URL;let pool,sqlite;
if(USE_PG){const{Pool}=require('pg');pool=new Pool({connectionString:DB_URL,ssl:/sslmode=require|neon\.tech|railway|render|supabase/.test(DB_URL)?{rejectUnauthorized:false}:undefined});}
else{const{DatabaseSync}=require('node:sqlite');fs.mkdirSync(path.join(__dirname,'data'),{recursive:true});sqlite=new DatabaseSync(process.env.DB_PATH||path.join(__dirname,'data','ligne15000.db'));}
const toPg=s=>{let i=0;return s.replace(/\?/g,()=>'$'+(++i));};
async function q(sql,p=[]){if(USE_PG)return(await pool.query(toPg(sql),p)).rows;const st=sqlite.prepare(sql);return/^\s*SELECT/i.test(sql)?st.all(...p):(st.run(...p),[]);}
async function insert(sql,p){if(USE_PG)return Number((await pool.query(toPg(sql)+' RETURNING id',p)).rows[0].id);return Number(sqlite.prepare(sql).run(...p).lastInsertRowid);}
async function init(){
 await q(`CREATE TABLE IF NOT EXISTS submissions(id ${USE_PG?'SERIAL PRIMARY KEY':'INTEGER PRIMARY KEY AUTOINCREMENT'},created_at BIGINT,name TEXT,email TEXT,phone TEXT,data TEXT,estimate TEXT,status TEXT DEFAULT 'nouveau',emailed INTEGER DEFAULT 0)`);
 await q(`CREATE TABLE IF NOT EXISTS documents(id ${USE_PG?'SERIAL PRIMARY KEY':'INTEGER PRIMARY KEY AUTOINCREMENT'},submission_id INTEGER,filename TEXT,mime TEXT,size INTEGER,data ${USE_PG?'BYTEA':'BLOB'},created_at BIGINT)`);
 try{await q(`ALTER TABLE submissions ADD COLUMN emailed INTEGER DEFAULT 0`);}catch(e){}
}
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024,files:20},fileFilter:(req,file,cb)=>cb(null,/image\/|application\/pdf|spreadsheet|excel|csv|word|officedocument/.test(file.mimetype)||/\.(pdf|xlsx?|csv|docx?|jpe?g|png|webp|heic|txt)$/i.test(file.originalname))});
app.get('/api/health',(req,res)=>res.json({ok:true,name:'LIGNE 15000',db:USE_PG?'postgres':'sqlite',persistent:USE_PG,netfile:false,email_configured:!!(PREPARER_EMAIL&&process.env.SMTP_HOST),note:'NETFILE/EFILE requires CRA certification'}));
app.get('/api/config',(req,res)=>res.json({preparer_email:PREPARER_EMAIL||null,email_configured:!!(PREPARER_EMAIL&&process.env.SMTP_HOST),services:SERVICES,payment:{method:'Interac e-Transfer',email:'ligne15000@outlook.com',autodeposit:true}}));
app.post('/api/estimate',(req,res)=>res.json(estimate(req.body||{})));
function derive(d){
 const s=d.slips||{};let inc=+d.employment_income||0,other=+d.other_income||0,wh=+d.tax_withheld||0,rrsp=+d.rrsp||0;
 const num=v=>Math.max(0,parseFloat(v)||0);const sum=(o,ks)=>ks.reduce((a,k)=>a+num(o&&o[k]),0);const r=n=>Math.round(n*100)/100;
 if(s.t4){inc=inc||num(s.t4.box14);wh+=num(s.t4.box22);}
 if(s.rl1){wh+=num(s.rl1.boxE);}
 if(s.t4a){other+=num(s.t4a.amount);wh+=num(s.t4a.tax);}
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
 // Corporation, employer summaries and payroll are intentionally NOT added to the personal estimate.
 return{...d,payment:paymentFor(d),client_type:d.client_type||'individual',employment_income:inc,other_income:other,tax_withheld:wh,rrsp,calculated_sections:calc};
}
async function sendEmail(d,est,files){
 if(!PREPARER_EMAIL||!process.env.SMTP_HOST)return{emailed:false,reason:'smtp_not_configured'};
 try{
  const nodemailer=require('nodemailer');
  const t=nodemailer.createTransport({host:process.env.SMTP_HOST,port:+(process.env.SMTP_PORT||587),secure:process.env.SMTP_SECURE==='true',auth:process.env.SMTP_USER?{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}:undefined});
  const lines=[`Nouvelle demande LIGNE 15000`,`Nom: ${d.name}`,`Courriel: ${d.email}`,`Téléphone: ${d.phone||''}`,`NAS complet: ${formatSin(d.sin)}`,`Date de naissance: ${d.date_of_birth||''}`,`Adresse complète inscrite à votre dossier gouvernemental: ${d.full_address||[d.address,d.city,d.province,d.postal_code].filter(Boolean).join(', ')}`,`Province: ${d.province||''}`,`Année: ${d.tax_year||''}`,`Type de client: ${d.client_type||''}`,`Service choisi: ${d.payment.service_fr} / ${d.payment.service_en}`,`Option sommaires/paie: ${d.payment.summaries_payroll_option_fr?d.payment.summaries_payroll_option_fr+' — '+d.payment.summaries_payroll_employees_fr+' — '+d.payment.price_before_taxes.toFixed(2)+' $ + taxes = '+d.payment.starting_price.toFixed(2)+' $ taxes incluses':'(sans objet)'}`,`Prix de départ taxes incluses: ${d.payment.starting_total_taxes_included.toFixed(2)+' $ taxes incluses'}`,`Service supplémentaire accompagnement comptes gouvernementaux (Mon dossier, Mon dossier entreprise, etc.): ${d.payment.gov_account_help?'Oui — '+(d.payment.gov_account_help_addon?d.payment.gov_account_help_addon.toFixed(2)+' $ taxes incluses en supplément':'inclus comme service principal (68.98 $ taxes incluses)'):'Non'}`,`${d.payment.gov_account_help?`Comptes gouvernementaux — NAS complet: ${formatSin(d.gov_sin)} | Date de naissance: ${d.gov_date_of_birth||''} | Adresse complète inscrite à votre dossier gouvernemental: ${d.gov_full_address||''}`:'Comptes gouvernementaux — NAS/date de naissance/adresse: (service non choisi)'}`,`Montant supplémentaire exact (taxes incluses, tel qu'inscrit): ${d.payment.custom_amount?d.payment.custom_amount.toFixed(2)+' $':'(aucun)'}${d.payment.custom_amount_reason?' — Raison: '+d.payment.custom_amount_reason:''}${d.payment.custom_amount_year?' — Année concernée: '+d.payment.custom_amount_year:''}`,`Total final taxes incluses: ${d.payment.final_total_taxes_included.toFixed(2)+' $ taxes incluses'}`,`Montant exact à envoyer par Interac: ${d.payment.amount_to_send_interac.toFixed(2)+' $ taxes incluses'}`,`Paiement: Interac à ${d.payment.interac_email} (dépôt automatique), note = nom complet + service + raison/année du montant supplémentaire`,`Règle: ${d.payment.rule}`,'','Feuillets et sections entreprise/corporation/sommaires:',JSON.stringify(d.calculated_sections||{},null,2),'','Feuillets remplis:',JSON.stringify(d.slips||{},null,2),'','Estimation:',JSON.stringify(est,null,2),'',`Notes: ${d.notes||''}`,`Documents joints: ${files.length}`];
  await t.sendMail({from:process.env.SMTP_FROM||process.env.SMTP_USER||PREPARER_EMAIL,to:PREPARER_EMAIL,replyTo:d.email,subject:`LIGNE 15000 — ${d.name} (${d.payment.service_fr}, ${d.tax_year||''})`,text:lines.join('\n'),attachments:files.map(f=>({filename:f.originalname,content:f.buffer,contentType:f.mimetype}))});
  return{emailed:true};
 }catch(e){console.error('email',e.message);return{emailed:false,reason:'smtp_error'};}
}
app.post('/api/submissions',upload.array('documents',20),async(req,res)=>{
 let d={};try{d=JSON.parse(req.body.data||'{}');}catch(e){return res.status(400).json({error:'Données invalides / Invalid data'});}
 if(!d.name||!d.email||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email))return res.status(400).json({error:'Nom et courriel valide requis / Name and valid email required'});
 const identityError=validateIdentity(d)||validateGovIdentity(d);if(identityError)return res.status(400).json({error:identityError});
 const _ca0=parseFloat(d.custom_amount);if(!SERVICES[d.selected_service]&&!(_ca0>0&&String(d.custom_amount_reason||'').trim()))return res.status(400).json({error:'Choisissez un service ou inscrivez un montant libre avec sa raison / Choose a service or enter a custom amount with its reason'});
 if(!d.payment_ack)return res.status(400).json({error:'Confirmation de la règle de paiement requise / Payment rule confirmation required'});
 const ca=parseFloat(d.custom_amount);if(d.custom_amount!==undefined&&d.custom_amount!==''&&(!isFinite(ca)||ca<0||ca>100000))return res.status(400).json({error:'Montant supplémentaire invalide (0 à 100 000 $) / Invalid additional amount (0 to $100,000)'});if(ca>0&&!String(d.custom_amount_reason||'').trim())return res.status(400).json({error:'Raison du montant supplémentaire requise / Reason for additional amount required'});
 if(!d.consent)return res.status(400).json({error:'Consentement requis / Consent required'});
 d=derive(d);const est=estimate(d);
 const files=req.files||[];
 const id=await insert('INSERT INTO submissions(created_at,name,email,phone,data,estimate) VALUES(?,?,?,?,?,?)',[Date.now(),d.name,d.email,d.phone||'',JSON.stringify(protectSinForStorage(d)),JSON.stringify(est)]);
 for(const f of files)await q('INSERT INTO documents(submission_id,filename,mime,size,data,created_at) VALUES(?,?,?,?,?,?)',[id,f.originalname,f.mimetype,f.size,f.buffer,Date.now()]);
 const mail=await sendEmail(d,est,files);
 if(mail.emailed)await q('UPDATE submissions SET emailed=1 WHERE id=?',[id]);
 const mailto=PREPARER_EMAIL&&!mail.emailed?`mailto:${PREPARER_EMAIL}?subject=${encodeURIComponent('LIGNE 15000 — '+d.name)}&body=${encodeURIComponent(`Nom: ${d.name}\nCourriel: ${d.email}\nTéléphone: ${d.phone||''}\nNAS complet: ${formatSin(d.sin)}\nDate de naissance: ${d.date_of_birth}\nAdresse complète inscrite à votre dossier gouvernemental: ${d.full_address}\nService: ${d.payment.service_fr}\n${d.payment.summaries_payroll_option_fr?'Option sommaires/paie: '+d.payment.summaries_payroll_option_fr+' — '+d.payment.summaries_payroll_employees_fr+' — '+d.payment.price_before_taxes.toFixed(2)+' $ + taxes = '+d.payment.starting_price.toFixed(2)+' $ taxes incluses\n':''}Accompagnement comptes gouvernementaux: ${d.payment.gov_account_help?'oui ('+(d.payment.gov_account_help_addon?'+'+d.payment.gov_account_help_addon.toFixed(2)+' $':'service principal')+')':'non'}${d.payment.gov_account_help?`\nComptes gouvernementaux — NAS complet: ${formatSin(d.gov_sin)}\nComptes gouvernementaux — Date de naissance: ${d.gov_date_of_birth}\nComptes gouvernementaux — Adresse complète inscrite à votre dossier gouvernemental: ${d.gov_full_address}`:''}\nMontant supplémentaire: ${d.payment.custom_amount?d.payment.custom_amount.toFixed(2)+' $ ('+(d.payment.custom_amount_reason||'')+(d.payment.custom_amount_year?', année '+d.payment.custom_amount_year:'')+')':'aucun'}\nTotal final à envoyer par Interac: ${d.payment.amount_to_send_interac.toFixed(2)+' $ taxes incluses'} à ligne15000@outlook.com (note: nom complet + service + raison/année)\nDemande #${id} envoyée sur le site avec ${files.length} document(s).`)}`:null;
 res.json({ok:true,id,payment:d.payment,estimate:est,documents:files.length,emailed:mail.emailed,mailto,message:mail.emailed?'Demande envoyée au préparateur.':'Demande reçue et enregistrée.'});
});

async function sendDocumentEmail(d,files){
 if(!PREPARER_EMAIL||!process.env.SMTP_HOST)return{emailed:false,reason:'smtp_not_configured'};
 try{
  const nodemailer=require('nodemailer');
  const t=nodemailer.createTransport({host:process.env.SMTP_HOST,port:+(process.env.SMTP_PORT||587),secure:process.env.SMTP_SECURE==='true',auth:process.env.SMTP_USER?{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}:undefined});
  const lines=[`Document(s) supplémentaire(s) — LIGNE 15000 (envoi direct, aucun service/paiement)`,`Nom: ${d.name||'(non indiqué)'}`,`Courriel: ${d.email||'(non indiqué)'}`,`Note: ${d.note||'(aucune)'}`,`Documents joints: ${files.length}`];
  await t.sendMail({from:process.env.SMTP_FROM||process.env.SMTP_USER||PREPARER_EMAIL,to:PREPARER_EMAIL,replyTo:d.email||undefined,subject:`LIGNE 15000 — Document supplémentaire${d.name?' — '+d.name:''}`,text:lines.join('\n'),attachments:files.map(f=>({filename:f.originalname,content:f.buffer,contentType:f.mimetype}))});
  return{emailed:true};
 }catch(e){console.error('email',e.message);return{emailed:false,reason:'smtp_error'};}
}
// Standalone document send: forgotten / extra documents, no service or payment required.
app.post('/api/document-send',upload.array('documents',20),async(req,res)=>{
 const name=String(req.body.name||'').trim().slice(0,200);
 const email=String(req.body.email||'').trim().slice(0,200);
 const note=String(req.body.note||'').trim().slice(0,1000);
 if(email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return res.status(400).json({error:'Courriel invalide / Invalid email'});
 const files=req.files||[];
 if(!files.length)return res.status(400).json({error:'Ajoutez au moins un document (photo, PDF, Excel, CSV ou Word) / Add at least one document (photo, PDF, Excel, CSV or Word)'});
 const d={kind:'document_only',name:name||'(sans nom)',email,phone:'',note,lang:req.body.lang==='en'?'en':'fr',client_type:'document_only',selected_service:null,slips:{},payment:null,consent:true};
 const est={income:'',federal_tax:'',quebec_tax:'',estimated_balance:'',disclaimer:'Envoi de document seulement / Document send only'};
 const id=await insert('INSERT INTO submissions(created_at,name,email,phone,data,estimate) VALUES(?,?,?,?,?,?)',[Date.now(),d.name,email,'',JSON.stringify(d),JSON.stringify(est)]);
 for(const f of files)await q('INSERT INTO documents(submission_id,filename,mime,size,data,created_at) VALUES(?,?,?,?,?,?)',[id,f.originalname,f.mimetype,f.size,f.buffer,Date.now()]);
 const mail=await sendDocumentEmail(d,files);
 if(mail.emailed)await q('UPDATE submissions SET emailed=1 WHERE id=?',[id]);
 const mailto=PREPARER_EMAIL&&!mail.emailed?`mailto:${PREPARER_EMAIL}?subject=${encodeURIComponent('LIGNE 15000 — Document supplémentaire'+(name?' — '+name:''))}&body=${encodeURIComponent(`Bonjour,\nJe viens d'envoyer ${files.length} document(s) supplémentaire(s) sur le site LIGNE 15000 (envoi #${id}).${name?'\nNom: '+name:''}${email?'\nCourriel: '+email:''}${note?'\nNote: '+note:''}\nMerci !`)}`:null;
 res.json({ok:true,id,kind:'document_only',documents:files.length,emailed:mail.emailed,mailto,message:mail.emailed?'Document(s) envoyé(s) au préparateur.':'Document(s) reçu(s) et enregistré(s).'});
});
function adminOk(req){const p=process.env.ADMIN_PASSWORD;if(!p)return false;const g=req.headers['x-admin-password']||req.query.pw||'';return g.length===p.length&&crypto.timingSafeEqual(Buffer.from(g),Buffer.from(p));}
app.get('/api/admin/submissions',async(req,res)=>{if(!adminOk(req))return res.status(401).json({error:'Non autorisé'});const rows=await q('SELECT * FROM submissions ORDER BY id DESC');const docs=await q('SELECT id,submission_id,filename,mime,size FROM documents ORDER BY id');res.json(rows.map(r=>({...r,data:revealSin(JSON.parse(r.data)),estimate:JSON.parse(r.estimate),documents:docs.filter(x=>x.submission_id==r.id)})));});
app.get('/api/admin/documents/:id',async(req,res)=>{if(!adminOk(req))return res.status(401).json({error:'Non autorisé'});const rows=await q('SELECT * FROM documents WHERE id=?',[+req.params.id]);if(!rows[0])return res.status(404).end();const d=rows[0];res.setHeader('Content-Type',d.mime);res.setHeader('Content-Disposition',`attachment; filename="${String(d.filename).replace(/"/g,'')}"`);res.send(Buffer.isBuffer(d.data)?d.data:d.data instanceof Uint8Array?Buffer.from(d.data):Buffer.from(String(d.data).replace(/^\\x/,''),'hex'));});
app.get('/api/admin/export.json',async(req,res)=>{if(!adminOk(req))return res.status(401).json({error:'Non autorisé'});const rows=await q('SELECT * FROM submissions ORDER BY id');res.setHeader('Content-Disposition','attachment; filename=ligne15000-export.json');res.json(rows.map(r=>({id:r.id,created_at:new Date(+r.created_at).toISOString(),name:r.name,email:r.email,phone:r.phone,status:r.status,emailed:!!r.emailed,data:revealSin(JSON.parse(r.data)),estimate:JSON.parse(r.estimate)})));});
app.get('/api/admin/export.csv',async(req,res)=>{if(!adminOk(req))return res.status(401).json({error:'Non autorisé'});const rows=await q('SELECT * FROM submissions ORDER BY id');const esc=v=>'"'+String(v??'').replace(/"/g,'""')+'"';let csv='id,date,nom,courriel,telephone,nas_masque,date_naissance,adresse_complete,ville,code_postal,type_client,service,prix_depart_taxes_incluses,accompagnement_comptes_gouv,supplement_comptes_gouv,nas_comptes_gouv_masque,date_naissance_comptes_gouv,adresse_comptes_gouv,montant_supplementaire,raison_montant,annee_montant,total_final_taxes_incluses,montant_a_envoyer_interac,paiement,sections,revenu,impot_federal,impot_quebec,solde_estime,statut,courriel_envoye\n';for(const r of rows){const e=JSON.parse(r.estimate);const dd=JSON.parse(r.data);csv+=[r.id,new Date(+r.created_at).toISOString(),r.name,r.email,r.phone,maskSin(revealSin(dd).sin),dd.date_of_birth||'',dd.full_address||'',dd.city||'',dd.postal_code||'',dd.client_type||'',dd.payment?dd.payment.service_fr:(dd.selected_service||''),dd.payment?(dd.payment.starting_total_taxes_included??dd.payment.starting_total_before_taxes??''):'',dd.payment?(dd.payment.gov_account_help?'oui':'non'):'',dd.payment?(dd.payment.gov_account_help_addon??0):'',maskSin(revealSin(dd).gov_sin),dd.gov_date_of_birth||'',dd.gov_full_address||'',dd.payment?(dd.payment.custom_amount??0):'',dd.payment?(dd.payment.custom_amount_reason||''):'',dd.payment?(dd.payment.custom_amount_year||''):'',dd.payment?(dd.payment.final_total_taxes_included??''):'',dd.payment?(dd.payment.amount_to_send_interac??''):'',dd.payment?'Interac ligne15000@outlook.com':'',Object.keys(dd.slips||{}).join(' '),e.income,e.federal_tax,e.quebec_tax,e.estimated_balance,r.status,r.emailed?'oui':'non'].map(esc).join(',')+'\n';}res.setHeader('Content-Type','text/csv');res.setHeader('Content-Disposition','attachment; filename=ligne15000-export.csv');res.send(csv);});
init().then(()=>app.listen(PORT,()=>console.log(`LIGNE 15000 on ${PORT}, db ${USE_PG?'Postgres':'SQLite'}, email ${PREPARER_EMAIL&&process.env.SMTP_HOST?'SMTP':'admin only'}`))).catch(e=>{console.error(e);process.exit(1);});
