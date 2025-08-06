/**
 * 分页工具类
 * 提供订阅列表分页、筛选和排序功能
 */
import { createLogger } from './logger.js';

const paginationLogger = createLogger('Pagination');

/**
 * 分页工具类
 */
export class PaginationUtils {
    /**
     * 计算分页信息
     * @param {number} totalItems 总项目数
     * @param {number} currentPage 当前页码（从1开始）
     * @param {number} pageSize 每页大小
     * @returns {Object} 分页信息
     */
    static calculatePagination(totalItems, currentPage = 1, pageSize = 10) {
        const totalPages = Math.ceil(totalItems / pageSize);
        const validCurrentPage = Math.max(1, Math.min(currentPage, totalPages || 1));
        const startIndex = (validCurrentPage - 1) * pageSize;
        const endIndex = Math.min(startIndex + pageSize, totalItems);
        
        return {
            totalItems,
            totalPages,
            currentPage: validCurrentPage,
            pageSize,
            startIndex,
            endIndex,
            hasNextPage: validCurrentPage < totalPages,
            hasPrevPage: validCurrentPage > 1,
            isFirstPage: validCurrentPage === 1,
            isLastPage: validCurrentPage === totalPages
        };
    }

    /**
     * 获取分页数据
     * @param {Array} items 原始数据
     * @param {Object} options 分页选项
     * @returns {Object} 分页结果
     */
    static paginate(items, options = {}) {
        const {
            page = 1,
            pageSize = 10,
            sortBy = 'name',
            sortOrder = 'asc',
            filters = {}
        } = options;

        try {
            // 1. 应用筛选
            let filteredItems = this.applyFilters(items, filters);
            
            // 2. 应用排序
            filteredItems = this.applySorting(filteredItems, sortBy, sortOrder);
            
            // 3. 计算分页信息
            const pagination = this.calculatePagination(filteredItems.length, page, pageSize);
            
            // 4. 获取当前页数据
            const paginatedItems = filteredItems.slice(pagination.startIndex, pagination.endIndex);
            
            paginationLogger.debug('分页处理完成', {
                originalCount: items.length,
                filteredCount: filteredItems.length,
                pageCount: paginatedItems.length,
                currentPage: pagination.currentPage,
                totalPages: pagination.totalPages
            });

            return {
                data: paginatedItems,
                pagination,
                filters: this.getAppliedFilters(filters),
                sorting: { sortBy, sortOrder }
            };
        } catch (error) {
            paginationLogger.error('分页处理失败', { error: error.message, options });
            throw error;
        }
    }

    /**
     * 应用筛选条件
     * @param {Array} items 数据项
     * @param {Object} filters 筛选条件
     * @returns {Array} 筛选后的数据
     */
    static applyFilters(items, filters) {
        if (!filters || Object.keys(filters).length === 0) {
            return [...items];
        }

        return items.filter(item => {
            // 名称搜索
            if (filters.search) {
                const searchTerm = filters.search.toLowerCase();
                const searchableText = [
                    item.name,
                    item.description,
                    item.notes,
                    item.customType
                ].filter(Boolean).join(' ').toLowerCase();
                
                if (!searchableText.includes(searchTerm)) {
                    return false;
                }
            }

            // 状态筛选
            if (filters.status && filters.status !== 'all') {
                const daysRemaining = item.getDaysRemaining();
                switch (filters.status) {
                    case 'active':
                        if (daysRemaining < 0) return false;
                        break;
                    case 'expired':
                        if (daysRemaining >= 0) return false;
                        break;
                    case 'expiring':
                        if (daysRemaining < 0 || daysRemaining > 30) return false;
                        break;
                    case 'expiring_soon':
                        if (daysRemaining < 0 || daysRemaining > 7) return false;
                        break;
                }
            }

            // 类型筛选
            if (filters.type && filters.type !== 'all') {
                if (item.customType !== filters.type) {
                    return false;
                }
            }

            // 标签筛选
            if (filters.tags && filters.tags.length > 0) {
                const itemTags = item.tags || [];
                const hasMatchingTag = filters.tags.some(tag => itemTags.includes(tag));
                if (!hasMatchingTag) {
                    return false;
                }
            }

            // 费用范围筛选
            if (filters.costRange) {
                const cost = parseFloat(item.cost) || 0;
                const { min, max } = filters.costRange;
                if ((min !== undefined && cost < min) || (max !== undefined && cost > max)) {
                    return false;
                }
            }

            // 周期筛选
            if (filters.period && filters.period !== 'all') {
                if (item.periodUnit !== filters.period) {
                    return false;
                }
            }

            // 农历筛选
            if (filters.isLunar !== undefined) {
                if (Boolean(item.isLunar) !== Boolean(filters.isLunar)) {
                    return false;
                }
            }

            // 自动续订筛选
            if (filters.autoRenew !== undefined) {
                if (Boolean(item.autoRenew) !== Boolean(filters.autoRenew)) {
                    return false;
                }
            }

            return true;
        });
    }

    /**
     * 应用排序
     * @param {Array} items 数据项
     * @param {string} sortBy 排序字段
     * @param {string} sortOrder 排序顺序
     * @returns {Array} 排序后的数据
     */
    static applySorting(items, sortBy, sortOrder) {
        const sortedItems = [...items];
        const direction = sortOrder === 'desc' ? -1 : 1;

        sortedItems.sort((a, b) => {
            let valueA, valueB;

            switch (sortBy) {
                case 'name':
                    valueA = a.name || '';
                    valueB = b.name || '';
                    return direction * valueA.localeCompare(valueB, 'zh', { numeric: true });

                case 'nextDate':
                    valueA = new Date(a.nextDate);
                    valueB = new Date(b.nextDate);
                    return direction * (valueA.getTime() - valueB.getTime());

                case 'cost':
                    valueA = parseFloat(a.cost) || 0;
                    valueB = parseFloat(b.cost) || 0;
                    return direction * (valueA - valueB);

                case 'daysRemaining':
                    valueA = a.getDaysRemaining();
                    valueB = b.getDaysRemaining();
                    return direction * (valueA - valueB);

                case 'type':
                    valueA = a.customType || '';
                    valueB = b.customType || '';
                    return direction * valueA.localeCompare(valueB, 'zh');

                case 'period':
                    // 按周期长度排序
                    const periodOrder = { 'day': 1, 'week': 7, 'month': 30, 'year': 365 };
                    valueA = (periodOrder[a.periodUnit] || 0) * (a.periodValue || 1);
                    valueB = (periodOrder[b.periodUnit] || 0) * (b.periodValue || 1);
                    return direction * (valueA - valueB);

                case 'createdAt':
                    valueA = new Date(a.createdAt || 0);
                    valueB = new Date(b.createdAt || 0);
                    return direction * (valueA.getTime() - valueB.getTime());

                case 'updatedAt':
                    valueA = new Date(a.updatedAt || 0);
                    valueB = new Date(b.updatedAt || 0);
                    return direction * (valueA.getTime() - valueB.getTime());

                default:
                    return 0;
            }
        });

        return sortedItems;
    }

    /**
     * 获取已应用的筛选条件摘要
     * @param {Object} filters 筛选条件
     * @returns {Object} 筛选摘要
     */
    static getAppliedFilters(filters) {
        const applied = {};
        
        if (filters.search) {
            applied.search = filters.search;
        }
        
        if (filters.status && filters.status !== 'all') {
            applied.status = filters.status;
        }
        
        if (filters.type && filters.type !== 'all') {
            applied.type = filters.type;
        }
        
        if (filters.tags && filters.tags.length > 0) {
            applied.tags = filters.tags;
        }
        
        if (filters.costRange) {
            applied.costRange = filters.costRange;
        }
        
        if (filters.period && filters.period !== 'all') {
            applied.period = filters.period;
        }
        
        if (filters.isLunar !== undefined) {
            applied.isLunar = filters.isLunar;
        }
        
        if (filters.autoRenew !== undefined) {
            applied.autoRenew = filters.autoRenew;
        }

        return applied;
    }

    /**
     * 生成分页导航数据
     * @param {Object} pagination 分页信息
     * @param {number} maxVisible 最大显示页码数
     * @returns {Object} 导航数据
     */
    static generateNavigationData(pagination, maxVisible = 7) {
        const { currentPage, totalPages } = pagination;
        const pages = [];
        
        if (totalPages <= maxVisible) {
            // 总页数较少，显示所有页码
            for (let i = 1; i <= totalPages; i++) {
                pages.push({ page: i, current: i === currentPage });
            }
        } else {
            // 总页数较多，智能显示页码
            const halfVisible = Math.floor(maxVisible / 2);
            let startPage = Math.max(1, currentPage - halfVisible);
            let endPage = Math.min(totalPages, startPage + maxVisible - 1);
            
            // 调整起始页
            if (endPage - startPage < maxVisible - 1) {
                startPage = Math.max(1, endPage - maxVisible + 1);
            }
            
            // 添加首页
            if (startPage > 1) {
                pages.push({ page: 1, current: false });
                if (startPage > 2) {
                    pages.push({ type: 'ellipsis' });
                }
            }
            
            // 添加中间页码
            for (let i = startPage; i <= endPage; i++) {
                pages.push({ page: i, current: i === currentPage });
            }
            
            // 添加尾页
            if (endPage < totalPages) {
                if (endPage < totalPages - 1) {
                    pages.push({ type: 'ellipsis' });
                }
                pages.push({ page: totalPages, current: false });
            }
        }
        
        return {
            pages,
            showPrevious: pagination.hasPrevPage,
            showNext: pagination.hasNextPage,
            previousPage: currentPage - 1,
            nextPage: currentPage + 1
        };
    }

    /**
     * 构建查询参数
     * @param {Object} options 选项
     * @returns {string} 查询字符串
     */
    static buildQueryString(options = {}) {
        const params = new URLSearchParams();
        
        if (options.page && options.page > 1) {
            params.set('page', options.page);
        }
        
        if (options.pageSize && options.pageSize !== 10) {
            params.set('pageSize', options.pageSize);
        }
        
        if (options.sortBy && options.sortBy !== 'name') {
            params.set('sortBy', options.sortBy);
        }
        
        if (options.sortOrder && options.sortOrder !== 'asc') {
            params.set('sortOrder', options.sortOrder);
        }
        
        if (options.search) {
            params.set('search', options.search);
        }
        
        if (options.status && options.status !== 'all') {
            params.set('status', options.status);
        }
        
        if (options.type && options.type !== 'all') {
            params.set('type', options.type);
        }
        
        if (options.period && options.period !== 'all') {
            params.set('period', options.period);
        }
        
        if (options.isLunar !== undefined) {
            params.set('isLunar', options.isLunar);
        }
        
        if (options.autoRenew !== undefined) {
            params.set('autoRenew', options.autoRenew);
        }
        
        return params.toString();
    }

    /**
     * 从查询参数解析选项
     * @param {URLSearchParams} searchParams 查询参数
     * @returns {Object} 解析的选项
     */
    static parseQueryParams(searchParams) {
        const options = {};
        
        const page = parseInt(searchParams.get('page'));
        if (page && page > 0) {
            options.page = page;
        }
        
        const pageSize = parseInt(searchParams.get('pageSize'));
        if (pageSize && pageSize > 0 && pageSize <= 100) {
            options.pageSize = pageSize;
        }
        
        const sortBy = searchParams.get('sortBy');
        if (sortBy) {
            options.sortBy = sortBy;
        }
        
        const sortOrder = searchParams.get('sortOrder');
        if (sortOrder === 'desc') {
            options.sortOrder = sortOrder;
        }
        
        const search = searchParams.get('search');
        if (search) {
            options.search = search;
        }
        
        const status = searchParams.get('status');
        if (status) {
            options.status = status;
        }
        
        const type = searchParams.get('type');
        if (type) {
            options.type = type;
        }
        
        const period = searchParams.get('period');
        if (period) {
            options.period = period;
        }
        
        const isLunar = searchParams.get('isLunar');
        if (isLunar !== null) {
            options.isLunar = isLunar === 'true';
        }
        
        const autoRenew = searchParams.get('autoRenew');
        if (autoRenew !== null) {
            options.autoRenew = autoRenew === 'true';
        }
        
        return options;
    }
}

/**
 * 搜索建议生成器
 */
export class SearchSuggestions {
    /**
     * 生成搜索建议
     * @param {Array} items 数据项
     * @param {string} query 查询字符串
     * @param {number} maxSuggestions 最大建议数量
     * @returns {Array} 建议列表
     */
    static generateSuggestions(items, query = '', maxSuggestions = 5) {
        if (!query || query.length < 1) {
            return [];
        }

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

            // 描述匹配
            if (item.description && item.description.toLowerCase().includes(queryLower)) {
                const words = item.description.split(/\s+/);
                words.forEach(word => {
                    if (word.toLowerCase().includes(queryLower) && word.length > 2) {
                        suggestions.add(word);
                    }
                });
            }

            if (suggestions.size >= maxSuggestions) {
                break;
            }
        }

        return Array.from(suggestions)
            .slice(0, maxSuggestions)
            .sort((a, b) => {
                // 优先显示开头匹配的建议
                const aStartsWithQuery = a.toLowerCase().startsWith(queryLower);
                const bStartsWithQuery = b.toLowerCase().startsWith(queryLower);
                
                if (aStartsWithQuery && !bStartsWithQuery) return -1;
                if (!aStartsWithQuery && bStartsWithQuery) return 1;
                
                return a.localeCompare(b, 'zh');
            });
    }
}

export default PaginationUtils;