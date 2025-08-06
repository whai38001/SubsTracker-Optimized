/**
 * 高级筛选和搜索工具类
 * 提供复杂的筛选条件组合和智能搜索功能
 */
import { createLogger } from './logger.js';

const filterLogger = createLogger('AdvancedFilter');

/**
 * 高级筛选器类
 */
export class AdvancedFilter {
    constructor() {
        this.filterHistory = [];
        this.savedFilters = new Map();
    }

    /**
     * 创建复杂筛选条件
     * @param {Array} items 数据项
     * @param {Object} conditions 筛选条件
     * @returns {Array} 筛选结果
     */
    applyComplexFilter(items, conditions) {
        try {
            let result = [...items];

            // 文本搜索（支持多种匹配模式）
            if (conditions.search) {
                result = this.applyTextSearch(result, conditions.search);
            }

            // 日期范围筛选
            if (conditions.dateRange) {
                result = this.applyDateRangeFilter(result, conditions.dateRange);
            }

            // 数值范围筛选
            if (conditions.costRange) {
                result = this.applyCostRangeFilter(result, conditions.costRange);
            }

            // 多选筛选
            if (conditions.multiSelect) {
                result = this.applyMultiSelectFilter(result, conditions.multiSelect);
            }

            // 自定义条件筛选
            if (conditions.custom) {
                result = this.applyCustomFilter(result, conditions.custom);
            }

            // 记录筛选历史
            this.addToHistory(conditions, result.length, items.length);

            filterLogger.debug('复杂筛选完成', {
                originalCount: items.length,
                filteredCount: result.length,
                conditions
            });

            return result;
        } catch (error) {
            filterLogger.error('复杂筛选失败', { error: error.message });
            return items;
        }
    }

    /**
     * 智能文本搜索
     * @param {Array} items 数据项
     * @param {Object} searchConfig 搜索配置
     * @returns {Array} 搜索结果
     */
    applyTextSearch(items, searchConfig) {
        const {
            query,
            fields = ['name', 'description', 'notes', 'customType'],
            mode = 'contains', // contains, startsWith, endsWith, exact, regex
            caseSensitive = false,
            fuzzy = false
        } = searchConfig;

        if (!query) return items;

        const searchTerm = caseSensitive ? query : query.toLowerCase();

        return items.filter(item => {
            const searchableText = this.extractSearchableText(item, fields, caseSensitive);
            
            switch (mode) {
                case 'startsWith':
                    return searchableText.some(text => text.startsWith(searchTerm));
                case 'endsWith':
                    return searchableText.some(text => text.endsWith(searchTerm));
                case 'exact':
                    return searchableText.some(text => text === searchTerm);
                case 'regex':
                    try {
                        const regex = new RegExp(searchTerm, caseSensitive ? 'g' : 'gi');
                        return searchableText.some(text => regex.test(text));
                    } catch {
                        return false;
                    }
                case 'fuzzy':
                    return fuzzy ? 
                        searchableText.some(text => this.fuzzyMatch(text, searchTerm)) :
                        searchableText.some(text => text.includes(searchTerm));
                case 'contains':
                default:
                    return searchableText.some(text => text.includes(searchTerm));
            }
        });
    }

    /**
     * 提取可搜索文本
     */
    extractSearchableText(item, fields, caseSensitive) {
        return fields.map(field => {
            const value = this.getNestedValue(item, field);
            if (value === null || value === undefined) return '';
            const text = String(value);
            return caseSensitive ? text : text.toLowerCase();
        }).filter(text => text.length > 0);
    }

    /**
     * 获取嵌套属性值
     */
    getNestedValue(obj, path) {
        return path.split('.').reduce((current, key) => 
            current && current[key] !== undefined ? current[key] : null, obj);
    }

    /**
     * 模糊匹配算法（基于编辑距离）
     */
    fuzzyMatch(text, pattern, threshold = 0.8) {
        if (text.length === 0) return pattern.length === 0;
        if (pattern.length === 0) return false;

        const distance = this.levenshteinDistance(text, pattern);
        const maxLength = Math.max(text.length, pattern.length);
        const similarity = 1 - distance / maxLength;
        
        return similarity >= threshold;
    }

    /**
     * 计算编辑距离
     */
    levenshteinDistance(str1, str2) {
        const matrix = Array(str2.length + 1).fill().map(() => Array(str1.length + 1).fill(0));
        
        for (let i = 0; i <= str1.length; i++) matrix[0][i] = i;
        for (let j = 0; j <= str2.length; j++) matrix[j][0] = j;

        for (let j = 1; j <= str2.length; j++) {
            for (let i = 1; i <= str1.length; i++) {
                const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
                matrix[j][i] = Math.min(
                    matrix[j][i - 1] + 1,     // deletion
                    matrix[j - 1][i] + 1,     // insertion
                    matrix[j - 1][i - 1] + cost // substitution
                );
            }
        }

        return matrix[str2.length][str1.length];
    }

    /**
     * 应用日期范围筛选
     */
    applyDateRangeFilter(items, dateRangeConfig) {
        const {
            field = 'nextDate',
            startDate,
            endDate,
            relativeDays // 相对天数，如 {before: 7, after: 30}
        } = dateRangeConfig;

        return items.filter(item => {
            const itemDate = new Date(this.getNestedValue(item, field));
            if (isNaN(itemDate.getTime())) return false;

            // 绝对日期范围
            if (startDate || endDate) {
                const start = startDate ? new Date(startDate) : new Date('1900-01-01');
                const end = endDate ? new Date(endDate) : new Date('2100-12-31');
                return itemDate >= start && itemDate <= end;
            }

            // 相对日期范围
            if (relativeDays) {
                const now = new Date();
                const diffDays = Math.ceil((itemDate - now) / (1000 * 60 * 60 * 24));
                
                if (relativeDays.before !== undefined && diffDays > relativeDays.before) return false;
                if (relativeDays.after !== undefined && diffDays < -relativeDays.after) return false;
                
                return true;
            }

            return true;
        });
    }

    /**
     * 应用费用范围筛选
     */
    applyCostRangeFilter(items, costRangeConfig) {
        const {
            field = 'cost',
            min,
            max,
            currency,
            convertRates = {} // 汇率转换
        } = costRangeConfig;

        return items.filter(item => {
            let cost = parseFloat(this.getNestedValue(item, field)) || 0;
            
            // 货币转换
            if (currency && item.currency && item.currency !== currency && convertRates[item.currency]) {
                cost = cost * convertRates[item.currency];
            }

            if (min !== undefined && cost < min) return false;
            if (max !== undefined && cost > max) return false;
            
            return true;
        });
    }

    /**
     * 应用多选筛选
     */
    applyMultiSelectFilter(items, multiSelectConfig) {
        return items.filter(item => {
            return Object.entries(multiSelectConfig).every(([field, selectedValues]) => {
                if (!selectedValues || selectedValues.length === 0) return true;
                
                const itemValue = this.getNestedValue(item, field);
                
                // 数组字段（如标签）
                if (Array.isArray(itemValue)) {
                    return selectedValues.some(value => itemValue.includes(value));
                }
                
                // 单值字段
                return selectedValues.includes(itemValue);
            });
        });
    }

    /**
     * 应用自定义筛选条件
     */
    applyCustomFilter(items, customConditions) {
        return items.filter(item => {
            return customConditions.every(condition => {
                const { field, operator, value, type = 'string' } = condition;
                const itemValue = this.getNestedValue(item, field);
                
                return this.evaluateCondition(itemValue, operator, value, type);
            });
        });
    }

    /**
     * 评估单个筛选条件
     */
    evaluateCondition(itemValue, operator, filterValue, type) {
        // 类型转换
        const convertedItemValue = this.convertValue(itemValue, type);
        const convertedFilterValue = this.convertValue(filterValue, type);

        switch (operator) {
            case 'eq': return convertedItemValue === convertedFilterValue;
            case 'ne': return convertedItemValue !== convertedFilterValue;
            case 'gt': return convertedItemValue > convertedFilterValue;
            case 'gte': return convertedItemValue >= convertedFilterValue;
            case 'lt': return convertedItemValue < convertedFilterValue;
            case 'lte': return convertedItemValue <= convertedFilterValue;
            case 'contains': 
                return String(convertedItemValue).toLowerCase().includes(String(convertedFilterValue).toLowerCase());
            case 'startsWith': 
                return String(convertedItemValue).toLowerCase().startsWith(String(convertedFilterValue).toLowerCase());
            case 'endsWith': 
                return String(convertedItemValue).toLowerCase().endsWith(String(convertedFilterValue).toLowerCase());
            case 'in': 
                return Array.isArray(convertedFilterValue) && convertedFilterValue.includes(convertedItemValue);
            case 'notIn': 
                return Array.isArray(convertedFilterValue) && !convertedFilterValue.includes(convertedItemValue);
            case 'isEmpty': 
                return !convertedItemValue || (Array.isArray(convertedItemValue) && convertedItemValue.length === 0);
            case 'isNotEmpty': 
                return convertedItemValue && (!Array.isArray(convertedItemValue) || convertedItemValue.length > 0);
            default:
                return true;
        }
    }

    /**
     * 值类型转换
     */
    convertValue(value, type) {
        if (value === null || value === undefined) return value;

        switch (type) {
            case 'number':
                const num = parseFloat(value);
                return isNaN(num) ? 0 : num;
            case 'boolean':
                if (typeof value === 'boolean') return value;
                return String(value).toLowerCase() === 'true';
            case 'date':
                return new Date(value);
            case 'string':
            default:
                return String(value);
        }
    }

    /**
     * 保存筛选条件
     */
    saveFilter(name, conditions) {
        this.savedFilters.set(name, {
            conditions,
            createdAt: new Date(),
            usageCount: 0
        });
        
        filterLogger.info('筛选条件已保存', { name });
    }

    /**
     * 加载保存的筛选条件
     */
    loadFilter(name) {
        const saved = this.savedFilters.get(name);
        if (saved) {
            saved.usageCount++;
            saved.lastUsed = new Date();
            return saved.conditions;
        }
        return null;
    }

    /**
     * 获取所有保存的筛选条件
     */
    getSavedFilters() {
        return Array.from(this.savedFilters.entries()).map(([name, data]) => ({
            name,
            ...data
        }));
    }

    /**
     * 删除保存的筛选条件
     */
    deleteFilter(name) {
        return this.savedFilters.delete(name);
    }

    /**
     * 添加到筛选历史
     */
    addToHistory(conditions, resultCount, totalCount) {
        this.filterHistory.unshift({
            conditions,
            resultCount,
            totalCount,
            timestamp: new Date(),
            effectiveness: resultCount / totalCount
        });

        // 保持历史记录不超过50条
        if (this.filterHistory.length > 50) {
            this.filterHistory = this.filterHistory.slice(0, 50);
        }
    }

    /**
     * 获取筛选历史
     */
    getFilterHistory(limit = 10) {
        return this.filterHistory.slice(0, limit);
    }

    /**
     * 生成筛选统计信息
     */
    getFilterStats(items, conditions) {
        const stats = {
            total: items.length,
            filtered: 0,
            breakdown: {}
        };

        // 逐个条件分析影响
        Object.entries(conditions).forEach(([key, value]) => {
            if (value !== undefined && value !== null && value !== '' && value !== 'all') {
                const singleCondition = { [key]: value };
                const filtered = this.applyComplexFilter(items, singleCondition);
                stats.breakdown[key] = {
                    condition: value,
                    count: filtered.length,
                    percentage: (filtered.length / items.length * 100).toFixed(1)
                };
            }
        });

        // 计算总筛选结果
        const finalFiltered = this.applyComplexFilter(items, conditions);
        stats.filtered = finalFiltered.length;
        stats.filterEfficiency = ((stats.total - stats.filtered) / stats.total * 100).toFixed(1);

        return stats;
    }

    /**
     * 智能推荐筛选条件
     */
    recommendFilters(items, userBehavior = {}) {
        const recommendations = [];

        // 基于数据分布推荐
        const distribution = this.analyzeDataDistribution(items);
        
        // 推荐常用的筛选条件
        if (distribution.expiringSoon > 0) {
            recommendations.push({
                type: 'status',
                label: '即将到期的订阅',
                conditions: { status: 'expiring_soon' },
                priority: 'high',
                count: distribution.expiringSoon
            });
        }

        if (distribution.highCost > 0) {
            recommendations.push({
                type: 'cost',
                label: '高费用订阅',
                conditions: { costRange: { min: distribution.avgCost * 1.5 } },
                priority: 'medium',
                count: distribution.highCost
            });
        }

        // 基于用户行为推荐
        if (userBehavior.frequentTypes) {
            userBehavior.frequentTypes.forEach(type => {
                recommendations.push({
                    type: 'category',
                    label: `${type} 类订阅`,
                    conditions: { type },
                    priority: 'low',
                    count: items.filter(item => item.customType === type).length
                });
            });
        }

        return recommendations.sort((a, b) => {
            const priorityOrder = { high: 3, medium: 2, low: 1 };
            return (priorityOrder[b.priority] || 0) - (priorityOrder[a.priority] || 0);
        });
    }

    /**
     * 分析数据分布
     */
    analyzeDataDistribution(items) {
        const now = new Date();
        const costs = items.map(item => parseFloat(item.cost) || 0);
        const avgCost = costs.reduce((a, b) => a + b, 0) / costs.length;

        return {
            total: items.length,
            expiringSoon: items.filter(item => {
                const days = Math.ceil((new Date(item.nextDate) - now) / (1000 * 60 * 60 * 24));
                return days >= 0 && days <= 7;
            }).length,
            expired: items.filter(item => {
                const days = Math.ceil((new Date(item.nextDate) - now) / (1000 * 60 * 60 * 24));
                return days < 0;
            }).length,
            avgCost,
            highCost: costs.filter(cost => cost > avgCost * 1.5).length,
            lowCost: costs.filter(cost => cost > 0 && cost < avgCost * 0.5).length,
            typeDistribution: this.getTypeDistribution(items)
        };
    }

    /**
     * 获取类型分布
     */
    getTypeDistribution(items) {
        const distribution = {};
        items.forEach(item => {
            const type = item.customType || '未分类';
            distribution[type] = (distribution[type] || 0) + 1;
        });
        return distribution;
    }

    /**
     * 清空筛选历史
     */
    clearHistory() {
        this.filterHistory = [];
        filterLogger.info('筛选历史已清空');
    }

    /**
     * 导出筛选配置
     */
    exportFilters() {
        return {
            savedFilters: Object.fromEntries(this.savedFilters),
            history: this.filterHistory.slice(0, 10), // 只导出最近10条历史
            exportTime: new Date().toISOString()
        };
    }

    /**
     * 导入筛选配置
     */
    importFilters(config) {
        try {
            if (config.savedFilters) {
                this.savedFilters = new Map(Object.entries(config.savedFilters));
            }
            
            if (config.history && Array.isArray(config.history)) {
                this.filterHistory = [...config.history, ...this.filterHistory].slice(0, 50);
            }
            
            filterLogger.info('筛选配置导入成功');
            return true;
        } catch (error) {
            filterLogger.error('筛选配置导入失败', { error: error.message });
            return false;
        }
    }
}

/**
 * 搜索建议增强版
 */
export class EnhancedSearchSuggestions {
    constructor() {
        this.searchHistory = [];
        this.popularSearches = new Map();
    }

    /**
     * 生成智能搜索建议
     */
    generateSmartSuggestions(items, query, options = {}) {
        const {
            maxSuggestions = 8,
            includeHistory = true,
            includePopular = true,
            includeSmart = true
        } = options;

        const suggestions = [];

        if (!query || query.length < 1) {
            // 无查询时显示热门搜索
            if (includePopular) {
                suggestions.push(...this.getPopularSuggestions(maxSuggestions / 2));
            }
            return suggestions;
        }

        // 历史搜索建议
        if (includeHistory) {
            const historySuggestions = this.getHistorySuggestions(query, maxSuggestions / 4);
            suggestions.push(...historySuggestions.map(s => ({ ...s, type: 'history' })));
        }

        // 基于数据的建议
        const dataSuggestions = this.getDataBasedSuggestions(items, query, maxSuggestions / 2);
        suggestions.push(...dataSuggestions.map(s => ({ ...s, type: 'data' })));

        // 智能建议
        if (includeSmart) {
            const smartSuggestions = this.getSmartSuggestions(items, query, maxSuggestions / 4);
            suggestions.push(...smartSuggestions.map(s => ({ ...s, type: 'smart' })));
        }

        // 去重并限制数量
        const uniqueSuggestions = this.removeDuplicates(suggestions);
        return uniqueSuggestions.slice(0, maxSuggestions);
    }

    /**
     * 获取历史搜索建议
     */
    getHistorySuggestions(query, limit) {
        const queryLower = query.toLowerCase();
        return this.searchHistory
            .filter(item => item.query.toLowerCase().includes(queryLower))
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, limit)
            .map(item => ({
                text: item.query,
                count: item.resultCount,
                icon: 'fas fa-history'
            }));
    }

    /**
     * 获取热门搜索建议
     */
    getPopularSuggestions(limit) {
        return Array.from(this.popularSearches.entries())
            .sort(([,a], [,b]) => b.count - a.count)
            .slice(0, limit)
            .map(([text, data]) => ({
                text,
                count: data.count,
                type: 'popular',
                icon: 'fas fa-fire'
            }));
    }

    /**
     * 获取基于数据的建议
     */
    getDataBasedSuggestions(items, query, limit) {
        const suggestions = new Set();
        const queryLower = query.toLowerCase();

        for (const item of items) {
            // 名称匹配
            if (item.name && item.name.toLowerCase().includes(queryLower)) {
                suggestions.add(item.name);
            }

            // 类型匹配
            if (item.customType && item.customType.toLowerCase().includes(queryLower)) {
                suggestions.add(item.customType);
            }

            // 描述关键词匹配
            if (item.description) {
                const words = item.description.toLowerCase().split(/\s+/);
                words.forEach(word => {
                    if (word.includes(queryLower) && word.length > 2) {
                        suggestions.add(word);
                    }
                });
            }

            if (suggestions.size >= limit * 2) break;
        }

        return Array.from(suggestions)
            .slice(0, limit)
            .map(text => ({
                text,
                icon: 'fas fa-search'
            }));
    }

    /**
     * 获取智能建议
     */
    getSmartSuggestions(items, query, limit) {
        const suggestions = [];
        const queryLower = query.toLowerCase();

        // 金额相关搜索
        if (/\d+/.test(query)) {
            const numbers = query.match(/\d+/g);
            if (numbers) {
                const num = parseInt(numbers[0]);
                suggestions.push({
                    text: `费用大于 ${num} 元`,
                    action: { type: 'filter', field: 'cost', operator: 'gt', value: num },
                    icon: 'fas fa-dollar-sign'
                });
                suggestions.push({
                    text: `费用小于 ${num} 元`,
                    action: { type: 'filter', field: 'cost', operator: 'lt', value: num },
                    icon: 'fas fa-dollar-sign'
                });
            }
        }

        // 时间相关搜索
        if (queryLower.includes('天') || queryLower.includes('月') || queryLower.includes('年')) {
            suggestions.push({
                text: '即将到期的订阅',
                action: { type: 'filter', field: 'status', value: 'expiring' },
                icon: 'fas fa-clock'
            });
        }

        // 状态相关搜索
        if (queryLower.includes('过期') || queryLower.includes('到期')) {
            suggestions.push({
                text: '已过期的订阅',
                action: { type: 'filter', field: 'status', value: 'expired' },
                icon: 'fas fa-exclamation-triangle'
            });
        }

        return suggestions.slice(0, limit);
    }

    /**
     * 记录搜索历史
     */
    recordSearch(query, resultCount) {
        // 添加到历史记录
        this.searchHistory.unshift({
            query,
            resultCount,
            timestamp: new Date()
        });

        // 限制历史记录数量
        if (this.searchHistory.length > 100) {
            this.searchHistory = this.searchHistory.slice(0, 100);
        }

        // 更新热门搜索
        const current = this.popularSearches.get(query) || { count: 0, lastUsed: new Date() };
        this.popularSearches.set(query, {
            count: current.count + 1,
            lastUsed: new Date()
        });
    }

    /**
     * 去除重复建议
     */
    removeDuplicates(suggestions) {
        const seen = new Set();
        return suggestions.filter(suggestion => {
            const key = suggestion.text.toLowerCase();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }

    /**
     * 清空搜索历史
     */
    clearHistory() {
        this.searchHistory = [];
        this.popularSearches.clear();
    }

    /**
     * 获取搜索统计
     */
    getSearchStats() {
        const totalSearches = this.searchHistory.length;
        const uniqueQueries = new Set(this.searchHistory.map(h => h.query)).size;
        const avgResults = totalSearches > 0 ? 
            this.searchHistory.reduce((sum, h) => sum + h.resultCount, 0) / totalSearches : 0;

        return {
            totalSearches,
            uniqueQueries,
            avgResults: Math.round(avgResults),
            topQueries: this.getPopularSuggestions(5)
        };
    }
}

export default AdvancedFilter;