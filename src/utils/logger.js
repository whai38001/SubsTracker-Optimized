/**
 * 日志记录工具模块
 * 提供统一的日志记录功能，支持不同级别的日志输出
 */

class Logger {
  constructor(module = 'System') {
    this.module = module;
    this.logLevel = {
      ERROR: 0,
      WARN: 1,
      INFO: 2,
      DEBUG: 3
    };
    this.currentLevel = this.logLevel.INFO;
  }

  _formatMessage(level, message, data = null) {
    const timestamp = new Date().toISOString();
    const prefix = `[${timestamp}] [${level}] [${this.module}]`;
    
    if (data) {
      return `${prefix} ${message} ${JSON.stringify(data)}`;
    }
    return `${prefix} ${message}`;
  }

  error(message, data = null) {
    if (this.currentLevel >= this.logLevel.ERROR) {
      console.error(this._formatMessage('ERROR', message, data));
    }
  }

  warn(message, data = null) {
    if (this.currentLevel >= this.logLevel.WARN) {
      console.warn(this._formatMessage('WARN', message, data));
    }
  }

  info(message, data = null) {
    if (this.currentLevel >= this.logLevel.INFO) {
      console.log(this._formatMessage('INFO', message, data));
    }
  }

  debug(message, data = null) {
    if (this.currentLevel >= this.logLevel.DEBUG) {
      console.log(this._formatMessage('DEBUG', message, data));
    }
  }

  setLevel(level) {
    this.currentLevel = level;
  }
}

// 创建全局logger实例
const logger = new Logger();

// 为不同模块创建专用logger
export const createLogger = (module) => new Logger(module);
export default logger;