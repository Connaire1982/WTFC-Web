// Cloudflare Worker "wtfc-mailer": sends the website contact form to the club inbox.
// It has no public address. Only the Pages project calls it, through the MAILER service binding.
// Its EMAIL binding (send_email) can only send from CONTACT_FROM to CONTACT_TO, so no API token is needed.
const CONTACT_TO = 'football@warrenpointtownfc.co.uk';
const CONTACT_FROM = 'website@web.warrenpointtownfc.co.uk';

export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return Response.json({ ok: false }, { status: 405 });
    try {
      const { replyTo, subject, text } = await request.json();
      await env.EMAIL.send({ to: CONTACT_TO, from: { email: CONTACT_FROM, name: 'WTFC website' }, replyTo, subject, text });
      return Response.json({ ok: true });
    } catch (e) {
      console.error('contact email failed', e.code || '', String(e));
      return Response.json({ ok: false, code: e.code || null }, { status: 502 });
    }
  },
};
