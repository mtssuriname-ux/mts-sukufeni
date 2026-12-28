import type { NeonQueryFunction } from '@neondatabase/serverless';
import { allowAccountAttempt } from './accounts.js';
import { currentUser } from './auth.js';
import { managementRole } from './admin-work.js';
import { supportCategories, supportReference, supportStatuses } from '../src/support.js';

type Sql = NeonQueryFunction<false, false>;
const isId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
const text = (input: unknown) => typeof input === 'string' ? input.trim() : '';
const reply = (body: object, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const fail = (message: string, status: number) => reply({ message }, status);
const missing = () => fail('Dit ticket is niet beschikbaar.', 404);

export async function support(request: Request, url: URL, sql: Sql) {
  const user = await currentUser(request);
  if (!user) return fail('Log eerst in om hulp te vragen.', 401);
  const staff = url.searchParams.get('beheer') === '1';
  if (staff && !await managementRole(sql, user.id)) return fail('Je hebt geen toegang tot het ticketbeheer.', 403);
  const ticketId = url.searchParams.get('id');
  const page = Math.min(10000, Math.max(0, Number.parseInt(url.searchParams.get('page') ?? '', 10) || 0));
  const allowed = sql`(CASE WHEN ${staff} THEN public.market_management_role(${user.id}::uuid) IS NOT NULL
    ELSE t.owner_id = ${user.id}::uuid END)`;

  if (request.method === 'GET') {
    if (ticketId === null) {
      const filter = url.searchParams.get('status') ?? '';
      const account = url.searchParams.get('account');
      if (account !== null && (!staff || !isId(account))) return missing();
      if (filter && !Object.hasOwn(supportStatuses, filter)) return fail('Kies een geldige status.',400);
      const tickets = await sql`
        SELECT t.id,t.subject,t.category,t.status,t.updated_at, CASE WHEN ${staff} THEN u.name END AS requester
        FROM public.market_support_tickets t JOIN neon_auth."user" u ON u.id=t.owner_id
        WHERE ${allowed} AND (${filter}='' OR t.status=${filter})
          AND (${account}::uuid IS NULL OR t.owner_id=${account}::uuid)
        ORDER BY t.updated_at DESC,t.id DESC LIMIT 21 OFFSET ${page*20}`;
      return reply({ items: tickets.slice(0,20), more: tickets.length > 20 });
    }
    if (!isId(ticketId)) return missing();
    const [ticket] = await sql`
      SELECT t.id,t.subject,t.category,t.status,t.updated_at, CASE WHEN ${staff} THEN u.name END AS requester
      FROM public.market_support_tickets t JOIN neon_auth."user" u ON u.id=t.owner_id
      WHERE t.id=${ticketId}::uuid AND ${allowed}`;
    if (!ticket) return missing();
    const rows = await sql`
      SELECT m.id, m.staff, m.author_id=${user.id}::uuid AS mine, m.body, m.created_at
      FROM public.market_support_messages m JOIN public.market_support_tickets t ON t.id=m.ticket_id
      WHERE t.id=${ticketId}::uuid AND ${allowed}
      ORDER BY m.created_at DESC,m.id DESC LIMIT 51 OFFSET ${page*50}`;
    return reply({ ticket, messages: rows.slice(0,50).reverse(), more: rows.length > 50 });
  }

  if (request.method !== 'POST') return fail('Ongeldige aanvraag.',405);
  const input = await request.json().catch(() => null);
  const body = text(input?.body);
  if (input?.action === 'create') {
    const subject = text(input.subject);
    if (staff || !isId(input.id) || !Object.hasOwn(supportCategories, text(input.category)) ||
        subject.length < 3 || subject.length > 100 || !body || body.length > 2000)
      return fail('Kies een type en vul een onderwerp en bericht in.',400);
    if (!await allowAccountAttempt(sql, 'support-create', user.id, 12, 0))
      return fail('Je hebt in korte tijd meerdere tickets ingediend. Probeer het later opnieuw.',429);
    const [saved] = await sql`
      WITH created AS (
        INSERT INTO public.market_support_tickets (id,owner_id,category,subject)
        VALUES (${input.id}::uuid,${user.id}::uuid,${input.category},${subject})
        ON CONFLICT DO NOTHING RETURNING id
      ), message AS (
        INSERT INTO public.market_support_messages (id,ticket_id,author_id,staff,body)
        SELECT id,id,${user.id}::uuid,false,${body} FROM created
        RETURNING ticket_id
      )
      SELECT ticket_id AS id FROM message UNION ALL
      SELECT t.id FROM public.market_support_tickets t JOIN public.market_support_messages m ON m.id=t.id AND m.ticket_id=t.id
      WHERE t.id=${input.id}::uuid AND t.owner_id=${user.id}::uuid
        AND t.subject=${subject} AND t.category=${input.category} AND m.body=${body}`;
    return saved ? reply(saved,201) : fail('Ticket opslaan is niet gelukt. Probeer opnieuw.',409);
  }
  if (!isId(ticketId)) return missing();

  if (input?.action === 'message') {
    if (!isId(input.id) || !body || body.length > 2000) return fail('Schrijf een bericht van maximaal 2000 tekens.',400);
    if (!await allowAccountAttempt(sql, 'support-message', user.id, staff ? 250 : 60, 0))
      return fail('Je hebt in korte tijd meerdere berichten gestuurd. Probeer het later opnieuw.',429);
    const [result] = await sql`
      WITH target AS MATERIALIZED (
        SELECT t.id,t.status FROM public.market_support_tickets t WHERE t.id=${ticketId}::uuid AND ${allowed} FOR UPDATE
      ), inserted AS (
        INSERT INTO public.market_support_messages (id,ticket_id,author_id,staff,body)
        SELECT ${input.id}::uuid,id,${user.id}::uuid,${staff},${body} FROM target WHERE status<>'closed'
        ON CONFLICT DO NOTHING RETURNING id,ticket_id
      ), changed AS (
        UPDATE public.market_support_tickets t SET status=CASE WHEN ${staff} THEN 'answered' ELSE 'open' END, updated_at=now()
        FROM inserted WHERE t.id=inserted.ticket_id
      ), logged AS (
        INSERT INTO public.market_admin_work (actor,actor_name,kind,summary)
        SELECT u.id,u.name,'ticket_reply',${'Ticket beantwoord · ' + supportReference(ticketId)}
        FROM inserted JOIN neon_auth."user" u ON u.id=${user.id}::uuid WHERE ${staff}
      )
      SELECT status, EXISTS (SELECT FROM inserted) OR EXISTS (
        SELECT FROM public.market_support_messages m WHERE m.id=${input.id}::uuid AND m.ticket_id=target.id
          AND m.author_id=${user.id}::uuid AND m.staff=${staff} AND m.body=${body}
      ) AS saved FROM target`;
    if (!result) return missing();
    if (result.saved) return reply({ ok: true });
    return fail(result.status === 'closed' ? 'Dit ticket is gesloten. Dien zo nodig een nieuw verzoek in.' : 'Bericht opslaan is niet gelukt. Probeer opnieuw.',409);
  }
  if (staff && (input?.action === 'close' || input?.action === 'reopen')) {
    const next = input.action === 'close' ? 'closed' : 'open';
    const [result] = await sql`
      WITH target AS MATERIALIZED (
        SELECT t.id,t.status FROM public.market_support_tickets t WHERE t.id=${ticketId}::uuid AND ${allowed} FOR UPDATE
      ), changed AS (
        UPDATE public.market_support_tickets t SET status=${next},updated_at=now() FROM target
        WHERE t.id=target.id AND (CASE WHEN ${next}='closed' THEN target.status<>'closed' ELSE target.status='closed' END)
        RETURNING t.id
      ), logged AS (
        INSERT INTO public.market_admin_work (actor,actor_name,kind,summary)
        SELECT u.id,u.name,'ticket_close',${'Ticket gesloten · ' + supportReference(ticketId)}
        FROM changed JOIN neon_auth."user" u ON u.id=${user.id}::uuid WHERE ${next}='closed'
      )
      SELECT status, EXISTS (SELECT FROM changed) AS changed FROM target`;
    return result && (result.changed || result.status === next)
      ? reply({ ok:true }) : result ? fail('De ticketstatus is intussen gewijzigd.',409) : missing();
  }
  return fail('Ongeldige ticketactie.',400);
}
