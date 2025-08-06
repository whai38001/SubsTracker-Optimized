/**
 * 数据管理模块
 * 提供订阅数据的 CRUD 操作、数据验证、导入导出等功能
 */

import { createLogger } from '../utils/logger.js';
import { formatBeijingTime, daysBetween, getBeijingTime } from '../utils/time.js';
import { deepClone, safeJSONParse, safeJSONStringify, validateInput } from '../utils/common.js';
import { SecurityUtils } from '../modules/auth.js';
import LunarCalendar from '../modules/lunar.js';

const logger = createLogger('DataManager');

/**
 * 数据存储抽象类
 */
class BaseStorage {
  async get(key) {
    throw new Error('子类必须实现 get 方法');
  }

  async put(key, value) {
    throw new Error('子类必须实现 put 方法');
  }

  async delete(key) {
    throw new Error('子类必须实现 delete 方法');
  }

  async list() {
    throw new Error('子类必须实现 list 方法');
  }
}

/**
 * KV 存储实现
 */
class KVStorage extends BaseStorage {
  constructor(kvNamespace) {
    super();
    this.kv = kvNamespace;
  }

  async get(key) {
    try {
      const value = await this.kv.get(key);
      return value ? safeJSONParse(value, null) : null;
    } catch (error) {
      logger.error('KV 读取失败', { key, error: error.message });
      return null;
    }
  }

  async put(key, value) {
    try {
      const jsonValue = safeJSONStringify(value, '{}');
      await this.kv.put(key, jsonValue);
      return true;
    } catch (error) {
      logger.error('KV 写入失败', { key, error: error.message });
      return false;
    }
  }

  async delete(key) {
    try {
      await this.kv.delete(key);
      return true;
    } catch (error) {
      logger.error('KV 删除失败', { key, error: error.message });
      return false;
    }
  }

  async list() {
    try {
      const result = await this.kv.list();
      return result.keys || [];
    } catch (error) {
      logger.error('KV 列表获取失败', { error: error.message });
      return [];
    }
  }
}

/**
 * 订阅数据模型
 */
class SubscriptionModel {
  constructor(data = {}) {
    this.id = data.id || this.generateId();
    this.name = data.name || '';
    this.customType = data.customType || '';
    this.startDate = data.startDate || null;
    this.expiryDate = data.expiryDate || null;
    this.periodValue = data.periodValue || 1;
    this.periodUnit = data.periodUnit || 'month';
    this.reminderDays = data.reminderDays !== undefined ? data.reminderDays : 7;
    this.notes = data.notes || '';
    this.isActive = data.isActive !== false;
    this.autoRenew = data.autoRenew !== false;
    this.useLunar = data.useLunar || false;
    this.tags = data.tags || [];
    this.cost = data.cost || null; // 新增：订阅费用
    this.currency = data.currency || 'CNY'; // 新增：货币类型
    this.createdAt = data.createdAt || new Date().toISOString();
    this.updatedAt = data.updatedAt || new Date().toISOString();
  }

  generateId() {
    return Date.now().toString() + Math.random().toString(36).substr(2, 9);
  }

  /**
   * 验证数据有效性
   * @returns {object} 验证结果
   */
  validate() {
    const rules = {
      name: { required: true, maxLength: 100 },
      customType: { maxLength: 50 },
      expiryDate: { required: true },
      periodValue: { required: true, type: 'number', min: 1 },
      periodUnit: { required: true, enum: ['day', 'month', 'year'] },
      reminderDays: { type: 'number', min: 0, max: 365 },
      notes: { maxLength: 1000 },
      cost: { type: 'number', min: 0 },
      currency: { enum: ['CNY', 'USD', 'EUR', 'JPY', 'GBP', 'HKD'] }
    };

    const validation = validateInput(this.toObject(), rules);
    
    // 额外验证
    if (validation.isValid) {
      // 验证日期格式
      if (this.startDate) {
        const startDate = new Date(this.startDate);
        if (isNaN(startDate.getTime())) {
          validation.isValid = false;
          validation.errors.push('开始日期格式无效');
        }
      }

      const expiryDate = new Date(this.expiryDate);
      if (isNaN(expiryDate.getTime())) {
        validation.isValid = false;
        validation.errors.push('到期日期格式无效');
      }

      // 验证农历日期范围（如果使用农历）
      if (this.useLunar && validation.isValid) {
        const year = expiryDate.getFullYear();
        if (!LunarCalendar.isYearSupported(year)) {
          validation.isValid = false;
          validation.errors.push('农历日期超出支持范围（1900-2100年）');
        }
      }
    }

    return validation;
  }

  /**
   * 计算剩余天数
   * @returns {number} 剩余天数
   */
  getDaysRemaining() {
    if (!this.expiryDate) return 0;
    
    try {
      const expiryDate = new Date(this.expiryDate);
      const now = getBeijingTime();
      return daysBetween(now, expiryDate);
    } catch (error) {
      logger.error('计算剩余天数失败', { id: this.id, error: error.message });
      return 0;
    }
  }

  /**
   * 获取订阅状态
   * @returns {string} 状态：active, expiring, expired, disabled
   */
  getStatus() {
    if (!this.isActive) return 'disabled';
    
    const daysRemaining = this.getDaysRemaining();
    
    if (daysRemaining < 0) return 'expired';
    if (daysRemaining <= (this.reminderDays || 7)) return 'expiring';
    return 'active';
  }

  /**
   * 获取农历信息
   * @returns {object|null} 农历信息或null
   */
  getLunarInfo() {
    if (!this.expiryDate) return null;
    
    try {
      const expiryDate = new Date(this.expiryDate);
      return LunarCalendar.getLunarInfo(
        expiryDate.getFullYear(),
        expiryDate.getMonth() + 1,
        expiryDate.getDate()
      );
    } catch (error) {
      logger.error('获取农历信息失败', { id: this.id, error: error.message });
      return null;
    }
  }

  /**
   * 自动续订
   * @returns {boolean} 是否成功续订
   */
  autoRenewSubscription() {
    if (!this.autoRenew || !this.periodValue || !this.periodUnit) {
      return false;
    }

    try {
      const expiryDate = new Date(this.expiryDate);
      const now = getBeijingTime();

      if (this.useLunar) {
        // 农历续订
        const lunar = LunarCalendar.solar2lunar(
          expiryDate.getFullYear(),
          expiryDate.getMonth() + 1,
          expiryDate.getDate()
        );

        if (!lunar) return false;

        // 循环续订直到未来日期
        let nextLunar = lunar;
        let nextSolar;
        do {
          nextLunar = LunarCalendar.addLunarPeriod(nextLunar, this.periodValue, this.periodUnit);
          nextSolar = LunarCalendar.lunar2solar(nextLunar);
          if (!nextSolar) return false;
          
          const nextDate = new Date(nextSolar.year, nextSolar.month - 1, nextSolar.day);
          if (nextDate > now) {
            this.expiryDate = nextDate.toISOString();
            break;
          }
        } while (nextSolar);
      } else {
        // 公历续订
        let nextExpiry = new Date(expiryDate);
        
        while (nextExpiry <= now) {
          if (this.periodUnit === 'day') {
            nextExpiry.setDate(nextExpiry.getDate() + this.periodValue);
          } else if (this.periodUnit === 'month') {
            nextExpiry.setMonth(nextExpiry.getMonth() + this.periodValue);
          } else if (this.periodUnit === 'year') {
            nextExpiry.setFullYear(nextExpiry.getFullYear() + this.periodValue);
          }
        }
        
        this.expiryDate = nextExpiry.toISOString();
      }

      this.updatedAt = new Date().toISOString();
      logger.info('订阅自动续订成功', { 
        id: this.id, 
        name: this.name, 
        newExpiryDate: this.expiryDate 
      });
      
      return true;
    } catch (error) {
      logger.error('订阅自动续订失败', { id: this.id, error: error.message });
      return false;
    }
  }

  /**
   * 转换为普通对象
   * @returns {object} 普通对象
   */
  toObject() {
    return {
      id: this.id,
      name: this.name,
      customType: this.customType,
      startDate: this.startDate,
      expiryDate: this.expiryDate,
      periodValue: this.periodValue,
      periodUnit: this.periodUnit,
      reminderDays: this.reminderDays,
      notes: this.notes,
      isActive: this.isActive,
      autoRenew: this.autoRenew,
      useLunar: this.useLunar,
      tags: this.tags,
      cost: this.cost,
      currency: this.currency,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt
    };
  }

  /**
   * 转换为JSON字符串
   * @returns {string} JSON字符串
   */
  toJSON() {
    return safeJSONStringify(this.toObject());
  }

  /**
   * 从对象创建实例
   * @param {object} data - 数据对象
   * @returns {SubscriptionModel} 订阅模型实例
   */
  static fromObject(data) {
    return new SubscriptionModel(data);
  }
}

/**
 * 数据管理器
 */
class DataManager {
  constructor(storage) {
    this.storage = storage;
    this.subscriptionsKey = 'subscriptions';
    this.configKey = 'config';
    this.backupPrefix = 'backup_';
  }

  /**
   * 获取所有订阅
   * @returns {Promise<Array<SubscriptionModel>>} 订阅列表
   */
  async getAllSubscriptions() {
    try {
      const data = await this.storage.get(this.subscriptionsKey);
      if (!data || !Array.isArray(data)) {
        logger.info('订阅数据为空，返回空数组');
        return [];
      }

      return data.map(item => SubscriptionModel.fromObject(item));
    } catch (error) {
      logger.error('获取订阅列表失败', { error: error.message });
      return [];
    }
  }

  /**
   * 获取单个订阅
   * @param {string} id - 订阅ID
   * @returns {Promise<SubscriptionModel|null>} 订阅模型或null
   */
  async getSubscription(id) {
    const subscriptions = await this.getAllSubscriptions();
    return subscriptions.find(sub => sub.id === id) || null;
  }

  /**
   * 创建订阅
   * @param {object} data - 订阅数据
   * @returns {Promise<object>} 操作结果
   */
  async createSubscription(data) {
    try {
      // 创建订阅模型
      const subscription = new SubscriptionModel(data);
      
      // 验证数据
      const validation = subscription.validate();
      if (!validation.isValid) {
        return {
          success: false,
          message: '数据验证失败',
          errors: validation.errors
        };
      }

      // 处理自动续订（如果到期日在过去）
      const expiryDate = new Date(subscription.expiryDate);
      const now = getBeijingTime();
      
      if (expiryDate < now && subscription.autoRenew) {
        subscription.autoRenewSubscription();
      }

      // 获取现有订阅
      const subscriptions = await this.getAllSubscriptions();
      
      // 检查重复名称
      const existing = subscriptions.find(sub => sub.name === subscription.name);
      if (existing) {
        return {
          success: false,
          message: '订阅名称已存在'
        };
      }

      // 添加新订阅
      subscriptions.push(subscription);
      
      // 保存
      const saved = await this.storage.put(this.subscriptionsKey, subscriptions.map(s => s.toObject()));
      
      if (saved) {
        logger.info('订阅创建成功', { 
          id: subscription.id, 
          name: subscription.name 
        });
        
        return {
          success: true,
          message: '订阅创建成功',
          data: subscription.toObject()
        };
      } else {
        return {
          success: false,
          message: '保存失败'
        };
      }
    } catch (error) {
      logger.error('创建订阅失败', { error: error.message });
      return {
        success: false,
        message: `创建失败: ${error.message}`
      };
    }
  }

  /**
   * 更新订阅
   * @param {string} id - 订阅ID
   * @param {object} data - 更新数据
   * @returns {Promise<object>} 操作结果
   */
  async updateSubscription(id, data) {
    try {
      const subscriptions = await this.getAllSubscriptions();
      const index = subscriptions.findIndex(sub => sub.id === id);
      
      if (index === -1) {
        return {
          success: false,
          message: '订阅不存在'
        };
      }

      // 更新数据
      const subscription = subscriptions[index];
      Object.assign(subscription, data, {
        id: subscription.id, // 保持ID不变
        updatedAt: new Date().toISOString()
      });

      // 验证数据
      const validation = subscription.validate();
      if (!validation.isValid) {
        return {
          success: false,
          message: '数据验证失败',
          errors: validation.errors
        };
      }

      // 处理自动续订
      const expiryDate = new Date(subscription.expiryDate);
      const now = getBeijingTime();
      
      if (expiryDate < now && subscription.autoRenew) {
        subscription.autoRenewSubscription();
      }

      // 检查重复名称（排除自己）
      const nameExists = subscriptions.some(sub => 
        sub.id !== id && sub.name === subscription.name
      );
      
      if (nameExists) {
        return {
          success: false,
          message: '订阅名称已存在'
        };
      }

      // 保存
      const saved = await this.storage.put(this.subscriptionsKey, subscriptions.map(s => s.toObject()));
      
      if (saved) {
        logger.info('订阅更新成功', { 
          id: subscription.id, 
          name: subscription.name 
        });
        
        return {
          success: true,
          message: '订阅更新成功',
          data: subscription.toObject()
        };
      } else {
        return {
          success: false,
          message: '保存失败'
        };
      }
    } catch (error) {
      logger.error('更新订阅失败', { id, error: error.message });
      return {
        success: false,
        message: `更新失败: ${error.message}`
      };
    }
  }

  /**
   * 删除订阅
   * @param {string} id - 订阅ID
   * @returns {Promise<object>} 操作结果
   */
  async deleteSubscription(id) {
    try {
      const subscriptions = await this.getAllSubscriptions();
      const index = subscriptions.findIndex(sub => sub.id === id);
      
      if (index === -1) {
        return {
          success: false,
          message: '订阅不存在'
        };
      }

      const deletedSubscription = subscriptions[index];
      subscriptions.splice(index, 1);

      // 保存
      const saved = await this.storage.put(this.subscriptionsKey, subscriptions.map(s => s.toObject()));
      
      if (saved) {
        logger.info('订阅删除成功', { 
          id: deletedSubscription.id, 
          name: deletedSubscription.name 
        });
        
        return {
          success: true,
          message: '订阅删除成功'
        };
      } else {
        return {
          success: false,
          message: '保存失败'
        };
      }
    } catch (error) {
      logger.error('删除订阅失败', { id, error: error.message });
      return {
        success: false,
        message: `删除失败: ${error.message}`
      };
    }
  }

  /**
   * 批量删除订阅
   * @param {Array<string>} ids - 订阅ID列表
   * @returns {Promise<object>} 操作结果
   */
  async batchDeleteSubscriptions(ids) {
    try {
      if (!Array.isArray(ids) || ids.length === 0) {
        return {
          success: false,
          message: '请选择要删除的订阅'
        };
      }

      const subscriptions = await this.getAllSubscriptions();
      const beforeCount = subscriptions.length;
      
      const filtered = subscriptions.filter(sub => !ids.includes(sub.id));
      const deletedCount = beforeCount - filtered.length;

      if (deletedCount === 0) {
        return {
          success: false,
          message: '没有找到要删除的订阅'
        };
      }

      // 保存
      const saved = await this.storage.put(this.subscriptionsKey, filtered.map(s => s.toObject()));
      
      if (saved) {
        logger.info('批量删除订阅成功', { 
          deletedCount,
          ids 
        });
        
        return {
          success: true,
          message: `成功删除 ${deletedCount} 个订阅`,
          deletedCount
        };
      } else {
        return {
          success: false,
          message: '保存失败'
        };
      }
    } catch (error) {
      logger.error('批量删除订阅失败', { ids, error: error.message });
      return {
        success: false,
        message: `批量删除失败: ${error.message}`
      };
    }
  }

  /**
   * 切换订阅状态
   * @param {string} id - 订阅ID
   * @param {boolean} isActive - 是否激活
   * @returns {Promise<object>} 操作结果
   */
  async toggleSubscriptionStatus(id, isActive) {
    try {
      const subscriptions = await this.getAllSubscriptions();
      const subscription = subscriptions.find(sub => sub.id === id);
      
      if (!subscription) {
        return {
          success: false,
          message: '订阅不存在'
        };
      }

      subscription.isActive = isActive;
      subscription.updatedAt = new Date().toISOString();

      // 保存
      const saved = await this.storage.put(this.subscriptionsKey, subscriptions.map(s => s.toObject()));
      
      if (saved) {
        logger.info('订阅状态切换成功', { 
          id, 
          name: subscription.name,
          isActive 
        });
        
        return {
          success: true,
          message: `订阅已${isActive ? '启用' : '停用'}`,
          data: subscription.toObject()
        };
      } else {
        return {
          success: false,
          message: '保存失败'
        };
      }
    } catch (error) {
      logger.error('切换订阅状态失败', { id, isActive, error: error.message });
      return {
        success: false,
        message: `状态切换失败: ${error.message}`
      };
    }
  }

  /**
   * 获取即将到期的订阅
   * @param {number} days - 提前天数
   * @returns {Promise<Array<SubscriptionModel>>} 即将到期的订阅列表
   */
  async getExpiringSubscriptions(days = 7) {
    try {
      const subscriptions = await this.getAllSubscriptions();
      const expiring = [];

      for (const subscription of subscriptions) {
        if (!subscription.isActive) continue;

        const daysRemaining = subscription.getDaysRemaining();
        const reminderDays = subscription.reminderDays !== undefined ? subscription.reminderDays : 7;

        // 检查是否在提醒范围内或已过期
        let shouldNotify = false;
        if (reminderDays === 0) {
          shouldNotify = daysRemaining === 0; // 仅到期日当天
        } else {
          shouldNotify = daysRemaining >= 0 && daysRemaining <= reminderDays;
        }

        // 如果已过期且不自动续订，也要通知
        if (daysRemaining < 0 && !subscription.autoRenew) {
          shouldNotify = true;
        }

        if (shouldNotify) {
          expiring.push(subscription);
        }
      }

      // 按剩余天数排序
      expiring.sort((a, b) => a.getDaysRemaining() - b.getDaysRemaining());

      return expiring;
    } catch (error) {
      logger.error('获取即将到期订阅失败', { error: error.message });
      return [];
    }
  }

  /**
   * 自动续订到期订阅
   * @returns {Promise<Array<SubscriptionModel>>} 续订的订阅列表
   */
  async autoRenewExpiredSubscriptions() {
    try {
      const subscriptions = await this.getAllSubscriptions();
      const renewed = [];
      let hasChanges = false;

      for (const subscription of subscriptions) {
        if (!subscription.isActive || !subscription.autoRenew) continue;

        const daysRemaining = subscription.getDaysRemaining();
        if (daysRemaining < 0) {
          if (subscription.autoRenewSubscription()) {
            renewed.push(subscription);
            hasChanges = true;
          }
        }
      }

      if (hasChanges) {
        await this.storage.put(this.subscriptionsKey, subscriptions.map(s => s.toObject()));
        logger.info('自动续订完成', { 
          renewedCount: renewed.length,
          renewed: renewed.map(s => ({ id: s.id, name: s.name }))
        });
      }

      return renewed;
    } catch (error) {
      logger.error('自动续订失败', { error: error.message });
      return [];
    }
  }

  /**
   * 导出数据
   * @param {string} format - 导出格式 ('json', 'csv')
   * @param {object} options - 导出选项
   * @returns {Promise<object>} 导出结果
   */
  async exportData(format = 'json', options = {}) {
    try {
      const subscriptions = await this.getAllSubscriptions();
      
      if (subscriptions.length === 0) {
        return {
          success: false,
          message: '没有数据可导出'
        };
      }

      let content;
      let mimeType;
      let filename;

      if (format === 'csv') {
        content = this.convertToCSV(subscriptions, options);
        mimeType = 'text/csv';
        filename = `subscriptions_export_${formatBeijingTime(new Date(), 'date').replace(/\//g, '-')}.csv`;
      } else {
        // 默认JSON格式
        const exportData = {
          version: '1.0',
          exportDate: new Date().toISOString(),
          totalCount: subscriptions.length,
          subscriptions: subscriptions.map(s => s.toObject())
        };
        content = safeJSONStringify(exportData, null, 2);
        mimeType = 'application/json';
        filename = `subscriptions_export_${formatBeijingTime(new Date(), 'date').replace(/\//g, '-')}.json`;
      }

      return {
        success: true,
        message: '导出成功',
        data: {
          content,
          mimeType,
          filename,
          size: content.length
        }
      };
    } catch (error) {
      logger.error('数据导出失败', { format, error: error.message });
      return {
        success: false,
        message: `导出失败: ${error.message}`
      };
    }
  }

  /**
   * 导入数据
   * @param {string} content - 导入内容
   * @param {string} format - 导入格式 ('json', 'csv')
   * @param {object} options - 导入选项 {merge: boolean, backup: boolean}
   * @returns {Promise<object>} 导入结果
   */
  async importData(content, format = 'json', options = {}) {
    try {
      const { merge = false, backup = true } = options;

      // 备份现有数据
      if (backup) {
        await this.createBackup();
      }

      let importedSubscriptions;

      if (format === 'csv') {
        importedSubscriptions = this.parseCSV(content);
      } else {
        // JSON格式
        const data = safeJSONParse(content, null);
        if (!data || !Array.isArray(data.subscriptions)) {
          return {
            success: false,
            message: 'JSON格式无效或缺少subscriptions字段'
          };
        }
        importedSubscriptions = data.subscriptions;
      }

      // 验证导入数据
      const validSubscriptions = [];
      const errors = [];

      for (let i = 0; i < importedSubscriptions.length; i++) {
        const item = importedSubscriptions[i];
        const subscription = new SubscriptionModel(item);
        const validation = subscription.validate();

        if (validation.isValid) {
          // 生成新ID以避免冲突
          subscription.id = subscription.generateId();
          subscription.createdAt = new Date().toISOString();
          subscription.updatedAt = new Date().toISOString();
          validSubscriptions.push(subscription);
        } else {
          errors.push(`第${i + 1}行: ${validation.errors.join(', ')}`);
        }
      }

      if (validSubscriptions.length === 0) {
        return {
          success: false,
          message: '没有有效的数据可导入',
          errors
        };
      }

      // 处理导入
      let finalSubscriptions;
      if (merge) {
        const existingSubscriptions = await this.getAllSubscriptions();
        finalSubscriptions = [...existingSubscriptions, ...validSubscriptions];
      } else {
        finalSubscriptions = validSubscriptions;
      }

      // 保存
      const saved = await this.storage.put(
        this.subscriptionsKey, 
        finalSubscriptions.map(s => s.toObject())
      );

      if (saved) {
        logger.info('数据导入成功', { 
          importedCount: validSubscriptions.length,
          totalCount: finalSubscriptions.length,
          merge 
        });
        
        return {
          success: true,
          message: `成功导入 ${validSubscriptions.length} 个订阅`,
          data: {
            importedCount: validSubscriptions.length,
            totalCount: finalSubscriptions.length,
            errors: errors.length > 0 ? errors : undefined
          }
        };
      } else {
        return {
          success: false,
          message: '保存失败'
        };
      }
    } catch (error) {
      logger.error('数据导入失败', { format, error: error.message });
      return {
        success: false,
        message: `导入失败: ${error.message}`
      };
    }
  }

  /**
   * 转换为CSV格式
   * @param {Array<SubscriptionModel>} subscriptions - 订阅列表
   * @param {object} options - 转换选项
   * @returns {string} CSV内容
   */
  convertToCSV(subscriptions, options = {}) {
    const headers = [
      'ID', '名称', '类型', '开始日期', '到期日期', '周期数值', '周期单位', 
      '提醒天数', '备注', '状态', '自动续订', '农历', '标签', '费用', '货币',
      '创建时间', '更新时间'
    ];

    const rows = subscriptions.map(sub => [
      sub.id,
      sub.name,
      sub.customType,
      sub.startDate || '',
      sub.expiryDate,
      sub.periodValue,
      sub.periodUnit,
      sub.reminderDays,
      sub.notes,
      sub.isActive ? '启用' : '停用',
      sub.autoRenew ? '是' : '否',
      sub.useLunar ? '是' : '否',
      sub.tags.join(','),
      sub.cost || '',
      sub.currency,
      sub.createdAt,
      sub.updatedAt
    ]);

    const csvContent = [headers, ...rows]
      .map(row => row.map(field => `"${String(field).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    return csvContent;
  }

  /**
   * 解析CSV格式
   * @param {string} content - CSV内容
   * @returns {Array<object>} 解析后的数据
   */
  parseCSV(content) {
    // 简单的CSV解析器，实际应用中建议使用专业的CSV解析库
    const lines = content.split('\n').filter(line => line.trim());
    
    if (lines.length < 2) {
      throw new Error('CSV文件格式无效');
    }

    const headers = this.parseCSVLine(lines[0]);
    const data = [];

    for (let i = 1; i < lines.length; i++) {
      const values = this.parseCSVLine(lines[i]);
      const item = {};

      headers.forEach((header, index) => {
        const value = values[index] || '';
        
        // 根据列名转换数据类型
        switch (header) {
          case '名称':
            item.name = value;
            break;
          case '类型':
            item.customType = value;
            break;
          case '开始日期':
            item.startDate = value || null;
            break;
          case '到期日期':
            item.expiryDate = value;
            break;
          case '周期数值':
            item.periodValue = parseInt(value) || 1;
            break;
          case '周期单位':
            item.periodUnit = value || 'month';
            break;
          case '提醒天数':
            item.reminderDays = parseInt(value) || 7;
            break;
          case '备注':
            item.notes = value;
            break;
          case '状态':
            item.isActive = value === '启用';
            break;
          case '自动续订':
            item.autoRenew = value === '是';
            break;
          case '农历':
            item.useLunar = value === '是';
            break;
          case '标签':
            item.tags = value ? value.split(',') : [];
            break;
          case '费用':
            item.cost = value ? parseFloat(value) : null;
            break;
          case '货币':
            item.currency = value || 'CNY';
            break;
        }
      });

      data.push(item);
    }

    return data;
  }

  /**
   * 解析CSV行
   * @param {string} line - CSV行
   * @returns {Array<string>} 字段数组
   */
  parseCSVLine(line) {
    const result = [];
    let current = '';
    let inQuotes = false;
    
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          // 转义的引号
          current += '"';
          i++; // 跳过下一个引号
        } else {
          // 开始或结束引号
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        // 字段分隔符
        result.push(current);
        current = '';
      } else {
        current += char;
      }
    }
    
    result.push(current); // 添加最后一个字段
    return result;
  }

  /**
   * 创建数据备份
   * @returns {Promise<boolean>} 备份是否成功
   */
  async createBackup() {
    try {
      const subscriptions = await this.getAllSubscriptions();
      const backupKey = `${this.backupPrefix}${Date.now()}`;
      
      const backupData = {
        timestamp: new Date().toISOString(),
        version: '1.0',
        subscriptions: subscriptions.map(s => s.toObject())
      };

      const saved = await this.storage.put(backupKey, backupData);
      
      if (saved) {
        logger.info('数据备份创建成功', { backupKey, count: subscriptions.length });
      }
      
      return saved;
    } catch (error) {
      logger.error('创建数据备份失败', { error: error.message });
      return false;
    }
  }

  /**
   * 获取备份列表
   * @returns {Promise<Array<object>>} 备份列表
   */
  async getBackupList() {
    try {
      const keys = await this.storage.list();
      const backupKeys = keys
        .filter(key => key.name && key.name.startsWith(this.backupPrefix))
        .map(key => ({
          key: key.name,
          timestamp: key.name.replace(this.backupPrefix, ''),
          date: new Date(parseInt(key.name.replace(this.backupPrefix, ''))).toISOString()
        }))
        .sort((a, b) => b.timestamp - a.timestamp);

      return backupKeys;
    } catch (error) {
      logger.error('获取备份列表失败', { error: error.message });
      return [];
    }
  }

  /**
   * 恢复数据备份
   * @param {string} backupKey - 备份键
   * @returns {Promise<object>} 恢复结果
   */
  async restoreBackup(backupKey) {
    try {
      const backupData = await this.storage.get(backupKey);
      
      if (!backupData || !Array.isArray(backupData.subscriptions)) {
        return {
          success: false,
          message: '备份数据无效'
        };
      }

      // 恢复数据
      const saved = await this.storage.put(this.subscriptionsKey, backupData.subscriptions);
      
      if (saved) {
        logger.info('数据恢复成功', { 
          backupKey, 
          count: backupData.subscriptions.length 
        });
        
        return {
          success: true,
          message: `成功恢复 ${backupData.subscriptions.length} 个订阅`,
          data: {
            count: backupData.subscriptions.length,
            backupDate: backupData.timestamp
          }
        };
      } else {
        return {
          success: false,
          message: '恢复失败'
        };
      }
    } catch (error) {
      logger.error('数据恢复失败', { backupKey, error: error.message });
      return {
        success: false,
        message: `恢复失败: ${error.message}`
      };
    }
  }

  /**
   * 删除备份
   * @param {string} backupKey - 备份键
   * @returns {Promise<boolean>} 删除是否成功
   */
  async deleteBackup(backupKey) {
    try {
      const deleted = await this.storage.delete(backupKey);
      
      if (deleted) {
        logger.info('备份删除成功', { backupKey });
      }
      
      return deleted;
    } catch (error) {
      logger.error('删除备份失败', { backupKey, error: error.message });
      return false;
    }
  }
}

// 导出模块
export default DataManager;
export { SubscriptionModel, KVStorage, BaseStorage };