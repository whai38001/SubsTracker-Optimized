/**
 * 通知服务模块
 * 提供多渠道通知功能，支持 Telegram、邮件、企业微信等
 */

import { createLogger } from '../utils/logger.js';
import { formatBeijingTime } from '../utils/time.js';
import { isValidEmail, isValidURL, safeJSONParse } from '../utils/common.js';

const logger = createLogger('NotificationService');

/**
 * 通知结果接口
 */
class NotificationResult {
  constructor(success = false, message = '', data = null) {
    this.success = success;
    this.message = message;
    this.data = data;
    this.timestamp = new Date().toISOString();
  }
}

/**
 * 基础通知器抽象类
 */
class BaseNotifier {
  constructor(name, config = {}) {
    this.name = name;
    this.config = config;
    this.enabled = true;
    this.retryCount = 3;
    this.retryDelay = 1000; // 毫秒
  }

  /**
   * 验证配置是否有效
   * @returns {boolean} 配置是否有效
   */
  validateConfig() {
    throw new Error('子类必须实现 validateConfig 方法');
  }

  /**
   * 发送通知
   * @param {string} title - 标题
   * @param {string} content - 内容
   * @param {object} options - 额外选项
   * @returns {Promise<NotificationResult>} 发送结果
   */
  async send(title, content, options = {}) {
    throw new Error('子类必须实现 send 方法');
  }

  /**
   * 带重试的发送
   * @param {string} title - 标题
   * @param {string} content - 内容
   * @param {object} options - 额外选项
   * @returns {Promise<NotificationResult>} 发送结果
   */
  async sendWithRetry(title, content, options = {}) {
    let lastError;
    
    for (let attempt = 1; attempt <= this.retryCount; attempt++) {
      try {
        logger.debug(`${this.name} 发送通知尝试 ${attempt}/${this.retryCount}`);
        const result = await this.send(title, content, options);
        
        if (result.success) {
          if (attempt > 1) {
            logger.info(`${this.name} 重试 ${attempt} 次后成功发送通知`);
          }
          return result;
        }
        
        lastError = result.message;
        if (attempt < this.retryCount) {
          await this.delay(this.retryDelay * attempt);
        }
      } catch (error) {
        lastError = error.message;
        logger.warn(`${this.name} 发送通知失败，尝试 ${attempt}/${this.retryCount}`, { error: error.message });
        
        if (attempt < this.retryCount) {
          await this.delay(this.retryDelay * attempt);
        }
      }
    }
    
    logger.error(`${this.name} 重试 ${this.retryCount} 次后仍然失败`, { lastError });
    return new NotificationResult(false, `${this.name} 发送失败: ${lastError}`);
  }

  /**
   * 延迟函数
   * @param {number} ms - 延迟毫秒数
   */
  async delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * 格式化消息内容
   * @param {string} title - 标题
   * @param {string} content - 内容
   * @param {string} format - 格式类型 ('text', 'markdown', 'html')
   * @returns {string} 格式化后的内容
   */
  formatMessage(title, content, format = 'text') {
    const timestamp = formatBeijingTime();
    
    switch (format) {
      case 'markdown':
        return `# ${title}\n\n${content}\n\n*发送时间: ${timestamp}*`;
      
      case 'html':
        return `<h1>${title}</h1><div>${content.replace(/\n/g, '<br>')}</div><p><em>发送时间: ${timestamp}</em></p>`;
      
      case 'text':
      default:
        return `${title}\n\n${content}\n\n发送时间: ${timestamp}`;
    }
  }
}

/**
 * Telegram 通知器
 */
class TelegramNotifier extends BaseNotifier {
  constructor(config) {
    super('Telegram', config);
    this.apiUrl = 'https://api.telegram.org';
  }

  validateConfig() {
    if (!this.config.TG_BOT_TOKEN || !this.config.TG_CHAT_ID) {
      logger.warn('Telegram 配置不完整', { 
        hasToken: !!this.config.TG_BOT_TOKEN, 
        hasChatId: !!this.config.TG_CHAT_ID 
      });
      return false;
    }
    
    // 验证 Token 格式
    const tokenRegex = /^\d+:[A-Za-z0-9_-]+$/;
    if (!tokenRegex.test(this.config.TG_BOT_TOKEN)) {
      logger.warn('Telegram Bot Token 格式无效');
      return false;
    }
    
    return true;
  }

  async send(title, content, options = {}) {
    if (!this.validateConfig()) {
      return new NotificationResult(false, 'Telegram 配置无效');
    }

    try {
      const message = this.formatMessage(title, content, 'markdown');
      const url = `${this.apiUrl}/bot${this.config.TG_BOT_TOKEN}/sendMessage`;
      
      const payload = {
        chat_id: this.config.TG_CHAT_ID,
        text: message,
        parse_mode: 'Markdown'
      };

      logger.debug('发送 Telegram 通知', { 
        chatId: this.config.TG_CHAT_ID,
        messageLength: message.length 
      });

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const result = await response.json();
      
      if (result.ok) {
        logger.info('Telegram 通知发送成功', { messageId: result.result?.message_id });
        return new NotificationResult(true, '发送成功', result.result);
      } else {
        logger.error('Telegram API 返回错误', { error: result });
        return new NotificationResult(false, result.description || 'API错误');
      }
    } catch (error) {
      logger.error('Telegram 通知发送失败', { error: error.message });
      return new NotificationResult(false, `网络错误: ${error.message}`);
    }
  }
}

/**
 * 邮件通知器（使用 Resend）
 */
class EmailNotifier extends BaseNotifier {
  constructor(config) {
    super('Email', config);
    this.apiUrl = 'https://api.resend.com/emails';
  }

  validateConfig() {
    if (!this.config.RESEND_API_KEY) {
      logger.warn('邮件配置缺少 API Key');
      return false;
    }

    if (!this.config.EMAIL_FROM || !isValidEmail(this.config.EMAIL_FROM)) {
      logger.warn('邮件配置缺少有效的发件人邮箱');
      return false;
    }

    if (!this.config.EMAIL_TO || !isValidEmail(this.config.EMAIL_TO)) {
      logger.warn('邮件配置缺少有效的收件人邮箱');
      return false;
    }

    return true;
  }

  async send(title, content, options = {}) {
    if (!this.validateConfig()) {
      return new NotificationResult(false, '邮件配置无效');
    }

    try {
      const htmlContent = this.generateHTMLEmail(title, content);
      const textContent = this.formatMessage(title, content, 'text');

      const fromEmail = this.config.EMAIL_FROM_NAME 
        ? `${this.config.EMAIL_FROM_NAME} <${this.config.EMAIL_FROM}>`
        : this.config.EMAIL_FROM;

      const payload = {
        from: fromEmail,
        to: this.config.EMAIL_TO,
        subject: title,
        html: htmlContent,
        text: textContent
      };

      logger.debug('发送邮件通知', { 
        from: fromEmail,
        to: this.config.EMAIL_TO,
        subject: title 
      });

      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.config.RESEND_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const result = await response.json();

      if (response.ok && result.id) {
        logger.info('邮件通知发送成功', { messageId: result.id });
        return new NotificationResult(true, '发送成功', result);
      } else {
        logger.error('邮件发送失败', { error: result });
        return new NotificationResult(false, result.message || '发送失败');
      }
    } catch (error) {
      logger.error('邮件通知发送失败', { error: error.message });
      return new NotificationResult(false, `网络错误: ${error.message}`);
    }
  }

  generateHTMLEmail(title, content) {
    return `
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title}</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            margin: 0;
            padding: 0;
            background-color: #f5f5f5;
            line-height: 1.6;
        }
        .container {
            max-width: 600px;
            margin: 0 auto;
            background-color: #ffffff;
        }
        .header {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            padding: 30px 20px;
            text-align: center;
        }
        .header h1 {
            color: white;
            margin: 0;
            font-size: 24px;
            font-weight: 600;
        }
        .content {
            padding: 30px 20px;
        }
        .content h2 {
            color: #333;
            margin-top: 0;
            font-size: 20px;
        }
        .content p {
            color: #666;
            margin: 16px 0;
        }
        .highlight {
            background-color: #f8f9fa;
            padding: 20px;
            border-radius: 8px;
            margin: 20px 0;
            border-left: 4px solid #667eea;
        }
        .footer {
            background-color: #f8f9fa;
            padding: 20px;
            text-align: center;
            color: #666;
            font-size: 14px;
            border-top: 1px solid #e9ecef;
        }
        .timestamp {
            color: #999;
            font-size: 12px;
            margin-top: 20px;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>📅 ${title}</h1>
        </div>
        <div class="content">
            <div class="highlight">
                ${content.replace(/\n/g, '<br>')}
            </div>
            <div class="timestamp">
                发送时间: ${formatBeijingTime()}
            </div>
        </div>
        <div class="footer">
            <p>此邮件由订阅管理系统自动发送</p>
        </div>
    </div>
</body>
</html>`;
  }
}

/**
 * NotifyX 通知器
 */
class NotifyXNotifier extends BaseNotifier {
  constructor(config) {
    super('NotifyX', config);
    this.apiUrl = 'https://www.notifyx.cn/api/v1/send';
  }

  validateConfig() {
    if (!this.config.NOTIFYX_API_KEY) {
      logger.warn('NotifyX 配置缺少 API Key');
      return false;
    }
    return true;
  }

  async send(title, content, options = {}) {
    if (!this.validateConfig()) {
      return new NotificationResult(false, 'NotifyX 配置无效');
    }

    try {
      const url = `${this.apiUrl}/${this.config.NOTIFYX_API_KEY}`;
      
      const payload = {
        title: title,
        content: this.formatMessage('', content, 'markdown'),
        description: options.description || '订阅提醒'
      };

      logger.debug('发送 NotifyX 通知', { title });

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const result = await response.json();

      if (result.status === 'queued') {
        logger.info('NotifyX 通知发送成功');
        return new NotificationResult(true, '发送成功', result);
      } else {
        logger.error('NotifyX 发送失败', { error: result });
        return new NotificationResult(false, result.message || '发送失败');
      }
    } catch (error) {
      logger.error('NotifyX 通知发送失败', { error: error.message });
      return new NotificationResult(false, `网络错误: ${error.message}`);
    }
  }
}

/**
 * 企业微信机器人通知器
 */
class WeChatBotNotifier extends BaseNotifier {
  constructor(config) {
    super('WeChatBot', config);
  }

  validateConfig() {
    if (!this.config.WECHATBOT_WEBHOOK || !isValidURL(this.config.WECHATBOT_WEBHOOK)) {
      logger.warn('企业微信机器人配置缺少有效的 Webhook URL');
      return false;
    }
    return true;
  }

  async send(title, content, options = {}) {
    if (!this.validateConfig()) {
      return new NotificationResult(false, '企业微信机器人配置无效');
    }

    try {
      const messageData = this.buildMessage(title, content, options);

      logger.debug('发送企业微信机器人通知', { 
        webhook: this.config.WECHATBOT_WEBHOOK,
        msgType: messageData.msgtype 
      });

      const response = await fetch(this.config.WECHATBOT_WEBHOOK, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(messageData)
      });

      const result = await response.json();

      if (response.ok && result.errcode === 0) {
        logger.info('企业微信机器人通知发送成功');
        return new NotificationResult(true, '发送成功', result);
      } else {
        logger.error('企业微信机器人发送失败', { error: result });
        return new NotificationResult(false, result.errmsg || '发送失败');
      }
    } catch (error) {
      logger.error('企业微信机器人通知发送失败', { error: error.message });
      return new NotificationResult(false, `网络错误: ${error.message}`);
    }
  }

  buildMessage(title, content, options) {
    const msgType = this.config.WECHATBOT_MSG_TYPE || 'text';
    const fullContent = this.formatMessage(title, content, 'text');

    const messageData = {
      msgtype: msgType
    };

    if (msgType === 'markdown') {
      messageData.markdown = {
        content: this.formatMessage(title, content, 'markdown')
      };
    } else {
      messageData.text = {
        content: fullContent
      };

      // 处理 @ 功能
      if (this.config.WECHATBOT_AT_ALL === 'true') {
        messageData.text.mentioned_list = ['@all'];
      } else if (this.config.WECHATBOT_AT_MOBILES) {
        const mobiles = this.config.WECHATBOT_AT_MOBILES
          .split(',')
          .map(m => m.trim())
          .filter(m => m);
        if (mobiles.length > 0) {
          messageData.text.mentioned_mobile_list = mobiles;
        }
      }
    }

    return messageData;
  }
}

/**
 * Webhook 通知器（自定义格式）
 */
class WebhookNotifier extends BaseNotifier {
  constructor(config) {
    super('Webhook', config);
  }

  validateConfig() {
    if (!this.config.WEBHOOK_URL || !isValidURL(this.config.WEBHOOK_URL)) {
      logger.warn('Webhook 配置缺少有效的 URL');
      return false;
    }
    return true;
  }

  async send(title, content, options = {}) {
    if (!this.validateConfig()) {
      return new NotificationResult(false, 'Webhook 配置无效');
    }

    try {
      const { requestBody, headers } = this.buildRequest(title, content, options);

      logger.debug('发送 Webhook 通知', { 
        url: this.config.WEBHOOK_URL,
        method: this.config.WEBHOOK_METHOD || 'POST'
      });

      const response = await fetch(this.config.WEBHOOK_URL, {
        method: this.config.WEBHOOK_METHOD || 'POST',
        headers: headers,
        body: JSON.stringify(requestBody)
      });

      const responseText = await response.text();

      if (response.ok) {
        logger.info('Webhook 通知发送成功', { status: response.status });
        return new NotificationResult(true, '发送成功', { 
          status: response.status, 
          response: responseText 
        });
      } else {
        logger.error('Webhook 发送失败', { 
          status: response.status, 
          response: responseText 
        });
        return new NotificationResult(false, `HTTP ${response.status}: ${responseText}`);
      }
    } catch (error) {
      logger.error('Webhook 通知发送失败', { error: error.message });
      return new NotificationResult(false, `网络错误: ${error.message}`);
    }
  }

  buildRequest(title, content, options) {
    const timestamp = formatBeijingTime();
    
    // 默认请求头
    let headers = { 'Content-Type': 'application/json' };
    
    // 处理自定义请求头
    if (this.config.WEBHOOK_HEADERS) {
      try {
        const customHeaders = safeJSONParse(this.config.WEBHOOK_HEADERS, {});
        headers = { ...headers, ...customHeaders };
      } catch (error) {
        logger.warn('自定义请求头格式错误，使用默认请求头');
      }
    }

    // 处理消息模板
    let requestBody;
    if (this.config.WEBHOOK_TEMPLATE) {
      try {
        const template = safeJSONParse(this.config.WEBHOOK_TEMPLATE, {});
        requestBody = this.applyTemplate(template, { title, content, timestamp });
      } catch (error) {
        logger.warn('消息模板格式错误，使用默认格式');
        requestBody = { title, content, timestamp };
      }
    } else {
      requestBody = { title, content, timestamp };
    }

    return { requestBody, headers };
  }

  applyTemplate(template, variables) {
    const templateStr = JSON.stringify(template);
    const processedStr = templateStr
      .replace(/\{\{title\}\}/g, variables.title)
      .replace(/\{\{content\}\}/g, variables.content)
      .replace(/\{\{timestamp\}\}/g, variables.timestamp);
    
    return JSON.parse(processedStr);
  }
}

/**
 * 通知管理器
 */
class NotificationManager {
  constructor() {
    this.notifiers = new Map();
    this.defaultNotifiers = ['telegram', 'email', 'notifyx', 'wechatbot', 'webhook'];
  }

  /**
   * 初始化通知器
   * @param {object} config - 配置对象
   */
  initialize(config) {
    this.config = config;
    
    // 清空现有通知器
    this.notifiers.clear();
    
    // 初始化各种通知器
    this.notifiers.set('telegram', new TelegramNotifier(config));
    this.notifiers.set('email', new EmailNotifier(config));
    this.notifiers.set('notifyx', new NotifyXNotifier(config));
    this.notifiers.set('wechatbot', new WeChatBotNotifier(config));
    this.notifiers.set('webhook', new WebhookNotifier(config));
    
    logger.info('通知服务初始化完成', { 
      notifiers: Array.from(this.notifiers.keys()),
      enabled: config.ENABLED_NOTIFIERS || []
    });
  }

  /**
   * 获取启用的通知器列表
   * @returns {Array<string>} 启用的通知器名称列表
   */
  getEnabledNotifiers() {
    if (!this.config || !this.config.ENABLED_NOTIFIERS) {
      return ['notifyx']; // 默认启用 NotifyX
    }
    return this.config.ENABLED_NOTIFIERS;
  }

  /**
   * 发送通知到所有启用的渠道
   * @param {string} title - 标题
   * @param {string} content - 内容
   * @param {object} options - 额外选项
   * @returns {Promise<Array>} 所有通知器的发送结果
   */
  async sendToAll(title, content, options = {}) {
    const enabledNotifiers = this.getEnabledNotifiers();
    
    if (enabledNotifiers.length === 0) {
      logger.warn('没有启用的通知渠道');
      return [];
    }

    logger.info('开始发送通知到所有启用渠道', { 
      title,
      enabledNotifiers,
      contentLength: content.length
    });

    const promises = enabledNotifiers.map(async (notifierName) => {
      const notifier = this.notifiers.get(notifierName);
      
      if (!notifier) {
        logger.warn(`通知器不存在: ${notifierName}`);
        return new NotificationResult(false, `通知器 ${notifierName} 不存在`);
      }

      try {
        const result = await notifier.sendWithRetry(title, content, options);
        logger.info(`${notifierName} 通知${result.success ? '成功' : '失败'}`, { 
          message: result.message 
        });
        return { notifier: notifierName, ...result };
      } catch (error) {
        logger.error(`${notifierName} 通知发送异常`, { error: error.message });
        return { 
          notifier: notifierName, 
          ...new NotificationResult(false, `异常: ${error.message}`)
        };
      }
    });

    const results = await Promise.all(promises);
    
    // 统计结果
    const successful = results.filter(r => r.success).length;
    const total = results.length;
    
    logger.info('通知发送完成', { 
      successful, 
      total, 
      successRate: `${Math.round((successful / total) * 100)}%`
    });

    return results;
  }

  /**
   * 发送通知到指定渠道
   * @param {string} notifierName - 通知器名称
   * @param {string} title - 标题
   * @param {string} content - 内容
   * @param {object} options - 额外选项
   * @returns {Promise<NotificationResult>} 发送结果
   */
  async sendTo(notifierName, title, content, options = {}) {
    const notifier = this.notifiers.get(notifierName);
    
    if (!notifier) {
      logger.warn(`通知器不存在: ${notifierName}`);
      return new NotificationResult(false, `通知器 ${notifierName} 不存在`);
    }

    return notifier.sendWithRetry(title, content, options);
  }

  /**
   * 测试指定通知器
   * @param {string} notifierName - 通知器名称
   * @returns {Promise<NotificationResult>} 测试结果
   */
  async testNotifier(notifierName) {
    const title = '测试通知';
    const content = `这是 ${notifierName} 通知器的测试消息，用于验证配置是否正确。\n\n如果您收到此消息，说明通知功能正常工作。`;
    
    return this.sendTo(notifierName, title, content);
  }

  /**
   * 获取通知器状态
   * @returns {object} 所有通知器的状态
   */
  getStatus() {
    const status = {};
    const enabledNotifiers = this.getEnabledNotifiers();
    
    for (const [name, notifier] of this.notifiers) {
      status[name] = {
        enabled: enabledNotifiers.includes(name),
        configured: notifier.validateConfig(),
        name: notifier.name
      };
    }
    
    return status;
  }
}

// 创建单例实例
const notificationManager = new NotificationManager();

// 导出类和实例
export default NotificationManager;
export { 
  BaseNotifier, 
  TelegramNotifier, 
  EmailNotifier, 
  NotifyXNotifier, 
  WeChatBotNotifier, 
  WebhookNotifier,
  NotificationResult,
  notificationManager
};