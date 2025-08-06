/**
 * 认证和安全模块
 * 处理JWT认证、密码加密、输入验证等安全相关功能
 */

import { createLogger } from '../utils/logger.js';
import { generateJWTSecret, getCookieValue, validateInput } from '../utils/common.js';

const logger = createLogger('Auth');

/**
 * 加密工具类
 */
class CryptoUtils {
  /**
   * HMAC-SHA256 签名
   * @param {string} message - 要签名的消息
   * @param {string} key - 密钥
   * @returns {Promise<string>} 签名结果（十六进制）
   */
  static async hmacSHA256(message, key) {
    try {
      const keyData = new TextEncoder().encode(key);
      const messageData = new TextEncoder().encode(message);

      const cryptoKey = await crypto.subtle.importKey(
        "raw",
        keyData,
        { name: "HMAC", hash: { name: "SHA-256" } },
        false,
        ["sign"]
      );

      const signature = await crypto.subtle.sign("HMAC", cryptoKey, messageData);
      const hashArray = Array.from(new Uint8Array(signature));
      return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (error) {
      logger.error('HMAC-SHA256 签名失败', { error: error.message });
      throw new Error('签名失败');
    }
  }

  /**
   * Base64 编码（URL安全）
   * @param {string} str - 要编码的字符串
   * @returns {string} Base64编码结果
   */
  static base64UrlEncode(str) {
    return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  }

  /**
   * Base64 解码（URL安全）
   * @param {string} str - 要解码的字符串
   * @returns {string} 解码结果
   */
  static base64UrlDecode(str) {
    str = str.replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) {
      str += '=';
    }
    return atob(str);
  }

  /**
   * 生成安全的随机盐值
   * @param {number} length - 盐值长度
   * @returns {string} 随机盐值
   */
  static generateSalt(length = 16) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let result = '';
    for (let i = 0; i < length; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  }

  /**
   * 密码哈希（使用盐值）
   * @param {string} password - 原始密码
   * @param {string} salt - 盐值
   * @returns {Promise<string>} 哈希后的密码
   */
  static async hashPassword(password, salt) {
    try {
      const combined = password + salt;
      const encoder = new TextEncoder();
      const data = encoder.encode(combined);
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      const hashArray = Array.from(new Uint8Array(hashBuffer));
      return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    } catch (error) {
      logger.error('密码哈希失败', { error: error.message });
      throw new Error('密码哈希失败');
    }
  }
}

/**
 * JWT 工具类
 */
class JWTUtils {
  /**
   * 生成 JWT Token
   * @param {object} payload - 载荷数据
   * @param {string} secret - 密钥
   * @param {object} options - 选项 {expiresIn: number} (秒)
   * @returns {Promise<string>} JWT Token
   */
  static async generateToken(payload, secret, options = {}) {
    try {
      const header = {
        alg: 'HS256',
        typ: 'JWT'
      };

      const now = Math.floor(Date.now() / 1000);
      const tokenPayload = {
        ...payload,
        iat: now,
        exp: options.expiresIn ? now + options.expiresIn : now + 86400 // 默认24小时
      };

      const headerBase64 = CryptoUtils.base64UrlEncode(JSON.stringify(header));
      const payloadBase64 = CryptoUtils.base64UrlEncode(JSON.stringify(tokenPayload));
      
      const signatureInput = `${headerBase64}.${payloadBase64}`;
      const signature = await CryptoUtils.hmacSHA256(signatureInput, secret);
      
      return `${headerBase64}.${payloadBase64}.${signature}`;
    } catch (error) {
      logger.error('生成JWT Token失败', { error: error.message });
      throw new Error('Token生成失败');
    }
  }

  /**
   * 验证 JWT Token
   * @param {string} token - JWT Token
   * @param {string} secret - 密钥
   * @returns {Promise<object|null>} 解码后的载荷或null
   */
  static async verifyToken(token, secret) {
    try {
      if (!token || !secret) {
        logger.warn('Token或密钥为空');
        return null;
      }

      const parts = token.split('.');
      if (parts.length !== 3) {
        logger.warn('Token格式错误', { partsCount: parts.length });
        return null;
      }

      const [headerBase64, payloadBase64, signature] = parts;
      
      // 验证签名
      const signatureInput = `${headerBase64}.${payloadBase64}`;
      const expectedSignature = await CryptoUtils.hmacSHA256(signatureInput, secret);
      
      if (signature !== expectedSignature) {
        logger.warn('Token签名验证失败');
        return null;
      }

      // 解码载荷
      const payload = JSON.parse(CryptoUtils.base64UrlDecode(payloadBase64));
      
      // 检查过期时间
      if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
        logger.warn('Token已过期', { exp: payload.exp, now: Math.floor(Date.now() / 1000) });
        return null;
      }

      logger.debug('Token验证成功', { username: payload.username });
      return payload;
    } catch (error) {
      logger.error('验证JWT Token失败', { error: error.message });
      return null;
    }
  }

  /**
   * 解码 JWT Token（不验证签名，仅用于调试）
   * @param {string} token - JWT Token
   * @returns {object|null} 解码后的载荷或null
   */
  static decodeToken(token) {
    try {
      if (!token) return null;

      const parts = token.split('.');
      if (parts.length !== 3) return null;

      const payload = JSON.parse(CryptoUtils.base64UrlDecode(parts[1]));
      return payload;
    } catch (error) {
      logger.error('解码JWT Token失败', { error: error.message });
      return null;
    }
  }
}

/**
 * 认证管理类
 */
class AuthManager {
  constructor(config = {}) {
    this.config = {
      tokenExpiration: 86400, // 24小时
      maxLoginAttempts: 5,
      lockoutDuration: 900, // 15分钟
      ...config
    };
    
    this.loginAttempts = new Map(); // 存储登录尝试记录
  }

  /**
   * 验证登录凭据
   * @param {string} username - 用户名
   * @param {string} password - 密码
   * @param {string} storedUsername - 存储的用户名
   * @param {string} storedPassword - 存储的密码
   * @param {string} clientIP - 客户端IP（用于限制登录尝试）
   * @returns {Promise<object>} 验证结果
   */
  async verifyCredentials(username, password, storedUsername, storedPassword, clientIP = 'unknown') {
    try {
      // 检查是否被锁定
      if (this.isLockedOut(clientIP)) {
        const lockoutEnd = this.loginAttempts.get(clientIP)?.lockoutUntil;
        const remaining = Math.ceil((lockoutEnd - Date.now()) / 1000);
        return {
          success: false,
          message: `账户已被锁定，请在 ${remaining} 秒后重试`,
          locked: true
        };
      }

      // 验证用户名和密码
      const isValid = username === storedUsername && password === storedPassword;
      
      if (isValid) {
        // 登录成功，清除失败记录
        this.clearLoginAttempts(clientIP);
        logger.info('用户登录成功', { username, clientIP });
        
        return {
          success: true,
          message: '登录成功'
        };
      } else {
        // 登录失败，记录尝试
        this.recordFailedAttempt(clientIP);
        const attempts = this.loginAttempts.get(clientIP)?.count || 0;
        const remaining = this.config.maxLoginAttempts - attempts;
        
        logger.warn('用户登录失败', { username, clientIP, attempts });
        
        return {
          success: false,
          message: remaining > 0 ? 
            `用户名或密码错误，还有 ${remaining} 次尝试机会` : 
            '登录失败次数过多，账户已被锁定',
          attemptsRemaining: remaining
        };
      }
    } catch (error) {
      logger.error('验证登录凭据失败', { error: error.message });
      return {
        success: false,
        message: '认证服务出现错误'
      };
    }
  }

  /**
   * 生成登录Token
   * @param {string} username - 用户名
   * @param {string} secret - JWT密钥
   * @param {object} additionalPayload - 额外的载荷数据
   * @returns {Promise<string>} JWT Token
   */
  async generateLoginToken(username, secret, additionalPayload = {}) {
    const payload = {
      username,
      type: 'login',
      ...additionalPayload
    };

    return JWTUtils.generateToken(payload, secret, {
      expiresIn: this.config.tokenExpiration
    });
  }

  /**
   * 验证登录Token
   * @param {string} token - JWT Token
   * @param {string} secret - JWT密钥
   * @returns {Promise<object|null>} 用户信息或null
   */
  async verifyLoginToken(token, secret) {
    const payload = await JWTUtils.verifyToken(token, secret);
    
    if (payload && payload.type === 'login') {
      return {
        username: payload.username,
        loginTime: new Date(payload.iat * 1000),
        expiresAt: new Date(payload.exp * 1000)
      };
    }
    
    return null;
  }

  /**
   * 从请求中提取Token
   * @param {Request} request - HTTP请求对象
   * @returns {string|null} Token或null
   */
  extractToken(request) {
    // 先从Cookie中获取
    const cookieHeader = request.headers.get('Cookie');
    if (cookieHeader) {
      const token = getCookieValue(cookieHeader, 'token');
      if (token) return token;
    }

    // 然后从Authorization头获取
    const authHeader = request.headers.get('Authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.substring(7);
    }

    return null;
  }

  /**
   * 记录失败的登录尝试
   * @param {string} clientIP - 客户端IP
   */
  recordFailedAttempt(clientIP) {
    const now = Date.now();
    const attempts = this.loginAttempts.get(clientIP) || { count: 0, firstAttempt: now };
    
    attempts.count++;
    attempts.lastAttempt = now;
    
    // 如果达到最大尝试次数，设置锁定时间
    if (attempts.count >= this.config.maxLoginAttempts) {
      attempts.lockoutUntil = now + (this.config.lockoutDuration * 1000);
      logger.warn('客户端被锁定', { clientIP, attempts: attempts.count });
    }
    
    this.loginAttempts.set(clientIP, attempts);
  }

  /**
   * 清除登录尝试记录
   * @param {string} clientIP - 客户端IP
   */
  clearLoginAttempts(clientIP) {
    this.loginAttempts.delete(clientIP);
  }

  /**
   * 检查是否被锁定
   * @param {string} clientIP - 客户端IP
   * @returns {boolean} 是否被锁定
   */
  isLockedOut(clientIP) {
    const attempts = this.loginAttempts.get(clientIP);
    if (!attempts || !attempts.lockoutUntil) return false;
    
    if (Date.now() > attempts.lockoutUntil) {
      // 锁定时间已过，清除记录
      this.clearLoginAttempts(clientIP);
      return false;
    }
    
    return true;
  }

  /**
   * 清理过期的登录尝试记录
   */
  cleanupExpiredAttempts() {
    const now = Date.now();
    const oneHour = 60 * 60 * 1000;
    
    for (const [clientIP, attempts] of this.loginAttempts.entries()) {
      // 清理一小时前的记录
      if (now - attempts.lastAttempt > oneHour) {
        this.loginAttempts.delete(clientIP);
      }
    }
  }
}

/**
 * 输入验证和安全工具
 */
class SecurityUtils {
  /**
   * 验证订阅数据
   * @param {object} data - 订阅数据
   * @returns {object} 验证结果
   */
  static validateSubscriptionData(data) {
    const rules = {
      name: { required: true, maxLength: 100 },
      customType: { maxLength: 50 },
      expiryDate: { required: true, type: 'date' },
      periodValue: { required: true, type: 'number', min: 1 },
      periodUnit: { required: true, enum: ['day', 'month', 'year'] },
      reminderDays: { type: 'number', min: 0, max: 365 },
      notes: { maxLength: 500 }
    };

    return validateInput(data, rules);
  }

  /**
   * 验证配置数据
   * @param {object} data - 配置数据
   * @returns {object} 验证结果
   */
  static validateConfigData(data) {
    const rules = {
      ADMIN_USERNAME: { required: true, minLength: 3, maxLength: 50 },
      ADMIN_PASSWORD: { minLength: 6, maxLength: 100 },
      TG_BOT_TOKEN: { pattern: /^[0-9]+:[A-Za-z0-9_-]+$/ },
      TG_CHAT_ID: { pattern: /^-?\d+$/ },
      WEBHOOK_URL: { type: 'url' },
      EMAIL_FROM: { type: 'email' },
      EMAIL_TO: { type: 'email' }
    };

    return validateInput(data, rules);
  }

  /**
   * 清理HTML内容，防止XSS攻击
   * @param {string} input - 输入字符串
   * @returns {string} 清理后的字符串
   */
  static sanitizeHtml(input) {
    if (typeof input !== 'string') return '';
    
    return input
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;')
      .replace(/\//g, '&#x2F;');
  }

  /**
   * 验证并清理输入数据
   * @param {object} data - 输入数据
   * @param {Array} allowedFields - 允许的字段列表
   * @returns {object} 清理后的数据
   */
  static sanitizeInput(data, allowedFields) {
    const cleaned = {};
    
    for (const field of allowedFields) {
      if (data.hasOwnProperty(field)) {
        const value = data[field];
        
        if (typeof value === 'string') {
          cleaned[field] = this.sanitizeHtml(value.trim());
        } else if (typeof value === 'number' || typeof value === 'boolean') {
          cleaned[field] = value;
        } else if (value instanceof Date) {
          cleaned[field] = value;
        } else if (Array.isArray(value)) {
          cleaned[field] = value.map(item => 
            typeof item === 'string' ? this.sanitizeHtml(item.trim()) : item
          );
        }
      }
    }
    
    return cleaned;
  }

  /**
   * 获取客户端IP地址
   * @param {Request} request - HTTP请求对象
   * @returns {string} 客户端IP地址
   */
  static getClientIP(request) {
    // Cloudflare Workers 中获取客户端IP
    return request.headers.get('CF-Connecting-IP') ||
           request.headers.get('X-Forwarded-For')?.split(',')[0] ||
           request.headers.get('X-Real-IP') ||
           'unknown';
  }

  /**
   * 生成CSP头
   * @param {object} options - CSP选项
   * @returns {string} CSP头值
   */
  static generateCSP(options = {}) {
    const defaults = {
      'default-src': ["'self'"],
      'script-src': ["'self'", "'unsafe-inline'", 'cdn.jsdelivr.net', 'cdnjs.cloudflare.com'],
      'style-src': ["'self'", "'unsafe-inline'", 'cdn.jsdelivr.net', 'cdnjs.cloudflare.com'],
      'img-src': ["'self'", 'data:', 'https:'],
      'font-src': ["'self'", 'cdnjs.cloudflare.com'],
      'connect-src': ["'self'"]
    };

    const csp = { ...defaults, ...options };
    
    return Object.entries(csp)
      .map(([directive, sources]) => `${directive} ${sources.join(' ')}`)
      .join('; ');
  }
}

// 导出类和实用函数
export default AuthManager;
export { JWTUtils, CryptoUtils, SecurityUtils };

// 创建单例实例
export const authManager = new AuthManager();