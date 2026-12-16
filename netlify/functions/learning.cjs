const {initializeApp,cert,getApps}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const admin='uo27duJ7WpVC38JlLLv4xcholl13';
const reply=(statusCode,data)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(data)});
exports.handler=async event=>{try{
if(event.httpMethod!=='POST')return reply(405,{error:'POST required'});
if(!getApps().length)initializeApp({credential:cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),projectId:'lang-co-tich-lop-2'});
let token;try{token=await getAuth().verifyIdToken((event.headers.authorization||'').replace(/^Bearer /,''),true);}catch{return reply(401,{error:'Vui lòng đăng nhập lại.'});}
if(token.uid!==admin)return reply(403,{error:'Chỉ quản trị viên được truy cập.'});
let b;try{b=JSON.parse(event.body||'{}');}catch{return reply(400,{error:'Dữ liệu không hợp lệ.'});}
if(!b||typeof b!=='object')return reply(400,{error:'Dữ liệu không hợp lệ.'});
const col=getFirestore().collection('learningQuestions');
if(b.action==='list'){const snap=await col.orderBy('updatedAt','desc').limit(200).get();return reply(200,{rows:snap.docs.map(d=>{const {updatedAt,...data}=d.data();return {...data,id:d.id};})});}
const validId=typeof b.id==='string'&&/^[A-Za-z0-9]{20}$/.test(b.id);
if(b.action==='delete'&&validId){await col.doc(b.id).delete();return reply(200,{ok:true});}
if(b.action!=='save'||(b.id!=null&&!validId))return reply(400,{error:'Thao tác không hợp lệ.'});
const d=b.data;if(!d||typeof d!=='object')return reply(400,{error:'Thiếu câu hỏi.'});
const allowed={subject:['Toán','Tiếng Việt','Tự nhiên và Xã hội','Đọc mở rộng','Ôn tập tổng hợp'],kind:['single','multiple','boolean','number','word','pairs','classify','order','vertical','essay'],grade:['1','2','3','4','5'],level:['1','2','3']};
const data={};for(const [k,values] of Object.entries(allowed)){if(!values.includes(d[k]))return reply(400,{error:'Phân loại không hợp lệ.'});data[k]=d[k];}
if(typeof d.week!=='string'||!/^\d{1,2}$/.test(d.week)||+d.week<1||+d.week>35)return reply(400,{error:'Tuần không hợp lệ.'});data.week=d.week;
for(const [k,max] of Object.entries({topic:120,prompt:3000,options:3000,answer:3000})){if(typeof d[k]!=='string'||d[k].length>max||(k!=='options'&&!d[k].trim()))return reply(400,{error:'Kiểm tra nội dung câu hỏi.'});data[k]=d[k].trim();}
if(typeof d.game==='string'&&d.game.length<=80)data.game=d.game;data.status='draft';data.updatedAt=FieldValue.serverTimestamp();const ref=b.id?col.doc(b.id):col.doc();if(b.id)await ref.update(data);else await ref.create(data);return reply(200,{id:ref.id});
}catch(e){console.error('learning operation:',String(e.code||'unknown'));return reply(500,{error:'Không xử lý được học liệu. Kiểm tra quyền dịch vụ.'});}};
