import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, Plugin } from 'vite';
import nodemailer from 'nodemailer';

function otpApiPlugin(): Plugin {
  const otpStore = new Map<string, { otp: string; expiresAt: number; fullName?: string }>();
  const RESEND_API_KEY = process.env.RESEND_API_KEY || 're_Gz7s1FkC_3o5e8b17gPsvMqNATvKGwCUv';
  const GMAIL_USER = process.env.GMAIL_USER || 'chintamaniganeshutsav1@gmail.com';
  const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD || '';
  const RESEND_FROM = process.env.RESEND_FROM || 'Chintamani Seva <onboarding@resend.dev>';

  return {
    name: 'otp-api-plugin',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.url === '/api/send-otp' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', async () => {
            try {
              const data = JSON.parse(body || '{}');
              const { email, fullName } = data;
              if (!email || !email.includes('@')) {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                return res.end(JSON.stringify({ success: false, error: 'Valid email address is required.' }));
              }
              const cleanEmail = email.trim().toLowerCase();
              const devoteeName = fullName?.trim() || 'Devotee';
              const otp = Math.floor(100000 + Math.random() * 900000).toString();
              const expiresAt = Date.now() + 10 * 60 * 1000;
              otpStore.set(cleanEmail, { otp, expiresAt, fullName: devoteeName });

              const emailSubject = `🚩 Chintamani Ganesh Seva - Verification Code: ${otp}`;
              const emailHtml = `
                <div style="font-family: Arial, sans-serif; background: #1A0808; color: #FDF4E7; padding: 24px; border-radius: 12px; max-width: 500px; margin: 0 auto; border: 1px solid #782C2C;">
                  <h2 style="color: #F6C443; text-align: center; margin-bottom: 4px;">श्री चिंतामणि गणेश सेवा</h2>
                  <p style="text-align: center; color: #D5C2AA; font-size: 12px; margin-top: 0; text-transform: uppercase;">Devotee Membership Verification</p>
                  <hr style="border-color: #4F1F1F; margin: 16px 0;" />
                  <p>हरि ॐ! <b>${devoteeName}</b> जी,</p>
                  <p>श्री चिंतामणि गणेश सेवा सदस्यता पास एक्टिवेट करने के लिए आपका OTP है:</p>
                  <div style="background: #2D0F0F; border: 2px dashed #D4AF37; text-align: center; padding: 18px; margin: 20px 0; border-radius: 10px;">
                    <span style="font-size: 34px; font-weight: bold; letter-spacing: 6px; color: #F6C443; font-family: monospace;">${otp}</span>
                    <p style="font-size: 11px; color: #A89886; margin: 6px 0 0 0;">⏱️ Valid for 10 minutes only.</p>
                  </div>
                  <p style="font-size: 12px; color: #A89886;">सुरक्षा के लिए यह कोड किसी के साथ साझा न करें।</p>
                </div>
              `;

              let delivered = false;
              let isDomainRestricted = false;
              let deliveryProvider = '';

              if (GMAIL_APP_PASSWORD) {
                try {
                  const transporter = nodemailer.createTransport({
                    service: 'gmail',
                    auth: {
                      user: GMAIL_USER,
                      pass: GMAIL_APP_PASSWORD,
                    },
                  });
                  await transporter.sendMail({
                    from: `"श्री चिंतामणि गणेश सेवा" <${GMAIL_USER}>`,
                    to: cleanEmail,
                    subject: emailSubject,
                    html: emailHtml,
                  });
                  delivered = true;
                  deliveryProvider = 'gmail_smtp';
                } catch (gmailErr) {
                  console.warn('Vite middleware Gmail SMTP error, trying Resend:', gmailErr);
                }
              }

              if (!delivered && RESEND_API_KEY) {
                try {
                  const resendRes = await fetch('https://api.resend.com/emails', {
                    method: 'POST',
                    headers: {
                      'Authorization': `Bearer ${RESEND_API_KEY}`,
                      'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                      from: RESEND_FROM,
                      to: [cleanEmail],
                      subject: emailSubject,
                      html: emailHtml,
                    }),
                  });
                  const resendData: any = await resendRes.json().catch(() => ({}));
                  delivered = resendRes.ok;
                  deliveryProvider = 'resend';
                  isDomainRestricted = resendData?.message?.includes('testing emails') || resendData?.statusCode === 403;
                } catch (e) {
                  console.error('Resend fetch error in vite middleware:', e);
                }
              }

              res.setHeader('Content-Type', 'application/json');
              if (!delivered) {
                res.statusCode = 400;
                res.end(JSON.stringify({
                  success: false,
                  delivered: false,
                  isDomainRestricted,
                  message: isDomainRestricted
                    ? 'इस Gmail पर OTP नहीं भेजा जा सका। Resend फ़्री सेवा में केवल अधिकृत ईमेल पर ईमेल भेजे जा सकते हैं। कृपया मान्य Gmail पता दर्ज करें या व्यवस्थापक से संपर्क करें।'
                    : 'इस Gmail पते पर ईमेल भेजने में असमर्थ। कृपया अपना सही व चालू Gmail पता दर्ज करें।',
                  email: cleanEmail
                }));
                return;
              }

              res.end(JSON.stringify({
                success: true,
                delivered: true,
                provider: deliveryProvider,
                message: `OTP सफलता पूर्वक आपके Gmail (${cleanEmail}) पर भेज दिया गया है! कृपया अपना इनबॉक्स या स्पैम फ़ोल्डर चेक करें।`,
                email: cleanEmail
              }));
            } catch (err: any) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: false, error: err?.message || 'Server error' }));
            }
          });
          return;
        }

        if (req.url === '/api/verify-otp' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', () => {
            try {
              const data = JSON.parse(body || '{}');
              const { email, otp } = data;
              if (!email || !otp) {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                return res.end(JSON.stringify({ success: false, error: 'Email and OTP required.' }));
              }
              const cleanEmail = email.trim().toLowerCase();
              const rec = otpStore.get(cleanEmail);
              if (!rec) {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                return res.end(JSON.stringify({ success: false, error: 'No OTP found or expired. Please request a new OTP.' }));
              }
              if (Date.now() > rec.expiresAt) {
                otpStore.delete(cleanEmail);
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                return res.end(JSON.stringify({ success: false, error: 'OTP expired. Please request a new OTP.' }));
              }
              if (rec.otp !== otp.trim()) {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                return res.end(JSON.stringify({ success: false, error: 'Incorrect OTP. Please check your Gmail.' }));
              }
              otpStore.delete(cleanEmail);
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, message: 'Gmail verified successfully!' }));
            } catch (err: any) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: false, error: err?.message }));
            }
          });
          return;
        }

        next();
      });
    }
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), otpApiPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
