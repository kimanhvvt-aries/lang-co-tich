'use strict';
const {initializeApp,cert,getApps}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore,FieldValue}=require('firebase-admin/firestore');
const {randomUUID}=require('node:crypto');
const ADMIN='uo27duJ7WpVC38JlLLv4xcholl13',PROJECT='lang-co-tich-lop-2',COL='readingLibrary592';
const validId=id=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
function error(status,message){return Object.assign(new Error(message),{status})}
function string(value,max,required=false){if(typeof value!=='string')throw error(400,'Nội dung không hợp lệ.');const s=value.trim();if(s.length>max||(required&&!s))throw error(400,'Nội dung còn thiếu hoặc vượt quá độ dài cho phép.');return s}
function normalizeBook(b){
 if(!b||typeof b!=='object'||Array.isArray(b))throw error(400,'Dữ liệu bài đọc không hợp lệ.');
 const category=b.category;if(category!=='weekly'&&category!=='hki')throw error(400,'Chọn đúng góc đọc.');
 const week=category==='weekly'?b.week:0;if(category==='weekly'&&(!Number.isInteger(week)||week<1||week>35))throw error(400,'Tuần phải từ 1 đến 35.');
 const title=string(b.title,120,true),author=string(b.author??'',120),theme=string(b.theme??'',100),text=string(b.text??'',16000),image=b.image??'';
 if(typeof image!=='string'||image.length>660000)throw error(400,'Ảnh quá lớn. Hãy chọn ảnh nhẹ hơn.');
 if(image){
  const match=/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
  if(!match)throw error(400,'Ảnh không hợp lệ. Chọn ảnh JPG, PNG hoặc WebP bằng nút tải ảnh.');
  const raw=Buffer.from(match[1],'base64');if(raw.length<4||raw[0]!==255||raw[1]!==216||raw[raw.length-2]!==255||raw[raw.length-1]!==217)throw error(400,'Dữ liệu ảnh không đúng định dạng.');
 }
 if(!text&&!image)throw error(400,'Cần nội dung bài đọc hoặc ảnh minh họa.');
 if(!Array.isArray(b.questions)||b.questions.length>10)throw error(400,'Mỗi bài được tối đa 10 câu trắc nghiệm.');
 const questions=b.questions.map(q=>{
  if(!q||!Array.isArray(q.opts)||q.opts.length!==3||!Number.isInteger(q.correct)||q.correct<0||q.correct>2)throw error(400,'Mỗi câu cần 3 lựa chọn và một đáp án đúng.');
  const opts=q.opts.map(v=>string(v,300,true));if(new Set(opts.map(x=>x.toLocaleLowerCase('vi'))).size!==3)throw error(400,'Các lựa chọn của một câu không được trùng nhau.');
  return {q:string(q.q,400,true),opts,correct:q.correct}
 });
 return {title,author,theme,text,image,category,week,questions,qCount:questions.length,hasImage:!!image};
}
function output(doc,full=false){const x=doc.data(),base={id:doc.id,title:x.title,author:x.author,theme:x.theme,category:x.category,week:x.week,qCount:x.qCount,hasImage:x.hasImage,revision:x.revision};return full?{...base,text:x.text,image:x.image,questions:x.questions}:base}
async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');
 const send=(status,data)=>res.status(status).json(data);
 try{
  if(req.method!=='POST')return send(405,{error:'Chỉ hỗ trợ POST.'});
  const header=req.headers.authorization||'';if(typeof header!=='string'||!header.startsWith('Bearer '))return send(401,{error:'Vui lòng đăng nhập.'});
  if(!getApps().length)initializeApp({credential:cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),projectId:PROJECT});
  let token;try{token=await getAuth().verifyIdToken(header.slice(7),true)}catch{return send(401,{error:'Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại.'})}
  let body;try{body=typeof req.body==='string'?JSON.parse(req.body):req.body}catch{return send(400,{error:'Dữ liệu không hợp lệ.'})}
  if(!body||typeof body!=='object'||Array.isArray(body))return send(400,{error:'Dữ liệu không hợp lệ.'});
  const action=body.action;if(!['list','get','save','delete'].includes(action))return send(400,{error:'Thao tác không hợp lệ.'});
  if((action==='save'||action==='delete')&&token.uid!==ADMIN)return send(403,{error:'Chỉ giáo viên quản trị được chỉnh sửa bài đọc.'});
  const db=getFirestore(),ref=db.collection(COL);
  if(action==='list'){
   const snap=await ref.orderBy('updatedAt','desc').select('title','author','theme','category','week','qCount','hasImage','revision').limit(301).get();
   return send(200,{books:snap.docs.slice(0,300).map(d=>output(d)),truncated:snap.docs.length>300})
  }
  if(action==='get'){
   if(!validId(body.id))return send(400,{error:'Mã bài đọc không hợp lệ.'});const snap=await ref.doc(body.id).get();if(!snap.exists)return send(404,{error:'Bài đọc không còn trong kho.'});return send(200,{book:output(snap,true)})
  }
  const edit=body.id!==undefined&&body.id!==null&&body.id!=='';
  if(action==='save'){
   const book=normalizeBook(body.book);
   if(!edit){const id=randomUUID();await ref.doc(id).create({...book,revision:1,createdAt:FieldValue.serverTimestamp(),updatedAt:FieldValue.serverTimestamp()});return send(201,{book:{...book,id,revision:1}})}
   if(!validId(body.id)||!Number.isInteger(body.revision)||body.revision<1)return send(400,{error:'Mã hoặc phiên bản bài đọc không hợp lệ.'});
   const target=ref.doc(body.id),rev=await db.runTransaction(async tx=>{const snap=await tx.get(target);if(!snap.exists)throw error(404,'Bài đọc không còn trong kho.');if(snap.data().revision!==body.revision)throw error(409,'Bài đọc đã được cập nhật ở nơi khác. Hãy mở lại bài trước khi chỉnh sửa.');const revision=body.revision+1;tx.update(target,{...book,revision,updatedAt:FieldValue.serverTimestamp()});return revision});
   return send(200,{book:{...book,id:body.id,revision:rev}})
  }
  if(!validId(body.id)||!Number.isInteger(body.revision)||body.revision<1)return send(400,{error:'Mã hoặc phiên bản bài đọc không hợp lệ.'});
  await db.runTransaction(async tx=>{const target=ref.doc(body.id),snap=await tx.get(target);if(!snap.exists)throw error(404,'Bài đọc không còn trong kho.');if(snap.data().revision!==body.revision)throw error(409,'Bài đọc đã thay đổi. Hãy làm mới rồi thử lại.');tx.delete(target)});
  return send(200,{ok:true});
 }catch(e){if(Number.isInteger(e.status)&&e.status>=400&&e.status<500)return send(e.status,{error:e.message});console.error('reading operation',String(e.code||'unknown'));return send(500,{error:'Máy chủ kho bài đọc chưa xử lí được. Vui lòng thử lại.'})}
}
module.exports=handler;
