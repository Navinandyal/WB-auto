import {logEvent} from './runtime.ts';
export function installStructuredLogging(){
 for(const level of ['log','warn','error'] as const){
  console[level]=(...args:unknown[])=>{
   const first=typeof args[0]==='string'?args[0]:'';
   // Keep a component tag, never an arbitrary error message or SQL parameter.
   const component=first.match(/^\[([A-Za-z -]{1,30})\]/)?.[1]||'application';
   const error=args.find(value=>value instanceof Error) as any;
   const code=/^[A-Z0-9_]{1,50}$/.test(String(error?.code||''))?error.code:undefined;
   logEvent('legacy.'+level,{component,code});
  };
 }
}
