#!/usr/bin/env node
/**
 * SubsTracker 本地开发服务器
 * 模拟 Cloudflare Workers 环境用于本地开发
 */
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 加载环境变量
dotenv.config({ path: path.join(__dirname, '.env.local') });

const app = express();
const PORT = process.env.PORT || 3000;

// 中间件配置
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// 模拟 Cloudflare Workers KV 存储
class MockKVNamespace {
  constructor() {
    this.storage = new Map();
  }

  async get(key, options = {}) {
    const value = this.storage.get(key);
    if (!value) return null;
    
    if (options.type === 'json') {
      return JSON.parse(value);
    }
    return value;
  }

  async put(key, value, options = {}) {
    if (typeof value === 'object') {
      value = JSON.stringify(value);
    }
    this.storage.set(key, value);
    console.log(`KV PUT: ${key} = ${value.substring(0, 100)}${value.length > 100 ? '...' : ''}`);
  }

  async delete(key) {
    const result = this.storage.delete(key);
    console.log(`KV DELETE: ${key} = ${result}`);
    return result;
  }

  async list(options = {}) {
    const keys = Array.from(this.storage.keys());
    let filteredKeys = keys;

    if (options.prefix) {
      filteredKeys = keys.filter(key => key.startsWith(options.prefix));
    }

    const result = {
      keys: filteredKeys.slice(0, options.limit || 1000).map(name => ({ name })),
      list_complete: true,
      cursor: null
    };

    return result;
  }
}

// 创建模拟环境
const env = {
  SUBSTRACKER_KV: new MockKVNamespace(),
  JWT_SECRET: process.env.JWT_SECRET || 'local-dev-secret-key-change-in-production',
  NOTIFICATION_WEBHOOK: process.env.NOTIFICATION_WEBHOOK || '',
  NODE_ENV: 'development'
};

// 模拟 Cloudflare Workers 请求/响应
class MockRequest {
  constructor(req) {
    this.method = req.method;
    this.url = new URL(req.url, `http://localhost:${PORT}`);
    this.headers = new Map(Object.entries(req.headers));
    this._body = req.body;
  }

  async json() {
    return this._body;
  }

  async text() {
    return JSON.stringify(this._body);
  }
}

class MockResponse {
  constructor() {
    this.status = 200;
    this.headers = new Map();
    this.body = null;
  }

  static json(object, init = {}) {
    const response = new MockResponse();
    response.status = init.status || 200;
    response.body = JSON.stringify(object);
    response.headers.set('Content-Type', 'application/json');
    
    if (init.headers) {
      Object.entries(init.headers).forEach(([key, value]) => {
        response.headers.set(key, value);
      });
    }
    
    return response;
  }

  static redirect(url, status = 302) {
    const response = new MockResponse();
    response.status = status;
    response.headers.set('Location', url);
    return response;
  }
}

// 导入主应用处理器
let appHandler;
try {
  const appModule = await import('./index.js');
  appHandler = appModule.default || appModule;
} catch (error) {
  console.error('Failed to import app handler:', error);
  process.exit(1);
}

// 设置静态文件服务
app.use('/static', express.static(path.join(__dirname, 'static')));

// 主路由处理器
app.all('*', async (req, res) => {
  try {
    console.log(`${req.method} ${req.path} - ${new Date().toISOString()}`);
    
    const mockRequest = new MockRequest(req);
    global.Response = MockResponse;
    
    // 调用主应用处理器
    const workerResponse = await appHandler.fetch(mockRequest, env);
    
    // 转换响应
    if (workerResponse.status) {
      res.status(workerResponse.status);
    }
    
    // 设置响应头
    if (workerResponse.headers) {
      workerResponse.headers.forEach((value, key) => {
        res.set(key, value);
      });
    }
    
    // 发送响应体
    if (workerResponse.body) {
      if (typeof workerResponse.body === 'string') {
        res.send(workerResponse.body);
      } else {
        res.json(JSON.parse(workerResponse.body));
      }
    } else {
      res.end();
    }
    
  } catch (error) {
    console.error('Request handler error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// 错误处理
app.use((err, req, res, next) => {
  console.error('Express error:', err);
  res.status(500).json({
    success: false,
    message: 'Internal server error'
  });
});

// 启动服务器
app.listen(PORT, () => {
  console.log('');
  console.log('🚀 SubsTracker Local Development Server');
  console.log(`📍 Server running at: http://localhost:${PORT}`);
  console.log(`📂 Static files at: http://localhost:${PORT}/static`);
  console.log('');
  console.log('💡 Tips:');
  console.log('  - Use Ctrl+C to stop the server');
  console.log('  - Edit .env.local for environment variables');
  console.log('  - KV operations will be logged to console');
  console.log('');
});

// 优雅关闭
process.on('SIGINT', () => {
  console.log('\n👋 Shutting down local development server...');
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log('\n👋 Received SIGTERM, shutting down gracefully...');
  process.exit(0);
});