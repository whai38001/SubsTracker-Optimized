/**
 * 订阅标签和分类系统
 * 提供灵活的标签管理和分类功能
 */
import { createLogger } from '../utils/logger.js';

const tagLogger = createLogger('TagSystem');

/**
 * 标签管理器类
 */
export class TagManager {
    constructor(storage) {
        this.storage = storage;
        this.tagCache = new Map();
        this.categoryCache = new Map();
    }

    /**
     * 创建新标签
     * @param {Object} tagData 标签数据
     * @returns {Object} 创建的标签
     */
    async createTag(tagData) {
        try {
            const tag = new Tag({
                id: this.generateTagId(),
                name: tagData.name,
                color: tagData.color || this.getRandomColor(),
                description: tagData.description || '',
                category: tagData.category || 'general',
                icon: tagData.icon || 'fas fa-tag',
                createdAt: new Date().toISOString(),
                usageCount: 0
            });

            const validation = tag.validate();
            if (!validation.isValid) {
                throw new Error(`标签验证失败: ${validation.errors.join(', ')}`);
            }

            await this.storage.put(`tag:${tag.id}`, JSON.stringify(tag.toObject()));
            this.tagCache.set(tag.id, tag);

            tagLogger.info('标签创建成功', { tagId: tag.id, name: tag.name });
            return tag;
        } catch (error) {
            tagLogger.error('标签创建失败', { error: error.message });
            throw error;
        }
    }

    /**
     * 获取所有标签
     * @returns {Array} 标签列表
     */
    async getAllTags() {
        try {
            const tags = [];
            const tagKeys = await this.storage.list({ prefix: 'tag:' });

            for (const key of tagKeys.keys) {
                const tagData = await this.storage.get(key.name);
                if (tagData) {
                    const tag = new Tag(JSON.parse(tagData));
                    tags.push(tag);
                    this.tagCache.set(tag.id, tag);
                }
            }

            return tags.sort((a, b) => b.usageCount - a.usageCount);
        } catch (error) {
            tagLogger.error('获取标签列表失败', { error: error.message });
            return [];
        }
    }

    /**
     * 根据ID获取标签
     * @param {string} tagId 标签ID
     * @returns {Object|null} 标签对象
     */
    async getTagById(tagId) {
        try {
            if (this.tagCache.has(tagId)) {
                return this.tagCache.get(tagId);
            }

            const tagData = await this.storage.get(`tag:${tagId}`);
            if (tagData) {
                const tag = new Tag(JSON.parse(tagData));
                this.tagCache.set(tagId, tag);
                return tag;
            }

            return null;
        } catch (error) {
            tagLogger.error('获取标签失败', { tagId, error: error.message });
            return null;
        }
    }

    /**
     * 更新标签
     * @param {string} tagId 标签ID
     * @param {Object} updateData 更新数据
     * @returns {Object} 更新后的标签
     */
    async updateTag(tagId, updateData) {
        try {
            const tag = await this.getTagById(tagId);
            if (!tag) {
                throw new Error('标签不存在');
            }

            // 更新字段
            Object.keys(updateData).forEach(key => {
                if (updateData[key] !== undefined && key !== 'id' && key !== 'createdAt') {
                    tag[key] = updateData[key];
                }
            });

            tag.updatedAt = new Date().toISOString();

            const validation = tag.validate();
            if (!validation.isValid) {
                throw new Error(`标签验证失败: ${validation.errors.join(', ')}`);
            }

            await this.storage.put(`tag:${tagId}`, JSON.stringify(tag.toObject()));
            this.tagCache.set(tagId, tag);

            tagLogger.info('标签更新成功', { tagId, updates: Object.keys(updateData) });
            return tag;
        } catch (error) {
            tagLogger.error('标签更新失败', { tagId, error: error.message });
            throw error;
        }
    }

    /**
     * 删除标签
     * @param {string} tagId 标签ID
     * @returns {boolean} 删除结果
     */
    async deleteTag(tagId) {
        try {
            const tag = await this.getTagById(tagId);
            if (!tag) {
                throw new Error('标签不存在');
            }

            // 检查是否有订阅使用此标签
            const subscriptions = await this.getSubscriptionsByTag(tagId);
            if (subscriptions.length > 0) {
                throw new Error(`无法删除标签，有 ${subscriptions.length} 个订阅正在使用此标签`);
            }

            await this.storage.delete(`tag:${tagId}`);
            this.tagCache.delete(tagId);

            tagLogger.info('标签删除成功', { tagId, name: tag.name });
            return true;
        } catch (error) {
            tagLogger.error('标签删除失败', { tagId, error: error.message });
            throw error;
        }
    }

    /**
     * 为订阅添加标签
     * @param {string} subscriptionId 订阅ID
     * @param {Array} tagIds 标签ID列表
     * @returns {boolean} 操作结果
     */
    async addTagsToSubscription(subscriptionId, tagIds) {
        try {
            // 验证标签存在
            const validTagIds = [];
            for (const tagId of tagIds) {
                const tag = await this.getTagById(tagId);
                if (tag) {
                    validTagIds.push(tagId);
                    // 增加使用次数
                    tag.usageCount = (tag.usageCount || 0) + 1;
                    await this.updateTag(tagId, { usageCount: tag.usageCount });
                }
            }

            // 存储订阅标签关联
            const relationKey = `subscription_tags:${subscriptionId}`;
            await this.storage.put(relationKey, JSON.stringify(validTagIds));

            tagLogger.info('订阅标签添加成功', { subscriptionId, tagIds: validTagIds });
            return true;
        } catch (error) {
            tagLogger.error('添加订阅标签失败', { subscriptionId, tagIds, error: error.message });
            throw error;
        }
    }

    /**
     * 从订阅移除标签
     * @param {string} subscriptionId 订阅ID
     * @param {Array} tagIds 要移除的标签ID列表
     * @returns {boolean} 操作结果
     */
    async removeTagsFromSubscription(subscriptionId, tagIds) {
        try {
            const relationKey = `subscription_tags:${subscriptionId}`;
            const existingTagsData = await this.storage.get(relationKey);
            
            if (!existingTagsData) {
                return true; // 没有标签可移除
            }

            const existingTags = JSON.parse(existingTagsData);
            const updatedTags = existingTags.filter(tagId => !tagIds.includes(tagId));

            // 减少被移除标签的使用次数
            for (const tagId of tagIds) {
                if (existingTags.includes(tagId)) {
                    const tag = await this.getTagById(tagId);
                    if (tag && tag.usageCount > 0) {
                        tag.usageCount = tag.usageCount - 1;
                        await this.updateTag(tagId, { usageCount: tag.usageCount });
                    }
                }
            }

            if (updatedTags.length > 0) {
                await this.storage.put(relationKey, JSON.stringify(updatedTags));
            } else {
                await this.storage.delete(relationKey);
            }

            tagLogger.info('订阅标签移除成功', { subscriptionId, tagIds });
            return true;
        } catch (error) {
            tagLogger.error('移除订阅标签失败', { subscriptionId, tagIds, error: error.message });
            throw error;
        }
    }

    /**
     * 获取订阅的标签
     * @param {string} subscriptionId 订阅ID
     * @returns {Array} 标签列表
     */
    async getSubscriptionTags(subscriptionId) {
        try {
            const relationKey = `subscription_tags:${subscriptionId}`;
            const tagIdsData = await this.storage.get(relationKey);
            
            if (!tagIdsData) {
                return [];
            }

            const tagIds = JSON.parse(tagIdsData);
            const tags = [];

            for (const tagId of tagIds) {
                const tag = await this.getTagById(tagId);
                if (tag) {
                    tags.push(tag);
                }
            }

            return tags;
        } catch (error) {
            tagLogger.error('获取订阅标签失败', { subscriptionId, error: error.message });
            return [];
        }
    }

    /**
     * 根据标签获取订阅
     * @param {string} tagId 标签ID
     * @returns {Array} 订阅ID列表
     */
    async getSubscriptionsByTag(tagId) {
        try {
            const subscriptions = [];
            const relationKeys = await this.storage.list({ prefix: 'subscription_tags:' });

            for (const key of relationKeys.keys) {
                const tagIdsData = await this.storage.get(key.name);
                if (tagIdsData) {
                    const tagIds = JSON.parse(tagIdsData);
                    if (tagIds.includes(tagId)) {
                        const subscriptionId = key.name.replace('subscription_tags:', '');
                        subscriptions.push(subscriptionId);
                    }
                }
            }

            return subscriptions;
        } catch (error) {
            tagLogger.error('根据标签获取订阅失败', { tagId, error: error.message });
            return [];
        }
    }

    /**
     * 搜索标签
     * @param {Object} searchOptions 搜索选项
     * @returns {Array} 匹配的标签
     */
    async searchTags(searchOptions) {
        try {
            const { query, category, minUsageCount = 0, maxResults = 50 } = searchOptions;
            const allTags = await this.getAllTags();

            let filteredTags = allTags;

            // 按查询词筛选
            if (query) {
                const queryLower = query.toLowerCase();
                filteredTags = filteredTags.filter(tag => 
                    tag.name.toLowerCase().includes(queryLower) ||
                    (tag.description && tag.description.toLowerCase().includes(queryLower))
                );
            }

            // 按分类筛选
            if (category && category !== 'all') {
                filteredTags = filteredTags.filter(tag => tag.category === category);
            }

            // 按使用次数筛选
            if (minUsageCount > 0) {
                filteredTags = filteredTags.filter(tag => tag.usageCount >= minUsageCount);
            }

            return filteredTags.slice(0, maxResults);
        } catch (error) {
            tagLogger.error('标签搜索失败', { searchOptions, error: error.message });
            return [];
        }
    }

    /**
     * 获取标签统计信息
     * @returns {Object} 统计信息
     */
    async getTagStats() {
        try {
            const allTags = await this.getAllTags();
            const categoryStats = {};
            let totalUsage = 0;

            allTags.forEach(tag => {
                // 分类统计
                if (!categoryStats[tag.category]) {
                    categoryStats[tag.category] = { count: 0, usage: 0 };
                }
                categoryStats[tag.category].count++;
                categoryStats[tag.category].usage += tag.usageCount;
                totalUsage += tag.usageCount;
            });

            // 获取最受欢迎的标签
            const popularTags = allTags
                .filter(tag => tag.usageCount > 0)
                .sort((a, b) => b.usageCount - a.usageCount)
                .slice(0, 10);

            return {
                totalTags: allTags.length,
                totalUsage,
                categoryStats,
                popularTags: popularTags.map(tag => ({
                    id: tag.id,
                    name: tag.name,
                    usageCount: tag.usageCount,
                    color: tag.color
                })),
                averageUsage: allTags.length > 0 ? totalUsage / allTags.length : 0
            };
        } catch (error) {
            tagLogger.error('获取标签统计失败', { error: error.message });
            return {
                totalTags: 0,
                totalUsage: 0,
                categoryStats: {},
                popularTags: [],
                averageUsage: 0
            };
        }
    }

    /**
     * 批量导入标签
     * @param {Array} tagsData 标签数据列表
     * @returns {Object} 导入结果
     */
    async importTags(tagsData) {
        try {
            const results = {
                successful: [],
                failed: [],
                duplicates: []
            };

            for (const tagData of tagsData) {
                try {
                    // 检查是否已存在同名标签
                    const existingTags = await this.getAllTags();
                    const duplicate = existingTags.find(t => t.name === tagData.name);
                    
                    if (duplicate) {
                        results.duplicates.push({
                            name: tagData.name,
                            reason: '标签名称已存在'
                        });
                        continue;
                    }

                    const tag = await this.createTag(tagData);
                    results.successful.push(tag.toObject());
                } catch (error) {
                    results.failed.push({
                        name: tagData.name,
                        error: error.message
                    });
                }
            }

            tagLogger.info('标签批量导入完成', {
                total: tagsData.length,
                successful: results.successful.length,
                failed: results.failed.length,
                duplicates: results.duplicates.length
            });

            return results;
        } catch (error) {
            tagLogger.error('标签批量导入失败', { error: error.message });
            throw error;
        }
    }

    /**
     * 生成随机颜色
     * @returns {string} 颜色值
     */
    getRandomColor() {
        const colors = [
            '#3B82F6', '#EF4444', '#10B981', '#F59E0B', '#8B5CF6',
            '#06B6D4', '#84CC16', '#F97316', '#EC4899', '#6B7280'
        ];
        return colors[Math.floor(Math.random() * colors.length)];
    }

    /**
     * 生成标签ID
     * @returns {string} 标签ID
     */
    generateTagId() {
        return 'tag_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    /**
     * 清理缓存
     */
    clearCache() {
        this.tagCache.clear();
        this.categoryCache.clear();
    }
}

/**
 * 标签类
 */
export class Tag {
    constructor(data = {}) {
        this.id = data.id || '';
        this.name = data.name || '';
        this.color = data.color || '#3B82F6';
        this.description = data.description || '';
        this.category = data.category || 'general';
        this.icon = data.icon || 'fas fa-tag';
        this.createdAt = data.createdAt || new Date().toISOString();
        this.updatedAt = data.updatedAt || null;
        this.usageCount = data.usageCount || 0;
    }

    /**
     * 验证标签数据
     * @returns {Object} 验证结果
     */
    validate() {
        const errors = [];

        if (!this.name || this.name.trim().length === 0) {
            errors.push('标签名称不能为空');
        }

        if (this.name.length > 50) {
            errors.push('标签名称不能超过50个字符');
        }

        if (this.description && this.description.length > 200) {
            errors.push('标签描述不能超过200个字符');
        }

        if (!this.color.match(/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/)) {
            errors.push('颜色格式不正确');
        }

        if (typeof this.usageCount !== 'number' || this.usageCount < 0) {
            errors.push('使用次数必须是非负数');
        }

        return {
            isValid: errors.length === 0,
            errors
        };
    }

    /**
     * 转换为对象
     * @returns {Object} 标签对象
     */
    toObject() {
        return {
            id: this.id,
            name: this.name,
            color: this.color,
            description: this.description,
            category: this.category,
            icon: this.icon,
            createdAt: this.createdAt,
            updatedAt: this.updatedAt,
            usageCount: this.usageCount
        };
    }
}

/**
 * 分类管理器
 */
export class CategoryManager {
    constructor() {
        this.predefinedCategories = [
            { id: 'general', name: '通用', icon: 'fas fa-folder', description: '通用标签' },
            { id: 'service', name: '服务', icon: 'fas fa-cloud', description: '各种在线服务' },
            { id: 'entertainment', name: '娱乐', icon: 'fas fa-gamepad', description: '娱乐相关' },
            { id: 'productivity', name: '效率工具', icon: 'fas fa-tools', description: '提高工作效率的工具' },
            { id: 'education', name: '教育', icon: 'fas fa-graduation-cap', description: '学习和教育' },
            { id: 'finance', name: '金融', icon: 'fas fa-chart-line', description: '金融和投资' },
            { id: 'health', name: '健康', icon: 'fas fa-heartbeat', description: '健康和医疗' },
            { id: 'business', name: '商业', icon: 'fas fa-briefcase', description: '商业和企业' }
        ];
    }

    /**
     * 获取所有分类
     * @returns {Array} 分类列表
     */
    getAllCategories() {
        return this.predefinedCategories;
    }

    /**
     * 根据ID获取分类
     * @param {string} categoryId 分类ID
     * @returns {Object|null} 分类对象
     */
    getCategoryById(categoryId) {
        return this.predefinedCategories.find(cat => cat.id === categoryId) || null;
    }

    /**
     * 验证分类是否存在
     * @param {string} categoryId 分类ID
     * @returns {boolean} 是否存在
     */
    isValidCategory(categoryId) {
        return this.predefinedCategories.some(cat => cat.id === categoryId);
    }
}

export default TagManager;