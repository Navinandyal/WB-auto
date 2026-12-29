import sharp from 'sharp';
/** Only UI photos/avatars: do not convert Meta template attachments to WebP. */
export async function optimizePhoto(data:string|null|undefined):Promise<string|null>{
 if(!data)return null;
 const match=data.match(/^data:image\/(jpeg|jpg|png|webp);base64,([a-zA-Z0-9+/=\s]+)$/);
 if(!match||data.length>3_000_000)throw Object.assign(new Error('Choose a JPEG, PNG or WebP photo under 2 MB.'),{statusCode:400});
 try{
  const bytes=Buffer.from(match[2],'base64');if(bytes.length>2_000_000)throw new Error('size');
  const output=await sharp(bytes,{limitInputPixels:16_000_000,animated:false}).rotate().resize({width:1024,height:1024,fit:'inside',withoutEnlargement:true}).webp({quality:78,effort:3}).toBuffer();
  return 'data:image/webp;base64,'+output.toString('base64');
 }catch{throw Object.assign(new Error('Photo is invalid or too large. Choose a smaller image.'),{statusCode:400});}
}
