import {pageOptions} from '../pagination.ts';
export async function readContactPage(store:any,owner:number,admin:boolean,query:any){
 const {limit,before}=pageOptions(query);const search=String(query.search||'').trim().slice(0,100);
 const rows=(await store.query(`SELECT c.id,c.name,c.phone,c.email,c.opt_in AS "optIn",c.notes,c.dob,
 c.birthday_automation_enabled AS "birthdayAutomationEnabled",c.avatar_data AS "avatarData",c.created_at AS "createdAt",c.owner_user_id AS "ownerUserId",
 COALESCE((SELECT jsonb_agg(m.group_id ORDER BY m.group_id) FROM contact_group_members m JOIN contact_groups g ON g.id=m.group_id WHERE m.contact_id=c.id AND g.owner_user_id=c.owner_user_id),'[]'::jsonb) AS "groupIds"
 FROM contacts c WHERE ($1::boolean OR c.owner_user_id=$2) AND ($3::int IS NULL OR c.id<$3)
 AND ($4='' OR POSITION(LOWER($4) IN LOWER(c.name||' '||c.phone||' '||COALESCE(c.email,'')))>0)
 ORDER BY c.id DESC LIMIT $5`,[admin,owner,before,search,limit+1])).rows;
 const more=rows.length>limit,items=rows.slice(0,limit);
 return {items,nextCursor:more?items.at(-1).id:null,hasMore:more};
}
