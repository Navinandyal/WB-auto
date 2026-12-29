import React,{createContext,useContext,useEffect,useState,useCallback} from 'react';
export interface AppUser{id:number;uid:string;phone:string;email:string;name:string;displayName:string;role:string;}
interface AuthContextType{user:AppUser|null;idToken:string|null;loading:boolean;login:(mobile:string,password:string)=>Promise<void>;logout:()=>Promise<void>;fetchWithAuth:(url:string,options?:RequestInit)=>Promise<Response>;}
const AuthContext=createContext<AuthContextType|undefined>(undefined);
function normalizeUser(raw:any):AppUser{return{id:Number(raw.id),uid:raw.uid||'',phone:raw.phone||'',email:raw.email||'',name:raw.name||'User',displayName:raw.name||'User',role:raw.role||'business_user'};}
function csrf(){const cookie=document.cookie.split(';').map(x=>x.trim()).find(x=>/^(?:__Host-)?greetsync_csrf=/.test(x));return cookie?decodeURIComponent(cookie.slice(cookie.indexOf('=')+1)):'';}
async function request(url:string,options:RequestInit={}){
 const headers=new Headers(options.headers);if(!headers.has('Content-Type')&&!(options.body instanceof FormData))headers.set('Content-Type','application/json');
 if(!['GET','HEAD','OPTIONS'].includes(options.method||'GET'))headers.set('X-CSRF-Token',csrf());
 const signal=options.signal?AbortSignal.any([options.signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000);
 return fetch(url,{...options,headers,signal,credentials:'same-origin'});
}
let refreshPending:Promise<Response>|null=null;
export const AuthProvider:React.FC<{children:React.ReactNode}>=({children})=>{
 const[user,setUser]=useState<AppUser|null>(null),[loading,setLoading]=useState(true);
 const fetchWithAuth=useCallback(async(url:string,options:RequestInit={})=>{
  let response=await request(url,options);
  if(response.status===401&&!url.startsWith('/api/auth/')){
   if(!refreshPending)refreshPending=request('/api/auth/refresh',{method:'POST',body:'{}'}).finally(()=>{refreshPending=null;});
   const refreshed=await refreshPending;
   // A definitive 401 means the original operation was not authenticated.
   if(refreshed.ok)response=await request(url,options);
   else if(refreshed.status===401||refreshed.status===403)setUser(null);
  }
  return response;
 },[]);
 useEffect(()=>{let mounted=true;(async()=>{try{
  const legacy=localStorage.getItem('app_auth_token');let response:Response;
  if(legacy){response=await request('/api/auth/web-session',{method:'POST',headers:{Authorization:'Bearer '+legacy},body:'{}'});if(response.ok||[401,403].includes(response.status))localStorage.removeItem('app_auth_token');}
  else response=await request('/api/auth/me');
  if(response.status===401){const refreshed=await request('/api/auth/refresh',{method:'POST',body:'{}'});if(refreshed.ok)response=await request('/api/auth/me');}
  if(response.ok){const data=await response.json();if(mounted)setUser(normalizeUser(data.user));}
 }catch{/* Outages do not erase HttpOnly refresh cookies. */}finally{if(mounted)setLoading(false);}})();return()=>{mounted=false;};},[]);
 const login=async(mobile:string,password:string)=>{const response=await request('/api/auth/mobile-login',{method:'POST',body:JSON.stringify({mobile,password,client:'web'})});const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||'Login is temporarily unavailable.');localStorage.removeItem('app_auth_token');setUser(normalizeUser(data.user));};
 const logout=async()=>{await request('/api/auth/logout',{method:'POST',body:'{}'});localStorage.removeItem('app_auth_token');setUser(null);};
 return <AuthContext.Provider value={{user,idToken:null,loading,login,logout,fetchWithAuth}}>{children}</AuthContext.Provider>;
};
export const useAuth=()=>{const value=useContext(AuthContext);if(!value)throw Error('AuthProvider missing');return value;};
