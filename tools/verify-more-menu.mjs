import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=name=>readFile(path.join(root,name),'utf8');
try{
 const [menu,shell,legacy,pubspec]=await Promise.all([
  read('mobile/lib/screens/user_more_screen.dart'),read('mobile/lib/screens/home_shell.dart'),
  read('mobile/lib/screens/settings_screen.dart'),read('mobile/pubspec.yaml'),
 ]);
 if(!shell.includes("import 'user_more_screen.dart';")||!shell.includes('UserMoreScreen()'))throw new Error('The app is not using the updated More menu.');
 if(/Birthday Automation|Help\s*&\s*Support|Birthday automation preferences|Setup and troubleshooting/.test(menu))throw new Error('An unwanted More menu entry is still present.');
 if(legacy.includes('class ')||!legacy.includes("export 'user_more_screen.dart';"))throw new Error('A duplicate legacy More menu exists.');
 for(const label of ['Privacy Policy','Terms & Conditions','FAQ','Deactivate Account','Logout'])if(!menu.includes(label))throw new Error('A required More item is missing: '+label);
 if(!pubspec.includes('version: 1.0.29+30')||!menu.includes('Version 1.0.29 (30)'))throw new Error('The build does not contain the verified menu revision.');
 console.log('[OK] More menu verified: Birthday Automation and Help & Support removed. Build 1.0.29 (30).');
}catch(error){console.error('[ERROR] '+error.message);process.exitCode=1;}
