/**
 * 优化后的主入口文件
 * 集成所有模块，提供简洁的API接口
 */

// 导入工具模块
import logger, { createLogger } from './src/utils/logger.js';
import { formatBeijingTime, getBeijingTime } from './src/utils/time.js';
import { generateJWTSecret, getCookieValue } from './src/utils/common.js';
import { PaginationUtils, SearchSuggestions } from './src/utils/pagination.js';
import { AdvancedFilter, EnhancedSearchSuggestions } from './src/utils/advanced-filter.js';

// 导入核心模块
import LunarCalendar from './src/modules/lunar.js';
import AuthManager, { JWTUtils, SecurityUtils, authManager } from './src/modules/auth.js';

// 导入服务模块
import { notificationManager } from './src/services/notification.js';
import DataManager, { KVStorage } from './src/services/data.js';
import AnalyticsEngine from './src/services/analytics.js';
import TagManager, { CategoryManager } from './src/services/tag.js';
import BulkOperationManager from './src/services/bulk-operations.js';

// 创建模块logger
const appLogger = createLogger('SubsTrackerApp');

/**
 * 应用程序主类
 */
class SubsTrackerApp {
  constructor() {
    this.version = '2.0.0';
    this.dataManager = null;
    this.tagManager = null;
    this.bulkOperationManager = null;
    this.categoryManager = new CategoryManager();
    this.analytics = new AnalyticsEngine();
    this.advancedFilter = new AdvancedFilter();
    this.enhancedSearch = new EnhancedSearchSuggestions();
    this.initialized = false;
  }

  /**
   * 初始化应用程序
   * @param {object} env - 环境变量
   */
  async initialize(env) {
    try {
      if (this.initialized) return;

      appLogger.info('开始初始化 SubsTracker 应用', { version: this.version });

      // 检查必需的环境变量
      if (!env.SUBSCRIPTIONS_KV) {
        throw new Error('缺少必需的 KV 存储绑定: SUBSCRIPTIONS_KV');
      }

      // 初始化数据管理器
      const kvStorage = new KVStorage(env.SUBSCRIPTIONS_KV);
      this.dataManager = new DataManager(kvStorage);
      this.tagManager = new TagManager(env.SUBSCRIPTIONS_KV);
      this.bulkOperationManager = new BulkOperationManager(this.dataManager, this.tagManager);

      // 加载配置
      const config = await this.getConfig(env);

      // 初始化通知服务
      notificationManager.initialize(config);

      this.initialized = true;
      appLogger.info('应用程序初始化完成');
    } catch (error) {
      appLogger.error('应用程序初始化失败', { error: error.message });
      throw error;
    }
  }

  /**
   * 获取配置
   */
  async getConfig(env) {
    try {
      const data = await env.SUBSCRIPTIONS_KV.get('config');
      const config = data ? JSON.parse(data) : {};

      // 确保JWT密钥安全
      if (!config.JWT_SECRET || config.JWT_SECRET === 'your-secret-key') {
        config.JWT_SECRET = generateJWTSecret();
        await env.SUBSCRIPTIONS_KV.put('config', JSON.stringify(config));
        appLogger.info('生成新的JWT密钥');
      }

      // 设置默认配置
      return {
        ADMIN_USERNAME: config.ADMIN_USERNAME || 'admin',
        ADMIN_PASSWORD: config.ADMIN_PASSWORD || 'password',
        JWT_SECRET: config.JWT_SECRET,
        TG_BOT_TOKEN: config.TG_BOT_TOKEN || '',
        TG_CHAT_ID: config.TG_CHAT_ID || '',
        NOTIFYX_API_KEY: config.NOTIFYX_API_KEY || '',
        WEBHOOK_URL: config.WEBHOOK_URL || '',
        WEBHOOK_METHOD: config.WEBHOOK_METHOD || 'POST',
        WEBHOOK_HEADERS: config.WEBHOOK_HEADERS || '',
        WEBHOOK_TEMPLATE: config.WEBHOOK_TEMPLATE || '',
        SHOW_LUNAR: config.SHOW_LUNAR === true,
        WECHATBOT_WEBHOOK: config.WECHATBOT_WEBHOOK || '',
        WECHATBOT_MSG_TYPE: config.WECHATBOT_MSG_TYPE || 'text',
        WECHATBOT_AT_MOBILES: config.WECHATBOT_AT_MOBILES || '',
        WECHATBOT_AT_ALL: config.WECHATBOT_AT_ALL || 'false',
        RESEND_API_KEY: config.RESEND_API_KEY || '',
        EMAIL_FROM: config.EMAIL_FROM || '',
        EMAIL_FROM_NAME: config.EMAIL_FROM_NAME || '订阅管理系统',
        EMAIL_TO: config.EMAIL_TO || '',
        ENABLED_NOTIFIERS: config.ENABLED_NOTIFIERS || ['notifyx']
      };
    } catch (error) {
      appLogger.error('获取配置失败', { error: error.message });
      return this.getDefaultConfig();
    }
  }

  getDefaultConfig() {
    return {
      ADMIN_USERNAME: 'admin',
      ADMIN_PASSWORD: 'password',
      JWT_SECRET: generateJWTSecret(),
      ENABLED_NOTIFIERS: ['notifyx'],
      SHOW_LUNAR: true
    };
  }

  /**
   * 处理HTTP请求
   */
  async handleRequest(request, env, ctx) {
    try {
      // 初始化应用（如果尚未初始化）
      await this.initialize(env);

      const url = new URL(request.url);
      const pathname = url.pathname;

      appLogger.debug('处理请求', { method: request.method, pathname });

      // 路由处理
      if (pathname.startsWith('/api/')) {
        return this.handleAPIRequest(request, env, ctx);
      } else if (pathname.startsWith('/admin')) {
        return this.handleAdminRequest(request, env, ctx);
      } else if (pathname === '/') {
        return this.handleLoginPage(request);
      } else if (pathname === '/debug') {
        return this.handleDebugPage(env);
      } else {
        return new Response('页面未找到', { 
          status: 404,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    } catch (error) {
      appLogger.error('请求处理失败', { 
        url: request.url, 
        error: error.message 
      });
      
      return new Response('服务器内部错误', {
        status: 500,
        headers: { 
          'Content-Type': 'text/plain; charset=utf-8' 
        }
      });
    }
  }

  /**
   * 处理登录页面
   */
  async handleLoginPage(request) {
    try {
      // 这里应该读取login.html模板文件
      // 由于Workers环境限制，我们直接返回HTML内容
      const loginHTML = await this.getLoginHTML();
      
      return new Response(loginHTML, {
        headers: { 
          'Content-Type': 'text/html; charset=utf-8',
          'X-Frame-Options': 'DENY',
          'X-Content-Type-Options': 'nosniff',
          'X-XSS-Protection': '1; mode=block'
        }
      });
    } catch (error) {
      appLogger.error('登录页面处理失败', { error: error.message });
      return new Response('页面加载失败', { status: 500 });
    }
  }

  /**
   * 处理管理页面请求
   */
  async handleAdminRequest(request, env, ctx) {
    const config = await this.getConfig(env);
    const token = this.extractToken(request);
    const user = token ? await JWTUtils.verifyToken(token, config.JWT_SECRET) : null;

    if (!user) {
      return new Response('', {
        status: 302,
        headers: { 'Location': '/' }
      });
    }

    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname === '/admin/config') {
      const configHTML = await this.getConfigHTML();
      return new Response(configHTML, {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    } else if (pathname === '/admin/analytics') {
      const analyticsHTML = await this.getAnalyticsHTML();
      return new Response(analyticsHTML, {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    } else {
      const adminHTML = await this.getAdminHTML();
      return new Response(adminHTML, {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    }
  }

  /**
   * 处理API请求
   */
  async handleAPIRequest(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.slice(4); // 移除 '/api' 前缀
    const method = request.method;
    
    const config = await this.getConfig(env);

    // 登录和登出不需要认证
    if (path === '/login' && method === 'POST') {
      return this.handleLogin(request, config);
    }

    if (path === '/logout') {
      return this.handleLogout();
    }

    // 其他API需要认证
    const token = this.extractToken(request);
    const user = token ? await JWTUtils.verifyToken(token, config.JWT_SECRET) : null;

    if (!user) {
      return new Response(
        JSON.stringify({ success: false, message: '未授权访问' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 路由到具体的API处理器
    switch (true) {
      case path === '/config' && method === 'GET':
        return this.handleGetConfig(config);
      
      case path === '/config' && method === 'POST':
        return this.handleUpdateConfig(request, env);
      
      case path === '/subscriptions' && method === 'GET':
        return this.handleGetSubscriptions(request);
      
      case path === '/subscriptions/search' && method === 'GET':
        return this.handleSearchSubscriptions(request);
      
      case path === '/subscriptions/advanced-search' && method === 'POST':
        return this.handleAdvancedSearch(request);
      
      case path === '/subscriptions/smart-suggestions' && method === 'GET':
        return this.handleSmartSuggestions(request);
      
      case path === '/filters/save' && method === 'POST':
        return this.handleSaveFilter(request);
      
      case path === '/filters/load' && method === 'GET':
        return this.handleLoadFilters(request);
      
      case path === '/tags' && method === 'GET':
        return this.handleGetTags(request);
      
      case path === '/tags' && method === 'POST':
        return this.handleCreateTag(request);
      
      case path.startsWith('/tags/') && method === 'PUT':
        const tagId = path.split('/')[2];
        return this.handleUpdateTag(tagId, request);
      
      case path.startsWith('/tags/') && method === 'DELETE':
        const deleteTagId = path.split('/')[2];
        return this.handleDeleteTag(deleteTagId);
      
      case path === '/tags/search' && method === 'GET':
        return this.handleSearchTags(request);
      
      case path === '/tags/stats' && method === 'GET':
        return this.handleGetTagStats();
      
      case path === '/categories' && method === 'GET':
        return this.handleGetCategories();
      
      case path.startsWith('/subscriptions/') && path.endsWith('/tags') && method === 'POST':
        const subId = path.split('/')[2];
        return this.handleAddSubscriptionTags(subId, request);
      
      case path.startsWith('/subscriptions/') && path.endsWith('/tags') && method === 'DELETE':
        const removeSubId = path.split('/')[2];
        return this.handleRemoveSubscriptionTags(removeSubId, request);
      
      case path === '/bulk/delete' && method === 'POST':
        return this.handleBulkDelete(request);
      
      case path === '/bulk/update' && method === 'POST':
        return this.handleBulkUpdate(request);
      
      case path === '/bulk/add-tags' && method === 'POST':
        return this.handleBulkAddTags(request);
      
      case path === '/bulk/remove-tags' && method === 'POST':
        return this.handleBulkRemoveTags(request);
      
      case path === '/bulk/export' && method === 'POST':
        return this.handleBulkExport(request);
      
      case path === '/bulk/import' && method === 'POST':
        return this.handleBulkImport(request);
      
      case path === '/bulk/history' && method === 'GET':
        return this.handleGetBulkHistory(request);
      
      case path === '/subscriptions' && method === 'POST':
        return this.handleCreateSubscription(request);
      
      case path.startsWith('/subscriptions/') && method === 'GET':
        const id = path.split('/')[2];
        return this.handleGetSubscription(id);
      
      case path.startsWith('/subscriptions/') && method === 'PUT':
        const updateId = path.split('/')[2];
        return this.handleUpdateSubscription(updateId, request);
      
      case path.startsWith('/subscriptions/') && method === 'DELETE':
        const deleteId = path.split('/')[2];
        return this.handleDeleteSubscription(deleteId);
      
      case path === '/analytics' && method === 'GET':
        return this.handleGetAnalytics(request);
      
      case path === '/export' && method === 'GET':
        return this.handleExportData(request);
      
      case path === '/import' && method === 'POST':
        return this.handleImportData(request);
      
      case path === '/test-notification' && method === 'POST':
        return this.handleTestNotification(request, config);
      
      default:
        return new Response(
          JSON.stringify({ success: false, message: '未找到请求的资源' }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        );
    }
  }

  // API处理方法

  async handleLogin(request, config) {
    try {
      const body = await request.json();
      const { username, password } = body;
      const clientIP = SecurityUtils.getClientIP(request);

      const result = await authManager.verifyCredentials(
        username, 
        password, 
        config.ADMIN_USERNAME, 
        config.ADMIN_PASSWORD,
        clientIP
      );

      if (result.success) {
        const token = await authManager.generateLoginToken(username, config.JWT_SECRET);
        
        return new Response(
          JSON.stringify({ success: true }),
          {
            headers: {
              'Content-Type': 'application/json',
              'Set-Cookie': `token=${token}; HttpOnly; Path=/; SameSite=Strict; Max-Age=86400`
            }
          }
        );
      } else {
        return new Response(
          JSON.stringify({ success: false, message: result.message }),
          { 
            status: result.locked ? 429 : 401,
            headers: { 'Content-Type': 'application/json' }
          }
        );
      }
    } catch (error) {
      appLogger.error('登录处理失败', { error: error.message });
      return new Response(
        JSON.stringify({ success: false, message: '登录失败' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  handleLogout() {
    return new Response('', {
      status: 302,
      headers: {
        'Location': '/',
        'Set-Cookie': 'token=; HttpOnly; Path=/; SameSite=Strict; Max-Age=0'
      }
    });
  }

  async handleGetSubscriptions(request) {
    try {
      const url = new URL(request.url);
      const searchParams = url.searchParams;
      
      // 解析查询参数
      const options = PaginationUtils.parseQueryParams(searchParams);
      
      // 设置默认值
      const {
        page = 1,
        pageSize = 10,
        sortBy = 'name',
        sortOrder = 'asc',
        search = '',
        status = 'all',
        type = 'all',
        period = 'all',
        isLunar,
        autoRenew
      } = options;

      // 构建筛选条件
      const filters = {};
      if (search) filters.search = search;
      if (status !== 'all') filters.status = status;
      if (type !== 'all') filters.type = type;
      if (period !== 'all') filters.period = period;
      if (isLunar !== undefined) filters.isLunar = isLunar;
      if (autoRenew !== undefined) filters.autoRenew = autoRenew;

      // 获取所有订阅
      const allSubscriptions = await this.dataManager.getAllSubscriptions();
      
      // 应用分页、筛选和排序
      const result = PaginationUtils.paginate(allSubscriptions, {
        page,
        pageSize,
        sortBy,
        sortOrder,
        filters
      });

      // 生成导航数据
      const navigation = PaginationUtils.generateNavigationData(result.pagination);
      
      // 获取可用的筛选选项
      const filterOptions = this.generateFilterOptions(allSubscriptions);

      return new Response(
        JSON.stringify({
          ...result,
          navigation,
          filterOptions,
          queryString: PaginationUtils.buildQueryString({ page, pageSize, sortBy, sortOrder, ...filters })
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    } catch (error) {
      appLogger.error('获取订阅列表失败', { error: error.message });
      return new Response(
        JSON.stringify({ success: false, message: '获取订阅列表失败' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  async handleSearchSubscriptions(request) {
    try {
      const url = new URL(request.url);
      const query = url.searchParams.get('q') || '';
      
      if (!query || query.length < 1) {
        return new Response(
          JSON.stringify({ suggestions: [] }),
          { headers: { 'Content-Type': 'application/json' } }
        );
      }

      const allSubscriptions = await this.dataManager.getAllSubscriptions();
      
      // 使用增强搜索建议
      const suggestions = this.enhancedSearch.generateSmartSuggestions(allSubscriptions, query);
      
      // 记录搜索
      this.enhancedSearch.recordSearch(query, suggestions.length);

      return new Response(
        JSON.stringify({ 
          suggestions,
          stats: this.enhancedSearch.getSearchStats()
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    } catch (error) {
      appLogger.error('搜索建议生成失败', { error: error.message });
      return new Response(
        JSON.stringify({ suggestions: [] }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  async handleAdvancedSearch(request) {
    try {
      const searchConditions = await request.json();
      const allSubscriptions = await this.dataManager.getAllSubscriptions();
      
      // 应用复杂筛选
      const filteredResults = this.advancedFilter.applyComplexFilter(allSubscriptions, searchConditions);
      
      // 获取筛选统计
      const filterStats = this.advancedFilter.getFilterStats(allSubscriptions, searchConditions);
      
      // 生成推荐筛选条件
      const recommendations = this.advancedFilter.recommendFilters(allSubscriptions);

      return new Response(
        JSON.stringify({
          results: filteredResults.map(s => s.toObject()),
          stats: filterStats,
          recommendations,
          totalFound: filteredResults.length,
          totalItems: allSubscriptions.length
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    } catch (error) {
      appLogger.error('高级搜索失败', { error: error.message });
      return new Response(
        JSON.stringify({ success: false, message: '高级搜索失败' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  async handleSmartSuggestions(request) {
    try {
      const url = new URL(request.url);
      const query = url.searchParams.get('q') || '';
      const context = url.searchParams.get('context') || 'general';
      
      const allSubscriptions = await this.dataManager.getAllSubscriptions();
      
      // 生成智能建议
      const smartSuggestions = this.enhancedSearch.generateSmartSuggestions(
        allSubscriptions, 
        query,
        {
          includeHistory: true,
          includePopular: true,
          includeSmart: true,
          maxSuggestions: 10
        }
      );

      // 获取筛选推荐
      const filterRecommendations = this.advancedFilter.recommendFilters(allSubscriptions);

      return new Response(
        JSON.stringify({
          searchSuggestions: smartSuggestions,
          filterRecommendations,
          context
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    } catch (error) {
      appLogger.error('智能建议生成失败', { error: error.message });
      return new Response(
        JSON.stringify({ searchSuggestions: [], filterRecommendations: [] }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  async handleSaveFilter(request) {
    try {
      const { name, conditions, description } = await request.json();
      
      if (!name || !conditions) {
        return new Response(
          JSON.stringify({ success: false, message: '筛选名称和条件不能为空' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      // 保存筛选条件
      this.advancedFilter.saveFilter(name, { ...conditions, description });

      return new Response(
        JSON.stringify({ 
          success: true, 
          message: '筛选条件保存成功',
          name 
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    } catch (error) {
      appLogger.error('保存筛选条件失败', { error: error.message });
      return new Response(
        JSON.stringify({ success: false, message: '保存筛选条件失败' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  async handleLoadFilters(request) {
    try {
      const url = new URL(request.url);
      const filterName = url.searchParams.get('name');

      if (filterName) {
        // 加载特定筛选条件
        const conditions = this.advancedFilter.loadFilter(filterName);
        if (conditions) {
          return new Response(
            JSON.stringify({ success: true, conditions }),
            { headers: { 'Content-Type': 'application/json' } }
          );
        } else {
          return new Response(
            JSON.stringify({ success: false, message: '未找到指定的筛选条件' }),
            { status: 404, headers: { 'Content-Type': 'application/json' } }
          );
        }
      } else {
        // 获取所有保存的筛选条件
        const savedFilters = this.advancedFilter.getSavedFilters();
        const filterHistory = this.advancedFilter.getFilterHistory();

        return new Response(
          JSON.stringify({
            success: true,
            savedFilters,
            history: filterHistory
          }),
          { headers: { 'Content-Type': 'application/json' } }
        );
      }
    } catch (error) {
      appLogger.error('加载筛选条件失败', { error: error.message });
      return new Response(
        JSON.stringify({ success: false, message: '加载筛选条件失败' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  /**
   * 生成筛选选项
   */
  generateFilterOptions(subscriptions) {
    const types = new Set();
    const periods = new Set();
    
    subscriptions.forEach(sub => {
      if (sub.customType) types.add(sub.customType);
      if (sub.periodUnit) periods.add(sub.periodUnit);
    });

    return {
      types: Array.from(types).sort(),
      periods: Array.from(periods).sort(),
      statusOptions: [
        { value: 'all', label: '全部状态' },
        { value: 'active', label: '正常' },
        { value: 'expiring', label: '即将到期（30天内）' },
        { value: 'expiring_soon', label: '即将到期（7天内）' },
        { value: 'expired', label: '已过期' }
      ],
      sortOptions: [
        { value: 'name', label: '名称' },
        { value: 'nextDate', label: '到期日期' },
        { value: 'cost', label: '费用' },
        { value: 'daysRemaining', label: '剩余天数' },
        { value: 'type', label: '类型' },
        { value: 'period', label: '周期' },
        { value: 'createdAt', label: '创建时间' },
        { value: 'updatedAt', label: '更新时间' }
      ]
    };
  }

  async handleGetAnalytics(request) {
    try {
      const url = new URL(request.url);
      const baseCurrency = url.searchParams.get('currency') || 'CNY';
      
      const subscriptions = await this.dataManager.getAllSubscriptions();
      const dashboardData = this.analytics.generateDashboardData(subscriptions, { baseCurrency });
      
      return new Response(
        JSON.stringify(dashboardData),
        { headers: { 'Content-Type': 'application/json' } }
      );
    } catch (error) {
      appLogger.error('获取分析数据失败', { error: error.message });
      return new Response(
        JSON.stringify({ success: false, message: '获取分析数据失败' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  // 标签管理 API 处理器

  async handleGetTags(request) {
    try {
      const url = new URL(request.url);
      const category = url.searchParams.get('category');
      const includeStats = url.searchParams.get('includeStats') === 'true';

      let tags = await this.tagManager.getAllTags();

      // 按分类筛选
      if (category && category !== 'all') {
        tags = tags.filter(tag => tag.category === category);
      }

      const response = {
        tags: tags.map(tag => tag.toObject()),
        total: tags.length
      };

      if (includeStats) {
        response.stats = await this.tagManager.getTagStats();
      }

      return new Response(
        JSON.stringify(response),
        { headers: { 'Content-Type': 'application/json' } }
      );
    } catch (error) {
      appLogger.error('获取标签列表失败', { error: error.message });
      return new Response(
        JSON.stringify({ success: false, message: '获取标签列表失败' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  async handleCreateTag(request) {
    try {
      const tagData = await request.json();
      
      const tag = await this.tagManager.createTag(tagData);
      
      return new Response(
        JSON.stringify({ 
          success: true, 
          tag: tag.toObject(),
          message: '标签创建成功' 
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    } catch (error) {
      appLogger.error('标签创建失败', { error: error.message });
      return new Response(
        JSON.stringify({ success: false, message: error.message }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  async handleDeleteTag(tagId) {
    try {
      await this.tagManager.deleteTag(tagId);
      
      return new Response(
        JSON.stringify({ 
          success: true,
          message: '标签删除成功' 
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    } catch (error) {
      appLogger.error('标签删除失败', { tagId, error: error.message });
      return new Response(
        JSON.stringify({ success: false, message: error.message }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  async handleGetCategories() {
    try {
      const categories = this.categoryManager.getAllCategories();
      
      return new Response(
        JSON.stringify({
          categories,
          total: categories.length
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    } catch (error) {
      appLogger.error('获取分类列表失败', { error: error.message });
      return new Response(
        JSON.stringify({ success: false, message: '获取分类列表失败' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  // 批量操作 API 处理器

  async handleBulkDelete(request) {
    try {
      const { subscriptionIds } = await request.json();
      
      if (!Array.isArray(subscriptionIds) || subscriptionIds.length === 0) {
        return new Response(
          JSON.stringify({ success: false, message: '订阅ID列表不能为空' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const results = await this.bulkOperationManager.bulkDelete(subscriptionIds);
      
      return new Response(
        JSON.stringify({ 
          success: true, 
          message: `成功删除 ${results.successful.length} 个订阅`,
          results 
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    } catch (error) {
      appLogger.error('批量删除失败', { error: error.message });
      return new Response(
        JSON.stringify({ success: false, message: error.message }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  async handleBulkUpdate(request) {
    try {
      const { subscriptionIds, updateData } = await request.json();
      
      if (!Array.isArray(subscriptionIds) || subscriptionIds.length === 0) {
        return new Response(
          JSON.stringify({ success: false, message: '订阅ID列表不能为空' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (!updateData || Object.keys(updateData).length === 0) {
        return new Response(
          JSON.stringify({ success: false, message: '更新数据不能为空' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const results = await this.bulkOperationManager.bulkUpdate(subscriptionIds, updateData);
      
      return new Response(
        JSON.stringify({ 
          success: true, 
          message: `成功更新 ${results.successful.length} 个订阅`,
          results 
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    } catch (error) {
      appLogger.error('批量更新失败', { error: error.message });
      return new Response(
        JSON.stringify({ success: false, message: error.message }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  async handleBulkExport(request) {
    try {
      const { subscriptionIds, format = 'json', options = {} } = await request.json();
      
      if (!Array.isArray(subscriptionIds) || subscriptionIds.length === 0) {
        return new Response(
          JSON.stringify({ success: false, message: '订阅ID列表不能为空' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const results = await this.bulkOperationManager.bulkExport(subscriptionIds, format, options);
      
      // 返回文件下载响应
      return new Response(results.content, {
        headers: {
          'Content-Type': results.contentType,
          'Content-Disposition': `attachment; filename="${results.filename}"`,
          'X-Export-Stats': JSON.stringify({
            successful: results.successful,
            failed: results.failed.length
          })
        }
      });
    } catch (error) {
      appLogger.error('批量导出失败', { error: error.message });
      return new Response(
        JSON.stringify({ success: false, message: error.message }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  async handleBulkImport(request) {
    try {
      const { subscriptions, options = {} } = await request.json();
      
      if (!Array.isArray(subscriptions) || subscriptions.length === 0) {
        return new Response(
          JSON.stringify({ success: false, message: '导入数据不能为空' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const results = await this.bulkOperationManager.bulkImport(subscriptions, options);
      
      return new Response(
        JSON.stringify({ 
          success: true, 
          message: `导入完成：成功 ${results.successful.length} 个，失败 ${results.failed.length} 个`,
          results 
        }),
        { headers: { 'Content-Type': 'application/json' } }
      );
    } catch (error) {
      appLogger.error('批量导入失败', { error: error.message });
      return new Response(
        JSON.stringify({ success: false, message: error.message }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  /**
   * 处理定时任务
   */
  async handleScheduled(event, env, ctx) {
    try {
      await this.initialize(env);
      
      appLogger.info('开始执行定时任务');
      
      // 自动续订过期订阅
      const renewedSubscriptions = await this.dataManager.autoRenewExpiredSubscriptions();
      
      // 获取需要提醒的订阅
      const expiringSubscriptions = await this.dataManager.getExpiringSubscriptions();
      
      if (expiringSubscriptions.length > 0) {
        const config = await this.getConfig(env);
        await this.sendExpiryNotifications(expiringSubscriptions, config);
      }

      // 清理过期的登录尝试记录
      authManager.cleanupExpiredAttempts();
      
      appLogger.info('定时任务执行完成', {
        renewed: renewedSubscriptions.length,
        expiring: expiringSubscriptions.length
      });
    } catch (error) {
      appLogger.error('定时任务执行失败', { error: error.message });
    }
  }

  /**
   * 发送到期提醒通知
   */
  async sendExpiryNotifications(subscriptions, config) {
    try {
      if (subscriptions.length === 0) return;

      let content = '以下订阅需要您的关注：\n\n';
      
      // 按剩余天数排序
      subscriptions.sort((a, b) => a.getDaysRemaining() - b.getDaysRemaining());
      
      for (const subscription of subscriptions) {
        const daysRemaining = subscription.getDaysRemaining();
        const type = subscription.customType || '其他';
        
        let statusText;
        if (daysRemaining === 0) {
          statusText = `⚠️ **${subscription.name}** (${type}) 今天到期！`;
        } else if (daysRemaining < 0) {
          statusText = `🚨 **${subscription.name}** (${type}) 已过期 ${Math.abs(daysRemaining)} 天`;
        } else {
          statusText = `📅 **${subscription.name}** (${type}) 将在 ${daysRemaining} 天后到期`;
        }
        
        // 添加农历信息
        if (config.SHOW_LUNAR) {
          const lunarInfo = subscription.getLunarInfo();
          if (lunarInfo) {
            statusText += ` (农历: ${lunarInfo.fullStr})`;
          }
        }
        
        if (subscription.notes) {
          statusText += `\n   备注: ${subscription.notes}`;
        }
        
        content += statusText + '\n\n';
      }

      const title = '订阅到期提醒';
      const results = await notificationManager.sendToAll(title, content);
      
      appLogger.info('发送到期提醒完成', { 
        subscriptionCount: subscriptions.length,
        results: results.map(r => ({ notifier: r.notifier, success: r.success }))
      });
    } catch (error) {
      appLogger.error('发送到期提醒失败', { error: error.message });
    }
  }

  /**
   * 提取请求中的Token
   */
  extractToken(request) {
    // 从Cookie中获取
    const cookieHeader = request.headers.get('Cookie');
    if (cookieHeader) {
      const token = getCookieValue(cookieHeader, 'token');
      if (token) return token;
    }

    // 从Authorization头获取
    const authHeader = request.headers.get('Authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.substring(7);
    }

    return null;
  }

  /**
   * 处理调试页面
   */
  async handleDebugPage(env) {
    try {
      const config = await this.getConfig(env);
      const debugInfo = {
        version: this.version,
        timestamp: new Date().toISOString(),
        initialized: this.initialized,
        kvBinding: !!env.SUBSCRIPTIONS_KV,
        configExists: !!config,
        adminUsername: config.ADMIN_USERNAME,
        hasJwtSecret: !!config.JWT_SECRET,
        enabledNotifiers: config.ENABLED_NOTIFIERS,
        notificationStatus: notificationManager.getStatus()
      };

      const html = `
<!DOCTYPE html>
<html>
<head>
  <title>调试信息 - SubsTracker</title>
  <style>
    body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 20px; background: #f5f5f5; }
    .container { max-width: 800px; margin: 0 auto; background: white; padding: 30px; border-radius: 10px; box-shadow: 0 4px 6px rgba(0,0,0,0.1); }
    .info-section { margin: 20px 0; padding: 15px; border-radius: 8px; }
    .success { background: #d4edda; border: 1px solid #c3e6cb; color: #155724; }
    .error { background: #f8d7da; border: 1px solid #f5c6cb; color: #721c24; }
    .warning { background: #fff3cd; border: 1px solid #ffeaa7; color: #856404; }
    .info { background: #d1ecf1; border: 1px solid #bee5eb; color: #0c5460; }
    .status-item { margin: 10px 0; padding: 10px; border-radius: 5px; background: #f8f9fa; }
    .status-ok { border-left: 4px solid #28a745; }
    .status-error { border-left: 4px solid #dc3545; }
    pre { background: #f8f9fa; padding: 15px; border-radius: 5px; overflow-x: auto; }
    h1, h2, h3 { color: #333; }
  </style>
</head>
<body>
  <div class="container">
    <h1>🔧 SubsTracker 调试信息</h1>
    <p>版本: ${debugInfo.version} | 生成时间: ${debugInfo.timestamp}</p>
    
    <div class="info-section ${debugInfo.initialized ? 'success' : 'error'}">
      <h3>应用状态</h3>
      <div class="status-item ${debugInfo.initialized ? 'status-ok' : 'status-error'}">
        应用初始化: ${debugInfo.initialized ? '✅ 已初始化' : '❌ 未初始化'}
      </div>
      <div class="status-item ${debugInfo.kvBinding ? 'status-ok' : 'status-error'}">
        KV存储绑定: ${debugInfo.kvBinding ? '✅ 已绑定' : '❌ 未绑定'}
      </div>
    </div>

    <div class="info-section info">
      <h3>配置信息</h3>
      <div class="status-item status-ok">管理员用户名: ${debugInfo.adminUsername}</div>
      <div class="status-item ${debugInfo.hasJwtSecret ? 'status-ok' : 'status-error'}">
        JWT密钥: ${debugInfo.hasJwtSecret ? '✅ 已配置' : '❌ 未配置'}
      </div>
      <div class="status-item status-ok">
        启用的通知渠道: ${debugInfo.enabledNotifiers.join(', ') || '无'}
      </div>
    </div>

    <div class="info-section warning">
      <h3>通知服务状态</h3>
      ${Object.entries(debugInfo.notificationStatus).map(([name, status]) => `
        <div class="status-item ${status.enabled && status.configured ? 'status-ok' : 'status-error'}">
          ${name}: ${status.enabled ? '启用' : '禁用'} | ${status.configured ? '已配置' : '未配置'}
        </div>
      `).join('')}
    </div>

    <div class="info-section info">
      <h3>系统信息</h3>
      <pre>${JSON.stringify(debugInfo, null, 2)}</pre>
    </div>

    <div class="info-section success">
      <h3>操作建议</h3>
      <ul>
        <li>如果KV存储未绑定，请检查 wrangler.toml 配置</li>
        <li>如果应用未初始化，请检查环境变量设置</li>
        <li>建议访问 <a href="/admin/config">系统配置</a> 完成通知渠道设置</li>
        <li>首次使用请访问 <a href="/">登录页面</a></li>
      </ul>
    </div>
  </div>
</body>
</html>`;

      return new Response(html, {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      });
    } catch (error) {
      return new Response(`调试页面错误: ${error.message}`, {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  }

  // HTML模板方法（简化版本，实际应用中建议使用模板引擎）
  async getLoginHTML() {
    // 这里返回简化的登录页面HTML
    return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>登录 - 订阅管理系统</title>
    <style>
        body { font-family: system-ui; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; }
        .login-form { background: rgba(255,255,255,0.95); padding: 2rem; border-radius: 1rem; box-shadow: 0 25px 45px rgba(0,0,0,0.1); width: 100%; max-width: 400px; }
        .form-group { margin: 1rem 0; }
        .form-control { width: 100%; padding: 0.75rem; border: 2px solid #e2e8f0; border-radius: 0.5rem; font-size: 1rem; }
        .form-control:focus { outline: none; border-color: #667eea; box-shadow: 0 0 0 3px rgba(102,126,234,0.1); }
        .btn-primary { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 0.75rem 1.5rem; border: none; border-radius: 0.5rem; width: 100%; font-size: 1rem; cursor: pointer; }
        .btn-primary:hover { transform: translateY(-2px); box-shadow: 0 15px 35px rgba(102,126,234,0.3); }
        .text-center { text-align: center; }
        .error { color: #ef4444; margin: 1rem 0; }
    </style>
</head>
<body>
    <div class="login-form">
        <div class="text-center" style="margin-bottom: 2rem;">
            <h1>📅 订阅管理系统</h1>
            <p>管理您的订阅，从未如此简单</p>
        </div>
        <form id="loginForm">
            <div class="form-group">
                <input type="text" id="username" class="form-control" placeholder="用户名" required>
            </div>
            <div class="form-group">
                <input type="password" id="password" class="form-control" placeholder="密码" required>
            </div>
            <div class="form-group">
                <button type="submit" class="btn-primary">登录</button>
            </div>
            <div id="error" class="error" style="display:none;"></div>
        </form>
        <div class="text-center" style="margin-top: 1rem; font-size: 0.9rem; color: #666;">
            <p>默认用户名: admin | 默认密码: password</p>
        </div>
    </div>
    <script>
        document.getElementById('loginForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const username = document.getElementById('username').value;
            const password = document.getElementById('password').value;
            const error = document.getElementById('error');
            
            try {
                const response = await fetch('/api/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, password })
                });
                const result = await response.json();
                if (result.success) {
                    window.location.href = '/admin';
                } else {
                    error.textContent = result.message || '登录失败';
                    error.style.display = 'block';
                }
            } catch (err) {
                error.textContent = '网络错误，请重试';
                error.style.display = 'block';
            }
        });
    </script>
</body>
</html>`;
  }

  async getAdminHTML() {
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>订阅管理 - SubsTracker</title>
    <link href="https://cdn.jsdelivr.net/npm/tailwindcss@2.2.19/dist/tailwind.min.css" rel="stylesheet">
    <link href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css" rel="stylesheet">
    <style>
        .fade-in { animation: fadeIn 0.3s ease-in; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
        
        .loading-skeleton { background: linear-gradient(90deg, #f0f0f0 25%, #e0e0e0 50%, #f0f0f0 75%); background-size: 200% 100%; animation: loading 1.5s infinite; }
        @keyframes loading { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }
        
        .status-badge { @apply px-2 py-1 rounded-full text-xs font-medium; }
        .status-active { @apply bg-green-100 text-green-800; }
        .status-expiring { @apply bg-yellow-100 text-yellow-800; }
        .status-expired { @apply bg-red-100 text-red-800; }
        
        .pagination-btn { @apply px-3 py-2 mx-1 text-sm font-medium text-gray-500 bg-white border border-gray-300 rounded-md hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500; }
        .pagination-btn.active { @apply bg-indigo-600 text-white border-indigo-600; }
        .pagination-btn:disabled { @apply opacity-50 cursor-not-allowed; }
    </style>
</head>
<body class="bg-gray-50 min-h-screen">
    <div id="app" class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <!-- 页面头部 -->
        <div class="mb-8">
            <div class="flex items-center justify-between">
                <div>
                    <h1 class="text-3xl font-bold text-gray-900">
                        <i class="fas fa-calendar-check text-indigo-600 mr-3"></i>
                        订阅管理系统
                    </h1>
                    <p class="mt-2 text-gray-600">管理您的所有订阅，掌控每一笔费用</p>
                </div>
                <div class="flex space-x-4">
                    <button id="addSubscriptionBtn" class="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg transition-colors">
                        <i class="fas fa-plus mr-2"></i>添加订阅
                    </button>
                    <div class="relative">
                        <button id="menuBtn" class="bg-white border border-gray-300 rounded-lg px-4 py-2 hover:bg-gray-50">
                            <i class="fas fa-bars"></i>
                        </button>
                        <div id="menuDropdown" class="hidden absolute right-0 mt-2 w-48 bg-white rounded-md shadow-lg z-10">
                            <a href="/admin/config" class="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100">
                                <i class="fas fa-cog mr-2"></i>系统配置
                            </a>
                            <a href="/admin/analytics" class="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100">
                                <i class="fas fa-chart-bar mr-2"></i>数据分析
                            </a>
                            <a href="/api/logout" class="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100">
                                <i class="fas fa-sign-out-alt mr-2"></i>退出登录
                            </a>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- 搜索和筛选栏 -->
        <div class="bg-white rounded-lg shadow-sm p-6 mb-8">
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <!-- 搜索框 -->
                <div class="lg:col-span-2">
                    <div class="relative">
                        <input type="text" id="searchInput" placeholder="搜索订阅名称、类型、描述..." 
                               class="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent">
                        <i class="fas fa-search absolute left-3 top-3 text-gray-400"></i>
                        <div id="searchSuggestions" class="hidden absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-lg shadow-lg max-h-48 overflow-y-auto"></div>
                    </div>
                </div>
                
                <!-- 状态筛选 -->
                <div>
                    <select id="statusFilter" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent">
                        <option value="all">全部状态</option>
                        <option value="active">正常</option>
                        <option value="expiring">即将到期（30天）</option>
                        <option value="expiring_soon">即将到期（7天）</option>
                        <option value="expired">已过期</option>
                    </select>
                </div>
                
                <!-- 类型筛选 -->
                <div>
                    <select id="typeFilter" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent">
                        <option value="all">全部类型</option>
                    </select>
                </div>
            </div>
            
            <!-- 高级筛选选项 -->
            <div class="mt-4 pt-4 border-t border-gray-200">
                <div class="flex items-center justify-between">
                    <button id="advancedFilterToggle" class="text-indigo-600 hover:text-indigo-800 text-sm font-medium">
                        <i class="fas fa-filter mr-1"></i>高级筛选
                        <i class="fas fa-chevron-down ml-1 transform transition-transform" id="advancedFilterIcon"></i>
                    </button>
                    <div class="flex items-center space-x-4">
                        <!-- 排序选择 -->
                        <div class="flex items-center space-x-2">
                            <label class="text-sm text-gray-700">排序:</label>
                            <select id="sortBy" class="text-sm border border-gray-300 rounded px-2 py-1 focus:ring-2 focus:ring-indigo-500 focus:border-transparent">
                                <option value="name">名称</option>
                                <option value="nextDate">到期日期</option>
                                <option value="daysRemaining">剩余天数</option>
                                <option value="cost">费用</option>
                                <option value="type">类型</option>
                            </select>
                            <button id="sortOrder" class="p-1 text-gray-500 hover:text-gray-700" title="排序方向">
                                <i class="fas fa-sort-alpha-down"></i>
                            </button>
                        </div>
                        
                        <!-- 每页显示数量 -->
                        <div class="flex items-center space-x-2">
                            <label class="text-sm text-gray-700">每页:</label>
                            <select id="pageSize" class="text-sm border border-gray-300 rounded px-2 py-1 focus:ring-2 focus:ring-indigo-500 focus:border-transparent">
                                <option value="10">10</option>
                                <option value="25">25</option>
                                <option value="50">50</option>
                                <option value="100">100</option>
                            </select>
                        </div>
                    </div>
                </div>
                
                <!-- 展开的高级筛选选项 -->
                <div id="advancedFilters" class="hidden mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                        <label class="block text-sm text-gray-700 mb-1">周期</label>
                        <select id="periodFilter" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent">
                            <option value="all">全部周期</option>
                        </select>
                    </div>
                    <div>
                        <label class="block text-sm text-gray-700 mb-1">农历</label>
                        <select id="lunarFilter" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent">
                            <option value="">全部</option>
                            <option value="true">农历</option>
                            <option value="false">公历</option>
                        </select>
                    </div>
                    <div>
                        <label class="block text-sm text-gray-700 mb-1">自动续订</label>
                        <select id="autoRenewFilter" class="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent">
                            <option value="">全部</option>
                            <option value="true">开启</option>
                            <option value="false">关闭</option>
                        </select>
                    </div>
                </div>
            </div>
            
            <!-- 当前筛选条件显示 -->
            <div id="activeFilters" class="mt-4 hidden">
                <div class="flex flex-wrap gap-2">
                    <span class="text-sm text-gray-600">当前筛选:</span>
                    <div id="filterTags" class="flex flex-wrap gap-2"></div>
                    <button id="clearFilters" class="text-sm text-indigo-600 hover:text-indigo-800 ml-2">清除全部</button>
                </div>
            </div>
        </div>

        <!-- 批量操作栏 -->
        <div id="bulkActions" class="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6 hidden">
            <div class="flex items-center justify-between">
                <div class="flex items-center">
                    <span class="text-blue-800">已选择 <span id="selectedCount">0</span> 项</span>
                </div>
                <div class="flex space-x-2">
                    <button id="bulkDeleteBtn" class="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded text-sm">
                        <i class="fas fa-trash mr-2"></i>批量删除
                    </button>
                    <button id="bulkExportBtn" class="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded text-sm">
                        <i class="fas fa-download mr-2"></i>导出选中
                    </button>
                    <button id="clearSelectionBtn" class="bg-gray-600 hover:bg-gray-700 text-white px-4 py-2 rounded text-sm">
                        取消选择
                    </button>
                </div>
            </div>
        </div>

        <!-- 统计信息 -->
        <div id="statsBar" class="bg-white rounded-lg shadow-sm p-4 mb-6">
            <div class="grid grid-cols-1 md:grid-cols-4 gap-4 text-center">
                <div class="p-4 bg-blue-50 rounded-lg">
                    <div class="text-2xl font-bold text-blue-600" id="totalCount">-</div>
                    <div class="text-blue-800 text-sm">总订阅数</div>
                </div>
                <div class="p-4 bg-green-50 rounded-lg">
                    <div class="text-2xl font-bold text-green-600" id="activeCount">-</div>
                    <div class="text-green-800 text-sm">正常</div>
                </div>
                <div class="p-4 bg-yellow-50 rounded-lg">
                    <div class="text-2xl font-bold text-yellow-600" id="expiringCount">-</div>
                    <div class="text-yellow-800 text-sm">即将到期</div>
                </div>
                <div class="p-4 bg-red-50 rounded-lg">
                    <div class="text-2xl font-bold text-red-600" id="expiredCount">-</div>
                    <div class="text-red-800 text-sm">已过期</div>
                </div>
            </div>
        </div>

        <!-- 订阅列表 -->
        <div class="bg-white rounded-lg shadow-sm">
            <div class="px-6 py-4 border-b border-gray-200">
                <div class="flex items-center justify-between">
                    <h2 class="text-lg font-medium text-gray-900">订阅列表</h2>
                    <div class="flex items-center space-x-2">
                        <input type="checkbox" id="selectAll" class="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500">
                        <label for="selectAll" class="text-sm text-gray-700">全选</label>
                    </div>
                </div>
            </div>
            
            <!-- 加载状态 -->
            <div id="loadingState" class="px-6 py-8">
                <div class="space-y-4">
                    ${Array.from({length: 5}, () => `
                        <div class="loading-skeleton h-16 rounded-lg"></div>
                    `).join('')}
                </div>
            </div>
            
            <!-- 订阅列表内容 -->
            <div id="subscriptionList" class="hidden">
                <div id="subscriptionTable"></div>
            </div>
            
            <!-- 空状态 -->
            <div id="emptyState" class="hidden px-6 py-16 text-center">
                <i class="fas fa-inbox text-gray-300 text-6xl mb-4"></i>
                <h3 class="text-lg font-medium text-gray-900 mb-2">暂无订阅</h3>
                <p class="text-gray-500 mb-4">开始添加您的第一个订阅吧</p>
                <button class="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-2 rounded-lg">
                    <i class="fas fa-plus mr-2"></i>添加订阅
                </button>
            </div>
        </div>

        <!-- 分页导航 -->
        <div id="paginationContainer" class="mt-6 flex items-center justify-between">
            <div class="flex items-center text-sm text-gray-700">
                <span>显示第 <span id="startIndex">1</span> 到 <span id="endIndex">10</span> 项，共 <span id="totalItems">0</span> 项</span>
            </div>
            <div id="paginationNav" class="flex items-center space-x-1"></div>
        </div>
    </div>

    <!-- Toast 通知容器 -->
    <div id="toastContainer" class="fixed top-4 right-4 z-50 space-y-2"></div>

    <script>
        // 应用状态
        let currentPage = 1;
        let currentFilters = {};
        let currentSort = { sortBy: 'name', sortOrder: 'asc' };
        let selectedItems = new Set();
        let allSubscriptions = [];
        let paginationData = null;

        // DOM 元素
        const elements = {
            searchInput: document.getElementById('searchInput'),
            searchSuggestions: document.getElementById('searchSuggestions'),
            statusFilter: document.getElementById('statusFilter'),
            typeFilter: document.getElementById('typeFilter'),
            periodFilter: document.getElementById('periodFilter'),
            lunarFilter: document.getElementById('lunarFilter'),
            autoRenewFilter: document.getElementById('autoRenewFilter'),
            sortBy: document.getElementById('sortBy'),
            sortOrder: document.getElementById('sortOrder'),
            pageSize: document.getElementById('pageSize'),
            advancedFilterToggle: document.getElementById('advancedFilterToggle'),
            advancedFilters: document.getElementById('advancedFilters'),
            activeFilters: document.getElementById('activeFilters'),
            filterTags: document.getElementById('filterTags'),
            clearFilters: document.getElementById('clearFilters'),
            bulkActions: document.getElementById('bulkActions'),
            selectedCount: document.getElementById('selectedCount'),
            loadingState: document.getElementById('loadingState'),
            subscriptionList: document.getElementById('subscriptionList'),
            subscriptionTable: document.getElementById('subscriptionTable'),
            emptyState: document.getElementById('emptyState'),
            paginationContainer: document.getElementById('paginationContainer'),
            paginationNav: document.getElementById('paginationNav'),
            selectAll: document.getElementById('selectAll'),
            menuBtn: document.getElementById('menuBtn'),
            menuDropdown: document.getElementById('menuDropdown')
        };

        // 初始化应用
        document.addEventListener('DOMContentLoaded', function() {
            initializeApp();
        });

        async function initializeApp() {
            setupEventListeners();
            await loadSubscriptions();
        }

        // 设置事件监听器
        function setupEventListeners() {
            // 搜索功能
            let searchTimeout;
            elements.searchInput.addEventListener('input', function() {
                clearTimeout(searchTimeout);
                searchTimeout = setTimeout(() => {
                    currentFilters.search = this.value;
                    currentPage = 1;
                    loadSubscriptions();
                    if (this.value.length > 0) {
                        loadSearchSuggestions(this.value);
                    } else {
                        hideSearchSuggestions();
                    }
                }, 300);
            });

            // 筛选器
            ['statusFilter', 'typeFilter', 'periodFilter', 'lunarFilter', 'autoRenewFilter'].forEach(filterId => {
                elements[filterId].addEventListener('change', function() {
                    const key = filterId.replace('Filter', '');
                    if (key === 'lunar') {
                        currentFilters.isLunar = this.value === '' ? undefined : this.value === 'true';
                    } else if (key === 'autoRenew') {
                        currentFilters.autoRenew = this.value === '' ? undefined : this.value === 'true';
                    } else {
                        currentFilters[key] = this.value === 'all' ? undefined : this.value;
                    }
                    currentPage = 1;
                    loadSubscriptions();
                });
            });

            // 排序
            elements.sortBy.addEventListener('change', function() {
                currentSort.sortBy = this.value;
                loadSubscriptions();
            });

            elements.sortOrder.addEventListener('click', function() {
                currentSort.sortOrder = currentSort.sortOrder === 'asc' ? 'desc' : 'asc';
                updateSortIcon();
                loadSubscriptions();
            });

            // 每页大小
            elements.pageSize.addEventListener('change', function() {
                currentPage = 1;
                loadSubscriptions();
            });

            // 高级筛选展开/收起
            elements.advancedFilterToggle.addEventListener('click', function() {
                const filters = elements.advancedFilters;
                const icon = document.getElementById('advancedFilterIcon');
                if (filters.classList.contains('hidden')) {
                    filters.classList.remove('hidden');
                    icon.classList.add('rotate-180');
                } else {
                    filters.classList.add('hidden');
                    icon.classList.remove('rotate-180');
                }
            });

            // 清除筛选
            elements.clearFilters.addEventListener('click', function() {
                currentFilters = {};
                currentPage = 1;
                resetFilterControls();
                loadSubscriptions();
            });

            // 菜单下拉
            elements.menuBtn.addEventListener('click', function() {
                elements.menuDropdown.classList.toggle('hidden');
            });

            // 点击外部关闭菜单
            document.addEventListener('click', function(e) {
                if (!elements.menuBtn.contains(e.target)) {
                    elements.menuDropdown.classList.add('hidden');
                }
                if (!elements.searchInput.contains(e.target)) {
                    hideSearchSuggestions();
                }
            });

            // 全选
            elements.selectAll.addEventListener('change', function() {
                if (this.checked) {
                    selectAllCurrentPage();
                } else {
                    clearSelection();
                }
            });
        }

        // 加载订阅数据
        async function loadSubscriptions() {
            showLoadingState();
            
            try {
                const params = new URLSearchParams({
                    page: currentPage,
                    pageSize: elements.pageSize.value,
                    sortBy: currentSort.sortBy,
                    sortOrder: currentSort.sortOrder,
                    ...Object.fromEntries(Object.entries(currentFilters).filter(([k, v]) => v !== undefined))
                });

                const response = await fetch('/api/subscriptions?' + params.toString());
                const data = await response.json();
                
                if (response.ok) {
                    allSubscriptions = data.data;
                    paginationData = data.pagination;
                    renderSubscriptionList(allSubscriptions);
                    renderPagination(data.navigation);
                    updateFilterOptions(data.filterOptions);
                    updateStats(data);
                    updateActiveFilters();
                    
                    hideLoadingState();
                    if (allSubscriptions.length === 0) {
                        showEmptyState();
                    }
                } else {
                    throw new Error(data.message || '加载失败');
                }
            } catch (error) {
                console.error('加载订阅失败:', error);
                showToast('加载订阅列表失败: ' + error.message, 'error');
                hideLoadingState();
                showEmptyState();
            }
        }

        // 渲染订阅列表
        function renderSubscriptionList(subscriptions) {
            const html = subscriptions.map((sub, index) => {
                const daysRemaining = sub.daysRemaining || calculateDaysRemaining(sub.nextDate);
                const status = getSubscriptionStatus(daysRemaining);
                const statusClass = getStatusClass(status);
                
                return \`
                    <div class="border-b border-gray-200 hover:bg-gray-50 transition-colors">
                        <div class="px-6 py-4">
                            <div class="flex items-center space-x-4">
                                <input type="checkbox" class="subscription-checkbox rounded border-gray-300 text-indigo-600 focus:ring-indigo-500" 
                                       data-id="\${sub.id}" \${selectedItems.has(sub.id) ? 'checked' : ''}>
                                
                                <div class="flex-1 grid grid-cols-1 md:grid-cols-5 gap-4 items-center">
                                    <div class="md:col-span-2">
                                        <div class="font-medium text-gray-900">\${sub.name}</div>
                                        <div class="text-sm text-gray-500">\${sub.customType || '未分类'}</div>
                                        \${sub.description ? \`<div class="text-sm text-gray-400 mt-1">\${sub.description}</div>\` : ''}
                                    </div>
                                    
                                    <div class="text-center">
                                        <div class="text-sm font-medium text-gray-900">¥\${sub.cost || '0'}</div>
                                        <div class="text-xs text-gray-500">\${formatPeriod(sub.periodValue, sub.periodUnit)}</div>
                                    </div>
                                    
                                    <div class="text-center">
                                        <div class="text-sm font-medium text-gray-900">\${formatDate(sub.nextDate)}</div>
                                        <div class="text-xs text-gray-500">\${daysRemaining >= 0 ? \`剩余\${daysRemaining}天\` : \`已过期\${Math.abs(daysRemaining)}天\`}</div>
                                    </div>
                                    
                                    <div class="flex items-center justify-between">
                                        <span class="status-badge \${statusClass}">\${status}</span>
                                        <div class="flex space-x-2">
                                            <button class="text-indigo-600 hover:text-indigo-800 text-sm" onclick="editSubscription('\${sub.id}')">
                                                <i class="fas fa-edit"></i>
                                            </button>
                                            <button class="text-red-600 hover:text-red-800 text-sm" onclick="deleteSubscription('\${sub.id}')">
                                                <i class="fas fa-trash"></i>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                \`;
            }).join('');
            
            elements.subscriptionTable.innerHTML = html;
            
            // 更新复选框事件监听器
            document.querySelectorAll('.subscription-checkbox').forEach(checkbox => {
                checkbox.addEventListener('change', function() {
                    const id = this.dataset.id;
                    if (this.checked) {
                        selectedItems.add(id);
                    } else {
                        selectedItems.delete(id);
                        elements.selectAll.checked = false;
                    }
                    updateBulkActions();
                });
            });
        }

        // 渲染分页导航
        function renderPagination(navigation) {
            if (!navigation || !paginationData) return;
            
            const { totalItems, currentPage: current, totalPages } = paginationData;
            const { startIndex, endIndex } = paginationData;
            
            // 更新统计信息
            document.getElementById('startIndex').textContent = startIndex + 1;
            document.getElementById('endIndex').textContent = endIndex;
            document.getElementById('totalItems').textContent = totalItems;
            
            if (totalPages <= 1) {
                elements.paginationContainer.classList.add('hidden');
                return;
            }
            
            elements.paginationContainer.classList.remove('hidden');
            
            // 生成分页按钮
            const buttons = [];
            
            // 上一页
            if (navigation.showPrevious) {
                buttons.push(\`<button class="pagination-btn" onclick="goToPage(\${navigation.previousPage})"><i class="fas fa-chevron-left"></i></button>\`);
            }
            
            // 页码
            navigation.pages.forEach(page => {
                if (page.type === 'ellipsis') {
                    buttons.push('<span class="px-3 py-2 text-gray-500">...</span>');
                } else {
                    const activeClass = page.current ? 'active' : '';
                    buttons.push(\`<button class="pagination-btn \${activeClass}" onclick="goToPage(\${page.page})">\${page.page}</button>\`);
                }
            });
            
            // 下一页
            if (navigation.showNext) {
                buttons.push(\`<button class="pagination-btn" onclick="goToPage(\${navigation.nextPage})"><i class="fas fa-chevron-right"></i></button>\`);
            }
            
            elements.paginationNav.innerHTML = buttons.join('');
        }

        // 页面跳转
        function goToPage(page) {
            currentPage = page;
            loadSubscriptions();
        }

        // 工具函数
        function calculateDaysRemaining(nextDate) {
            const now = new Date();
            const expiry = new Date(nextDate);
            const diffTime = expiry - now;
            return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        }

        function getSubscriptionStatus(daysRemaining) {
            if (daysRemaining < 0) return '已过期';
            if (daysRemaining <= 7) return '即将到期';
            if (daysRemaining <= 30) return '即将到期';
            return '正常';
        }

        function getStatusClass(status) {
            switch (status) {
                case '正常': return 'status-active';
                case '即将到期': return 'status-expiring';
                case '已过期': return 'status-expired';
                default: return 'status-active';
            }
        }

        function formatDate(dateStr) {
            return new Date(dateStr).toLocaleDateString('zh-CN');
        }

        function formatPeriod(value, unit) {
            const unitMap = { day: '天', week: '周', month: '月', year: '年' };
            return \`每\${value || 1}\${unitMap[unit] || unit}\`;
        }

        function showLoadingState() {
            elements.loadingState.classList.remove('hidden');
            elements.subscriptionList.classList.add('hidden');
            elements.emptyState.classList.add('hidden');
        }

        function hideLoadingState() {
            elements.loadingState.classList.add('hidden');
            elements.subscriptionList.classList.remove('hidden');
        }

        function showEmptyState() {
            elements.subscriptionList.classList.add('hidden');
            elements.emptyState.classList.remove('hidden');
        }

        function showToast(message, type = 'info', duration = 3000) {
            const toast = document.createElement('div');
            toast.className = \`transform transition-all duration-300 ease-in-out bg-white rounded-lg shadow-lg border-l-4 p-4 max-w-md \${
                type === 'error' ? 'border-red-500' : 
                type === 'success' ? 'border-green-500' : 
                'border-blue-500'
            }\`;
            
            const iconClass = type === 'error' ? 'fa-exclamation-circle text-red-500' : 
                              type === 'success' ? 'fa-check-circle text-green-500' : 
                              'fa-info-circle text-blue-500';
            
            toast.innerHTML = \`
                <div class="flex items-center">
                    <i class="fas \${iconClass} mr-3"></i>
                    <span class="text-gray-700">\${message}</span>
                    <button class="ml-auto text-gray-400 hover:text-gray-600" onclick="this.parentElement.parentElement.remove()">
                        <i class="fas fa-times"></i>
                    </button>
                </div>
            \`;
            
            document.getElementById('toastContainer').appendChild(toast);
            setTimeout(() => toast.remove(), duration);
        }

        // 占位函数 - 实际功能需要进一步实现
        function updateFilterOptions(options) {}
        function updateStats(data) {}
        function updateActiveFilters() {}
        function updateSortIcon() {}
        function resetFilterControls() {}
        function loadSearchSuggestions(query) {}
        function hideSearchSuggestions() {}
        function selectAllCurrentPage() {}
        function clearSelection() {}
        function updateBulkActions() {}
        function editSubscription(id) {}
        function deleteSubscription(id) {}
    </script>
</body>
</html>`;
  }

  async getConfigHTML() {
    return '<!DOCTYPE html><html><head><title>系统配置</title></head><body><h1>系统配置</h1><p>功能开发中...</p></body></html>';
  }

  async getAnalyticsHTML() {
    return '<!DOCTYPE html><html><head><title>数据分析</title></head><body><h1>数据分析</h1><p>功能开发中...</p></body></html>';
  }
}

// 创建应用实例
const app = new SubsTrackerApp();

// 导出 Workers API
export default {
  async fetch(request, env, ctx) {
    return app.handleRequest(request, env, ctx);
  },

  async scheduled(event, env, ctx) {
    return app.handleScheduled(event, env, ctx);
  }
};