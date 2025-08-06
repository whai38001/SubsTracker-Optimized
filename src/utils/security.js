/**
 * SubsTracker 安全工具
 * 提供安全相关的工具函数和中间件
 */

import { createLogger } from './logger.js';

const logger = createLogger('Security');

/**
 * 安全配置
 */
const SECURITY_CONFIG = {
  // 密码安全
  password: {
    minLength: 8,
    requireUppercase: true,
    requireLowercase: true,
    requireNumbers: true,
    requireSpecialChars: false
  },
  
  // 速率限制
  rateLimit: {
    windowMs: 15 * 60 * 1000, // 15分钟
    maxRequests: 100,
    maxLoginAttempts: 5,
    blockDuration: 30 * 60 * 1000 // 30分钟
  },
  
  // JWT配置
  jwt: {
    expiresIn: '1h',
    algorithm: 'HS256'
  },
  
  // CORS配置
  cors: {
    allowedOrigins: ['http://localhost:3000'],
    allowedMethods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400 // 24小时
  }
};

/**
 * 输入验证和净化
 */
export class InputSanitizer {
  /**
   * 净化字符串输入
   */
  static sanitizeString(input, options = {}) {
    if (typeof input !== 'string') {
      return '';
    }
    
    const {
      maxLength = 1000,
      allowHTML = false,
      trimWhitespace = true
    } = options;
    
    let sanitized = input;
    
    // 截断长度
    if (sanitized.length > maxLength) {
      sanitized = sanitized.substring(0, maxLength);
    }
    
    // 移除HTML标签
    if (!allowHTML) {
      sanitized = sanitized.replace(/<[^>]*>/g, '');
    }
    
    // 移除潜在的脚本注入
    sanitized = sanitized.replace(/javascript:/gi, '');
    sanitized = sanitized.replace(/data:/gi, '');
    sanitized = sanitized.replace(/vbscript:/gi, '');
    
    // 处理空白字符
    if (trimWhitespace) {
      sanitized = sanitized.trim();
    }
    
    return sanitized;
  }
  
  /**
   * 验证和净化数字
   */
  static sanitizeNumber(input, options = {}) {
    const {
      min = Number.MIN_SAFE_INTEGER,
      max = Number.MAX_SAFE_INTEGER,
      integer = false
    } = options;
    
    const num = parseFloat(input);
    
    if (isNaN(num)) {
      throw new Error('Invalid number format');
    }
    
    if (num < min || num > max) {
      throw new Error(`Number out of range (${min} - ${max})`);
    }
    
    return integer ? Math.floor(num) : num;
  }
  
  /**
   * 验证邮箱格式
   */
  static validateEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const sanitized = this.sanitizeString(email, { maxLength: 254 });
    
    if (!emailRegex.test(sanitized)) {
      throw new Error('Invalid email format');
    }
    
    return sanitized.toLowerCase();
  }
  
  /**
   * 验证URL格式
   */
  static validateURL(url, options = {}) {
    const { allowedProtocols = ['http', 'https'] } = options;
    
    try {
      const parsedURL = new URL(url);
      
      if (!allowedProtocols.includes(parsedURL.protocol.replace(':', ''))) {
        throw new Error('Protocol not allowed');
      }
      
      return parsedURL.toString();
    } catch (error) {
      throw new Error('Invalid URL format');
    }
  }
  
  /**
   * 验证密码强度
   */
  static validatePassword(password) {
    const config = SECURITY_CONFIG.password;
    const errors = [];
    
    if (password.length < config.minLength) {
      errors.push(`Password must be at least ${config.minLength} characters long`);
    }
    
    if (config.requireUppercase && !/[A-Z]/.test(password)) {
      errors.push('Password must contain at least one uppercase letter');
    }
    
    if (config.requireLowercase && !/[a-z]/.test(password)) {
      errors.push('Password must contain at least one lowercase letter');
    }
    
    if (config.requireNumbers && !/\d/.test(password)) {
      errors.push('Password must contain at least one number');
    }
    
    if (config.requireSpecialChars && !/[!@#$%^&*(),.?":{}|<>]/.test(password)) {
      errors.push('Password must contain at least one special character');
    }
    
    if (errors.length > 0) {
      throw new Error(errors.join('; '));
    }
    
    return true;
  }
}

/**
 * 速率限制器
 */
export class RateLimiter {
  constructor(kvNamespace) {
    this.kv = kvNamespace;
    this.config = SECURITY_CONFIG.rateLimit;
  }
  
  /**
   * 检查速率限制
   */
  async checkRateLimit(identifier, options = {}) {
    const {
      windowMs = this.config.windowMs,
      maxRequests = this.config.maxRequests
    } = options;
    
    const key = `rate_limit:${identifier}`;
    const now = Date.now();
    const window = Math.floor(now / windowMs);
    const windowKey = `${key}:${window}`;
    
    const current = await this.kv.get(windowKey, { type: 'json' }) || { count: 0 };
    
    if (current.count >= maxRequests) {
      throw new Error('Rate limit exceeded');
    }
    
    // 更新计数
    current.count += 1;
    await this.kv.put(windowKey, JSON.stringify(current), {
      expirationTtl: Math.ceil(windowMs / 1000)
    });
    
    return {
      allowed: true,
      remaining: maxRequests - current.count,
      resetTime: (window + 1) * windowMs
    };
  }
  
  /**
   * 检查登录尝试限制
   */
  async checkLoginAttempts(identifier) {
    const key = `login_attempts:${identifier}`;
    const attempts = await this.kv.get(key, { type: 'json' }) || { count: 0, blockedUntil: 0 };
    
    const now = Date.now();
    
    // 检查是否仍在封锁期
    if (attempts.blockedUntil > now) {
      const remainingTime = Math.ceil((attempts.blockedUntil - now) / 1000);
      throw new Error(`Account locked. Try again in ${remainingTime} seconds`);
    }
    
    // 重置过期的尝试记录
    if (attempts.resetAt && attempts.resetAt < now) {
      attempts.count = 0;
    }
    
    if (attempts.count >= this.config.maxLoginAttempts) {
      attempts.blockedUntil = now + this.config.blockDuration;
      await this.kv.put(key, JSON.stringify(attempts), {
        expirationTtl: Math.ceil(this.config.blockDuration / 1000)
      });
      
      throw new Error('Too many failed login attempts. Account temporarily locked');
    }
    
    return true;
  }
  
  /**
   * 记录失败的登录尝试
   */
  async recordFailedLogin(identifier) {
    const key = `login_attempts:${identifier}`;
    const attempts = await this.kv.get(key, { type: 'json' }) || { count: 0 };
    
    attempts.count += 1;
    attempts.lastAttempt = Date.now();
    attempts.resetAt = Date.now() + this.config.windowMs;
    
    await this.kv.put(key, JSON.stringify(attempts), {
      expirationTtl: Math.ceil(this.config.windowMs / 1000)
    });
  }
  
  /**
   * 重置登录尝试
   */
  async resetLoginAttempts(identifier) {
    const key = `login_attempts:${identifier}`;
    await this.kv.delete(key);
  }
}

/**
 * CSRF保护
 */
export class CSRFProtection {
  static generateToken() {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
  }
  
  static async validateToken(request, sessionToken) {
    const submittedToken = request.headers.get('X-CSRF-Token') || 
                          (await request.formData()).get('_csrf_token');
    
    if (!submittedToken || submittedToken !== sessionToken) {
      throw new Error('CSRF token validation failed');
    }
    
    return true;
  }
}

/**
 * 内容安全策略
 */
export class ContentSecurityPolicy {
  static getHeaders(options = {}) {
    const {
      scriptSrc = "'self'",
      styleSrc = "'self' 'unsafe-inline'",
      imgSrc = "'self' data: https:",
      connectSrc = "'self'",
      fontSrc = "'self'",
      objectSrc = "'none'",
      mediaSrc = "'self'",
      frameSrc = "'none'"
    } = options;
    
    const policy = [
      `default-src 'self'`,
      `script-src ${scriptSrc}`,
      `style-src ${styleSrc}`,
      `img-src ${imgSrc}`,
      `connect-src ${connectSrc}`,
      `font-src ${fontSrc}`,
      `object-src ${objectSrc}`,
      `media-src ${mediaSrc}`,
      `frame-src ${frameSrc}`,
      `base-uri 'self'`,
      `form-action 'self'`
    ].join('; ');
    
    return {
      'Content-Security-Policy': policy,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'X-XSS-Protection': '1; mode=block',
      'Referrer-Policy': 'strict-origin-when-cross-origin'
    };
  }
}

/**
 * 安全中间件
 */
export function securityMiddleware(options = {}) {
  const rateLimiter = options.rateLimiter;
  
  return async (request, env, ctx) => {
    const url = new URL(request.url);
    const clientIP = request.headers.get('CF-Connecting-IP') || 
                    request.headers.get('X-Forwarded-For') || 
                    'unknown';
    
    try {
      // 速率限制
      if (rateLimiter) {
        await rateLimiter.checkRateLimit(clientIP);
      }
      
      // HTTPS重定向
      if (url.protocol === 'http:' && !url.hostname.includes('localhost')) {
        return Response.redirect(`https:${url.href.substring(5)}`, 301);
      }
      
      // 记录可疑活动
      if (request.method === 'POST' && url.pathname.includes('..')) {
        logger.warn('Suspicious path traversal attempt', {
          ip: clientIP,
          path: url.pathname,
          userAgent: request.headers.get('User-Agent')
        });
        
        return new Response('Bad Request', { status: 400 });
      }
      
      return null; // 继续处理请求
      
    } catch (error) {
      logger.error('Security middleware error', { error: error.message, ip: clientIP });
      
      if (error.message.includes('Rate limit exceeded')) {
        return new Response('Too Many Requests', { 
          status: 429,
          headers: {
            'Retry-After': '60'
          }
        });
      }
      
      return new Response('Security check failed', { status: 403 });
    }
  };
}

/**
 * 数据加密工具
 */
export class EncryptionUtils {
  /**
   * 生成随机盐
   */
  static generateSalt(length = 16) {
    const array = new Uint8Array(length);
    crypto.getRandomValues(array);
    return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
  }
  
  /**
   * 哈希密码
   */
  static async hashPassword(password, salt) {
    const encoder = new TextEncoder();
    const data = encoder.encode(password + salt);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }
  
  /**
   * 验证密码
   */
  static async verifyPassword(password, hash, salt) {
    const computedHash = await this.hashPassword(password, salt);
    return computedHash === hash;
  }
  
  /**
   * 生成安全的随机字符串
   */
  static generateSecureRandom(length = 32) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const array = new Uint8Array(length);
    crypto.getRandomValues(array);
    
    return Array.from(array, byte => chars[byte % chars.length]).join('');
  }
}

/**
 * 审计日志
 */
export class AuditLogger {
  constructor(kvNamespace) {
    this.kv = kvNamespace;
  }
  
  /**
   * 记录安全事件
   */
  async logSecurityEvent(event, details = {}) {
    const logEntry = {
      type: 'security_event',
      event,
      details,
      timestamp: new Date().toISOString(),
      id: crypto.randomUUID()
    };
    
    const key = `audit:${logEntry.timestamp}:${logEntry.id}`;
    
    try {
      await this.kv.put(key, JSON.stringify(logEntry), {
        expirationTtl: 30 * 24 * 60 * 60 // 30天
      });
    } catch (error) {
      console.error('Failed to log security event:', error);
    }
  }
  
  /**
   * 查询审计日志
   */
  async queryAuditLogs(options = {}) {
    const {
      startDate,
      endDate,
      eventType,
      limit = 100
    } = options;
    
    const { keys } = await this.kv.list({
      prefix: 'audit:',
      limit
    });
    
    const logs = [];
    
    for (const { name } of keys) {
      try {
        const logData = await this.kv.get(name, { type: 'json' });
        if (logData) {
          logs.push(logData);
        }
      } catch (error) {
        console.error('Failed to parse audit log:', error);
      }
    }
    
    return logs.filter(log => {
      if (startDate && new Date(log.timestamp) < new Date(startDate)) return false;
      if (endDate && new Date(log.timestamp) > new Date(endDate)) return false;
      if (eventType && log.event !== eventType) return false;
      return true;
    });
  }
}