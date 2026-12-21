'use strict';
const express=require('express'),crypto=require('crypto'),fs=require('fs'),path=require('path'),multer=require('multer');
const {estimate}=require('./tax');
const app=express(),PORT=process.env.PORT||3000;
const PREPARER_EMAIL=process.env.PREPARER_EMAIL||'ligne15000@outlook.com';
const SERVICES={individual:{fr:'Particulier',en:'Individual',price:109.23},couple:{fr:'Couple',en:'Couple',price:172.46},student:{fr:'Étudiant',en:'Student',price:86.23},self_employed:{fr:'Travailleur autonome',en:'Self-employed',price:212.70},rental:{fr:'Revenus locatifs',en:'Rental income',price:103.48,addon:true},inactive_corporation:{fr:'Corporation inactive',en:'Inactive corporation',price:281.69},active_corporation:{fr:'Corporation active',en:'Active corporation',price:914.05},summaries_payroll:{fr:'Sommaires et paie',en:'Summaries and payroll',price:null},gst_qst:{fr:'TPS/TVQ',en:'GST/QST',price:114.98}};
function paymentFor(d){const s=SERVICES[d.selected_service];const rentals=Math.max(0,Math.min(100,parseInt(d.rental_properties)||0));const rentalAddon=d.selected_service==='rental'?0:rentals*103.48;const startingTotal=s.price===null?null:(d.selected_service==='rental'?s.price*Math.max(1,rentals):s.price+rentalAddon);return{service_id:d.selected_service,service_fr:s.fr,service_en:s.en,starting_price:s.price,quote_required:s.price===null,rental_properties:rentals,rental_addon:Math.round(rentalAddon*100)/100,starting_total_taxes_included:startingTotal===null?null:Math.round(startingTotal*100)/100,taxes_included:true,tax_rate:0.14975,method:'Interac e-Transfer',interac_email:'ligne15000@outlook.com',autodeposit:true,note:'Nom complet + service choisi / Full name + selected service',rule:'Paiement en même temps que les documents; travail dès réception; seuls les services payés sont effectués. / Payment with documents; work starts on receipt; only paid services are provided.'};}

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
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024,files:20},fileFilter:(req,file,cb)=>cb(null,/image\/|application\/pdf|spreadsheet|excel|csv|word|officedocument/.test(file.mimetype)||/\.(pdf|xlsx?|csv|docx?|jpe?g|png|webp|heic)$/i.test(file.originalname))});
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
  const lines=[`Nouvelle demande LIGNE 15000`,`Nom: ${d.name}`,`Courriel: ${d.email}`,`Téléphone: ${d.phone||''}`,`Province: ${d.province||''}`,`Année: ${d.tax_year||''}`,`Type de client: ${d.client_type||''}`,`Service choisi: ${d.payment.service_fr} / ${d.payment.service_en}`,`Prix de départ taxes incluses: ${d.payment.starting_total_taxes_included===null?'Sur soumission':d.payment.starting_total_taxes_included.toFixed(2)+' $ taxes incluses'}`,`Paiement: Interac à ${d.payment.interac_email} (dépôt automatique), note = nom complet + service`,`Règle: ${d.payment.rule}`,'','Feuillets et sections entreprise/corporation/sommaires:',JSON.stringify(d.calculated_sections||{},null,2),'','Feuillets remplis:',JSON.stringify(d.slips||{},null,2),'','Estimation:',JSON.stringify(est,null,2),'',`Notes: ${d.notes||''}`,`Documents joints: ${files.length}`];
  await t.sendMail({from:process.env.SMTP_FROM||process.env.SMTP_USER||PREPARER_EMAIL,to:PREPARER_EMAIL,replyTo:d.email,subject:`LIGNE 15000 — ${d.name} (${d.payment.service_fr}, ${d.tax_year||''})`,text:lines.join('\n'),attachments:files.map(f=>({filename:f.originalname,content:f.buffer,contentType:f.mimetype}))});
  return{emailed:true};
 }catch(e){console.error('email',e.message);return{emailed:false,reason:'smtp_error'};}
}
app.post('/api/submissions',upload.array('documents',20),async(req,res)=>{
 let d={};try{d=JSON.parse(req.body.data||'{}');}catch(e){return res.status(400).json({error:'Données invalides / Invalid data'});}
 if(!d.name||!d.email||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email))return res.status(400).json({error:'Nom et courriel valide requis / Name and valid email required'});
 if(!SERVICES[d.selected_service])return res.status(400).json({error:'Service requis / Service required'});
 if(!d.payment_ack)return res.status(400).json({error:'Confirmation de la règle de paiement requise / Payment rule confirmation required'});
 if(!d.consent)return res.status(400).json({error:'Consentement requis / Consent required'});
 d=derive(d);const est=estimate(d);
 if(d.sin)d.sin='***-***-'+String(d.sin).replace(/\D/g,'').slice(-3);
 const files=req.files||[];
 const id=await insert('INSERT INTO submissions(created_at,name,email,phone,data,estimate) VALUES(?,?,?,?,?,?)',[Date.now(),d.name,d.email,d.phone||'',JSON.stringify(d),JSON.stringify(est)]);
 for(const f of files)await q('INSERT INTO documents(submission_id,filename,mime,size,data,created_at) VALUES(?,?,?,?,?,?)',[id,f.originalname,f.mimetype,f.size,f.buffer,Date.now()]);
 const mail=await sendEmail(d,est,files);
 if(mail.emailed)await q('UPDATE submissions SET emailed=1 WHERE id=?',[id]);
 const mailto=PREPARER_EMAIL&&!mail.emailed?`mailto:${PREPARER_EMAIL}?subject=${encodeURIComponent('LIGNE 15000 — '+d.name)}&body=${encodeURIComponent(`Nom: ${d.name}\nCourriel: ${d.email}\nTéléphone: ${d.phone||''}\nService: ${d.payment.service_fr}\nPaiement Interac: ${d.payment.starting_total_taxes_included===null?'sur soumission':d.payment.starting_total_taxes_included.toFixed(2)+' $ taxes incluses'} à ligne15000@outlook.com\nDemande #${id} envoyée sur le site avec ${files.length} document(s).`)}`:null;
 res.json({ok:true,id,payment:d.payment,estimate:est,documents:files.length,emailed:mail.emailed,mailto,message:mail.emailed?'Demande envoyée au préparateur.':'Demande reçue et enregistrée.'});
});
function adminOk(req){const p=process.env.ADMIN_PASSWORD;if(!p)return false;const g=req.headers['x-admin-password']||req.query.pw||'';return g.length===p.length&&crypto.timingSafeEqual(Buffer.from(g),Buffer.from(p));}
app.get('/api/admin/submissions',async(req,res)=>{if(!adminOk(req))return res.status(401).json({error:'Non autorisé'});const rows=await q('SELECT * FROM submissions ORDER BY id DESC');const docs=await q('SELECT id,submission_id,filename,mime,size FROM documents ORDER BY id');res.json(rows.map(r=>({...r,data:JSON.parse(r.data),estimate:JSON.parse(r.estimate),documents:docs.filter(x=>x.submission_id==r.id)})));});
app.get('/api/admin/documents/:id',async(req,res)=>{if(!adminOk(req))return res.status(401).json({error:'Non autorisé'});const rows=await q('SELECT * FROM documents WHERE id=?',[+req.params.id]);if(!rows[0])return res.status(404).end();const d=rows[0];res.setHeader('Content-Type',d.mime);res.setHeader('Content-Disposition',`attachment; filename="${String(d.filename).replace(/"/g,'')}"`);res.send(Buffer.isBuffer(d.data)?d.data:d.data instanceof Uint8Array?Buffer.from(d.data):Buffer.from(String(d.data).replace(/^\\x/,''),'hex'));});
app.get('/api/admin/export.json',async(req,res)=>{if(!adminOk(req))return res.status(401).json({error:'Non autorisé'});const rows=await q('SELECT * FROM submissions ORDER BY id');res.setHeader('Content-Disposition','attachment; filename=ligne15000-export.json');res.json(rows.map(r=>({id:r.id,created_at:new Date(+r.created_at).toISOString(),name:r.name,email:r.email,phone:r.phone,status:r.status,emailed:!!r.emailed,data:JSON.parse(r.data),estimate:JSON.parse(r.estimate)})));});
app.get('/api/admin/export.csv',async(req,res)=>{if(!adminOk(req))return res.status(401).json({error:'Non autorisé'});const rows=await q('SELECT * FROM submissions ORDER BY id');const esc=v=>'"'+String(v??'').replace(/"/g,'""')+'"';let csv='id,date,nom,courriel,telephone,type_client,service,prix_depart_taxes_incluses,paiement,sections,revenu,impot_federal,impot_quebec,solde_estime,statut,courriel_envoye\n';for(const r of rows){const e=JSON.parse(r.estimate);const dd=JSON.parse(r.data);csv+=[r.id,new Date(+r.created_at).toISOString(),r.name,r.email,r.phone,dd.client_type||'',dd.payment?dd.payment.service_fr:(dd.selected_service||''),dd.payment?(dd.payment.starting_total_taxes_included??dd.payment.starting_total_before_taxes??'sur soumission'):'',dd.payment?'Interac ligne15000@outlook.com':'',Object.keys(dd.slips||{}).join(' '),e.income,e.federal_tax,e.quebec_tax,e.estimated_balance,r.status,r.emailed?'oui':'non'].map(esc).join(',')+'\n';}res.setHeader('Content-Type','text/csv');res.setHeader('Content-Disposition','attachment; filename=ligne15000-export.csv');res.send(csv);});
init().then(()=>app.listen(PORT,()=>console.log(`LIGNE 15000 on ${PORT}, db ${USE_PG?'Postgres':'SQLite'}, email ${PREPARER_EMAIL&&process.env.SMTP_HOST?'SMTP':'admin only'}`))).catch(e=>{console.error(e);process.exit(1);});
