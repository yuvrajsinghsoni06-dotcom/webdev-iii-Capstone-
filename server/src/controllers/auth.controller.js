import bcrypt from 'bcrypt';
import { User } from '../models/User.js';
import { env } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  REFRESH_COOKIE_NAME,
  getRefreshCookieOptions,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/jwt.js';

function issueAuthTokens(res, userId) {
  const accessToken = signAccessToken(userId);
  const refreshToken = signRefreshToken(userId);
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
  return accessToken;
}

export async function register(req, res, next) {
  try {
    const { name, email, password, avatarUrl } = req.body;

    const existing = await User.findOne({ email });
    if (existing) {
      return next(new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists'));
    }

    const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
    const user = await User.create({
      name,
      email,
      passwordHash,
      avatarUrl: avatarUrl || '',
    });

    const accessToken = issueAuthTokens(res, user._id);

    return res.status(201).json({
      user: user.toJSON(),
      accessToken,
    });
  } catch (err) {
    if (err.code === 11000) {
      return next(new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists'));
    }
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select('+passwordHash');
    if (!user) {
      return next(new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password'));
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      return next(new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password'));
    }

    const accessToken = issueAuthTokens(res, user._id);

    return res.status(200).json({
      user: user.toJSON(),
      accessToken,
    });
  } catch (err) {
    return next(err);
  }
}

export async function refresh(req, res, next) {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (!token) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Refresh token missing'));
    }

    let payload;
    try {
      payload = verifyRefreshToken(token);
    } catch {
      return next(new AppError(401, 'UNAUTHORIZED', 'Invalid or expired refresh token'));
    }

    const user = await User.findById(payload.sub);
    if (!user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'User not found'));
    }

    const accessToken = issueAuthTokens(res, user._id);

    return res.status(200).json({
      user: user.toJSON(),
      accessToken,
    });
  } catch (err) {
    return next(err);
  }
}

export function logout(_req, res) {
  const clearOptions = { ...getRefreshCookieOptions() };
  delete clearOptions.maxAge;
  res.clearCookie(REFRESH_COOKIE_NAME, clearOptions);
  return res.status(200).json({ message: 'Logged out' });
}

export function me(req, res) {
  return res.status(200).json({ user: req.user.toJSON() });
}
