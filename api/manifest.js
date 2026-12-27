const leagueId='58864905-5ba1-4a6c-83fb-5204b7879718';
const defaults={id:'/',name:'EPP Halı Saha Ligi',short_name:'EPP Lig',lang:'tr',start_url:'/',scope:'/',display:'standalone',background_color:'#071b12',theme_color:'#10291f',icons:[{src:'/epp-icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},{src:'/epp-icon-512.png',sizes:'512x512',type:'image/png',purpose:'any'},{src:'/epp-logo.svg',sizes:'any',type:'image/svg+xml',purpose:'any'}]};
export default async function handler(req,res){
 let manifest={...defaults},ok=false;
 if(process.env.VITE_EPP_STAGING==='true'){res.setHeader('Content-Type','application/manifest+json; charset=utf-8');res.setHeader('Cache-Control','no-store');return res.status(200).json({...defaults,name:'EPP Test Ortamı',short_name:'EPP Test'});}
 try{
  const base=process.env.VITE_SUPABASE_URL, key=process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if(!base||!key)throw new Error('Missing public brand configuration');
  const endpoint=new URL('/rest/v1/epp_brand_settings',base);
  endpoint.searchParams.set('league_id','eq.'+leagueId);
  endpoint.searchParams.set('select','app_name,short_name,base_color,logo_version,revision');
  const r=await fetch(endpoint,{headers:{apikey:key},signal:AbortSignal.timeout(5000)});
  if(!r.ok)throw new Error('Brand read failed');
  const [b]=await r.json();if(!b)throw new Error('Brand missing');
  manifest={...defaults,name:b.app_name,short_name:b.short_name,theme_color:b.base_color,background_color:b.base_color};
  if(b.logo_version&&/^[0-9a-f-]{36}$/.test(b.logo_version)){
   const root=new URL('/storage/v1/object/public/epp-brand-assets/'+leagueId+'/'+b.logo_version+'/',base).href;
   manifest.icons=[{src:root+'icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},{src:root+'logo-512.png',sizes:'512x512',type:'image/png',purpose:'any'}];
  }
  ok=true;
 }catch{}
 res.setHeader('Content-Type','application/manifest+json; charset=utf-8');
 res.setHeader('Cache-Control',ok?'public, max-age=0, s-maxage=30, must-revalidate':'no-store');
 res.setHeader('X-Brand-Source',ok?'database':'fallback');
 res.status(200).json(manifest);
}
