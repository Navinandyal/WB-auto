import {pageOptions} from '../pagination.ts';
export async function readContactPage(store:any,owner:number,admin:boolean,query:any){
 const {limit,before}=pageOptions(query);const search=String(query.search||'').trim().slice(0,100);
 const alphabetical=query.sort==='name';
 let cursor:{name:string;id:number}|null=null;
 if(query.after!=null){
  try{
   const raw=String(query.after);if(!alphabetical||raw.length>2048||!/^[A-Za-z0-9_-]+$/.test(raw))throw Error();
   cursor=JSON.parse(Buffer.from(raw,'base64url').toString('utf8'));
   if(!cursor||typeof cursor.name!=='string'||cursor.name.length>1000||!Number.isSafeInteger(cursor.id)||cursor.id<=0)throw Error();
  }catch{throw Object.assign(Error('Invalid alphabetical contact cursor.'),{statusCode:400});}
 }
 if(alphabetical&&before!==null)throw Object.assign(Error('Use the returned after cursor with alphabetical sorting.'),{statusCode:400});
 const rows=(await store.query(`SELECT c.id,LOWER(c.name) AS "sortName",c.name,c.phone,c.email,c.opt_in AS "optIn",c.notes,c.dob,
 c.birthday_automation_enabled AS "birthdayAutomationEnabled",c.avatar_data AS "avatarData",c.created_at AS "createdAt",c.owner_user_id AS "ownerUserId",
 COALESCE((SELECT jsonb_agg(m.group_id ORDER BY m.group_id) FROM contact_group_members m JOIN contact_groups g ON g.id=m.group_id WHERE m.contact_id=c.id AND g.owner_user_id=c.owner_user_id),'[]'::jsonb) AS "groupIds"
 FROM contacts c WHERE ($1::boolean OR c.owner_user_id=$2) AND ($3::int IS NULL OR c.id<$3)
 AND ($4='' OR POSITION(LOWER($4) IN LOWER(c.name||' '||c.phone||' '||COALESCE(c.email,'')))>0)
 AND ($6::text IS NULL OR (LOWER(c.name) COLLATE "C",c.id)>($6::text COLLATE "C",$7::int))
 ORDER BY ${alphabetical?'LOWER(c.name) COLLATE "C" ASC,c.id ASC':'c.id DESC'} LIMIT $5`,[admin,owner,before,search,limit+1,cursor?.name??null,cursor?.id??null])).rows;
 const more=rows.length>limit,page=rows.slice(0,limit),last=page.at(-1);
 const nextCursor=more?(alphabetical?Buffer.from(JSON.stringify({name:last.sortName,id:last.id})).toString('base64url'):last.id):null;
 const items=page.map(({sortName,...row}:any)=>row);
 return {items,nextCursor,hasMore:more};
}
