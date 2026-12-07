import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_RESEND_MS = 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export function hashOtp(email, code) {
  return crypto.createHmac('sha256', process.env.OTP_HASH_SECRET || process.env.JWT_SECRET).update(`${email}:${code}`).digest('hex');
}
export function safeCompareHex(a, b) {
  const left = Buffer.from(a || '', 'hex'); const right = Buffer.from(b || '', 'hex');
  return left.length === right.length && left.length > 0 && crypto.timingSafeEqual(left, right);
}
export function createOtp() { return crypto.randomInt(0, 1_000_000).toString().padStart(6, '0'); }
export function createPasswordResetGrant() { return crypto.randomBytes(32).toString('base64url'); }
export function hashPasswordResetGrant(token) {
  return crypto.createHmac('sha256', process.env.OTP_HASH_SECRET || process.env.JWT_SECRET).update(token).digest('hex');
}
export function createToken(user) {
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const token = jwt.sign({ sub: user._id.toString(), role: user.role, csrf: csrfToken, authVersion: Number(user.authVersion || 0) }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '1d', issuer: 'collabhub' });
  return { token, csrfToken };
}
export const passwordSchema = /^(?!.*\s)(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z\d\s]).{8,128}$/;
export const emailSchema = {
  test(value) {
    if (typeof value !== 'string' || value.length > 254 || value !== value.trim()) return false;
    const at=value.lastIndexOf('@');
    if(at<1||at!==value.indexOf('@')) return false;
    const local=value.slice(0,at),domain=value.slice(at+1);
    if(local.length>64||local.startsWith('.')||local.endsWith('.')||local.includes('..')||domain.length>253) return false;
    if(!/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)) return false;
    const labels=domain.split('.');
    return labels.length>=2&&labels.every(label=>label.length>0&&label.length<=63&&/^[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?$/i.test(label))&&labels.at(-1).length>=2;
  }
};
export function maskEmail(email) {
  const [local, domain] = email.split('@');
  return `${local.length <= 4 ? '*'.repeat(local.length) : '*'.repeat(local.length - 4) + local.slice(-4)}@${domain}`;
}
export async function hashPassword(password) { return bcrypt.hash(password, 12); }
