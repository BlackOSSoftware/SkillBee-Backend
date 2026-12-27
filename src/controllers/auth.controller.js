import { security } from '../config/security.js';
import os from 'os';
import * as authService from '../services/auth.service.js';
import * as phoneAuthService from '../services/phoneAuth.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

/**
 * Cookie sessions are host-scoped, not port-scoped — every app on
 * localhost:3000/3001/3002 shares the same `accessToken`/`refreshToken`
 * cookies. Admin and instructor consoles authenticate with Bearer tokens
 * (tokenStore) instead, so they must NOT read or write the shared cookies.
 * They identify themselves with the `X-App-Scope` header.
 */
const BEARER_SCOPES = new Set(['admin', 'instructor']);

function usesCookieSession(req) {
  return !BEARER_SCOPES.has(req.headers['x-app-scope']);
}

function setAuthCookies(req, res, { accessToken, refreshToken }) {
  if (!usesCookieSession(req)) return;
  res.cookie('accessToken', accessToken, {
    ...security.cookie,
    maxAge: 15 * 60 * 1000,
  });
  res.cookie('refreshToken', refreshToken, {
    ...security.cookie,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearAuthCookies(req, res) {
  if (!usesCookieSession(req)) return;
  res.clearCookie('accessToken', security.cookie);
  res.clearCookie('refreshToken', security.cookie);
}

export const register = asyncHandler(async (req, res) => {
  const result = await authService.registerUser(req.body);

  // Registration now requires email OTP verification — no session yet.
  res.status(202).json({
    success: true,
    data: result,
  });
});

export const verifyEmail = asyncHandler(async (req, res) => {
  const result = await authService.verifyEmailOtp(req.body);
  setAuthCookies(req, res, result);

  res.status(201).json({
    success: true,
    data: {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    },
  });
});

export const resendVerification = asyncHandler(async (req, res) => {
  const result = await authService.resendVerificationOtp(req.body);
  res.json({ success: true, data: result });
});

export const sendPhoneOtp = asyncHandler(async (req, res) => {
  const result = await phoneAuthService.sendPhoneOtp(req.body);
  res.json({ success: true, data: result });
});

export const verifyPhoneOtp = asyncHandler(async (req, res) => {
  const result = await phoneAuthService.verifyPhoneOtp(req.body);
  res.json({ success: true, data: result });
});

function getLocalLanIp() {
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const net of entries) {
      if (net.family === 'IPv4' && !net.internal && net.address) {
        return net.address;
      }
    }
  }
  return null;
}

function normalizeIp(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let ip = raw.trim();
  if (!ip) return null;
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1') ip = '127.0.0.1';
  return ip.slice(0, 64);
}

function isLoopbackIp(ip) {
  return !ip || ip === '127.0.0.1' || ip === '::1' || ip === 'localhost';
}

function extractClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  const candidates = [
    req.headers['cf-connecting-ip'],
    typeof fwd === 'string' ? fwd.split(',')[0] : Array.isArray(fwd) ? fwd[0] : null,
    req.headers['x-real-ip'],
    req.headers['x-client-ip'],
    req.ip,
    req.socket?.remoteAddress,
  ];

  let resolved = null;
  for (const c of candidates) {
    const ip = normalizeIp(Array.isArray(c) ? c[0] : c);
    if (ip) {
      resolved = ip;
      if (!isLoopbackIp(ip)) return ip;
    }
  }

  // Only when the request arrived over loopback (local dev), prefer an explicit
  // device IP header (e.g. from the mobile app) or this machine's LAN IPv4 address.
  if (isLoopbackIp(resolved)) {
    const deviceIp = normalizeIp(
      Array.isArray(req.headers['x-device-ip']) ? req.headers['x-device-ip'][0] : req.headers['x-device-ip']
    );
    if (deviceIp && !isLoopbackIp(deviceIp)) return deviceIp;
    const lanIp = getLocalLanIp();
    if (lanIp) return lanIp;
  }

  return resolved;
}

function detectClientPlatform(req) {
  const scope = req.headers['x-app-scope'];
  if (scope === 'admin') return 'admin';
  if (scope === 'instructor') return 'instructor';
  if (req.headers['x-client'] === 'skillbee-app') return 'app';
  const ua = req.headers['user-agent'];
  if (typeof ua === 'string' && ua.includes('Dart/')) return 'app';
  return 'web';
}

export const login = asyncHandler(async (req, res) => {
  const ip = extractClientIp(req);
  const userAgent =
    typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 200) : null;
  const platform = detectClientPlatform(req);
  const result = await authService.loginUser({ ...req.body, ip, userAgent, platform });
  setAuthCookies(req, res, result);

  res.json({
    success: true,
    data: {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    },
  });
});

export const refresh = asyncHandler(async (req, res) => {
  // Bearer-token apps must never fall back to the shared localhost refresh cookie.
  const refreshToken =
    req.body.refreshToken || (usesCookieSession(req) ? req.cookies?.refreshToken : null);
  const result = await authService.refreshSession(refreshToken);
  setAuthCookies(req, res, result);

  res.json({
    success: true,
    data: {
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    },
  });
});

export const logout = asyncHandler(async (req, res) => {
  const refreshToken =
    req.body.refreshToken || (usesCookieSession(req) ? req.cookies?.refreshToken : null);
  await authService.logoutUser(req.user._id, refreshToken);
  clearAuthCookies(req, res);

  res.json({
    success: true,
    data: { message: 'Logged out successfully' },
  });
});

export const me = asyncHandler(async (req, res) => {
  const user = await authService.getCurrentUser(req.user._id);

  res.json({
    success: true,
    data: { user },
  });
});

export const updateMe = asyncHandler(async (req, res) => {
  const user = await authService.updateCurrentUser(req.user._id, {
    firstName: req.body.firstName,
    lastName: req.body.lastName,
    removeProfileImage: req.body.removeProfileImage,
    file: req.file,
  });

  res.json({
    success: true,
    data: { user },
  });
});

export const forgotPassword = asyncHandler(async (req, res) => {
  const result = await authService.requestPasswordReset(req.body.email);

  res.json({
    success: true,
    data: result,
  });
});

export const resetPassword = asyncHandler(async (req, res) => {
  const result = await authService.resetPassword(req.body);
  clearAuthCookies(req, res);

  res.json({
    success: true,
    data: result,
  });
});
