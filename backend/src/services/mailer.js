const net = require('node:net');
const tls = require('node:tls');

function cleanEnv(val) {
  return String(val || '').trim().replace(/^["']|["']$/g, '');
}

function getMailProvider() {
  if (cleanEnv(process.env.RESEND_API_KEY)) return 'resend';
  if (cleanEnv(process.env.BREVO_API_KEY)) return 'brevo';
  if (
    cleanEnv(process.env.SMTP_HOST) &&
    cleanEnv(process.env.SMTP_USER) &&
    cleanEnv(process.env.SMTP_PASS)
  ) {
    return 'smtp';
  }
  return 'none';
}

function isEmailDeliveryConfigured() {
  return getMailProvider() !== 'none';
}

function buildOtpHtml(code) {
  return `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 460px; margin: 0 auto; padding: 28px; background: #fdf9f8; border-radius: 16px; border: 1px solid #eadddd;">
    <div style="display: inline-block; background: #ff5459; color: #fff; font-weight: 800; padding: 6px 12px; border-radius: 999px; font-size: 13px;">Affordating</div>
    <h2 style="color: #1c1515; margin: 18px 0 8px;">Your 6-digit login code</h2>
    <p style="color: #6e6262; font-size: 15px; line-height: 1.5; margin: 0 0 20px;">
      Enter this verification code in the Affordating app. It expires in 5 minutes.
    </p>
    <div style="background: #ffffff; border: 1px solid #eadddd; border-radius: 12px; padding: 18px; text-align: center; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #a91d2e;">
      ${code}
    </div>
    <p style="color: #9a8e8e; font-size: 12px; margin: 20px 0 0;">
      If you didn’t request this code, you can safely ignore this email.
    </p>
  </div>`;
}

async function sendViaResend({ to, subject, html, text }) {
  const apiKey = cleanEnv(process.env.RESEND_API_KEY);
  const rawFrom = cleanEnv(process.env.EMAIL_FROM) || 'Affordating <onboarding@resend.dev>';
  const from = rawFrom.includes('@') ? rawFrom : 'Affordating <onboarding@resend.dev>';
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from, to: [to], subject, html, text }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Resend error (${res.status}): ${body || 'Failed to send email'}`);
  }
}

async function sendViaBrevo({ to, subject, html, text }) {
  const senderRaw = cleanEnv(process.env.EMAIL_FROM) || cleanEnv(process.env.SMTP_USER) || 'noreply@workforme.space';
  const match = senderRaw.match(/^(.*)<([^>]+)>$/);
  const sender = match
    ? { name: match[1].trim(), email: match[2].trim() }
    : { name: 'Affordating', email: senderRaw.trim() };

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': cleanEnv(process.env.BREVO_API_KEY),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sender,
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Brevo error (${res.status}): ${body || 'Failed to send email'}`);
  }
}

function sendViaSmtp({ to, subject, html, text }) {
  const host = cleanEnv(process.env.SMTP_HOST);
  const port = Number(cleanEnv(process.env.SMTP_PORT) || 465);
  const user = cleanEnv(process.env.SMTP_USER);
  const pass = cleanEnv(process.env.SMTP_PASS);
  const emailFrom = cleanEnv(process.env.EMAIL_FROM);
  const fromAddr = (emailFrom || user).replace(/^.*<([^>]+)>$/, '$1').trim();
  const fromHeader = emailFrom || `Affordating <${fromAddr}>`;
  const useImplicitTls = port === 465 || cleanEnv(process.env.SMTP_SECURE) === 'true';

  return new Promise((resolve, reject) => {
    let socket = useImplicitTls
      ? tls.connect({ host, port, servername: host })
      : net.connect({ host, port });

    let buffer = '';
    let settled = false;
    let currentResolve = null;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      reject(err);
    };

    const timeout = setTimeout(() => fail(new Error('SMTP connection timed out')), 15000);

    const readResponse = () =>
      new Promise((res, rej) => {
        const check = () => {
          const lines = buffer.split(/\r?\n/);
          for (let i = 0; i < lines.length - 1; i++) {
            const line = lines[i];
            if (/^\d{3} /.test(line)) {
              const full = lines.slice(0, i + 1).join('\n');
              buffer = lines.slice(i + 1).join('\n');
              currentResolve = null;
              res(full);
              return true;
            }
          }
          return false;
        };
        if (check()) return;
        currentResolve = () => {
          if (check()) return;
        };
        socket.once('error', rej);
      });

    const sendCmd = async (cmd, expectedPrefix) => {
      socket.write(`${cmd}\r\n`);
      const resp = await readResponse();
      if (!resp.split('\n').pop().startsWith(expectedPrefix)) {
        throw new Error(`SMTP command failed (${cmd.split(' ')[0]}): ${resp}`);
      }
      return resp;
    };

    const attachData = (sock) => {
      sock.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        if (currentResolve) currentResolve();
      });
      sock.on('error', fail);
    };

    attachData(socket);

    (async () => {
      const greeting = await readResponse();
      if (!greeting.startsWith('220')) {
        throw new Error(`SMTP greeting error: ${greeting}`);
      }

      await sendCmd(`EHLO affordating.local`, '250');

      if (!useImplicitTls) {
        await sendCmd('STARTTLS', '220');
        socket = tls.connect({ socket, servername: host });
        buffer = '';
        attachData(socket);
        await sendCmd(`EHLO affordating.local`, '250');
      }

      await sendCmd('AUTH LOGIN', '334');
      await sendCmd(Buffer.from(user, 'utf8').toString('base64'), '334');
      await sendCmd(Buffer.from(pass, 'utf8').toString('base64'), '235');

      await sendCmd(`MAIL FROM:<${fromAddr}>`, '250');
      await sendCmd(`RCPT TO:<${to}>`, '250');
      await sendCmd('DATA', '354');

      const boundary = `=_affordating_${Date.now().toString(36)}`;
      const mimeBody = [
        `From: ${fromHeader}`,
        `To: ${to}`,
        `Subject: ${subject}`,
        'MIME-Version: 1.0',
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        '',
        `--${boundary}`,
        'Content-Type: text/plain; charset="utf-8"',
        '',
        text,
        `--${boundary}`,
        'Content-Type: text/html; charset="utf-8"',
        '',
        html,
        `--${boundary}--`,
        '.',
      ].join('\r\n');

      socket.write(`${mimeBody}\r\n`);
      const dataResp = await readResponse();
      if (!dataResp.startsWith('250')) {
        throw new Error(`SMTP DATA rejected: ${dataResp}`);
      }
      await sendCmd('QUIT', '221').catch(() => {});

      clearTimeout(timeout);
      if (!settled) {
        settled = true;
        socket.end();
        resolve();
      }
    })().catch((err) => {
      clearTimeout(timeout);
      fail(err);
    });
  });
}

async function sendOtpEmail(to, code) {
  const provider = getMailProvider();
  if (provider === 'none') {
    return { sent: false, provider: 'none' };
  }

  const subject = `${code} is your Affordating verification code`;
  const text = `Your Affordating 6-digit verification code is ${code}. It expires in 5 minutes.`;
  const html = buildOtpHtml(code);

  if (provider === 'resend') {
    await sendViaResend({ to, subject, html, text });
  } else if (provider === 'brevo') {
    await sendViaBrevo({ to, subject, html, text });
  } else {
    await sendViaSmtp({ to, subject, html, text });
  }

  return { sent: true, provider };
}

module.exports = {
  getMailProvider,
  isEmailDeliveryConfigured,
  sendOtpEmail,
};

