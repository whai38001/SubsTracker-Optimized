/**
 * Vitest 测试环境设置文件
 * 在所有测试运行前执行的全局设置
 */

// 模拟 Cloudflare Workers 环境
global.Response = class MockResponse {
  constructor(body, init = {}) {
    this.body = body;
    this.status = init.status || 200;
    this.statusText = init.statusText || 'OK';
    this.headers = new Map();
    
    if (init.headers) {
      Object.entries(init.headers).forEach(([key, value]) => {
        this.headers.set(key, value);
      });
    }
  }
  
  static json(object, init = {}) {
    const response = new MockResponse(JSON.stringify(object), init);
    response.headers.set('Content-Type', 'application/json');
    return response;
  }
  
  static redirect(url, status = 302) {
    const response = new MockResponse('', { status });
    response.headers.set('Location', url);
    return response;
  }
  
  async json() {
    return JSON.parse(this.body);
  }
  
  async text() {
    return this.body;
  }
};

// 模拟 Request 对象
global.Request = class MockRequest {
  constructor(url, init = {}) {
    this.url = url;
    this.method = init.method || 'GET';
    this.headers = new Map();
    this.body = init.body;
    
    if (init.headers) {
      Object.entries(init.headers).forEach(([key, value]) => {
        this.headers.set(key, value);
      });
    }
  }
  
  async json() {
    return JSON.parse(this.body);
  }
  
  async text() {
    return this.body;
  }
};

// 模拟 KV 存储
global.MockKVNamespace = class MockKVNamespace {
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
  }
  
  async delete(key) {
    return this.storage.delete(key);
  }
  
  async list(options = {}) {
    const keys = Array.from(this.storage.keys());
    let filteredKeys = keys;
    
    if (options.prefix) {
      filteredKeys = keys.filter(key => key.startsWith(options.prefix));
    }
    
    return {
      keys: filteredKeys.slice(0, options.limit || 1000).map(name => ({ name })),
      list_complete: true,
      cursor: null
    };
  }
};

// 模拟环境变量
global.TestEnvironment = {
  SUBSTRACKER_KV: new global.MockKVNamespace(),
  JWT_SECRET: 'test-secret-key',
  NOTIFICATION_WEBHOOK: '',
  NODE_ENV: 'test'
};

// 测试工具函数
global.TestUtils = {
  // 创建模拟请求
  createMockRequest: (url, options = {}) => {
    return new global.Request(url, options);
  },
  
  // 创建模拟环境
  createMockEnv: (overrides = {}) => {
    return {
      ...global.TestEnvironment,
      SUBSTRACKER_KV: new global.MockKVNamespace(),
      ...overrides
    };
  },
  
  // 生成测试数据
  generateTestSubscription: (overrides = {}) => {
    return {
      id: 'test-sub-' + Date.now(),
      name: 'Test Subscription',
      price: 9.99,
      currency: 'USD',
      cycle: 'monthly',
      nextPayment: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      category: 'entertainment',
      status: 'active',
      tags: ['test'],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...overrides
    };
  },
  
  // 等待异步操作
  waitFor: (ms) => new Promise(resolve => setTimeout(resolve, ms)),
  
  // 模拟用户认证
  createMockAuth: (userId = 'test-user') => {
    return {
      userId,
      isAuthenticated: true,
      token: 'mock-jwt-token'
    };
  }
};

// 清理函数
global.TestCleanup = {
  // 清理 KV 存储
  clearKV: () => {
    global.TestEnvironment.SUBSTRACKER_KV = new global.MockKVNamespace();
  },
  
  // 重置环境
  resetEnvironment: () => {
    global.TestEnvironment.SUBSTRACKER_KV = new global.MockKVNamespace();
  }
};

// 控制台输出设置 (可选 - 减少测试时的日志输出)
if (process.env.SILENT_TESTS === 'true') {
  console.log = () => {};
  console.info = () => {};
  console.warn = () => {};
}