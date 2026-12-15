const {initializeApp,cert,getApps}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const {randomInt}=require('node:crypto');
const admin='uo27duJ7WpVC38JlLLv4xcholl13';
const reply=(statusCode,data)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(data)});
function makePassword(){const letters='abcdefghjkmnpqrstuvwxyz', digits='23456789';return Array.from({length:4},()=>letters[randomInt(letters.length)]).join('')+Array.from({length:4},()=>digits[randomInt(digits.length)]).join('');}
exports.handler=async event=>{
 try{
  if(event.httpMethod!=='POST')return reply(405,{error:'POST required'});
  if(!getApps().length)initializeApp({credential:cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),projectId:'lang-co-tich-lop-2'});
  const auth=getAuth();let token;
  try{token=await auth.verifyIdToken((event.headers.authorization||'').replace(/^Bearer /,''),true);}catch(e){const code=String(e.code||'unknown');console.error('accounts verify:',code);if(['auth/id-token-expired','auth/id-token-revoked','auth/invalid-id-token','auth/argument-error','auth/user-disabled','auth/user-not-found'].includes(code))return reply(401,{error:'Phiên đăng nhập không hợp lệ ('+code+').'});return reply(503,{error:'Không xác thực được với Firebase ('+code+'). Kiểm tra quyền dịch vụ.'});}
  if(token.uid!==admin)return reply(403,{error:'Chỉ quản trị viên được tạo tài khoản.'});
  let b;try{b=JSON.parse(event.body||'{}');}catch{return reply(400,{error:'Dữ liệu không hợp lệ.'});}
  if(b?.action==='reset'){
   if(typeof b.uid!=='string'||!b.uid||b.uid===admin)return reply(400,{error:'Tài khoản không hợp lệ.'});
   const profile=await getFirestore().collection('users').doc(b.uid).get();
   if(!profile.exists)return reply(404,{error:'Không có hồ sơ học sinh.'});
   const target=await auth.getUser(b.uid);
   if(!target.email||target.disabled)return reply(400,{error:'Tài khoản không hoạt động.'});
   const password=makePassword();
   await auth.updateUser(b.uid,{password});
   return reply(200,{uid:b.uid,email:target.email,password});
  }
  if(!b||b.action!=='create'||!['name','className','email'].every(k=>typeof b[k]==='string'))return reply(400,{error:'Dữ liệu không hợp lệ.'});
  const name=b.name.trim(),className=b.className.trim(),email=b.email.trim().toLowerCase();
  if(!name||name.length>100||!className||className.length>30||email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email))return reply(400,{error:'Kiểm tra tên, lớp và email.'});
  const password=makePassword();
  let student;try{student=await auth.createUser({email,password,displayName:name,disabled:true});}catch(e){if(e.code==='auth/email-already-exists')return reply(409,{error:'Email đã tồn tại. Không tạo tài khoản trùng.'});if(e.code==='auth/invalid-email')return reply(400,{error:'Email không hợp lệ.'});throw e;}
  const profile=getFirestore().collection('users').doc(student.uid);let written=false;
  try{await profile.create({name,className,stars:0,attempts:0,perfectBadge:false,createdAt:FieldValue.serverTimestamp()});written=true;await auth.updateUser(student.uid,{disabled:false});}
  catch(e){let clean=true;try{await auth.deleteUser(student.uid);}catch{clean=false;}if(written){try{await profile.delete();}catch{clean=false;}}return reply(500,{error:clean?'Không tạo được hồ sơ. Hãy thử lại.':'Tạo chưa hoàn tất. Kiểm tra Authentication và Firestore trước khi thử lại.'});}
  return reply(201,{uid:student.uid,email,password});
 }catch(e){console.error('accounts operation:',String(e.code||'unknown'));return reply(500,{error:'Máy chủ chưa xử lí được. Kiểm tra cấu hình và quyền dịch vụ.'});}
};
