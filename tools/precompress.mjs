import {readdir,readFile,writeFile} from 'node:fs/promises';
import {brotliCompress,gzip,constants} from 'node:zlib';
import {promisify} from 'node:util';
import path from 'node:path';
const br=promisify(brotliCompress),gz=promisify(gzip);
const root=path.resolve('dist/assets');
for(const name of await readdir(root)){
 if(!/\.(js|css|svg)$/.test(name))continue;
 const data=await readFile(path.join(root,name));if(data.length<1024)continue;
 await writeFile(path.join(root,name+'.br'),await br(data,{params:{[constants.BROTLI_PARAM_QUALITY]:6}}));
 await writeFile(path.join(root,name+'.gz'),await gz(data));
}
console.log('[OK] Brotli/gzip asset variants created.');
