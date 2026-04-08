import rateLimit from 'express-rate-limit';
import { StatusCodes } from 'http-status-codes';
import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

/**
 * Extracts authentication token from request (cookie or Authorization header)
 */
function getAuthToken(req: Request): string | null {
  // Check cookie first
  if (req.cookies?.access_token) {
    return req.cookies.access_token;
  }
  
  // Check Authorization header
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.split(' ')[1];
  }
  
  return null;
}

/**
 * Creates a stable hash from token for use as rate limit key
 */
function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex').substring(0, 16);
}

const rateLimitingMiddleware = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes window
  max: (req: Request) => {
    const token = getAuthToken(req);
    // Higher limit for authenticated users (500 requests per 15 minutes)
    // Lower limit for unauthenticated users (100 requests per 15 minutes)
    return token ? 500 : 100;
  },
  keyGenerator: (req: Request) => {
    const token = getAuthToken(req);
    
    // Use token hash for authenticated users (same token = same user session)
    if (token) {
      return `auth:${hashToken(token)}`;
    }
    
    // Fallback to IP address for unauthenticated users
    return req.ip || req.socket.remoteAddress || 'unknown';
  },
  message: 'Too many requests. Please try again later.',
  standardHeaders: true, // Return rate limit info in the RateLimit-* headers
  legacyHeaders: false, // Disable the X-RateLimit-* headers
  skip: (req: Request) => {
    // Skip rate limiting for OPTIONS preflight requests
    return req.method === 'OPTIONS';
  },
  handler: (req, res) => {
    res.status(StatusCodes.TOO_MANY_REQUESTS).json({
      error: 'You have exceeded the maximum number of allowed requests. Please wait and try again later.'
    });
  },
});

export default rateLimitingMiddleware;
