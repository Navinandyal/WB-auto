/** A platform suggestion, never a locally fabricated Meta-approved template. */
export const birthdaySuggestion = {
 title:'Birthday wishes',festival:'Birthday',
 description:'Personalized birthday greeting. Contact name fills automatically for each recipient. Edit a copy and obtain Meta approval before sending.',
 templateName:'greetsync_birthday_wishes',language:'en_US',category:'MARKETING',
 header:'Happy Birthday',
 body:'Happy Birthday, {{name}}! Wishing you happiness, good health and a wonderful year filled with growth, confidence and new opportunities. May your day be special and your year ahead bring success and joyful moments.',
 footer:'Warm wishes from our team',buttons:[],isActive:true,
};
export async function ensureBirthdaySuggestion(store:any){
 const client=await store.connect();
 try{
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(716854,2)');
  await client.query(`INSERT INTO template_suggestions(title,festival,description,template_name,language,category,header,body,footer,buttons,is_active)
   SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,'[]'::jsonb,true
   WHERE NOT EXISTS(SELECT 1 FROM template_suggestions WHERE template_name=$4)`,
   [birthdaySuggestion.title,birthdaySuggestion.festival,birthdaySuggestion.description,birthdaySuggestion.templateName,birthdaySuggestion.language,birthdaySuggestion.category,birthdaySuggestion.header,birthdaySuggestion.body,birthdaySuggestion.footer]);
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
