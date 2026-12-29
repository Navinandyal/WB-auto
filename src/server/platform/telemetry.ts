import {NodeSDK} from '@opentelemetry/sdk-node';
import {OTLPTraceExporter} from '@opentelemetry/exporter-trace-otlp-http';
import {trace,SpanStatusCode} from '@opentelemetry/api';
import {logEvent} from './runtime.ts';
let sdk:NodeSDK|undefined;
if(process.env.OTEL_EXPORTER_OTLP_ENDPOINT){
 sdk=new NodeSDK({traceExporter:new OTLPTraceExporter({timeoutMillis:3000})});sdk.start();
}
export const tracer=trace.getTracer('greetsync');
export function apiSpan(method:string){return tracer.startSpan('HTTP '+method);}
export function endApiSpan(span:any,route:string,status:number){span.updateName(route);span.setAttribute('http.route',route);span.setAttribute('http.response.status_code',status);if(status>=500)span.setStatus({code:SpanStatusCode.ERROR});span.end();}
export async function closeTelemetry(){try{await sdk?.shutdown();}catch{logEvent('telemetry.failed',{component:'shutdown'});}}
