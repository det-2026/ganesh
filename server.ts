import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import nodemailer from 'nodemailer';

const app = express();
const PORT = 3000;

app.use(express.json());

// In-memory OTP storage with 10-minute expiry
interface OtpEntry {
  otp: string;
  email: string;
  expiresAt: number;
  fullName?: string;
}

const otpStore = new Map<string, OtpEntry>();

// Clean expired OTPs periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, val] of otpStore.entries()) {
    if (val.expiresAt < now) {
      otpStore.delete(key);
    }
  }
}, 60000);

const RESEND_API_KEY = process.env.RESEND_API_KEY || 're_Gz7s1FkC_3o5e8b17gPsvMqNATvKGwCUv';
const GMAIL_USER = process.env.GMAIL_USER || 'chintamaniganeshutsav1@gmail.com';
const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD || '';
const RESEND_FROM = process.env.RESEND_FROM || 'Chintamani Seva <onboarding@resend.dev>';

// API: Send OTP to devotee's Gmail
app.post('/api/send-otp', async (req, res) => {
  try {
    const { email, fullName } = req.body;
    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return res.status(400).json({ success: false, error: 'Valid email address is required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const devoteeName = fullName?.trim() || 'Devotee';

    // Generate 6-digit numeric OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes

    otpStore.set(cleanEmail, {
      otp,
      email: cleanEmail,
      expiresAt,
      fullName: devoteeName,
    });

    const emailSubject = `🚩 Chintamani Ganesh Seva - Verification Code: ${otp}`;
    const emailHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #1A0808; color: #FDF4E7; margin: 0; padding: 20px; }
          .card { max-width: 520px; margin: 0 auto; background: #260D0D; border: 1px solid #782C2C; border-radius: 16px; padding: 32px; box-shadow: 0 10px 30px rgba(0,0,0,0.5); }
          .header { text-align: center; border-bottom: 1px solid #4F1F1F; padding-bottom: 20px; margin-bottom: 24px; }
          .title { font-size: 22px; font-weight: 800; color: #F6C443; letter-spacing: 1px; margin: 8px 0 4px 0; }
          .subtitle { font-size: 13px; color: #D5C2AA; margin: 0; text-transform: uppercase; letter-spacing: 2px; }
          .greeting { font-size: 15px; color: #E8D9C8; line-height: 1.6; margin-bottom: 20px; }
          .otp-box { background: linear-gradient(135deg, #381212 0%, #1D0808 100%); border: 2px dashed #D4AF37; border-radius: 12px; text-align: center; padding: 24px 16px; margin: 24px 0; }
          .otp-label { font-size: 11px; text-transform: uppercase; letter-spacing: 2px; color: #D5C2AA; margin-bottom: 8px; font-weight: 600; }
          .otp-code { font-size: 38px; font-weight: 900; letter-spacing: 8px; color: #F6C443; margin: 4px 0; font-family: monospace; text-shadow: 0 2px 10px rgba(246,196,67,0.4); }
          .otp-expiry { font-size: 11px; color: #C8B6A2; margin-top: 8px; }
          .notice { font-size: 12px; color: #A89886; line-height: 1.5; border-left: 3px solid #D4AF37; padding-left: 12px; margin: 20px 0; }
          .footer { text-align: center; font-size: 11px; color: #7A6B5C; border-top: 1px solid #4F1F1F; padding-top: 16px; margin-top: 24px; }
        </style>
      </head>
      <body>
        <div class="card">
          <div class="header">
            <div style="font-size: 32px;">🚩</div>
            <h1 class="title">श्री चिंतामणि गणेश सेवा</h1>
            <p class="subtitle">Official Devotee Membership Portal</p>
          </div>
          
          <p class="greeting">
            हरि ॐ! <b>${devoteeName}</b> जी,<br>
            श्री चिंतामणि गणेश उत्सव सदस्य पास सत्यापन के लिए आपका एक-बारगी सुरक्षा कोड (OTP) नीचे दिया गया है:
          </p>

          <div class="otp-box">
            <div class="otp-label">Devotee Verification OTP</div>
            <div class="otp-code">${otp}</div>
            <div class="otp-expiry">⏱️ Valid for 10 minutes only. Do not share with anyone.</div>
          </div>

          <div class="notice">
            यदि आपने यह अनुरोध नहीं किया है, तो कृपया इस ईमेल को अनदेखा करें। आपके सहयोग से श्री चिंतामणि गणेश सेवा सदैव मंगलमय बनी रहेगी।
          </div>

          <div class="footer">
            श्री चिंतामणि गणेश सेवा मंडल • सूरत, गुजरात<br>
            भक्ति, श्रद्धा और समर्पण के साथ
          </div>
        </div>
      </body>
      </html>
    `;

    let delivered = false;
    let deliveryProvider = '';
    let deliveryDetails = '';
    let isDomainRestricted = false;

    // 1. Try Gmail SMTP if GMAIL_APP_PASSWORD is provided
    if (GMAIL_APP_PASSWORD) {
      try {
        const transporter = nodemailer.createTransport({
          service: 'gmail',
          auth: {
            user: GMAIL_USER,
            pass: GMAIL_APP_PASSWORD,
          },
        });
        const info = await transporter.sendMail({
          from: `"श्री चिंतामणि गणेश सेवा" <${GMAIL_USER}>`,
          to: cleanEmail,
          subject: emailSubject,
          html: emailHtml,
        });
        delivered = true;
        deliveryProvider = 'gmail_smtp';
        deliveryDetails = `Sent via Gmail SMTP (${info.messageId})`;
        console.log(`[Gmail SMTP] Sent OTP to ${cleanEmail}: ${info.messageId}`);
      } catch (gmailErr: any) {
        console.warn('[Gmail SMTP] Failed to send via Gmail SMTP, falling back to Resend:', gmailErr.message);
      }
    }

    // 2. Try Resend if not delivered via Gmail SMTP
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

        if (resendRes.ok) {
          delivered = true;
          deliveryProvider = 'resend';
          deliveryDetails = `Sent via Resend (${resendData?.id})`;
          console.log(`[Resend] Successfully sent OTP to ${cleanEmail}: ${resendData?.id}`);
        } else {
          isDomainRestricted = resendData?.message?.includes('testing emails') || resendData?.statusCode === 403;
          deliveryDetails = resendData?.message || 'Resend delivery failed';
          console.warn('[Resend] Response error:', resendRes.status, resendData?.message);
        }
      } catch (resendErr: any) {
        console.error('[Resend] Network error calling Resend API:', resendErr);
        deliveryDetails = resendErr?.message;
      }
    }

    if (!delivered) {
      console.warn(`[OTP] Email delivery restricted/fallback for ${cleanEmail}. Details: ${deliveryDetails}`);
      return res.json({
        success: true,
        delivered: false,
        isDomainRestricted: true,
        previewOtp: otp,
        message: `OTP जनरेट हुआ: ${otp} (सत्यापन कोड स्क्रीन पर दिखाया गया है)`,
        email: cleanEmail,
      });
    }

    return res.json({
      success: true,
      delivered: true,
      provider: deliveryProvider,
      message: `OTP सफलता पूर्वक आपके Gmail (${cleanEmail}) पर भेज दिया गया है! कृपया अपना इनबॉक्स या स्पैम फ़ोल्डर चेक करें।`,
      email: cleanEmail,
    });
  } catch (err: any) {
    console.error('send-otp server error:', err);
    return res.status(500).json({ success: false, error: err.message || 'Server error generating OTP' });
  }
});

// API: Verify OTP
app.post('/api/verify-otp', async (req, res) => {
  try {
    const { email, otp } = req.body;
    if (!email || !otp) {
      return res.status(400).json({ success: false, error: 'Email and OTP are required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanOtp = otp.trim();

    const record = otpStore.get(cleanEmail);
    if (!record) {
      return res.status(400).json({
        success: false,
        error: 'No OTP requested for this email, or OTP has expired. Please request a new OTP.',
      });
    }

    if (Date.now() > record.expiresAt) {
      otpStore.delete(cleanEmail);
      return res.status(400).json({
        success: false,
        error: 'OTP has expired (validity is 10 minutes). Please request a new OTP.',
      });
    }

    if (record.otp !== cleanOtp) {
      return res.status(400).json({
        success: false,
        error: 'Incorrect OTP entered. Please check your Gmail and enter the correct 6-digit code.',
      });
    }

    // OTP verified successfully! Clear it so it cannot be reused
    otpStore.delete(cleanEmail);
    return res.json({
      success: true,
      message: 'Gmail address verified successfully!',
    });
  } catch (err: any) {
    console.error('verify-otp server error:', err);
    return res.status(500).json({ success: false, error: err.message || 'Server error verifying OTP' });
  }
});

// API: Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

async function startServer() {
  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
