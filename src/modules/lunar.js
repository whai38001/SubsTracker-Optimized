/**
 * 农历计算模块
 * 提供公历与农历之间的转换功能，支持1900-2100年
 */

import { createLogger } from '../utils/logger.js';
const logger = createLogger('LunarCalendar');

// 农历数据表 (1900-2100年)
const LUNAR_INFO = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2,
  0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977,
  0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970,
  0x06566, 0x0d4a0, 0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950,
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557,
  0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0,
  0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0,
  0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6,
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570,
  0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x055c0, 0x0ab60, 0x096d5, 0x092e0,
  0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5,
  0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930,
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530,
  0x05aa0, 0x076a3, 0x096d0, 0x04bd7, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45,
  0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0
];

// 天干
const HEAVENLY_STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];

// 地支
const EARTHLY_BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

// 农历月份名称
const LUNAR_MONTHS = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];

// 农历日期名称
const LUNAR_DAYS = [
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'
];

// 支持的年份范围
const MIN_YEAR = 1900;
const MAX_YEAR = 2100;
const BASE_DATE = new Date(1900, 0, 31); // 1900年1月31日，农历1900年正月初一

/**
 * 农历计算类
 */
class LunarCalendar {
  /**
   * 验证年份是否在支持范围内
   * @param {number} year - 年份
   * @returns {boolean} 是否支持
   */
  static isYearSupported(year) {
    return year >= MIN_YEAR && year <= MAX_YEAR;
  }

  /**
   * 获取农历年的总天数
   * @param {number} year - 农历年份
   * @returns {number} 天数
   */
  static getLunarYearDays(year) {
    if (!this.isYearSupported(year)) {
      logger.warn('年份超出支持范围', { year });
      return 365;
    }

    let sum = 348; // 12个月，每月29天，共348天
    const info = LUNAR_INFO[year - MIN_YEAR];
    
    // 计算大月的天数（30天的月份）
    for (let i = 0x8000; i > 0x8; i >>= 1) {
      sum += (info & i) ? 1 : 0;
    }
    
    return sum + this.getLeapMonthDays(year);
  }

  /**
   * 获取闰月的天数
   * @param {number} year - 农历年份
   * @returns {number} 闰月天数，如果没有闰月则返回0
   */
  static getLeapMonthDays(year) {
    if (!this.isYearSupported(year)) {
      logger.warn('年份超出支持范围', { year });
      return 0;
    }

    if (this.getLeapMonth(year)) {
      return (LUNAR_INFO[year - MIN_YEAR] & 0x10000) ? 30 : 29;
    }
    return 0;
  }

  /**
   * 获取闰月月份
   * @param {number} year - 农历年份
   * @returns {number} 闰月月份，如果没有闰月则返回0
   */
  static getLeapMonth(year) {
    if (!this.isYearSupported(year)) {
      logger.warn('年份超出支持范围', { year });
      return 0;
    }

    return LUNAR_INFO[year - MIN_YEAR] & 0xf;
  }

  /**
   * 获取农历月的天数
   * @param {number} year - 农历年份
   * @param {number} month - 农历月份
   * @returns {number} 天数
   */
  static getLunarMonthDays(year, month) {
    if (!this.isYearSupported(year)) {
      logger.warn('年份超出支持范围', { year });
      return 29;
    }

    return (LUNAR_INFO[year - MIN_YEAR] & (0x10000 >> month)) ? 30 : 29;
  }

  /**
   * 公历转农历
   * @param {number} year - 公历年份
   * @param {number} month - 公历月份（1-12）
   * @param {number} day - 公历日期
   * @returns {object|null} 农历信息对象或null
   */
  static solar2lunar(year, month, day) {
    try {
      if (!this.isYearSupported(year)) {
        logger.warn('年份超出支持范围', { year, month, day });
        return null;
      }

      // 验证输入日期的有效性
      const inputDate = new Date(year, month - 1, day);
      if (inputDate.getFullYear() !== year || 
          inputDate.getMonth() + 1 !== month || 
          inputDate.getDate() !== day) {
        logger.warn('无效的公历日期', { year, month, day });
        return null;
      }

      // 计算距离基准日期的天数
      let offset = Math.floor((inputDate - BASE_DATE) / 86400000);
      
      let temp = 0;
      let lunarYear = MIN_YEAR;

      // 确定农历年份
      for (lunarYear = MIN_YEAR; lunarYear < MAX_YEAR + 1 && offset > 0; lunarYear++) {
        temp = this.getLunarYearDays(lunarYear);
        offset -= temp;
      }

      if (offset < 0) {
        offset += temp;
        lunarYear--;
      }

      // 确定农历月份
      let lunarMonth = 1;
      let leap = this.getLeapMonth(lunarYear);
      let isLeap = false;

      for (lunarMonth = 1; lunarMonth < 13 && offset > 0; lunarMonth++) {
        // 闰月
        if (leap > 0 && lunarMonth === (leap + 1) && !isLeap) {
          --lunarMonth;
          isLeap = true;
          temp = this.getLeapMonthDays(lunarYear);
        } else {
          temp = this.getLunarMonthDays(lunarYear, lunarMonth);
        }

        // 解除闰月
        if (isLeap && lunarMonth === (leap + 1)) isLeap = false;
        offset -= temp;
      }

      if (offset === 0 && leap > 0 && lunarMonth === leap + 1) {
        if (isLeap) {
          isLeap = false;
        } else {
          isLeap = true;
          --lunarMonth;
        }
      }

      if (offset < 0) {
        offset += temp;
        --lunarMonth;
      }

      const lunarDay = offset + 1;

      // 生成天干地支
      const heavenlyIndex = (lunarYear - 4) % 10;
      const earthlyIndex = (lunarYear - 4) % 12;
      const cyclicalYear = HEAVENLY_STEMS[heavenlyIndex] + EARTHLY_BRANCHES[earthlyIndex];

      // 生成中文表示
      const monthStr = (isLeap ? '闰' : '') + LUNAR_MONTHS[lunarMonth - 1] + '月';
      const dayStr = LUNAR_DAYS[lunarDay - 1];

      return {
        year: lunarYear,
        month: lunarMonth,
        day: lunarDay,
        isLeap: isLeap,
        cyclicalYear: cyclicalYear,
        monthStr: monthStr,
        dayStr: dayStr,
        fullStr: cyclicalYear + '年' + monthStr + dayStr,
        // 用于调试和验证的原始输入
        _input: { year, month, day }
      };
    } catch (error) {
      logger.error('公历转农历失败', { year, month, day, error: error.message });
      return null;
    }
  }

  /**
   * 农历转公历（使用枚举法）
   * @param {object} lunar - 农历信息对象 {year, month, day, isLeap}
   * @returns {object|null} 公历信息对象 {year, month, day} 或null
   */
  static lunar2solar(lunar) {
    try {
      const { year, month, day, isLeap } = lunar;
      
      if (!this.isYearSupported(year)) {
        logger.warn('农历年份超出支持范围', { lunar });
        return null;
      }

      // 搜索范围：前后一年
      for (let y = year - 1; y <= year + 1; y++) {
        if (!this.isYearSupported(y)) continue;
        
        for (let m = 1; m <= 12; m++) {
          // 检查这个月的天数上限
          const daysInMonth = new Date(y, m, 0).getDate();
          
          for (let d = 1; d <= daysInMonth; d++) {
            const lunarDate = this.solar2lunar(y, m, d);
            
            if (lunarDate && 
                lunarDate.year === year &&
                lunarDate.month === month &&
                lunarDate.day === day &&
                lunarDate.isLeap === isLeap) {
              return { year: y, month: m, day: d };
            }
          }
        }
      }

      logger.warn('农历转公历失败：未找到对应公历日期', { lunar });
      return null;
    } catch (error) {
      logger.error('农历转公历失败', { lunar, error: error.message });
      return null;
    }
  }

  /**
   * 农历日期加上指定周期
   * @param {object} lunar - 农历日期对象
   * @param {number} periodValue - 周期数值
   * @param {string} periodUnit - 周期单位 ('day', 'month', 'year')
   * @returns {object|null} 新的农历日期对象
   */
  static addLunarPeriod(lunar, periodValue, periodUnit) {
    try {
      let { year, month, day, isLeap } = lunar;

      if (periodUnit === 'year') {
        year += periodValue;
        
        // 检查闰月是否仍然存在
        const newLeap = this.getLeapMonth(year);
        if (isLeap && newLeap !== month) {
          isLeap = false;
        }
        
      } else if (periodUnit === 'month') {
        let totalMonths = (year - MIN_YEAR) * 12 + (month - 1) + periodValue;
        year = Math.floor(totalMonths / 12) + MIN_YEAR;
        month = (totalMonths % 12) + 1;
        
        // 重新检查闰月
        const newLeap = this.getLeapMonth(year);
        if (isLeap && newLeap !== month) {
          isLeap = false;
        }
        
      } else if (periodUnit === 'day') {
        // 对于天数，先转换为公历计算，再转回农历
        const solar = this.lunar2solar(lunar);
        if (!solar) {
          logger.error('农历转公历失败，无法进行天数计算', { lunar });
          return null;
        }
        
        const solarDate = new Date(solar.year, solar.month - 1, solar.day + periodValue);
        return this.solar2lunar(solarDate.getFullYear(), solarDate.getMonth() + 1, solarDate.getDate());
      } else {
        logger.warn('不支持的周期单位', { periodUnit });
        return null;
      }

      // 确保日期有效
      const maxDay = isLeap 
        ? this.getLeapMonthDays(year) 
        : this.getLunarMonthDays(year, month);
      
      if (day > maxDay) {
        day = maxDay;
      }

      // 验证计算结果
      const result = { year, month, day, isLeap };
      const verification = this.lunar2solar(result);
      
      if (!verification) {
        logger.warn('农历日期计算结果无效', { original: lunar, result });
        return null;
      }

      return result;
    } catch (error) {
      logger.error('农历周期计算失败', { lunar, periodValue, periodUnit, error: error.message });
      return null;
    }
  }

  /**
   * 计算距离指定农历日期的天数
   * @param {object} lunar - 农历日期对象
   * @returns {number} 天数差（正数表示未来，负数表示过去）
   */
  static daysToLunar(lunar) {
    try {
      const solar = this.lunar2solar(lunar);
      if (!solar) {
        logger.error('无法计算农历距离：农历转公历失败', { lunar });
        return 0;
      }

      const targetDate = new Date(solar.year, solar.month - 1, solar.day);
      const now = new Date();
      
      return Math.ceil((targetDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    } catch (error) {
      logger.error('计算农历距离失败', { lunar, error: error.message });
      return 0;
    }
  }

  /**
   * 获取农历日期的详细信息
   * @param {number} year - 公历年份
   * @param {number} month - 公历月份
   * @param {number} day - 公历日期
   * @returns {object|null} 详细的农历信息
   */
  static getLunarInfo(year, month, day) {
    const basic = this.solar2lunar(year, month, day);
    if (!basic) return null;

    return {
      ...basic,
      // 添加额外信息
      isLeapYear: this.getLeapMonth(basic.year) > 0,
      leapMonth: this.getLeapMonth(basic.year),
      yearDays: this.getLunarYearDays(basic.year),
      monthDays: basic.isLeap ? 
        this.getLeapMonthDays(basic.year) : 
        this.getLunarMonthDays(basic.year, basic.month),
      // 传统节日信息（可以扩展）
      festival: this.getFestival(basic.month, basic.day, basic.isLeap)
    };
  }

  /**
   * 获取传统节日信息
   * @param {number} month - 农历月份
   * @param {number} day - 农历日期
   * @param {boolean} isLeap - 是否闰月
   * @returns {string|null} 节日名称
   */
  static getFestival(month, day, isLeap) {
    if (isLeap) return null; // 闰月通常没有传统节日

    const festivals = {
      '1-1': '春节',
      '1-15': '元宵节',
      '2-2': '龙抬头',
      '5-5': '端午节',
      '7-7': '七夕节',
      '7-15': '中元节',
      '8-15': '中秋节',
      '9-9': '重阳节',
      '10-1': '寒衣节',
      '10-15': '下元节',
      '12-8': '腊八节',
      '12-23': '小年',
      '12-30': '除夕'
    };

    const key = `${month}-${day}`;
    return festivals[key] || null;
  }
}

// 导出类和一些便捷函数
export default LunarCalendar;

// 便捷函数
export const solar2lunar = LunarCalendar.solar2lunar.bind(LunarCalendar);
export const lunar2solar = LunarCalendar.lunar2solar.bind(LunarCalendar);
export const addLunarPeriod = LunarCalendar.addLunarPeriod.bind(LunarCalendar);
export const daysToLunar = LunarCalendar.daysToLunar.bind(LunarCalendar);
export const getLunarInfo = LunarCalendar.getLunarInfo.bind(LunarCalendar);