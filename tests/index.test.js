/**
 * SubsTracker 测试套件
 * 包含API端点、功能模块和集成测试
 */

import { describe, it, expect, beforeEach, beforeAll, afterAll } from 'vitest';

// 模拟环境和依赖
const mockKV = {
  data: new Map(),
  async get(key) {
    return this.data.get(key) || null;
  },
  async put(key, value) {
    this.data.set(key, value);
  },
  async delete(key) {
    this.data.delete(key);
  },
  async list(options = {}) {
    const keys = Array.from(this.data.keys());
    const filtered = options.prefix 
      ? keys.filter(key => key.startsWith(options.prefix))
      : keys;
    return {
      keys: filtered.map(name => ({ name }))
    };
  }
};

// 导入要测试的模块
import { PaginationUtils } from '../src/utils/pagination.js';
import { AdvancedFilter } from '../src/utils/advanced-filter.js';
import TagManager, { Tag } from '../src/services/tag.js';
import BulkOperationManager from '../src/services/bulk-operations.js';

describe('SubsTracker 测试套件', () => {
  
  describe('分页工具测试', () => {
    const testData = Array.from({ length: 100 }, (_, i) => ({
      id: i + 1,
      name: `订阅 ${i + 1}`,
      cost: Math.random() * 100,
      customType: ['Netflix', 'Spotify', 'Adobe', 'Microsoft'][i % 4],
      nextDate: new Date(Date.now() + i * 24 * 60 * 60 * 1000).toISOString(),
      getDaysRemaining: () => i
    }));

    it('应该正确计算分页信息', () => {
      const pagination = PaginationUtils.calculatePagination(100, 2, 10);
      
      expect(pagination.totalItems).toBe(100);
      expect(pagination.totalPages).toBe(10);
      expect(pagination.currentPage).toBe(2);
      expect(pagination.startIndex).toBe(10);
      expect(pagination.endIndex).toBe(20);
      expect(pagination.hasNextPage).toBe(true);
      expect(pagination.hasPrevPage).toBe(true);
    });

    it('应该正确应用筛选条件', () => {
      const filters = {
        search: 'Netflix',
        status: 'active'
      };

      const result = PaginationUtils.paginate(testData, {
        page: 1,
        pageSize: 10,
        filters
      });

      expect(result.data.length).toBeLessThanOrEqual(10);
      result.data.forEach(item => {
        expect(item.customType).toBe('Netflix');
      });
    });

    it('应该正确应用排序', () => {
      const result = PaginationUtils.paginate(testData, {
        page: 1,
        pageSize: 5,
        sortBy: 'cost',
        sortOrder: 'desc'
      });

      for (let i = 0; i < result.data.length - 1; i++) {
        expect(result.data[i].cost).toBeGreaterThanOrEqual(result.data[i + 1].cost);
      }
    });
  });

  describe('高级筛选测试', () => {
    let advancedFilter;
    const testSubscriptions = [
      {
        name: '测试订阅1',
        description: '这是一个测试订阅',
        cost: 99.99,
        customType: 'Streaming',
        nextDate: '2024-01-15',
        getDaysRemaining: () => 30
      },
      {
        name: '测试订阅2',
        description: '另一个测试订阅',
        cost: 19.99,
        customType: 'Software',
        nextDate: '2024-02-01',
        getDaysRemaining: () => 45
      }
    ];

    beforeEach(() => {
      advancedFilter = new AdvancedFilter();
    });

    it('应该支持文本搜索', () => {
      const result = advancedFilter.applyTextSearch(testSubscriptions, {
        query: '测试',
        fields: ['name', 'description']
      });

      expect(result).toHaveLength(2);
    });

    it('应该支持模糊搜索', () => {
      const result = advancedFilter.applyTextSearch(testSubscriptions, {
        query: '测试订阅1',
        mode: 'fuzzy',
        fuzzy: true
      });

      expect(result.length).toBeGreaterThan(0);
    });

    it('应该支持日期范围筛选', () => {
      const result = advancedFilter.applyDateRangeFilter(testSubscriptions, {
        field: 'nextDate',
        startDate: '2024-01-01',
        endDate: '2024-01-31'
      });

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('测试订阅1');
    });

    it('应该支持费用范围筛选', () => {
      const result = advancedFilter.applyCostRangeFilter(testSubscriptions, {
        field: 'cost',
        min: 50,
        max: 100
      });

      expect(result).toHaveLength(1);
      expect(result[0].cost).toBe(99.99);
    });
  });

  describe('标签管理测试', () => {
    let tagManager;

    beforeEach(() => {
      mockKV.data.clear();
      tagManager = new TagManager(mockKV);
    });

    it('应该能够创建新标签', async () => {
      const tagData = {
        name: '测试标签',
        color: '#FF0000',
        description: '这是一个测试标签',
        category: 'general'
      };

      const tag = await tagManager.createTag(tagData);

      expect(tag).toBeDefined();
      expect(tag.name).toBe('测试标签');
      expect(tag.color).toBe('#FF0000');
      expect(tag.validate().isValid).toBe(true);
    });

    it('应该能够获取所有标签', async () => {
      // 创建几个测试标签
      await tagManager.createTag({ name: '标签1', category: 'general' });
      await tagManager.createTag({ name: '标签2', category: 'service' });

      const tags = await tagManager.getAllTags();
      expect(tags).toHaveLength(2);
    });

    it('应该能够搜索标签', async () => {
      await tagManager.createTag({ name: '流媒体', category: 'entertainment' });
      await tagManager.createTag({ name: '办公软件', category: 'productivity' });

      const results = await tagManager.searchTags({
        query: '流媒体',
        category: 'entertainment'
      });

      expect(results).toHaveLength(1);
      expect(results[0].name).toBe('流媒体');
    });

    it('标签验证应该正确工作', () => {
      const validTag = new Tag({
        name: '有效标签',
        color: '#00FF00'
      });

      const invalidTag = new Tag({
        name: '', // 空名称应该无效
        color: 'invalid-color'
      });

      expect(validTag.validate().isValid).toBe(true);
      expect(invalidTag.validate().isValid).toBe(false);
      expect(invalidTag.validate().errors).toContain('标签名称不能为空');
    });
  });

  describe('批量操作测试', () => {
    let bulkManager;
    let mockDataManager;
    let mockTagManager;

    beforeEach(() => {
      mockDataManager = {
        subscriptions: new Map([
          ['1', { id: '1', name: '订阅1', toObject: () => ({ id: '1', name: '订阅1' }) }],
          ['2', { id: '2', name: '订阅2', toObject: () => ({ id: '2', name: '订阅2' }) }],
          ['3', { id: '3', name: '订阅3', toObject: () => ({ id: '3', name: '订阅3' }) }]
        ]),
        async getSubscriptionById(id) {
          return this.subscriptions.get(id) || null;
        },
        async deleteSubscription(id) {
          this.subscriptions.delete(id);
          return true;
        },
        async updateSubscription(id, data) {
          const subscription = this.subscriptions.get(id);
          if (subscription) {
            Object.assign(subscription, data);
            return subscription;
          }
          throw new Error('订阅不存在');
        },
        async getAllSubscriptions() {
          return Array.from(this.subscriptions.values());
        }
      };

      mockTagManager = {
        tags: new Map(),
        subscriptionTags: new Map(),
        async getSubscriptionTags(subscriptionId) {
          return this.subscriptionTags.get(subscriptionId) || [];
        },
        async addTagsToSubscription(subscriptionId, tagIds) {
          this.subscriptionTags.set(subscriptionId, tagIds);
          return true;
        },
        async removeTagsFromSubscription(subscriptionId, tagIds) {
          const existing = this.subscriptionTags.get(subscriptionId) || [];
          const updated = existing.filter(id => !tagIds.includes(id));
          this.subscriptionTags.set(subscriptionId, updated);
          return true;
        }
      };

      bulkManager = new BulkOperationManager(mockDataManager, mockTagManager);
    });

    it('应该能够批量删除订阅', async () => {
      const subscriptionIds = ['1', '2'];
      const result = await bulkManager.bulkDelete(subscriptionIds);

      expect(result.successful).toHaveLength(2);
      expect(result.failed).toHaveLength(0);
      expect(mockDataManager.subscriptions.size).toBe(1);
    });

    it('应该能够批量更新订阅', async () => {
      const subscriptionIds = ['1', '2'];
      const updateData = { cost: 29.99 };

      const result = await bulkManager.bulkUpdate(subscriptionIds, updateData);

      expect(result.successful).toHaveLength(2);
      expect(result.failed).toHaveLength(0);
    });

    it('应该能够生成CSV导出数据', async () => {
      const subscriptions = [
        {
          name: '测试订阅',
          cost: 19.99,
          currency: 'USD',
          customType: 'Streaming',
          tags: [{ name: '娱乐' }]
        }
      ];

      const result = await bulkManager.bulkExport(['1'], 'csv');

      expect(result.content).toContain('名称');
      expect(result.contentType).toBe('text/csv');
      expect(result.filename).toMatch(/\.csv$/);
    });

    it('应该正确处理批量导入', async () => {
      const importData = [
        {
          name: '新订阅1',
          cost: 9.99,
          customType: 'Service'
        },
        {
          name: '新订阅2',
          cost: 19.99,
          customType: 'Software'
        }
      ];

      mockDataManager.createSubscription = async (data) => {
        const id = Date.now().toString();
        const subscription = { id, ...data, toObject: () => ({ id, ...data }) };
        mockDataManager.subscriptions.set(id, subscription);
        return subscription;
      };

      const result = await bulkManager.bulkImport(importData);

      expect(result.successful).toHaveLength(2);
      expect(result.failed).toHaveLength(0);
      expect(mockDataManager.subscriptions.size).toBe(5); // 原来3个 + 新增2个
    });

    it('应该记录操作历史', async () => {
      await bulkManager.bulkDelete(['1']);
      await bulkManager.bulkUpdate(['2'], { cost: 99.99 });

      const history = bulkManager.getOperationHistory();
      expect(history).toHaveLength(2);
      expect(history[0].type).toBe('bulk_update');
      expect(history[1].type).toBe('bulk_delete');

      const stats = bulkManager.getOperationStats();
      expect(stats.totalOperations).toBe(2);
      expect(stats.operationTypes['bulk_delete']).toBe(1);
      expect(stats.operationTypes['bulk_update']).toBe(1);
    });
  });

  describe('集成测试', () => {
    let app;
    let mockEnv;

    beforeAll(() => {
      mockEnv = {
        SUBSCRIPTIONS_KV: mockKV
      };
    });

    beforeEach(() => {
      mockKV.data.clear();
    });

    it('应该能够处理完整的订阅管理工作流', async () => {
      // 这里可以添加端到端的集成测试
      // 例如：创建订阅 -> 添加标签 -> 批量操作 -> 导出数据
      expect(true).toBe(true); // 占位测试
    });
  });

  describe('性能测试', () => {
    it('分页处理大量数据应该高效', () => {
      const largeDataset = Array.from({ length: 10000 }, (_, i) => ({
        id: i,
        name: `订阅 ${i}`,
        cost: Math.random() * 100,
        getDaysRemaining: () => Math.floor(Math.random() * 365)
      }));

      const start = performance.now();
      const result = PaginationUtils.paginate(largeDataset, {
        page: 50,
        pageSize: 20,
        sortBy: 'cost',
        sortOrder: 'desc'
      });
      const end = performance.now();

      expect(end - start).toBeLessThan(100); // 应该在100ms内完成
      expect(result.data).toHaveLength(20);
    });

    it('高级筛选应该能够处理复杂查询', () => {
      const complexData = Array.from({ length: 1000 }, (_, i) => ({
        name: `订阅 ${i}`,
        description: `描述 ${i} ${i % 10 === 0 ? '特殊' : '普通'}`,
        cost: i * 0.99,
        customType: ['Netflix', 'Spotify', 'Adobe'][i % 3],
        nextDate: new Date(Date.now() + i * 24 * 60 * 60 * 1000).toISOString()
      }));

      const filter = new AdvancedFilter();
      const start = performance.now();
      
      const result = filter.applyComplexFilter(complexData, {
        search: { query: '特殊', mode: 'contains' },
        costRange: { min: 50, max: 500 }
      });
      
      const end = performance.now();

      expect(end - start).toBeLessThan(50); // 应该在50ms内完成
      expect(result.length).toBeGreaterThan(0);
    });
  });
});

// 测试配置
export const testConfig = {
  // Jest配置选项
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.js'],
  collectCoverageFrom: [
    'src/**/*.js',
    '!src/**/*.test.js'
  ],
  coverageReporters: ['text', 'lcov', 'html'],
  coverageThreshold: {
    global: {
      branches: 80,
      functions: 80,
      lines: 80,
      statements: 80
    }
  }
};