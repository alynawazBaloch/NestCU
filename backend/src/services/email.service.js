require('dotenv').config();
const nodemailer = require('nodemailer');

const getSmtpConfig = () => {
  // 1. Brevo / Custom SMTP (supports both BREVO_* and generic SMTP_* variable names)
  const smtpUser = process.env.BREVO_SMTP_USER || process.env.SMTP_USER;
  const smtpPass = process.env.BREVO_SMTP_KEY || process.env.SMTP_PASS;
  if (smtpUser && smtpPass) {
    const port = Number(process.env.SMTP_PORT || 587);
    return {
      provider: 'brevo',
      fromEmail: process.env.BREVO_FROM_EMAIL || process.env.SMTP_FROM || process.env.GMAIL_USER || 'noreply@nestcu.com',
      transporter: nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp-relay.brevo.com',
        port,
        secure: port === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      }),
    };
  }

  // 2. Fallback: Direct Gmail SMTP via 16-character App Password
  if (process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD) {
    return {
      provider: 'gmail',
      fromEmail: process.env.GMAIL_USER,
      transporter: nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: process.env.GMAIL_USER,
          pass: process.env.GMAIL_APP_PASSWORD,
        },
      }),
    };
  }

  return null;
};

const logSmtpError = (context, toEmail, error) => {
  console.error(`[SMTP ERROR] ${context} for ${toEmail}:`, {
    message: error?.message,
    code: error?.code,
    command: error?.command,
    responseCode: error?.responseCode,
    response: error?.response,
  });
};

const sendOTP = async (toEmail, otp, purpose) => {
  const isReset = purpose === 'password_reset';
  const subject = isReset
    ? 'NestCU — Password Reset Code'
    : 'NestCU — Verify Your Email';

  const heading = isReset ? 'Reset Your Password' : 'Verify Your Email';
  const intro = isReset
    ? 'Use the 6-digit password reset code below to reset your NestCU account password:'
    : 'Use the 6-digit verification code below to verify your NestCU account email:';

  const text = `${heading}\n\n${intro}\n\nCode: ${otp}\n\nThis code expires in 10 minutes. Do not share it with anyone. If you did not request this, ignore this email.`;

  const html = `
    <div style="font-family:Inter,sans-serif;max-width:480px;margin:auto;padding:32px;background:#F8FAFC;border-radius:12px;">
      <div style="text-align:center;margin-bottom:24px;">
        <h1 style="color:#2563EB;font-size:28px;margin:0;">NestCU</h1>
        <p style="color:#64748B;font-size:13px;">Your Campus. One App.</p>
      </div>
      <div style="background:#fff;border-radius:10px;padding:28px;box-shadow:0 2px 8px rgba(0,0,0,0.06);">
        <h2 style="color:#0F172A;font-size:20px;margin-top:0;">${heading}</h2>
        <p style="color:#64748B;">${intro}</p>
        <div style="background:#EFF6FF;border-radius:8px;padding:20px;text-align:center;margin:20px 0;">
          <span style="font-size:36px;font-weight:700;letter-spacing:12px;color:#2563EB;">${otp}</span>
        </div>
        <p style="color:#64748B;font-size:13px;">This code expires in <strong>10 minutes</strong>. Do not share it with anyone.</p>
        <p style="color:#94A3B8;font-size:12px;margin-top:24px;">If you did not request this, ignore this email. Your account is safe.</p>
      </div>
      <p style="text-align:center;color:#94A3B8;font-size:11px;margin-top:16px;">NestCU · COMSATS University Islamabad, Attock Campus</p>
    </div>
  `;

  if (process.env.NODE_ENV === 'test') {
    return;
  }

  const smtp = getSmtpConfig();
  if (!smtp) {
    if (process.env.NODE_ENV !== 'production') {
      console.log(`\n==================================================`);
      console.log(`🔑 [NESTCU DEV OTP FALLBACK - NO SMTP CONFIGURED]`);
      console.log(`   Target Email : ${toEmail}`);
      console.log(`   OTP Code     : ${otp}`);
      console.log(`   Purpose      : ${purpose}`);
      console.log(`==================================================\n`);
    }
    console.warn('[SMTP WARNING] No SMTP credentials configured. Skipping real email send.');
    return;
  }

  try {
    const info = await smtp.transporter.sendMail({
      from: `"NestCU" <${smtp.fromEmail}>`,
      to: toEmail,
      subject,
      text,
      html,
    });
    console.log(`[SMTP SUCCESS] (${smtp.provider}) Email delivered to ${toEmail} (messageId: ${info.messageId})`);
  } catch (error) {
    logSmtpError(`Failed to deliver ${purpose} OTP`, toEmail, error);
  }
};

const sendPasswordChangedEmail = async (toEmail, name = 'Student') => {
  const subject = 'NestCU — Your Password Was Changed';
  const text = `Hello ${name},\n\nYour NestCU password was recently updated. All other active sessions and devices have been logged out for your security.\n\nIf you did not make this change, please contact campus security immediately.`;
  const html = `
    <div style="font-family:Inter,sans-serif;max-width:480px;margin:auto;padding:32px;background:#F8FAFC;border-radius:12px;">
      <div style="text-align:center;margin-bottom:24px;">
        <h1 style="color:#2563EB;font-size:28px;margin:0;">NestCU</h1>
        <p style="color:#64748B;font-size:13px;">Your Campus. One App.</p>
      </div>
      <div style="background:#fff;border-radius:10px;padding:28px;box-shadow:0 2px 8px rgba(0,0,0,0.06);">
        <h2 style="color:#0F172A;font-size:20px;margin-top:0;">Password Changed Successfully</h2>
        <p style="color:#64748B;">Hello ${name},</p>
        <p style="color:#64748B;">Your NestCU password was recently updated. All other active sessions and devices have been logged out for your security.</p>
        <p style="color:#EF4444;font-size:13px;font-weight:600;margin-top:18px;">If you did not make this change, please contact campus security immediately.</p>
      </div>
      <p style="text-align:center;color:#94A3B8;font-size:11px;margin-top:16px;">NestCU · COMSATS University Islamabad, Attock Campus</p>
    </div>
  `;

  if (process.env.NODE_ENV === 'test') {
    return;
  }

  const smtp = getSmtpConfig();
  if (!smtp) {
    return;
  }

  try {
    const info = await smtp.transporter.sendMail({
      from: `"NestCU" <${smtp.fromEmail}>`,
      to: toEmail,
      subject,
      text,
      html,
    });
    console.log(`[SMTP SUCCESS] (${smtp.provider}) Password changed alert sent to ${toEmail} (messageId: ${info.messageId})`);
  } catch (error) {
    logSmtpError('Failed to deliver password changed notice', toEmail, error);
  }
};

module.exports = { sendOTP, sendPasswordChangedEmail };
