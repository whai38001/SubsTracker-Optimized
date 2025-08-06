/**
 * 通用工具函数模块
 * 包含各种常用的工具函数
 */

import { createLogger } from './logger.js';
const logger = createLogger('Utils');

/**
 * 生成随机字符串
 * @param {number} length - 字符串长度
 * @param {string} charset - 字符集
 * @returns {string} 随机字符串
 */
export function generateRandomString(length = 32, charset = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789') {
  let result = '';
  for (let i = 0; i < length; i++) {
    result += charset.charAt(Math.floor(Math.random() * charset.length));
  }
  return result;
}

/**
 * 生成安全的JWT密钥
 * @param {number} length - 密钥长度
 * @returns {string} JWT密钥
 */
export function generateJWTSecret(length = 64) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
  return generateRandomString(length, chars);
}

/**
 * 验证邮箱格式
 * @param {string} email - 邮箱地址
 * @returns {boolean} 是否为有效邮箱
 */
export function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * 验证URL格式
 * @param {string} url - URL地址
 * @returns {boolean} 是否为有效URL
 */
export function isValidURL(url) {
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

/**
 * 深度复制对象
 * @param {any} obj - 要复制的对象
 * @returns {any} 复制后的对象
 */
export function deepClone(obj) {
  if (obj === null || typeof obj !== 'object') {
    return obj;
  }
  
  if (obj instanceof Date) {
    return new Date(obj.getTime());
  }
  
  if (obj instanceof Array) {
    return obj.map(item => deepClone(item));
  }
  
  if (typeof obj === 'object') {
    const cloned = {};
    for (const key in obj) {
      if (obj.hasOwnProperty(key)) {
        cloned[key] = deepClone(obj[key]);
      }
    }
    return cloned;
  }
  
  return obj;
}

/**
 * 防抖函数
 * @param {Function} func - 要防抖的函数
 * @param {number} delay - 延迟时间（毫秒）
 * @returns {Function} 防抖后的函数
 */
export function debounce(func, delay) {
  let timeoutId;
  return function(...args) {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => func.apply(this, args), delay);
  };
}

/**
 * 节流函数
 * @param {Function} func - 要节流的函数
 * @param {number} limit - 限制时间（毫秒）
 * @returns {Function} 节流后的函数
 */
export function throttle(func, limit) {
  let inThrottle;
  return function(...args) {
    if (!inThrottle) {
      func.apply(this, args);
      inThrottle = true;
      setTimeout(() => inThrottle = false, limit);
    }
  };
}

/**
 * 格式化文件大小
 * @param {number} bytes - 字节数
 * @param {number} decimals - 小数位数
 * @returns {string} 格式化后的文件大小
 */
export function formatFileSize(bytes, decimals = 2) {
  if (bytes === 0) return '0 Bytes';
  
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

/**
 * 安全的JSON解析
 * @param {string} jsonString - JSON字符串
 * @param {any} defaultValue - 默认值
 * @returns {any} 解析后的对象或默认值
 */
export function safeJSONParse(jsonString, defaultValue = null) {
  try {
    return JSON.parse(jsonString);
  } catch (error) {
    logger.warn('JSON解析失败', { jsonString, error: error.message });
    return defaultValue;
  }
}

/**
 * 安全的JSON字符串化
 * @param {any} obj - 要字符串化的对象
 * @param {string} defaultValue - 默认值
 * @returns {string} JSON字符串
 */
export function safeJSONStringify(obj, defaultValue = '{}') {
  try {
    return JSON.stringify(obj);
  } catch (error) {
    logger.warn('JSON字符串化失败', { obj, error: error.message });
    return defaultValue;
  }
}

/**
 * 从Cookie字符串中获取指定键的值
 * @param {string} cookieString - Cookie字符串
 * @param {string} key - 键名
 * @returns {string|null} Cookie值
 */
export function getCookieValue(cookieString, key) {
  if (!cookieString || !key) return null;
  
  try {
    const match = cookieString.match(new RegExp('(^| )' + key + '=([^;]+)'));
    return match ? decodeURIComponent(match[2]) : null;
  } catch (error) {
    logger.warn('解析Cookie失败', { key, error: error.message });
    return null;
  }
}

/**
 * 清理HTML标签
 * @param {string} html - 包含HTML的字符串
 * @returns {string} 清理后的纯文本
 */
export function stripHtml(html) {
  return html.replace(/<[^>]*>/g, '');
}

/**
 * 截断文本
 * @param {string} text - 原始文本
 * @param {number} maxLength - 最大长度
 * @param {string} suffix - 后缀（如"..."）
 * @returns {string} 截断后的文本
 */
export function truncateText(text, maxLength = 100, suffix = '...') {
  if (!text || text.length <= maxLength) return text;
  return text.substring(0, maxLength - suffix.length) + suffix;
}

/**
 * 验证输入数据
 * @param {any} data - 要验证的数据
 * @param {object} rules - 验证规则
 * @returns {object} 验证结果 {isValid: boolean, errors: string[]}
 */
export function validateInput(data, rules) {
  const errors = [];
  
  for (const field in rules) {
    const value = data[field];
    const rule = rules[field];
    
    if (rule.required && (value === undefined || value === null || value === '')) {
      errors.push(`${field} 是必填字段`);
      continue;
    }
    
    if (value !== undefined && value !== null && value !== '') {
      if (rule.type === 'email' && !isValidEmail(value)) {
        errors.push(`${field} 必须是有效的邮箱地址`);
      }
      
      if (rule.type === 'url' && !isValidURL(value)) {
        errors.push(`${field} 必须是有效的URL地址`);
      }
      
      if (rule.minLength && value.length < rule.minLength) {
        errors.push(`${field} 长度不能少于 ${rule.minLength} 个字符`);
      }
      
      if (rule.maxLength && value.length > rule.maxLength) {
        errors.push(`${field} 长度不能超过 ${rule.maxLength} 个字符`);
      }
      
      if (rule.min && value < rule.min) {
        errors.push(`${field} 不能小于 ${rule.min}`);
      }
      
      if (rule.max && value > rule.max) {
        errors.push(`${field} 不能大于 ${rule.max}`);
      }
    }
  }
  
  return {
    isValid: errors.length === 0,
    errors
  };
}