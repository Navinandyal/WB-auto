export function pageOptions(query:any){
 const limit=query?.limit==null?50:Number(query.limit);const before=query?.before==null?null:Number(query.before);
 if(!Number.isInteger(limit)||limit<1||limit>100||before!==null&&(!Number.isSafeInteger(before)||before<=0))throw Object.assign(new Error('Use a page size of 1-100 and a valid before ID.'),{statusCode:400});
 return {limit,before};
}
