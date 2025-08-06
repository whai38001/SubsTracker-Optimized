/**
 * 批量操作工具类
 * 提供订阅批量管理功能
 */
import { createLogger } from '../utils/logger.js';

const bulkLogger = createLogger('BulkOperations');

/**
 * 批量操作管理器
 */
export class BulkOperationManager {
    constructor(dataManager, tagManager) {
        this.dataManager = dataManager;
        this.tagManager = tagManager;
        this.operationHistory = [];
    }

    /**
     * 批量删除订阅
     * @param {Array} subscriptionIds 订阅ID列表
     * @returns {Object} 操作结果
     */
    async bulkDelete(subscriptionIds) {
        try {
            const results = {
                successful: [],
                failed: [],
                total: subscriptionIds.length
            };

            bulkLogger.info('开始批量删除订阅', { count: subscriptionIds.length });

            for (const id of subscriptionIds) {
                try {
                    // 获取订阅信息用于记录
                    const subscription = await this.dataManager.getSubscriptionById(id);
                    if (!subscription) {
                        results.failed.push({ id, error: '订阅不存在' });
                        continue;
                    }

                    // 删除订阅关联的标签
                    await this.tagManager.removeTagsFromSubscription(id, 
                        (await this.tagManager.getSubscriptionTags(id)).map(tag => tag.id)
                    );

                    // 删除订阅
                    await this.dataManager.deleteSubscription(id);
                    results.successful.push({
                        id,
                        name: subscription.name,
                        type: subscription.customType
                    });
                } catch (error) {
                    results.failed.push({ id, error: error.message });
                    bulkLogger.error('删除订阅失败', { id, error: error.message });
                }
            }

            // 记录操作历史
            this.recordOperation({
                type: 'bulk_delete',
                itemCount: results.successful.length,
                details: results
            });

            bulkLogger.info('批量删除完成', {
                successful: results.successful.length,
                failed: results.failed.length
            });

            return results;
        } catch (error) {
            bulkLogger.error('批量删除失败', { error: error.message });
            throw error;
        }
    }

    /**
     * 批量更新订阅
     * @param {Array} subscriptionIds 订阅ID列表
     * @param {Object} updateData 更新数据
     * @returns {Object} 操作结果
     */
    async bulkUpdate(subscriptionIds, updateData) {
        try {
            const results = {
                successful: [],
                failed: [],
                total: subscriptionIds.length
            };

            bulkLogger.info('开始批量更新订阅', { 
                count: subscriptionIds.length,
                updateFields: Object.keys(updateData)
            });

            for (const id of subscriptionIds) {
                try {
                    const subscription = await this.dataManager.getSubscriptionById(id);
                    if (!subscription) {
                        results.failed.push({ id, error: '订阅不存在' });
                        continue;
                    }

                    // 应用更新
                    const updatedSubscription = await this.dataManager.updateSubscription(id, updateData);
                    results.successful.push({
                        id,
                        name: subscription.name,
                        updatedFields: Object.keys(updateData)
                    });
                } catch (error) {
                    results.failed.push({ id, error: error.message });
                    bulkLogger.error('更新订阅失败', { id, error: error.message });
                }
            }

            // 记录操作历史
            this.recordOperation({
                type: 'bulk_update',
                itemCount: results.successful.length,
                updateData,
                details: results
            });

            bulkLogger.info('批量更新完成', {
                successful: results.successful.length,
                failed: results.failed.length
            });

            return results;
        } catch (error) {
            bulkLogger.error('批量更新失败', { error: error.message });
            throw error;
        }
    }

    /**
     * 批量添加标签
     * @param {Array} subscriptionIds 订阅ID列表
     * @param {Array} tagIds 标签ID列表
     * @returns {Object} 操作结果
     */
    async bulkAddTags(subscriptionIds, tagIds) {
        try {
            const results = {
                successful: [],
                failed: [],
                total: subscriptionIds.length
            };

            bulkLogger.info('开始批量添加标签', {
                subscriptionCount: subscriptionIds.length,
                tagCount: tagIds.length
            });

            for (const id of subscriptionIds) {
                try {
                    await this.tagManager.addTagsToSubscription(id, tagIds);
                    const updatedTags = await this.tagManager.getSubscriptionTags(id);
                    results.successful.push({
                        id,
                        addedTags: tagIds.length,
                        totalTags: updatedTags.length
                    });
                } catch (error) {
                    results.failed.push({ id, error: error.message });
                    bulkLogger.error('添加标签失败', { id, error: error.message });
                }
            }

            // 记录操作历史
            this.recordOperation({
                type: 'bulk_add_tags',
                itemCount: results.successful.length,
                tagIds,
                details: results
            });

            return results;
        } catch (error) {
            bulkLogger.error('批量添加标签失败', { error: error.message });
            throw error;
        }
    }

    /**
     * 批量移除标签
     * @param {Array} subscriptionIds 订阅ID列表
     * @param {Array} tagIds 标签ID列表
     * @returns {Object} 操作结果
     */
    async bulkRemoveTags(subscriptionIds, tagIds) {
        try {
            const results = {
                successful: [],
                failed: [],
                total: subscriptionIds.length
            };

            bulkLogger.info('开始批量移除标签', {
                subscriptionCount: subscriptionIds.length,
                tagCount: tagIds.length
            });

            for (const id of subscriptionIds) {
                try {
                    await this.tagManager.removeTagsFromSubscription(id, tagIds);
                    const remainingTags = await this.tagManager.getSubscriptionTags(id);
                    results.successful.push({
                        id,
                        removedTags: tagIds.length,
                        remainingTags: remainingTags.length
                    });
                } catch (error) {
                    results.failed.push({ id, error: error.message });
                    bulkLogger.error('移除标签失败', { id, error: error.message });
                }
            }

            // 记录操作历史
            this.recordOperation({
                type: 'bulk_remove_tags',
                itemCount: results.successful.length,
                tagIds,
                details: results
            });

            return results;
        } catch (error) {
            bulkLogger.error('批量移除标签失败', { error: error.message });
            throw error;
        }
    }

    /**
     * 批量导出订阅
     * @param {Array} subscriptionIds 订阅ID列表
     * @param {string} format 导出格式 (json, csv)
     * @param {Object} options 导出选项
     * @returns {Object} 导出结果
     */
    async bulkExport(subscriptionIds, format = 'json', options = {}) {
        try {
            const subscriptions = [];
            const failed = [];

            bulkLogger.info('开始批量导出订阅', {
                count: subscriptionIds.length,
                format
            });

            // 获取订阅数据
            for (const id of subscriptionIds) {
                try {
                    const subscription = await this.dataManager.getSubscriptionById(id);
                    if (subscription) {
                        // 获取标签信息
                        const tags = await this.tagManager.getSubscriptionTags(id);
                        const exportData = {
                            ...subscription.toObject(),
                            tags: tags.map(tag => ({
                                id: tag.id,
                                name: tag.name,
                                color: tag.color,
                                category: tag.category
                            }))
                        };
                        subscriptions.push(exportData);
                    } else {
                        failed.push({ id, error: '订阅不存在' });
                    }
                } catch (error) {
                    failed.push({ id, error: error.message });
                }
            }

            // 生成导出内容
            let exportContent;
            let contentType;
            let fileExtension;

            if (format === 'csv') {
                exportContent = this.generateCSV(subscriptions, options);
                contentType = 'text/csv';
                fileExtension = 'csv';
            } else {
                exportContent = JSON.stringify({
                    exportTime: new Date().toISOString(),
                    version: '2.0.0',
                    count: subscriptions.length,
                    subscriptions
                }, null, 2);
                contentType = 'application/json';
                fileExtension = 'json';
            }

            // 记录操作历史
            this.recordOperation({
                type: 'bulk_export',
                itemCount: subscriptions.length,
                format,
                options
            });

            bulkLogger.info('批量导出完成', {
                successful: subscriptions.length,
                failed: failed.length,
                format
            });

            return {
                successful: subscriptions.length,
                failed,
                content: exportContent,
                contentType,
                filename: `subscriptions_export_${new Date().toISOString().split('T')[0]}.${fileExtension}`
            };
        } catch (error) {
            bulkLogger.error('批量导出失败', { error: error.message });
            throw error;
        }
    }

    /**
     * 批量导入订阅
     * @param {Array} subscriptionData 订阅数据列表
     * @param {Object} options 导入选项
     * @returns {Object} 导入结果
     */
    async bulkImport(subscriptionData, options = {}) {
        try {
            const results = {
                successful: [],
                failed: [],
                duplicates: [],
                total: subscriptionData.length
            };

            const { 
                skipDuplicates = true, 
                updateDuplicates = false,
                importTags = true 
            } = options;

            bulkLogger.info('开始批量导入订阅', {
                count: subscriptionData.length,
                options
            });

            for (const subData of subscriptionData) {
                try {
                    // 检查重复
                    const existingSubscriptions = await this.dataManager.getAllSubscriptions();
                    const duplicate = existingSubscriptions.find(s => 
                        s.name === subData.name && s.description === subData.description
                    );

                    if (duplicate) {
                        if (skipDuplicates && !updateDuplicates) {
                            results.duplicates.push({
                                name: subData.name,
                                reason: '订阅已存在'
                            });
                            continue;
                        } else if (updateDuplicates) {
                            // 更新现有订阅
                            const { tags, ...updateData } = subData;
                            await this.dataManager.updateSubscription(duplicate.id, updateData);
                            
                            // 处理标签
                            if (importTags && tags) {
                                await this.importSubscriptionTags(duplicate.id, tags);
                            }

                            results.successful.push({
                                id: duplicate.id,
                                name: subData.name,
                                action: 'updated'
                            });
                            continue;
                        }
                    }

                    // 创建新订阅
                    const { tags, ...subscriptionFields } = subData;
                    const newSubscription = await this.dataManager.createSubscription(subscriptionFields);
                    
                    // 处理标签
                    if (importTags && tags) {
                        await this.importSubscriptionTags(newSubscription.id, tags);
                    }

                    results.successful.push({
                        id: newSubscription.id,
                        name: subData.name,
                        action: 'created'
                    });

                } catch (error) {
                    results.failed.push({
                        name: subData.name || 'Unknown',
                        error: error.message
                    });
                    bulkLogger.error('导入订阅失败', { name: subData.name, error: error.message });
                }
            }

            // 记录操作历史
            this.recordOperation({
                type: 'bulk_import',
                itemCount: results.successful.length,
                options,
                details: results
            });

            bulkLogger.info('批量导入完成', {
                successful: results.successful.length,
                failed: results.failed.length,
                duplicates: results.duplicates.length
            });

            return results;
        } catch (error) {
            bulkLogger.error('批量导入失败', { error: error.message });
            throw error;
        }
    }

    /**
     * 导入订阅标签
     */
    async importSubscriptionTags(subscriptionId, tags) {
        const tagIds = [];
        
        for (const tagData of tags) {
            try {
                // 查找或创建标签
                const existingTags = await this.tagManager.getAllTags();
                let tag = existingTags.find(t => t.name === tagData.name);
                
                if (!tag) {
                    tag = await this.tagManager.createTag({
                        name: tagData.name,
                        color: tagData.color || this.tagManager.getRandomColor(),
                        category: tagData.category || 'general'
                    });
                }
                
                tagIds.push(tag.id);
            } catch (error) {
                bulkLogger.warn('创建标签失败', { tagName: tagData.name, error: error.message });
            }
        }
        
        if (tagIds.length > 0) {
            await this.tagManager.addTagsToSubscription(subscriptionId, tagIds);
        }
    }

    /**
     * 生成CSV格式数据
     */
    generateCSV(subscriptions, options = {}) {
        const {
            includeHeaders = true,
            delimiter = ',',
            includeTags = true
        } = options;

        const headers = [
            '名称', '描述', '费用', '货币', '周期值', '周期单位',
            '下次付费日期', '类型', '状态', '自动续费', '农历',
            '备注', '创建时间', '更新时间'
        ];

        if (includeTags) {
            headers.push('标签');
        }

        let csv = '';

        if (includeHeaders) {
            csv += headers.join(delimiter) + '\n';
        }

        for (const sub of subscriptions) {
            const row = [
                this.escapeCsvField(sub.name || ''),
                this.escapeCsvField(sub.description || ''),
                sub.cost || 0,
                sub.currency || 'CNY',
                sub.periodValue || 1,
                sub.periodUnit || 'month',
                sub.nextDate || '',
                this.escapeCsvField(sub.customType || ''),
                sub.status || 'active',
                sub.autoRenew ? 'Yes' : 'No',
                sub.isLunar ? 'Yes' : 'No',
                this.escapeCsvField(sub.notes || ''),
                sub.createdAt || '',
                sub.updatedAt || ''
            ];

            if (includeTags) {
                const tagNames = sub.tags ? sub.tags.map(tag => tag.name).join(';') : '';
                row.push(this.escapeCsvField(tagNames));
            }

            csv += row.join(delimiter) + '\n';
        }

        return csv;
    }

    /**
     * CSV字段转义
     */
    escapeCsvField(field) {
        const str = String(field);
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
            return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
    }

    /**
     * 获取操作历史
     */
    getOperationHistory(limit = 20) {
        return this.operationHistory
            .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
            .slice(0, limit);
    }

    /**
     * 记录操作历史
     */
    recordOperation(operation) {
        this.operationHistory.unshift({
            ...operation,
            timestamp: new Date().toISOString(),
            id: Date.now() + Math.random().toString(36).substr(2, 9)
        });

        // 保持历史记录不超过100条
        if (this.operationHistory.length > 100) {
            this.operationHistory = this.operationHistory.slice(0, 100);
        }
    }

    /**
     * 清空操作历史
     */
    clearHistory() {
        this.operationHistory = [];
        bulkLogger.info('操作历史已清空');
    }

    /**
     * 获取操作统计
     */
    getOperationStats() {
        const stats = {
            totalOperations: this.operationHistory.length,
            operationTypes: {},
            recentActivity: this.operationHistory.slice(0, 5),
            totalItemsProcessed: 0
        };

        this.operationHistory.forEach(op => {
            stats.operationTypes[op.type] = (stats.operationTypes[op.type] || 0) + 1;
            stats.totalItemsProcessed += op.itemCount || 0;
        });

        return stats;
    }
}

export default BulkOperationManager;