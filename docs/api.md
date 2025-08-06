# SubsTracker API 文档

## 概述

SubsTracker API 提供完整的 RESTful 接口，用于管理订阅、用户认证、数据分析等功能。

## 基础信息

- **Base URL**: `https://your-domain.workers.dev`
- **认证方式**: JWT Token
- **数据格式**: JSON
- **编码**: UTF-8

## 认证

### 登录
```http
POST /api/login
Content-Type: application/json

{
  "username": "admin",
  "password": "password"
}
```

**响应**:
```json
{
  "success": true,
  "token": "jwt-token-here",
  "user": {
    "id": "user-id",
    "username": "admin"
  }
}
```

### 认证头
所有需要认证的请求都需要包含以下头部：
```http
Authorization: Bearer <jwt-token>
```

## 订阅管理

### 获取订阅列表
```http
GET /api/subscriptions?page=1&pageSize=20&category=entertainment&status=active&search=netflix
```

**查询参数**:
- `page` (可选): 页码，默认 1
- `pageSize` (可选): 每页数量，默认 20，最大 100
- `category` (可选): 订阅分类
- `status` (可选): 订阅状态 (`active`, `cancelled`, `expired`)
- `search` (可选): 搜索关键词
- `tags` (可选): 标签过滤，逗号分隔
- `sortBy` (可选): 排序字段 (`name`, `price`, `nextPayment`)
- `sortOrder` (可选): 排序顺序 (`asc`, `desc`)

**响应**:
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "sub-123",
        "name": "Netflix",
        "price": 15.99,
        "currency": "USD",
        "cycle": "monthly",
        "nextPayment": "2024-01-15T00:00:00.000Z",
        "category": "entertainment",
        "status": "active",
        "tags": ["streaming"],
        "description": "Video streaming service",
        "website": "https://netflix.com",
        "createdAt": "2024-01-01T00:00:00.000Z",
        "updatedAt": "2024-01-01T00:00:00.000Z"
      }
    ],
    "pagination": {
      "page": 1,
      "pageSize": 20,
      "total": 5,
      "totalPages": 1,
      "hasNext": false,
      "hasPrev": false
    }
  }
}
```

### 创建订阅
```http
POST /api/subscriptions
Content-Type: application/json

{
  "name": "Spotify",
  "price": 9.99,
  "currency": "USD",
  "cycle": "monthly",
  "nextPayment": "2024-02-01T00:00:00.000Z",
  "category": "entertainment",
  "tags": ["music", "streaming"],
  "description": "Music streaming service",
  "website": "https://spotify.com",
  "reminderDays": 3,
  "isActive": true,
  "customFields": {
    "plan": "Premium",
    "accountEmail": "user@example.com"
  }
}
```

### 更新订阅
```http
PUT /api/subscriptions/:id
Content-Type: application/json

{
  "price": 12.99,
  "nextPayment": "2024-02-15T00:00:00.000Z"
}
```

### 删除订阅
```http
DELETE /api/subscriptions/:id
```

### 批量操作
```http
POST /api/subscriptions/bulk
Content-Type: application/json

{
  "action": "update",  // 'update', 'delete', 'tag'
  "subscriptionIds": ["sub-123", "sub-456"],
  "data": {
    "category": "utilities",
    "tags": ["essential"]
  }
}
```

**响应**:
```json
{
  "success": true,
  "data": {
    "jobId": "bulk-job-123",
    "message": "批量操作已开始"
  }
}
```

### 查询批量操作状态
```http
GET /api/subscriptions/bulk/status/:jobId
```

## 标签管理

### 获取所有标签
```http
GET /api/tags
```

### 创建标签
```http
POST /api/tags
Content-Type: application/json

{
  "name": "essential",
  "color": "#ff0000",
  "description": "Essential services"
}
```

### 更新标签
```http
PUT /api/tags/:id
Content-Type: application/json

{
  "name": "critical",
  "color": "#ff4444"
}
```

### 删除标签
```http
DELETE /api/tags/:id
```

## 数据分析

### 获取分析报告
```http
GET /api/analytics?period=month&category=all
```

**查询参数**:
- `period`: 时间周期 (`week`, `month`, `quarter`, `year`)
- `category`: 分类过滤
- `currency`: 货币过滤

**响应**:
```json
{
  "success": true,
  "data": {
    "summary": {
      "totalSubscriptions": 25,
      "activeSubscriptions": 22,
      "totalMonthlyCost": 299.97,
      "totalYearlyCost": 3599.64
    },
    "byCategory": {
      "entertainment": { "count": 8, "cost": 120.50 },
      "productivity": { "count": 5, "cost": 89.95 }
    },
    "upcomingRenewals": [
      {
        "id": "sub-123",
        "name": "Netflix",
        "nextPayment": "2024-01-15T00:00:00.000Z",
        "amount": 15.99
      }
    ],
    "trends": {
      "costTrend": [
        { "date": "2024-01", "amount": 280.50 },
        { "date": "2024-02", "amount": 299.97 }
      ]
    }
  }
}
```

### 性能报告
```http
GET /api/performance
```

**响应**:
```json
{
  "success": true,
  "data": {
    "summary": {
      "totalOperations": 1542,
      "averageResponseTime": 123.5,
      "errorRate": "1.2%",
      "hitRate": "87.5%"
    },
    "slowQueries": [
      {
        "operation": "getSubscriptions",
        "averageTime": 450,
        "count": 25
      }
    ],
    "recommendations": [
      {
        "type": "performance",
        "priority": "medium",
        "message": "Consider adding indexes for subscription queries"
      }
    ]
  }
}
```

## 数据导入导出

### 导出数据
```http
GET /api/export?format=json&include=subscriptions,tags,analytics
```

**查询参数**:
- `format`: 导出格式 (`json`, `csv`)
- `include`: 包含的数据类型，逗号分隔

### 导入数据
```http
POST /api/import
Content-Type: multipart/form-data

file: [文件内容]
format: json
options: {"validateData": true, "skipDuplicates": true}
```

## 系统配置

### 获取配置
```http
GET /api/config
```

### 更新配置
```http
POST /api/config
Content-Type: application/json

{
  "notifications": {
    "telegram": {
      "enabled": true,
      "botToken": "your-bot-token",
      "chatId": "your-chat-id"
    }
  },
  "ui": {
    "showLunar": true,
    "defaultCurrency": "USD",
    "dateFormat": "YYYY-MM-DD"
  }
}
```

### 测试通知
```http
POST /api/test-notification
Content-Type: application/json

{
  "type": "telegram",
  "message": "Test notification"
}
```

## 健康检查

### 系统状态
```http
GET /api/health
```

**响应**:
```json
{
  "success": true,
  "status": "healthy",
  "timestamp": "2024-01-15T10:30:00.000Z",
  "services": {
    "database": "healthy",
    "notifications": "healthy",
    "cache": "healthy"
  }
}
```

## 错误码

| 状态码 | 说明 | 示例响应 |
|--------|------|----------|
| 200 | 请求成功 | `{"success": true, "data": {...}}` |
| 201 | 资源创建成功 | `{"success": true, "data": {...}}` |
| 400 | 请求参数错误 | `{"success": false, "message": "Invalid parameters"}` |
| 401 | 未授权 | `{"success": false, "message": "Unauthorized"}` |
| 403 | 禁止访问 | `{"success": false, "message": "Forbidden"}` |
| 404 | 资源不存在 | `{"success": false, "message": "Resource not found"}` |
| 429 | 请求过于频繁 | `{"success": false, "message": "Rate limit exceeded"}` |
| 500 | 服务器内部错误 | `{"success": false, "message": "Internal server error"}` |

## 速率限制

- **通用限制**: 1000 请求/小时/IP
- **登录限制**: 5 次失败尝试后锁定 30 分钟
- **批量操作**: 10 次/小时/用户

## 数据模型

### Subscription
```typescript
interface Subscription {
  id: string;
  name: string;
  price: number;
  currency: string;
  cycle: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  nextPayment: string; // ISO 8601 date
  category: string;
  status: 'active' | 'cancelled' | 'expired';
  tags: string[];
  description?: string;
  website?: string;
  reminderDays?: number;
  isActive: boolean;
  customFields?: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}
```

### Tag
```typescript
interface Tag {
  id: string;
  name: string;
  color: string;
  description?: string;
  usageCount: number;
  createdAt: string;
}
```

### AnalyticsData
```typescript
interface AnalyticsData {
  summary: {
    totalSubscriptions: number;
    activeSubscriptions: number;
    totalMonthlyCost: number;
    totalYearlyCost: number;
  };
  byCategory: Record<string, {count: number, cost: number}>;
  upcomingRenewals: Array<{
    id: string;
    name: string;
    nextPayment: string;
    amount: number;
  }>;
  trends: {
    costTrend: Array<{date: string, amount: number}>;
  };
}
```

## 示例代码

### JavaScript/Fetch
```javascript
// 获取订阅列表
const response = await fetch('/api/subscriptions', {
  headers: {
    'Authorization': 'Bearer ' + token,
    'Content-Type': 'application/json'
  }
});

const data = await response.json();
console.log(data);
```

### cURL
```bash
# 创建订阅
curl -X POST https://your-domain.workers.dev/api/subscriptions \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Netflix",
    "price": 15.99,
    "currency": "USD",
    "cycle": "monthly",
    "category": "entertainment"
  }'
```

### Python
```python
import requests

# 配置
base_url = 'https://your-domain.workers.dev'
token = 'your-jwt-token'

headers = {
    'Authorization': f'Bearer {token}',
    'Content-Type': 'application/json'
}

# 获取订阅
response = requests.get(f'{base_url}/api/subscriptions', headers=headers)
subscriptions = response.json()
```

## 更新日志

### v2.0.0
- ✨ 新增批量操作 API
- ✨ 新增标签管理 API
- ✨ 新增性能监控 API
- 🔒 增强安全性和速率限制
- 📊 改进数据分析功能
- 🐛 修复分页和排序问题

### v1.5.0
- ✨ 新增高级筛选功能
- 📈 新增数据导入导出
- 🔔 改进通知系统
- 🎨 优化 API 响应格式