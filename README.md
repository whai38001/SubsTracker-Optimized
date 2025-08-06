# SubsTracker Optimized - 订阅管理系统 2.0

一个基于 Cloudflare Workers 的现代化订阅管理系统，提供订阅跟踪、多渠道通知、数据分析等功能。

## ✨ 新版本特性

### 🏗️ 架构优化
- **模块化设计**：代码按功能模块组织，易于维护和扩展
- **TypeScript 支持**：更好的类型安全和开发体验
- **现代化 ES6+ 语法**：使用最新的 JavaScript 特性
- **完善的错误处理**：统一的错误处理和日志记录

### 🔐 增强安全性
- **JWT 认证**：更安全的用户认证机制
- **登录保护**：防止暴力破解，支持账户锁定
- **输入验证**：全面的数据验证和清理
- **XSS 防护**：防止跨站脚本攻击

### 📊 数据分析功能
- **费用统计**：按类型、货币统计订阅费用
- **到期分析**：可视化到期时间分布
- **趋势分析**：订阅增长趋势和使用模式
- **图表展示**：多种图表类型支持

### 💾 数据管理增强
- **导入导出**：支持 JSON、CSV 格式数据导入导出
- **批量操作**：批量编辑、删除订阅
- **数据备份**：自动备份和手动恢复功能
- **数据验证**：严格的数据完整性检查

### 🔔 通知系统优化
- **多渠道支持**：Telegram、邮件、企业微信、NotifyX 等
- **重试机制**：失败自动重试，提高通知成功率
- **模板支持**：自定义通知内容和格式
- **状态监控**：实时监控各通知渠道状态

### 🌙 农历功能完善
- **更准确计算**：改进的农历转换算法
- **错误处理**：边界情况的完善处理
- **性能优化**：减少重复计算，提高响应速度

### 🎨 用户界面升级
- **现代化设计**：全新的 UI 设计语言
- **响应式布局**：完美适配各种设备
- **交互优化**：更流畅的用户操作体验
- **无障碍支持**：键盘导航和屏幕阅读器支持

## 🚀 快速开始

### 环境要求
- Node.js 18+
- Cloudflare Workers 账户
- Wrangler CLI
- Docker (可选 - 用于容器化部署)
- Redis (可选 - 用于缓存和会话存储)

### 安装步骤

1. **克隆项目**
```bash
git clone <repository-url>
cd substracker-optimized
```

2. **安装依赖**
```bash
npm install
```

3. **配置环境**
```bash
cp wrangler.toml.example wrangler.toml
# 编辑 wrangler.toml 配置你的 KV 命名空间
```

4. **本地开发**
```bash
npm run dev
```

5. **部署到生产环境**
```bash
npm run deploy
```

### KV 命名空间配置

在 Cloudflare Dashboard 中创建 KV 命名空间：

1. 进入 Cloudflare Dashboard
2. 选择 Workers & Pages > KV
3. 创建名为 `SUBSCRIPTIONS_KV` 的命名空间
4. 将命名空间 ID 更新到 `wrangler.toml`

### 定时任务配置

系统默认配置为每天 UTC 0:00（北京时间 8:00）执行检查任务。可在 `wrangler.toml` 中修改：

```toml
[triggers]
crons = ["0 0 * * *"]  # 每天 UTC 0:00
```

## 📖 使用指南

### 首次登录

1. 访问部署后的域名
2. 使用默认凭据登录：
   - 用户名: `admin`
   - 密码: `password`
3. 登录后立即修改默认密码

### 配置通知渠道

访问 **系统配置** 页面，配置所需的通知渠道：

#### Telegram
- Bot Token: 从 [@BotFather](https://t.me/BotFather) 获取
- Chat ID: 从 [@userinfobot](https://t.me/userinfobot) 获取

#### 邮件通知
- Resend API Key: 从 [Resend](https://resend.com) 获取
- 发件人邮箱: 已验证的域名邮箱
- 收件人邮箱: 接收通知的邮箱

#### 企业微信
- 应用通知: 配置推送 URL
- 机器人通知: 配置 Webhook URL

#### NotifyX
- API Key: 从 [NotifyX](https://www.notifyx.cn/) 获取

### 订阅管理

1. **添加订阅**: 点击 "添加新订阅" 按钮
2. **编辑订阅**: 点击订阅列表中的 "编辑" 按钮
3. **批量操作**: 使用复选框选择多个订阅
4. **农历支持**: 启用农历周期计算

### 数据导入导出

- **导出**: 在订阅列表页面点击 "导出数据"
- **导入**: 支持 JSON 和 CSV 格式
- **备份**: 系统自动创建备份，支持手动恢复

### 数据分析

访问 **数据分析** 页面查看：
- 订阅概览统计
- 费用分析报告  
- 到期时间分布
- 使用趋势分析

## 🛠️ 开发指南

### 项目结构

```
SubsTracker-Optimized/
├── src/
│   ├── modules/            # 核心模块
│   │   ├── auth.js         # 认证模块
│   │   └── lunar.js        # 农历模块
│   ├── services/           # 服务模块
│   │   ├── data.js         # 数据管理
│   │   ├── notification.js # 通知服务
│   │   ├── analytics.js    # 分析服务
│   │   ├── bulk-operations.js # 批量操作
│   │   └── tag.js          # 标签管理
│   ├── utils/              # 工具模块
│   │   ├── logger.js       # 日志工具
│   │   ├── time.js         # 时间工具
│   │   ├── common.js       # 通用工具
│   │   ├── pagination.js   # 分页工具
│   │   ├── advanced-filter.js # 高级筛选
│   │   ├── performance.js  # 性能监控
│   │   ├── cache.js        # 缓存管理
│   │   └── security.js     # 安全工具
│   └── templates/          # HTML 模板
├── tests/                  # 测试文件
│   ├── setup.js           # 测试环境设置
│   ├── index.test.js      # 主要功能测试
│   └── api.test.js        # API 接口测试
├── docs/                   # 文档
│   ├── api.md             # API 文档
│   ├── deployment.md      # 部署指南
│   └── development.md     # 开发文档
├── docker/                 # Docker 配置
├── local-server.js         # 本地开发服务器
├── vitest.config.js        # 测试配置
├── Dockerfile              # 生产环境容器
├── Dockerfile.dev          # 开发环境容器
├── docker-compose.yml      # 生产环境编排
├── docker-compose.dev.yml  # 开发环境编排
├── index.js                # 主入口
├── package.json            # 依赖配置
├── wrangler.toml           # Workers 配置
└── README.md               # 项目文档
```

### 代码规范

- 使用 ES6+ 语法和模块系统
- 遵循 ESLint 和 Prettier 规范
- 完善的错误处理和日志记录
- 详细的代码注释和文档

### 本地开发

#### 传统方式（Wrangler）
```bash
# 安装依赖
npm install

# 启动开发服务器
npm run dev
```

#### 本地服务器方式
```bash
# 启动本地服务器（模拟 Workers 环境）
npm run local
```

#### Docker 开发环境
```bash
# 构建开发环境
docker-compose -f docker-compose.dev.yml up --build

# 仅启动服务
docker-compose -f docker-compose.dev.yml up
```

### 测试

```bash
# 运行测试
npm test

# 监听模式运行测试
npm run test:watch

# 生成覆盖率报告
npm run test:coverage

# 代码检查
npm run lint

# 自动修复代码格式
npm run lint:fix

# 格式化代码
npm run format

# 类型检查
npm run type-check

# 完整构建检查
npm run build
```

### 部署

#### Cloudflare Workers 部署
```bash
# 部署到 Workers
npm run deploy
```

#### Docker 部署
```bash
# 构建生产镜像
npm run docker:build

# 运行容器
npm run docker:run

# 使用 Docker Compose
docker-compose up -d
```

### API 文档

#### 认证接口

- `POST /api/login` - 用户登录
- `GET /api/logout` - 用户登出

#### 订阅管理

- `GET /api/subscriptions` - 获取订阅列表
- `POST /api/subscriptions` - 创建订阅
- `GET /api/subscriptions/:id` - 获取单个订阅
- `PUT /api/subscriptions/:id` - 更新订阅
- `DELETE /api/subscriptions/:id` - 删除订阅

#### 批量操作

- `POST /api/subscriptions/bulk` - 批量操作订阅
- `GET /api/subscriptions/bulk/status/:jobId` - 查询批量操作状态

#### 标签管理

- `GET /api/tags` - 获取所有标签
- `POST /api/tags` - 创建标签
- `PUT /api/tags/:id` - 更新标签
- `DELETE /api/tags/:id` - 删除标签

#### 数据分析

- `GET /api/analytics` - 获取分析数据
- `GET /api/export` - 导出数据
- `POST /api/import` - 导入数据
- `GET /api/performance` - 获取性能报告

#### 系统配置

- `GET /api/config` - 获取配置
- `POST /api/config` - 更新配置
- `POST /api/test-notification` - 测试通知

## 🔧 配置选项

### 基础配置

```javascript
{
  ADMIN_USERNAME: 'admin',     // 管理员用户名
  ADMIN_PASSWORD: 'password',  // 管理员密码
  SHOW_LUNAR: true,           // 显示农历日期
  ENABLED_NOTIFIERS: ['telegram', 'email'] // 启用的通知渠道
}
```

### 高级配置

#### 性能监控
```javascript
{
  ENABLE_PERFORMANCE_MONITORING: true,  // 启用性能监控
  PERFORMANCE_ALERT_THRESHOLD: 1000,    // 响应时间阈值(ms)
  CACHE_TTL: 3600,                      // 默认缓存时间(秒)
  MAX_CACHE_ENTRIES: 10000              // 最大缓存条目
}
```

#### 安全设置
```javascript
{
  ENABLE_RATE_LIMITING: true,     // 启用速率限制
  MAX_REQUESTS_PER_HOUR: 1000,    // 每小时最大请求数
  LOGIN_ATTEMPT_LIMIT: 5,         // 登录尝试限制
  SESSION_TIMEOUT: 3600           // 会话超时时间(秒)
}
```

#### 分页配置
```javascript
{
  DEFAULT_PAGE_SIZE: 20,          // 默认分页大小
  MAX_PAGE_SIZE: 100,             // 最大分页大小
  ENABLE_CURSOR_PAGINATION: true  // 启用游标分页
}
```

### 环境变量

创建 `.env.local` 文件用于本地开发：
```env
# JWT 密钥
JWT_SECRET=your-secret-key-here

# 通知配置
NOTIFICATION_WEBHOOK=https://your-webhook-url

# 数据库配置（可选）
REDIS_URL=redis://localhost:6379
POSTGRES_URL=postgresql://user:pass@localhost:5432/substracker

# 性能监控
ENABLE_PERFORMANCE_MONITORING=true

# 安全设置
ENABLE_RATE_LIMITING=true
```

### 通知配置

详细的通知配置选项请参考各通知渠道的官方文档。

## 🤝 贡献指南

欢迎贡献代码、报告问题或提出建议！

1. Fork 本项目
2. 创建功能分支: `git checkout -b feature/amazing-feature`
3. 提交修改: `git commit -m 'Add amazing feature'`
4. 推送分支: `git push origin feature/amazing-feature`  
5. 创建 Pull Request

### 贡献类型

- 🐛 Bug 修复
- ✨ 新功能
- 📚 文档改进
- 🎨 UI/UX 优化
- ⚡ 性能优化
- 🔒 安全增强

## 📜 许可证

本项目采用 MIT 许可证。详情请见 [LICENSE](LICENSE) 文件。

## 🙏 致谢

- 原始项目的创建者和贡献者
- Cloudflare Workers 团队
- 所有通知服务提供商
- 开源社区的支持

## 📞 支持

- 📧 邮件: support@example.com
- 💬 讨论: [GitHub Discussions](https://github.com/your-username/substracker-optimized/discussions)
- 🐛 问题: [GitHub Issues](https://github.com/your-username/substracker-optimized/issues)

---

**SubsTracker 2.0** - 让订阅管理变得简单而强大 🚀