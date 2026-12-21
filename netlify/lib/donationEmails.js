// Emails sent when a donation or order is paid. Shared by the Stripe webhook
// (donation-webhook.js) and by confirm-payment-status.js, which the donor's
// browser calls right after paying, so the emails do not depend on the webhook
// endpoint being switched on in Stripe.
// Uses Node's built-in fetch. Importing node-fetch here crashed the function
// at load on Netlify (fetch-blob: "Class extends value"), which is also why
// the old webhook was failing.

// Admin email addresses for notifications
const ADMIN_EMAILS = [
  'sjsledhockey@hotmail.com',
  'kristigonzales1977@yahoo.com'
];

// --- Car decals -----------------------------------------------------------
// Keep the tag in step with car-decal-checkout.js.
const CAR_DECAL_TAG = 'car-decals-2026-27';
const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const listFromEnv = (value) =>
  (value || '').split(',').map((item) => item.trim()).filter(Boolean);

// --- Have My Back ---------------------------------------------------------
// Keep the tag and tier labels in step with have-my-back-checkout.js.
const HAVE_MY_BACK_TAG = 'have-my-back-2026-27';
const HAVE_MY_BACK_TIERS = {
  individual: 'Individual Supporter',
  family: 'Family Supporter',
  business: 'Business Supporter',
  all: 'All Players Sponsor',
};

// Who hears about each Have My Back sale. The addresses and numbers live in
// Netlify env (HMB_NOTIFY_EMAILS, HMB_NOTIFY_SMS, comma separated), not here:
// this repository is public.
//
// Texts go through Telnyx and need TELNYX_API_KEY and TELNYX_PHONE_NUMBER on
// this site. Until those are set the text is skipped and logged; the email
// still goes.
async function sendHaveMyBackAlerts(donation) {
  const tier = HAVE_MY_BACK_TIERS[donation.supporter_tier] || 'Supporter';
  // player_name is the list from have-my-back-checkout, joined with "; ".
  const player = (donation.player_name || 'Where needed most (to assign)').replace(/; /g, ', ');
  const amount = `$${Number(donation.amount).toFixed(2).replace(/\.00$/, '')}`;

  const emails = listFromEnv(process.env.HMB_NOTIFY_EMAILS);
  const resendApiKey = process.env.RESEND_API_KEY;
  if (emails.length && resendApiKey) {
    const row = (label, value) => `
      <tr>
        <td style="padding: 8px 10px; border-bottom: 1px solid #eee; font-weight: bold;">${label}</td>
        <td style="padding: 8px 10px; border-bottom: 1px solid #eee;">${escapeHtml(value)}</td>
      </tr>`;
    const html = `
      <div style="font-family: Arial, sans-serif; color: #333; max-width: 560px; margin: 0 auto;">
        <h1 style="background: #1e3a5f; color: #ffd700; font-size: 22px; padding: 18px; margin: 0; border-radius: 10px 10px 0 0;">Have My Back: new supporter</h1>
        <div style="border: 1px solid #e0e0e0; border-top: none; padding: 20px; border-radius: 0 0 10px 10px;">
          <p style="font-size: 18px; margin-top: 0;">Print <strong>${escapeHtml(donation.shirt_name)}</strong> on the shirt for: <strong>${escapeHtml(player)}</strong>.</p>
          <table style="width: 100%; border-collapse: collapse;">
            ${row('Name on shirt', donation.shirt_name)}
            ${row('Player', player)}
            ${row('Level', tier)}
            ${row('Paid', amount)}
            ${row('Supporter', donation.donor_name)}
            ${row('Email', donation.donor_email)}
            ${donation.donor_phone ? row('Phone', donation.donor_phone) : ''}
          </table>
          <p style="color: #666; font-size: 12px;">The full list is in the website admin under Events, Have My Back.</p>
        </div>
      </div>`;
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL || 'noreply@wingsofsteel.org',
          to: emails,
          subject: `Have My Back: ${donation.shirt_name} is backing ${player} (${amount})`,
          html,
        }),
      });
      if (!response.ok) throw new Error(`Resend API error: ${response.status} - ${await response.text()}`);
    } catch (error) {
      console.error('Have My Back alert email failed:', error);
    }
  } else {
    console.log('Have My Back alert email skipped: HMB_NOTIFY_EMAILS or RESEND_API_KEY is not set');
  }

  const numbers = listFromEnv(process.env.HMB_NOTIFY_SMS);
  const telnyxKey = process.env.TELNYX_API_KEY;
  const telnyxFrom = process.env.TELNYX_PHONE_NUMBER;
  if (!numbers.length || !telnyxKey || !telnyxFrom) {
    console.log('Have My Back alert text skipped: HMB_NOTIFY_SMS, TELNYX_API_KEY or TELNYX_PHONE_NUMBER is not set');
    return;
  }
  // Plain ASCII keeps it to one message segment.
  const text =
    `Wings of Steel - Have My Back: ${donation.shirt_name} backed ${player}. ${tier}, ${amount}.`
      .replace(/[^\x20-\x7E]/g, '')
      .slice(0, 300);
  for (const to of numbers) {
    try {
      const response = await fetch('https://api.telnyx.com/v2/messages', {
        method: 'POST',
        headers: { Authorization: `Bearer ${telnyxKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: telnyxFrom, to, text }),
      });
      if (!response.ok) throw new Error(`Telnyx API error: ${response.status} - ${await response.text()}`);
    } catch (error) {
      console.error('Have My Back alert text failed:', error);
    }
  }
}

async function sendResendEmail({ to, subject, html }) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    console.error('RESEND_API_KEY not configured');
    return;
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL || 'noreply@wingsofsteel.org',
      to,
      subject,
      html,
    }),
  });
  if (!response.ok) throw new Error(`Resend API error: ${response.status} - ${await response.text()}`);
}

// One decal order, three messages: a confirmation to the buyer, an order
// alert to the team, and a text.
//
// The alert goes to ADMIN_EMAILS plus anyone in Netlify env DECAL_NOTIFY_EMAILS
// (comma separated). Texts go to DECAL_NOTIFY_SMS through Telnyx and need
// TELNYX_API_KEY and TELNYX_PHONE_NUMBER on this site; until those are set the
// text is skipped and logged. Extra addresses and numbers live in env, not
// here, because this repository is public.
async function sendCarDecalEmails(donation) {
  const items = Array.isArray(donation.order_items) ? donation.order_items : [];
  const count = donation.ticket_count ?? items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const total = `$${Number(donation.amount).toFixed(2)}`;
  const summary = items.map((item) => `${item.quantity} x #${item.number}`).join(', ');
  const itemRows = items
    .map(
      (item) => `
        <tr>
          <td style="padding: 8px 10px; border-bottom: 1px solid #eee;">Car decal, number <strong>#${escapeHtml(item.number)}</strong></td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #eee; text-align: right;">${escapeHtml(item.quantity)}</td>
        </tr>`
    )
    .join('');
  const itemsTable = `
    <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
      <tr>
        <th style="padding: 8px 10px; text-align: left; border-bottom: 2px solid #1e3a5f;">Decal</th>
        <th style="padding: 8px 10px; text-align: right; border-bottom: 2px solid #1e3a5f;">Quantity</th>
      </tr>
      ${itemRows}
      <tr>
        <td style="padding: 8px 10px; font-weight: bold;">Total paid (${count} decal${count === 1 ? '' : 's'})</td>
        <td style="padding: 8px 10px; text-align: right; font-weight: bold;">${total}</td>
      </tr>
    </table>`;
  const shell = (heading, body) => `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto;">
      <h1 style="background: #1e3a5f; color: #fff; font-size: 24px; padding: 22px; margin: 0; text-align: center; border-radius: 10px 10px 0 0;">${heading}</h1>
      <div style="border: 1px solid #e0e0e0; border-top: none; padding: 24px; border-radius: 0 0 10px 10px;">${body}</div>
    </div>`;

  // 1. The buyer.
  try {
    await sendResendEmail({
      to: donation.donor_email,
      subject: `Your Wings of Steel car decal order - ${total}`,
      html: shell(
        'Thank you for your order',
        `<p style="font-size: 18px; margin-top: 0;">Dear ${escapeHtml(donation.donor_name)},</p>
         <p>We have your car decal order. Each decal is about 4 x 5 inches.</p>
         ${itemsTable}
         <p>Someone from the team will be in touch about getting your decals to you.
         Questions? Write to info@wingsofsteel.org.</p>
         <p>Every decal helps pay for equipment, travel and tournament fees for our athletes.</p>
         <p style="margin-bottom: 0;">With gratitude,<br><strong>The Wings of Steel Team</strong></p>
         <p style="color: #666; font-size: 12px;">Payment ID: ${escapeHtml(donation.stripe_payment_intent_id)}</p>`
      ),
    });
  } catch (error) {
    console.error('Car decal confirmation email failed:', error);
  }

  // 2. The team.
  // Kristi is not copied on decal sales either (David, 2026-12-20).
  const teamEmails = [...new Set([...ADMIN_EMAILS, ...listFromEnv(process.env.DECAL_NOTIFY_EMAILS)].map((e) => e.toLowerCase()))]
    .filter((e) => e !== 'kristigonzales1977@yahoo.com');
  try {
    await sendResendEmail({
      to: teamEmails,
      subject: `Car decal order: ${summary} - ${donation.donor_name} (${total})`,
      html: shell(
        'New car decal order',
        `${itemsTable}
         <table style="width: 100%; border-collapse: collapse;">
           <tr><td style="padding: 6px 10px; font-weight: bold;">Buyer</td><td style="padding: 6px 10px;">${escapeHtml(donation.donor_name)}</td></tr>
           <tr><td style="padding: 6px 10px; font-weight: bold;">Email</td><td style="padding: 6px 10px;">${escapeHtml(donation.donor_email)}</td></tr>
           ${donation.donor_phone ? `<tr><td style="padding: 6px 10px; font-weight: bold;">Phone</td><td style="padding: 6px 10px;">${escapeHtml(donation.donor_phone)}</td></tr>` : ''}
           ${donation.player_name ? `<tr><td style="padding: 6px 10px; font-weight: bold;">Player or family</td><td style="padding: 6px 10px;">${escapeHtml(donation.player_name)}</td></tr>` : ''}
           <tr><td style="padding: 6px 10px; font-weight: bold;">Paid</td><td style="padding: 6px 10px;">${total} by card on the website</td></tr>
         </table>
         <p style="color: #666; font-size: 12px;">Every order is in the website admin under Events, Car Decals.</p>`
      ),
    });
  } catch (error) {
    console.error('Car decal order alert email failed:', error);
  }

  // 3. The text.
  const numbers = listFromEnv(process.env.DECAL_NOTIFY_SMS);
  const telnyxKey = process.env.TELNYX_API_KEY;
  const telnyxFrom = process.env.TELNYX_PHONE_NUMBER;
  if (!numbers.length || !telnyxKey || !telnyxFrom) {
    console.log('Car decal order text skipped: DECAL_NOTIFY_SMS, TELNYX_API_KEY or TELNYX_PHONE_NUMBER is not set');
    return;
  }
  // Plain ASCII keeps it to one message segment.
  const text = `Wings of Steel decal order: ${summary} for ${donation.donor_name}. ${total} paid.`
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, 300);
  for (const to of numbers) {
    try {
      const response = await fetch('https://api.telnyx.com/v2/messages', {
        method: 'POST',
        headers: { Authorization: `Bearer ${telnyxKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: telnyxFrom, to, text }),
      });
      if (!response.ok) throw new Error(`Telnyx API error: ${response.status} - ${await response.text()}`);
    } catch (error) {
      console.error('Car decal order text failed:', error);
    }
  }
}

// Send admin notification email via Resend
async function sendAdminNotification(donation) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    console.error('RESEND_API_KEY not configured for admin notification');
    return;
  }

  const fromEmail = process.env.RESEND_FROM_EMAIL || 'noreply@wingsofsteel.org';
  const donorName = donation.is_anonymous ? 'Anonymous' : donation.donor_name;

  const amount = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(donation.amount);

  const isRecurring = donation.donation_type === 'recurring';
  const eventTag = donation.event_tag;
  const eventSource = eventTag === 'topgolf-oct-2026' ? 'Topgolf Fundraiser — Oct 25, 2026 (Youth)'
    : eventTag === 'topgolf-youth' ? 'TopGolf Fundraiser — Mar 2026 Youth'
    : eventTag === 'topgolf-adult' ? 'TopGolf Fundraiser — Mar 2026 Adult'
    : eventTag === 'golf-outing' ? 'Tom Brake Memorial Golf Outing'
    : eventTag === 'hockey-for-a-cause' ? 'Hockey for a Cause'
    : eventTag === CAR_DECAL_TAG ? 'Car Decals'
    : eventTag === HAVE_MY_BACK_TAG ? 'Have My Back'
    : eventTag ? eventTag.replace(/-/g, ' ')
    : 'General Donation';

  const adminEmailHtml = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <title>New Donation Received</title>
    </head>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: #1e3a5f; padding: 20px; text-align: center; border-radius: 10px 10px 0 0;">
        <h1 style="color: #ffd700; margin: 0; font-size: 24px;">💰 New Donation Received!</h1>
      </div>

      <div style="background: #fff; padding: 30px; border: 1px solid #e0e0e0; border-top: none; border-radius: 0 0 10px 10px;">
        <div style="background: #d4edda; padding: 20px; border-radius: 5px; margin-bottom: 20px; text-align: center;">
          <p style="margin: 0; font-size: 32px; font-weight: bold; color: #155724;">${amount}</p>
          <p style="margin: 5px 0 0 0; color: #155724;">${isRecurring ? 'Monthly Recurring Donation' : 'One-Time Donation'}</p>
        </div>

        <table style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Donor:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${donorName}</td>
          </tr>
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Email:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${donation.donor_email}</td>
          </tr>
          ${donation.donor_phone ? `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Phone:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${donation.donor_phone}</td>
          </tr>
          ` : ''}
          ${donation.company_name ? `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Company:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${donation.company_name}</td>
          </tr>
          ` : ''}
          ${donation.player_name ? `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">${eventTag === HAVE_MY_BACK_TAG ? 'Backing:' : 'In Honor Of:'}</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${donation.player_name}</td>
          </tr>
          ` : ''}
          ${donation.shirt_name ? `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Name on shirt:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${escapeHtml(donation.shirt_name)} (${HAVE_MY_BACK_TIERS[donation.supporter_tier] || 'Supporter'})</td>
          </tr>
          ` : ''}
          ${donation.team_type ? `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Team:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${donation.team_type === 'adult' ? 'Adult Team' : 'Youth Team'}</td>
          </tr>
          ` : ''}
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Source:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${eventSource}</td>
          </tr>
          ${donation.ticket_count != null ? `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Tickets:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${donation.ticket_count} ($${Number(donation.ticket_amount ?? 0).toFixed(2)})</td>
          </tr>
          ` : ''}
          ${Number(donation.addon_donation ?? 0) > 0 ? `
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Add-on donation:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee; color: #b7791f; font-weight: bold;">$${Number(donation.addon_donation).toFixed(2)}</td>
          </tr>
          ` : ''}
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Date:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${new Date(donation.created_at).toLocaleString()}</td>
          </tr>
          <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-weight: bold;">Payment ID:</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee; font-size: 12px; font-family: monospace;">${donation.stripe_payment_intent_id}</td>
          </tr>
        </table>

        ${donation.message ? `
        <div style="background: #fff3cd; padding: 15px; border-left: 4px solid #ffc107; margin: 20px 0;">
          <p style="margin: 0; font-weight: bold;">Donor Message:</p>
          <p style="margin: 5px 0 0 0; font-style: italic;">"${donation.message}"</p>
        </div>
        ` : ''}

        <p style="text-align: center; margin-top: 20px; color: #666; font-size: 12px;">
          This is an automated notification from the Wings of Steel website.
        </p>
      </div>
    </body>
    </html>
  `;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        // Kristi is not copied on Have My Back sales (David, 2026-12-20).
        to: eventTag === HAVE_MY_BACK_TAG
          ? ADMIN_EMAILS.filter((e) => e.toLowerCase() !== 'kristigonzales1977@yahoo.com')
          : ADMIN_EMAILS,
        subject: `💰 New ${eventSource}: ${amount} from ${donorName}`,
        html: adminEmailHtml,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Resend API error: ${response.status} - ${errorText}`);
    }

    const result = await response.json();
    console.log('Admin notification email sent successfully:', result);
    return result;
  } catch (error) {
    console.error('Error sending admin notification email:', error);
    // Don't throw - we don't want to fail the webhook if admin email fails
  }
}

// Send thank you email via Resend
async function sendThankYouEmail(donation) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    console.error('RESEND_API_KEY not configured');
    return;
  }

  const fromEmail = process.env.RESEND_FROM_EMAIL || 'noreply@wingsofsteel.org';
  const toEmail = donation.donor_email;
  const donorName = donation.is_anonymous ? 'Valued Supporter' : donation.donor_name;

  const amount = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(donation.amount);

  const isRecurring = donation.donation_type === 'recurring';
  const playerHonor = donation.player_name ? ` in honor of ${donation.player_name}` : '';
  const companyName = donation.company_name ? ` on behalf of ${donation.company_name}` : '';

  const thankYouEventTag = donation.event_tag;
  const isHaveMyBack = thankYouEventTag === HAVE_MY_BACK_TAG;
  // One payment can back several people: player_name is the list, joined with "; ".
  const backedList = (donation.player_name || '').split('; ').filter(Boolean);
  // The $500 level: the name goes on every player's and coach's shirt.
  const backedEveryone = donation.supporter_tier === 'all';
  const backedPlayer =
    !backedEveryone && backedList.length === 1 && backedList[0] !== 'Where needed most' ? backedList[0] : null;
  const backedMany = !backedEveryone && backedList.length > 1;
  const thankYouSubject = isHaveMyBack
    ? `Thank you for having ${backedPlayer ? `${backedPlayer}'s` : 'our'} back - Wings of Steel`
    : thankYouEventTag === 'golf-outing'
    ? `Thank You for Registering — Tom Brake Memorial Golf Outing - ${amount}`
    : thankYouEventTag === 'hockey-for-a-cause'
    ? `Thank You — Hockey for a Cause - ${amount}`
    : thankYouEventTag === 'topgolf-oct-2026'
    ? `You're Registered — Topgolf Fundraiser, Oct 25 - ${amount}`
    : thankYouEventTag && thankYouEventTag.startsWith('topgolf')
    ? `Thank You for Registering — TopGolf Fundraiser - ${amount}`
    : `Thank You for Your Donation to Wings of Steel - ${amount}`;

  // Topgolf Oct 2026: the payment can be tickets, a gift, or both. Spell out
  // exactly what the person paid for and what it buys -- a bare "donation of $75"
  // tells a ticket buyer nothing about what they actually signed up for.
  const isTopgolfOct = thankYouEventTag === 'topgolf-oct-2026';
  const ticketCount = donation.ticket_count ?? 0;
  const addonDonation = Number(donation.addon_donation ?? 0);
  const ticketTotal = Number(donation.ticket_amount ?? 0);
  const fmt = (n) => new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(n);

  const emailHtml = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${isTopgolfOct ? "You're Registered — Topgolf Fundraiser" : 'Thank You for Your Donation'}</title>
    </head>
    <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
      <div style="background: linear-gradient(135deg, #1e3a5f 0%, #2d4a6b 100%); padding: 30px; text-align: center; border-radius: 10px 10px 0 0;">
        <h1 style="color: #fff; margin: 0; font-size: 28px;">Thank You!</h1>
      </div>
      
      <div style="background: #fff; padding: 30px; border: 1px solid #e0e0e0; border-top: none; border-radius: 0 0 10px 10px;">
        <p style="font-size: 18px; margin-bottom: 20px;">Dear ${donorName},</p>
        
        ${isTopgolfOct ? `
        <p style="margin-bottom: 20px;">
          You're in! Thank you for supporting the Wings of Steel <strong>youth team</strong> at our Topgolf fundraiser${companyName}.
        </p>

        <div style="background: #e8f5e9; padding: 20px; border-radius: 5px; margin: 20px 0; border-left: 4px solid #2e7d32;">
          <h3 style="margin-top: 0; color: #1b5e20;">Your Support</h3>
          <table style="width: 100%; border-collapse: collapse;">
            ${ticketCount ? `
            <tr>
              <td style="padding: 8px 0;">${ticketCount} &times; event ticket</td>
              <td style="padding: 8px 0; text-align: right;">${fmt(ticketTotal)}</td>
            </tr>
            ` : ''}
            ${addonDonation > 0 ? `
            <tr>
              <td style="padding: 8px 0;">Additional donation to the team</td>
              <td style="padding: 8px 0; text-align: right;">${fmt(addonDonation)}</td>
            </tr>
            ` : ''}
            <tr style="border-top: 2px solid #2e7d32;">
              <td style="padding: 8px 0; font-weight: bold;">Total</td>
              <td style="padding: 8px 0; text-align: right; font-weight: bold;">${amount}</td>
            </tr>
          </table>
        </div>

        <div style="background: #f5f5f5; padding: 20px; border-radius: 5px; margin: 20px 0;">
          <h3 style="margin-top: 0; color: #1e3a5f;">Where &amp; When</h3>
          <p style="margin: 0 0 6px 0;"><strong>Sunday, October 25, 2026 &bull; 11:00 AM - 2:00 PM</strong></p>
          <p style="margin: 0 0 6px 0;">Topgolf Mount Laurel<br>104 Centerton Rd, Mount Laurel, NJ 08054</p>
          <p style="margin: 12px 0 0 0; color: #555; font-size: 14px;">
            Food and drink are available for purchase at the venue. Basket raffle,
            50/50 and silent auction on site.
          </p>
        </div>

        <p style="margin-bottom: 20px;">
          <strong>What your support pays for:</strong> ice time, sled and equipment
          maintenance, and travel for our youth athletes. Wings of Steel has never
          charged a child to play, and money raised at this event is what keeps that
          true for the 2026-2027 season.
        </p>
        ` : isHaveMyBack ? `
        <p style="margin-bottom: 20px;">
          Thank you for having ${backedPlayer ? `<strong>${escapeHtml(backedPlayer)}</strong>'s` : 'our'} back and helping send the team to San Jose for Nationals.
          ${backedEveryone
            ? `Your name goes on the back of every player's and coach's Have My Back shirt. You are sponsoring the whole team's trip to nationals.`
            : backedPlayer
            ? `Your name goes on the back of ${escapeHtml(backedPlayer)}'s Have My Back shirt, alongside their other supporters.`
            : backedMany
            ? `Your name goes on the back of ${backedList.length} Have My Back shirts: ${escapeHtml(backedList.join(', '))}.`
            : 'We will put your name on the shirt of a player who needs supporters most.'}
        </p>

        <p style="margin-bottom: 20px;">
          This is our 25th season helping children with disabilities get on the ice, and no
          child has ever paid to play. Supporters like you are the reason.
        </p>

        <div style="background: #fff8e1; padding: 20px; border-radius: 5px; margin: 20px 0; border-left: 4px solid #f5b800;">
          <p style="margin: 0 0 6px 0; color: #555; font-size: 13px; text-transform: uppercase; letter-spacing: 1px;">Printed on the shirt</p>
          <p style="margin: 0; font-size: 22px; font-weight: bold; color: #1e3a5f;">${escapeHtml(donation.shirt_name)}</p>
          <p style="margin: 10px 0 0 0; color: #555; font-size: 14px;">
            Spelled wrong? Reply to info@wingsofsteel.org before the shirts go to print and we will fix it.
          </p>
        </div>
        ` : `
        <p style="margin-bottom: 20px;">
          On behalf of Wings of Steel, we want to express our heartfelt gratitude for your generous donation of <strong>${amount}</strong>${playerHonor}${companyName}.
        </p>
        `}

        ${isRecurring ? `
        <div style="background: #e3f2fd; padding: 15px; border-radius: 5px; margin: 20px 0;">
          <p style="margin: 0; color: #1976d2; font-weight: bold;">
            Monthly Recurring Donation
          </p>
          <p style="margin: 5px 0 0 0; color: #1976d2;">
            Your donation will be automatically processed each month. You can cancel or modify your recurring donation at any time by contacting us.
          </p>
        </div>
        ` : ''}

        ${isTopgolfOct ? '' : `
        <p style="margin-bottom: 20px;">
          Your support makes it possible for us to provide equipment, ice time, and opportunities to athletes with disabilities. <strong>100% of your donation goes directly to supporting our players</strong> - we cover all processing fees.
        </p>
        `}

        <div style="background: #f5f5f5; padding: 20px; border-radius: 5px; margin: 20px 0;">
          <h3 style="margin-top: 0; color: #1e3a5f;">${isTopgolfOct ? 'Receipt' : 'Donation Details'}</h3>
          <table style="width: 100%; border-collapse: collapse;">
            <tr>
              <td style="padding: 8px 0; font-weight: bold;">Amount:</td>
              <td style="padding: 8px 0; text-align: right;">${amount}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; font-weight: bold;">Type:</td>
              <td style="padding: 8px 0; text-align: right;">${isRecurring ? 'Monthly Recurring' : 'One-Time'}</td>
            </tr>
            ${donation.player_name ? `
            <tr>
              <td style="padding: 8px 0; font-weight: bold;">${isHaveMyBack ? 'Backing:' : 'In Honor Of:'}</td>
              <td style="padding: 8px 0; text-align: right;">${donation.player_name}</td>
            </tr>
            ` : ''}
            ${donation.company_name ? `
            <tr>
              <td style="padding: 8px 0; font-weight: bold;">Company:</td>
              <td style="padding: 8px 0; text-align: right;">${donation.company_name}</td>
            </tr>
            ` : ''}
            <tr>
              <td style="padding: 8px 0; font-weight: bold;">Date:</td>
              <td style="padding: 8px 0; text-align: right;">${new Date(donation.created_at).toLocaleDateString()}</td>
            </tr>
            <tr>
              <td style="padding: 8px 0; font-weight: bold;">Payment ID:</td>
              <td style="padding: 8px 0; text-align: right; font-size: 12px; font-family: monospace;">${donation.stripe_payment_intent_id}</td>
            </tr>
          </table>
        </div>

        ${isTopgolfOct ? `
        <p style="margin-bottom: 20px;">
          <strong>Tax Note:</strong> Wings of Steel is a 501(c)(3) nonprofit organization.
          Event tickets cover goods and services you receive, so they are generally not
          tax-deductible.${addonDonation > 0 ? ` The ${fmt(addonDonation)} you added as a
          donation is.` : ''} Please keep this email for your records and check with your
          tax advisor.
        </p>
        ` : `
        <p style="margin-bottom: 20px;">
          <strong>Tax Deduction:</strong> Wings of Steel is a 501(c)(3) nonprofit organization. This receipt serves as documentation for your tax-deductible donation. Please keep this email for your records.
        </p>
        `}

        ${donation.message ? `
        <div style="background: #fff3cd; padding: 15px; border-left: 4px solid #ffc107; margin: 20px 0;">
          <p style="margin: 0; font-style: italic;">"${donation.message}"</p>
        </div>
        ` : ''}

        <p style="margin-bottom: 20px;">
          ${isTopgolfOct
            ? 'See you at Topgolf on October 25 &mdash; thank you for helping us break barriers and build champions!'
            : 'Thank you again for your generosity and for helping us break barriers and build champions!'}
        </p>

        <p style="margin-bottom: 0;">
          With gratitude,<br>
          <strong>The Wings of Steel Team</strong>
        </p>
      </div>

      <div style="text-align: center; margin-top: 20px; color: #666; font-size: 12px;">
        <p>Wings of Steel<br>
        Email: info@wingsofsteel.org<br>
        Website: <a href="https://wingsofsteel.org" style="color: #1e3a5f;">wingsofsteel.org</a></p>
      </div>
    </body>
    </html>
  `;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: toEmail,
        subject: thankYouSubject,
        html: emailHtml,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Resend API error: ${response.status} - ${errorText}`);
    }

    const result = await response.json();
    console.log('Thank you email sent successfully:', result);
    return result;
  } catch (error) {
    console.error('Error sending thank you email:', error);
    throw error;
  }
}

// A receipt and thank-you for a check or cash order typed into the admin.
// Email reuses the card thank-you; the text goes through Telnyx and needs
// TELNYX_API_KEY and TELNYX_PHONE_NUMBER (skipped and reported when not set).
// Returns { email, sms }, each 'sent', 'skipped' or 'failed', so the admin can
// tell the person entering the order what actually went out.
export async function sendHaveMyBackReceipt(donation, { email, sms }) {
  const result = { email: 'skipped', sms: 'skipped' };
  if (email && donation.donor_email) {
    try {
      await sendThankYouEmail(donation);
      result.email = 'sent';
    } catch (error) {
      console.error('Have My Back receipt email failed:', error);
      result.email = 'failed';
    }
  }
  if (sms && donation.donor_phone) {
    const telnyxKey = process.env.TELNYX_API_KEY;
    const telnyxFrom = process.env.TELNYX_PHONE_NUMBER;
    const digits = String(donation.donor_phone).replace(/\D/g, '');
    const to = digits.length === 10 ? `+1${digits}` : digits.length === 11 && digits.startsWith('1') ? `+${digits}` : '';
    if (!telnyxKey || !telnyxFrom || !to) {
      console.log('Have My Back receipt text skipped: Telnyx is not set up or the number is not valid');
    } else {
      const amount = `$${Number(donation.amount).toFixed(2).replace(/\.00$/, '')}`;
      const who = donation.supporter_tier === 'all'
        ? 'every player and coach'
        : (donation.player_name || 'a player').replace(/; /g, ', ');
      const text =
        `Thank you for having ${who}'s back and helping send Wings of Steel to Nationals in San Jose! ` +
        `We received your ${amount}. "${donation.shirt_name}" goes on the shirt. Receipt for your records: Wings of Steel is a 501(c)(3).`
          .replace(/[^\x20-\x7E]/g, '')
          .slice(0, 320);
      try {
        const response = await fetch('https://api.telnyx.com/v2/messages', {
          method: 'POST',
          headers: { Authorization: `Bearer ${telnyxKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: telnyxFrom, to, text }),
        });
        if (!response.ok) throw new Error(`Telnyx API error: ${response.status} - ${await response.text()}`);
        result.sms = 'sent';
      } catch (error) {
        console.error('Have My Back receipt text failed:', error);
        result.sms = 'failed';
      }
    }
  }
  return result;
}

// A decal order is a purchase, not a gift: it gets its own order confirmation
// and order alert instead of the donation emails.
export async function sendPaidDonationEmails(donation) {
  if (donation.event_tag === CAR_DECAL_TAG) {
    await sendCarDecalEmails(donation);
  } else {
    await sendThankYouEmail(donation);
    await sendAdminNotification(donation);
    // Have My Back: the volunteer running the shirt list hears about every
    // sale straight away, by email and by text.
    if (donation.event_tag === HAVE_MY_BACK_TAG) {
      await sendHaveMyBackAlerts(donation);
    }
  }
}

// Marks a donation paid and sends its emails, once. The update only matches a
// row that is not yet 'succeeded', so whichever of the webhook and the
// browser's confirm call arrives second sends nothing.
export async function markDonationPaid(supabase, match) {
  let query = supabase
    .from('donations')
    .update({ payment_status: 'succeeded', updated_at: new Date().toISOString() })
    .neq('payment_status', 'succeeded');
  for (const [column, value] of Object.entries(match)) query = query.eq(column, value);
  const { data: updated, error } = await query.select('*');
  if (error) throw error;

  for (const donation of updated || []) {
    try {
      await sendPaidDonationEmails(donation);
    } catch (emailError) {
      // The payment is recorded; a failed email must not undo that.
      console.error('Error sending emails:', emailError);
    }
  }
  return updated || [];
}
