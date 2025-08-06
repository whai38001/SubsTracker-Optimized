/**
 * 时间和日期工具模块
 * 处理时区转换、日期格式化等功能
 */

import { createLogger } from './logger.js';
const logger = createLogger('TimeUtils');

/**
 * 格式化北京时间
 * @param {Date} date - 日期对象
 * @param {string} format - 格式类型：'date', 'datetime', 'time', 'full'
 * @returns {string} 格式化后的时间字符串
 */
export function formatBeijingTime(date = new Date(), format = 'full') {
  try {
    const options = {
      timeZone: 'Asia/Shanghai'
    };

    switch (format) {
      case 'date':
        Object.assign(options, {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit'
        });
        return date.toLocaleDateString('zh-CN', options);

      case 'time':
        Object.assign(options, {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        });
        return date.toLocaleTimeString('zh-CN', options);

      case 'datetime':
        Object.assign(options, {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        });
        return date.toLocaleString('zh-CN', options);

      case 'full':
      default:
        return date.toLocaleString('zh-CN', options);
    }
  } catch (error) {
    logger.error('格式化北京时间失败', { date, format, error: error.message });
    return date.toString();
  }
}

/**
 * 获取北京时间的Date对象
 * @returns {Date} 北京时间的Date对象
 */
export function getBeijingTime() {
  const now = new Date();
  const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
  return new Date(utc + (8 * 3600000)); // UTC+8
}

/**
 * 计算两个日期之间的天数差
 * @param {Date} date1 - 起始日期
 * @param {Date} date2 - 结束日期
 * @returns {number} 天数差（正数表示date2在date1之后）
 */
export function daysBetween(date1, date2) {
  try {
    const oneDay = 24 * 60 * 60 * 1000;
    return Math.ceil((date2.getTime() - date1.getTime()) / oneDay);
  } catch (error) {
    logger.error('计算日期差失败', { date1, date2, error: error.message });
    return 0;
  }
}

/**
 * 判断日期是否为今天
 * @param {Date} date - 要检查的日期
 * @returns {boolean} 是否为今天
 */
export function isToday(date) {
  try {
    const today = getBeijingTime();
    return date.toDateString() === today.toDateString();
  } catch (error) {
    logger.error('判断是否为今天失败', { date, error: error.message });
    return false;
  }
}

/**
 * 获取日期的开始时间（00:00:00）
 * @param {Date} date - 原始日期
 * @returns {Date} 该日期的开始时间
 */
export function getStartOfDay(date) {
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  return start;
}

/**
 * 获取日期的结束时间（23:59:59.999）
 * @param {Date} date - 原始日期
 * @returns {Date} 该日期的结束时间
 */
export function getEndOfDay(date) {
  const end = new Date(date);
  end.setHours(23, 59, 59, 999);
  return end;
}

/**
 * 将ISO字符串转换为北京时间Date对象
 * @param {string} isoString - ISO日期字符串
 * @returns {Date} 北京时间Date对象
 */
export function parseISOToBeijingTime(isoString) {
  try {
    return new Date(isoString);
  } catch (error) {
    logger.error('解析ISO时间字符串失败', { isoString, error: error.message });
    return new Date();
  }
}