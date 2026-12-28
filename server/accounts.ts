import { createHash } from 'node:crypto';
import { del } from '@vercel/blob';
import { waitUntil } from '@vercel/functions';
import type { NeonQueryFunction } from '@neondatabase/serverless';
import { currentUser } from './auth.js';

type Sql = NeonQueryFunction<false,false>;
const reply = (message:string,status=200) => Response.json({message},{status,headers:{'cache-control':'no-store'}});
const busy = () => reply('Te veel pogingen. Probeer later opnieuw.',429);

export async function allowAccountAttempt(sql:Sql,action:string,id:string,max:number,delay:number) {
  const bucket=createHash('sha256').update(action+':'+id).digest('hex');
  const [ok]=await sql`INSERT INTO public.account_throttle AS t(bucket) VALUES(${bucket})
    ON CONFLICT(bucket) DO UPDATE SET latest=now(),
      started=CASE WHEN t.started<now()-interval '1 hour' THEN now() ELSE t.started END,
      hits=CASE WHEN t.started<now()-interval '1 hour' THEN 1 ELSE t.hits+1 END
    WHERE t.latest<=now()-make_interval(secs=>${delay}::int)
      AND (t.hits<${max} OR t.started<now()-interval '1 hour') RETURNING 1`;
  return !!ok;
}

export async function cleanPhotos(sql:Sql) {
  const batch=await sql`SELECT path FROM public.photo_cleanup ORDER BY queued_at LIMIT 100`;
  const paths=batch.map(row=>row.path).filter(path=>/^(?:listings|profiles|pos-items)\/[\w-]+\.webp$/.test(path));
  if (!paths.length) return;
  await del(paths);
  await sql`DELETE FROM public.photo_cleanup WHERE path=ANY(${paths}::text[])`;
}

export async function accounts(request:Request,action:string,sql:Sql) {
  if (request.method!=='POST') return reply('Ongeldige aanvraag.',405);
  const input=await request.json().catch(()=>null);
  const {password,otp}=input??{};
  const headers={'content-type':'application/json',origin:new URL(request.url).origin};
  const send=(path:string,body:object)=>fetch(process.env.NEON_AUTH_URL+'/'+path,{
    method:'POST',headers,body:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)
  });
  if (action==='delete-account') {
    const user=await currentUser(request);
    if (!user) return reply('Log eerst in.',401);
    if (input?.confirm!=='VERWIJDEREN' || typeof password!=='string' || !password || password.length>128)
      return reply('Controleer je wachtwoord en bevestiging.',400);
    const [account]=await sql`SELECT u.email,(a.user_id IS NOT NULL OR EXISTS (SELECT FROM public.market_support_admins s WHERE s.user_id=u.id)) AS admin FROM neon_auth."user" u
      LEFT JOIN public.market_admins a ON a.user_id=u.id WHERE u.id=${user.id}`;
    if (!account) return reply('Log opnieuw in.',401);
    if (account.admin) return reply('Beheerders moeten eerst hun rol overdragen.',409);
    if (!await allowAccountAttempt(sql,action,user.id,5,1)) return busy();
    const auth=await send('sign-in/email',{email:account.email,password,rememberMe:false});
    if (!auth.ok || (await auth.json()).user?.id!==user.id) return reply('Controleer je wachtwoord en probeer opnieuw.',403);
    const [result]=await sql`SELECT public.erase_market_account(${user.id}::uuid,${account.email}) AS erased`;
    if (!result?.erased) return reply('Controleer je account. Beheerders moeten eerst hun rol overdragen.',409);
    waitUntil(cleanPhotos(sql).catch(()=>console.error('Photo cleanup queued for retry')));
    return reply('Account verwijderd.');
  }
  const email=typeof input?.email==='string'?input.email.trim().toLowerCase():'';
  if (email.length>254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply('Controleer je e-mailadres.',400);
  const start=action==='forgot';
  if (!start && (typeof password!=='string'||password.length<8||password.length>128||typeof otp!=='string'||!/^\d{4,10}$/.test(otp)))
    return reply('Controleer de code en kies een wachtwoord van minimaal 8 tekens.',400);
  if (!await allowAccountAttempt(sql,action,email,start?4:10,start?60:1)) return busy();
  const res=await send(start?'email-otp/request-password-reset':'email-otp/reset-password',start?{email}:{email,password,otp});
  if (res.status===429) return busy();
  if (res.status>=500 || res.status===405) return reply('Wachtwoordherstel is tijdelijk niet beschikbaar.',503);
  if (start && !res.ok && res.status!==400) return reply("Wachtwoordherstel is tijdelijk niet beschikbaar.",503);
  if (start) return reply('Als dit account bestaat, ontvang je een code. Kijk ook bij spam.');
  const result=res.ok ? await res.json() : null;
  if (result?.success!==true && result?.status!==true) return reply('Controleer de code en het nieuwe wachtwoord. Vraag zo nodig een nieuwe code aan.',400);
  return reply('Je wachtwoord is gewijzigd. Log opnieuw in.');
}
