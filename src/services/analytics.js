/**
 * 统计分析模块
 * 提供订阅数据的统计分析功能，包括费用统计、到期分析、趋势图表等
 */

import { createLogger } from '../utils/logger.js';
import { formatBeijingTime, daysBetween, getBeijingTime } from '../utils/time.js';

const logger = createLogger('Analytics');

/**
 * 统计分析器
 */
class AnalyticsEngine {
  constructor() {
    this.supportedCurrencies = {
      'CNY': { symbol: '¥', name: '人民币', rate: 1 },
      'USD': { symbol: '$', name: '美元', rate: 7.2 },
      'EUR': { symbol: '€', name: '欧元', rate: 7.8 },
      'JPY': { symbol: '¥', name: '日元', rate: 0.05 },
      'GBP': { symbol: '£', name: '英镑', rate: 9.1 },
      'HKD': { symbol: 'HK$', name: '港币', rate: 0.92 }
    };
  }

  /**
   * 生成订阅概览统计
   * @param {Array} subscriptions - 订阅列表
   * @returns {object} 概览统计数据
   */
  generateOverviewStats(subscriptions) {
    try {
      const now = getBeijingTime();
      const stats = {
        total: subscriptions.length,
        active: 0,
        inactive: 0,
        expired: 0,
        expiring: 0,
        byType: {},
        byStatus: {
          active: 0,
          expiring: 0,
          expired: 0,
          disabled: 0
        },
        recentlyAdded: 0,
        autoRenewEnabled: 0,
        lunarEnabled: 0
      };

      const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

      for (const subscription of subscriptions) {
        // 基础状态统计
        if (subscription.isActive) {
          stats.active++;
          
          const daysRemaining = this.calculateDaysRemaining(subscription);
          const reminderDays = subscription.reminderDays !== undefined ? subscription.reminderDays : 7;
          
          if (daysRemaining < 0) {
            stats.expired++;
            stats.byStatus.expired++;
          } else if (daysRemaining <= reminderDays) {
            stats.expiring++;
            stats.byStatus.expiring++;
          } else {
            stats.byStatus.active++;
          }
        } else {
          stats.inactive++;
          stats.byStatus.disabled++;
        }

        // 按类型统计
        const type = subscription.customType || '其他';
        stats.byType[type] = (stats.byType[type] || 0) + 1;

        // 最近添加统计
        const createdAt = new Date(subscription.createdAt);
        if (createdAt >= oneWeekAgo) {
          stats.recentlyAdded++;
        }

        // 功能使用统计
        if (subscription.autoRenew) {
          stats.autoRenewEnabled++;
        }
        
        if (subscription.useLunar) {
          stats.lunarEnabled++;
        }
      }

      // 计算百分比
      if (stats.total > 0) {
        stats.activePercentage = Math.round((stats.active / stats.total) * 100);
        stats.autoRenewPercentage = Math.round((stats.autoRenewEnabled / stats.total) * 100);
        stats.lunarPercentage = Math.round((stats.lunarEnabled / stats.total) * 100);
      }

      logger.info('生成概览统计成功', { 
        total: stats.total,
        active: stats.active,
        expired: stats.expired
      });

      return stats;
    } catch (error) {
      logger.error('生成概览统计失败', { error: error.message });
      return this.getDefaultOverviewStats();
    }
  }

  /**
   * 生成费用统计
   * @param {Array} subscriptions - 订阅列表
   * @param {string} baseCurrency - 基准货币
   * @returns {object} 费用统计数据
   */
  generateCostAnalysis(subscriptions, baseCurrency = 'CNY') {
    try {
      const analysis = {
        baseCurrency,
        monthly: {
          total: 0,
          byType: {},
          byCurrency: {}
        },
        yearly: {
          total: 0,
          byType: {},
          byCurrency: {}
        },
        upcoming: {
          thisMonth: 0,
          nextMonth: 0,
          thisYear: 0
        },
        topExpensive: [],
        costTrends: [],
        summary: {
          averageMonthly: 0,
          totalActiveSubscriptions: 0,
          totalCostPerYear: 0
        }
      };

      const now = getBeijingTime();
      const thisMonth = now.getMonth();
      const thisYear = now.getFullYear();
      const nextMonth = thisMonth === 11 ? 0 : thisMonth + 1;
      const nextMonthYear = thisMonth === 11 ? thisYear + 1 : thisYear;

      const subscriptionsWithCost = subscriptions.filter(sub => 
        sub.isActive && sub.cost && sub.cost > 0
      );

      for (const subscription of subscriptionsWithCost) {
        const costInBaseCurrency = this.convertCurrency(
          subscription.cost, 
          subscription.currency, 
          baseCurrency
        );

        const type = subscription.customType || '其他';
        
        // 计算月度和年度费用
        const monthlyEquivalent = this.calculateMonthlyEquivalent(
          costInBaseCurrency, 
          subscription.periodValue, 
          subscription.periodUnit
        );

        const yearlyEquivalent = monthlyEquivalent * 12;

        // 月度统计
        analysis.monthly.total += monthlyEquivalent;
        analysis.monthly.byType[type] = (analysis.monthly.byType[type] || 0) + monthlyEquivalent;
        analysis.monthly.byCurrency[subscription.currency] = 
          (analysis.monthly.byCurrency[subscription.currency] || 0) + subscription.cost;

        // 年度统计
        analysis.yearly.total += yearlyEquivalent;
        analysis.yearly.byType[type] = (analysis.yearly.byType[type] || 0) + yearlyEquivalent;

        // 即将到来的费用
        const expiryDate = new Date(subscription.expiryDate);
        if (expiryDate.getMonth() === thisMonth && expiryDate.getFullYear() === thisYear) {
          analysis.upcoming.thisMonth += costInBaseCurrency;
        }
        if (expiryDate.getMonth() === nextMonth && expiryDate.getFullYear() === nextMonthYear) {
          analysis.upcoming.nextMonth += costInBaseCurrency;
        }
        if (expiryDate.getFullYear() === thisYear) {
          analysis.upcoming.thisYear += costInBaseCurrency;
        }

        // 收集昂贵订阅
        analysis.topExpensive.push({
          name: subscription.name,
          type: type,
          monthlyCost: monthlyEquivalent,
          yearlyCost: yearlyEquivalent,
          currency: subscription.currency,
          originalCost: subscription.cost,
          periodValue: subscription.periodValue,
          periodUnit: subscription.periodUnit
        });
      }

      // 排序最昂贵订阅
      analysis.topExpensive.sort((a, b) => b.monthlyCost - a.monthlyCost);
      analysis.topExpensive = analysis.topExpensive.slice(0, 10);

      // 计算摘要
      analysis.summary.totalActiveSubscriptions = subscriptionsWithCost.length;
      analysis.summary.averageMonthly = analysis.summary.totalActiveSubscriptions > 0 
        ? analysis.monthly.total / analysis.summary.totalActiveSubscriptions 
        : 0;
      analysis.summary.totalCostPerYear = analysis.yearly.total;

      // 生成成本趋势（模拟未来12个月）
      analysis.costTrends = this.generateCostTrends(subscriptions, baseCurrency);

      // 四舍五入数值
      this.roundAnalysisValues(analysis);

      logger.info('生成费用分析成功', { 
        monthlyTotal: analysis.monthly.total,
        yearlyTotal: analysis.yearly.total,
        activeSubscriptions: analysis.summary.totalActiveSubscriptions
      });

      return analysis;
    } catch (error) {
      logger.error('生成费用分析失败', { error: error.message });
      return this.getDefaultCostAnalysis(baseCurrency);
    }
  }

  /**
   * 生成到期时间分析
   * @param {Array} subscriptions - 订阅列表
   * @returns {object} 到期时间分析数据
   */
  generateExpiryAnalysis(subscriptions) {
    try {
      const now = getBeijingTime();
      const analysis = {
        distribution: {
          thisWeek: 0,
          nextWeek: 0,
          thisMonth: 0,
          nextMonth: 0,
          next3Months: 0,
          next6Months: 0,
          thisYear: 0,
          nextYear: 0,
          overdue: 0
        },
        byMonth: {},
        byWeek: {},
        urgent: [], // 紧急到期（7天内）
        overdue: [], // 已过期
        calendar: [] // 日历视图数据
      };

      const thisMonth = now.getMonth();
      const thisYear = now.getFullYear();
      
      // 计算时间边界
      const oneWeekLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      const twoWeeksLater = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
      const oneMonthLater = new Date(now.getFullYear(), now.getMonth() + 1, now.getDate());
      const threeMonthsLater = new Date(now.getFullYear(), now.getMonth() + 3, now.getDate());
      const sixMonthsLater = new Date(now.getFullYear(), now.getMonth() + 6, now.getDate());
      const oneYearLater = new Date(now.getFullYear() + 1, now.getMonth(), now.getDate());

      for (const subscription of subscriptions) {
        if (!subscription.isActive) continue;

        const expiryDate = new Date(subscription.expiryDate);
        const daysRemaining = this.calculateDaysRemaining(subscription);

        // 分布统计
        if (daysRemaining < 0) {
          analysis.distribution.overdue++;
          analysis.overdue.push({
            id: subscription.id,
            name: subscription.name,
            type: subscription.customType || '其他',
            expiryDate: subscription.expiryDate,
            daysOverdue: Math.abs(daysRemaining),
            autoRenew: subscription.autoRenew
          });
        } else if (expiryDate <= oneWeekLater) {
          analysis.distribution.thisWeek++;
          analysis.urgent.push({
            id: subscription.id,
            name: subscription.name,
            type: subscription.customType || '其他',
            expiryDate: subscription.expiryDate,
            daysRemaining: daysRemaining
          });
        } else if (expiryDate <= twoWeeksLater) {
          analysis.distribution.nextWeek++;
        } else if (expiryDate <= oneMonthLater) {
          analysis.distribution.thisMonth++;
        } else if (expiryDate <= threeMonthsLater) {
          analysis.distribution.next3Months++;
        } else if (expiryDate <= sixMonthsLater) {
          analysis.distribution.next6Months++;
        }

        // 按年统计
        if (expiryDate.getFullYear() === thisYear) {
          analysis.distribution.thisYear++;
        } else if (expiryDate.getFullYear() === thisYear + 1) {
          analysis.distribution.nextYear++;
        }

        // 按月统计
        const monthKey = `${expiryDate.getFullYear()}-${expiryDate.getMonth() + 1}`;
        analysis.byMonth[monthKey] = (analysis.byMonth[monthKey] || 0) + 1;

        // 按周统计（ISO周）
        const weekKey = this.getISOWeek(expiryDate);
        analysis.byWeek[weekKey] = (analysis.byWeek[weekKey] || 0) + 1;

        // 日历数据
        analysis.calendar.push({
          id: subscription.id,
          name: subscription.name,
          type: subscription.customType || '其他',
          date: formatBeijingTime(expiryDate, 'date'),
          status: subscription.getStatus(),
          cost: subscription.cost,
          currency: subscription.currency
        });
      }

      // 排序
      analysis.urgent.sort((a, b) => a.daysRemaining - b.daysRemaining);
      analysis.overdue.sort((a, b) => b.daysOverdue - a.daysOverdue);
      analysis.calendar.sort((a, b) => new Date(a.date) - new Date(b.date));

      logger.info('生成到期分析成功', { 
        urgent: analysis.urgent.length,
        overdue: analysis.overdue.length,
        thisMonth: analysis.distribution.thisMonth
      });

      return analysis;
    } catch (error) {
      logger.error('生成到期分析失败', { error: error.message });
      return this.getDefaultExpiryAnalysis();
    }
  }

  /**
   * 生成使用趋势分析
   * @param {Array} subscriptions - 订阅列表
   * @returns {object} 趋势分析数据
   */
  generateTrendAnalysis(subscriptions) {
    try {
      const now = getBeijingTime();
      const analysis = {
        growth: {
          monthly: {},
          quarterly: {},
          yearly: {}
        },
        patterns: {
          mostPopularTypes: {},
          seasonalTrends: {},
          renewalPatterns: {}
        },
        predictions: {
          nextMonthExpiring: 0,
          nextQuarterExpiring: 0,
          costProjection: {}
        }
      };

      // 按创建时间分组
      const creationsByMonth = {};
      const renewalsByMonth = {};
      
      for (const subscription of subscriptions) {
        const createdDate = new Date(subscription.createdAt);
        const monthKey = `${createdDate.getFullYear()}-${createdDate.getMonth() + 1}`;
        
        creationsByMonth[monthKey] = (creationsByMonth[monthKey] || 0) + 1;
        
        // 类型统计
        const type = subscription.customType || '其他';
        analysis.patterns.mostPopularTypes[type] = 
          (analysis.patterns.mostPopularTypes[type] || 0) + 1;
      }

      // 生成增长趋势
      analysis.growth.monthly = creationsByMonth;

      // 季节性趋势分析
      const seasonalData = { spring: 0, summer: 0, autumn: 0, winter: 0 };
      for (const subscription of subscriptions) {
        const createdDate = new Date(subscription.createdAt);
        const month = createdDate.getMonth();
        
        if (month >= 2 && month <= 4) seasonalData.spring++;
        else if (month >= 5 && month <= 7) seasonalData.summer++;
        else if (month >= 8 && month <= 10) seasonalData.autumn++;
        else seasonalData.winter++;
      }
      analysis.patterns.seasonalTrends = seasonalData;

      // 预测分析
      const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      const nextQuarter = new Date(now.getFullYear(), now.getMonth() + 3, 1);
      
      for (const subscription of subscriptions) {
        if (!subscription.isActive) continue;
        
        const expiryDate = new Date(subscription.expiryDate);
        if (expiryDate <= nextMonth) {
          analysis.predictions.nextMonthExpiring++;
        }
        if (expiryDate <= nextQuarter) {
          analysis.predictions.nextQuarterExpiring++;
        }
      }

      logger.info('生成趋势分析成功', { 
        totalSubscriptions: subscriptions.length,
        nextMonthExpiring: analysis.predictions.nextMonthExpiring
      });

      return analysis;
    } catch (error) {
      logger.error('生成趋势分析失败', { error: error.message });
      return this.getDefaultTrendAnalysis();
    }
  }

  /**
   * 生成图表数据
   * @param {Array} subscriptions - 订阅列表
   * @param {string} chartType - 图表类型
   * @param {object} options - 图表选项
   * @returns {object} 图表数据
   */
  generateChartData(subscriptions, chartType, options = {}) {
    try {
      switch (chartType) {
        case 'cost-pie':
          return this.generateCostPieChart(subscriptions, options);
        case 'expiry-timeline':
          return this.generateExpiryTimelineChart(subscriptions, options);
        case 'trend-line':
          return this.generateTrendLineChart(subscriptions, options);
        case 'status-bar':
          return this.generateStatusBarChart(subscriptions, options);
        case 'type-distribution':
          return this.generateTypeDistributionChart(subscriptions, options);
        default:
          throw new Error(`不支持的图表类型: ${chartType}`);
      }
    } catch (error) {
      logger.error('生成图表数据失败', { chartType, error: error.message });
      return { labels: [], datasets: [] };
    }
  }

  /**
   * 生成完整的仪表板数据
   * @param {Array} subscriptions - 订阅列表
   * @param {object} options - 选项
   * @returns {object} 仪表板数据
   */
  generateDashboardData(subscriptions, options = {}) {
    try {
      const { baseCurrency = 'CNY' } = options;
      
      const dashboardData = {
        overview: this.generateOverviewStats(subscriptions),
        costAnalysis: this.generateCostAnalysis(subscriptions, baseCurrency),
        expiryAnalysis: this.generateExpiryAnalysis(subscriptions),
        trendAnalysis: this.generateTrendAnalysis(subscriptions),
        charts: {
          costPie: this.generateChartData(subscriptions, 'cost-pie', { baseCurrency }),
          statusBar: this.generateChartData(subscriptions, 'status-bar'),
          typeDistribution: this.generateChartData(subscriptions, 'type-distribution'),
          expiryTimeline: this.generateChartData(subscriptions, 'expiry-timeline')
        },
        generatedAt: new Date().toISOString(),
        dataVersion: '1.0'
      };

      logger.info('生成仪表板数据成功', { 
        subscriptionCount: subscriptions.length,
        baseCurrency
      });

      return dashboardData;
    } catch (error) {
      logger.error('生成仪表板数据失败', { error: error.message });
      return this.getDefaultDashboardData();
    }
  }

  // 辅助方法

  calculateDaysRemaining(subscription) {
    try {
      const expiryDate = new Date(subscription.expiryDate);
      const now = getBeijingTime();
      return daysBetween(now, expiryDate);
    } catch (error) {
      return 0;
    }
  }

  convertCurrency(amount, fromCurrency, toCurrency) {
    if (fromCurrency === toCurrency) return amount;
    
    const fromRate = this.supportedCurrencies[fromCurrency]?.rate || 1;
    const toRate = this.supportedCurrencies[toCurrency]?.rate || 1;
    
    // 先转换为基准货币（CNY），再转换为目标货币
    const cnyAmount = amount / fromRate;
    return cnyAmount * toRate;
  }

  calculateMonthlyEquivalent(cost, periodValue, periodUnit) {
    switch (periodUnit) {
      case 'day':
        return cost * 30 / periodValue; // 假设一个月30天
      case 'month':
        return cost / periodValue;
      case 'year':
        return cost / (periodValue * 12);
      default:
        return cost;
    }
  }

  generateCostTrends(subscriptions, baseCurrency) {
    const trends = [];
    const now = getBeijingTime();
    
    for (let i = 0; i < 12; i++) {
      const month = new Date(now.getFullYear(), now.getMonth() + i, 1);
      let totalCost = 0;
      
      for (const subscription of subscriptions) {
        if (!subscription.isActive || !subscription.cost) continue;
        
        const expiryDate = new Date(subscription.expiryDate);
        if (expiryDate.getMonth() === month.getMonth() && 
            expiryDate.getFullYear() === month.getFullYear()) {
          const costInBaseCurrency = this.convertCurrency(
            subscription.cost, 
            subscription.currency, 
            baseCurrency
          );
          totalCost += costInBaseCurrency;
        }
      }
      
      trends.push({
        month: formatBeijingTime(month, 'date'),
        cost: Math.round(totalCost * 100) / 100
      });
    }
    
    return trends;
  }

  getISOWeek(date) {
    const target = new Date(date.valueOf());
    const dayNr = (date.getDay() + 6) % 7;
    target.setDate(target.getDate() - dayNr + 3);
    const firstThursday = target.valueOf();
    target.setMonth(0, 1);
    if (target.getDay() !== 4) {
      target.setMonth(0, 1 + ((4 - target.getDay()) + 7) % 7);
    }
    return 1 + Math.ceil((firstThursday - target) / 604800000);
  }

  roundAnalysisValues(analysis) {
    // 递归四舍五入数值
    const roundValue = (obj) => {
      for (const key in obj) {
        if (typeof obj[key] === 'number') {
          obj[key] = Math.round(obj[key] * 100) / 100;
        } else if (typeof obj[key] === 'object' && obj[key] !== null) {
          roundValue(obj[key]);
        }
      }
    };
    
    roundValue(analysis);
  }

  // 图表生成方法

  generateCostPieChart(subscriptions, options) {
    const { baseCurrency = 'CNY' } = options;
    const data = {};
    
    for (const subscription of subscriptions) {
      if (!subscription.isActive || !subscription.cost) continue;
      
      const type = subscription.customType || '其他';
      const costInBaseCurrency = this.convertCurrency(
        subscription.cost, 
        subscription.currency, 
        baseCurrency
      );
      
      data[type] = (data[type] || 0) + costInBaseCurrency;
    }
    
    return {
      labels: Object.keys(data),
      datasets: [{
        data: Object.values(data).map(v => Math.round(v * 100) / 100),
        backgroundColor: this.generateColors(Object.keys(data).length)
      }]
    };
  }

  generateStatusBarChart(subscriptions) {
    const statusCounts = { active: 0, expiring: 0, expired: 0, disabled: 0 };
    
    for (const subscription of subscriptions) {
      const status = subscription.getStatus();
      statusCounts[status] = (statusCounts[status] || 0) + 1;
    }
    
    return {
      labels: ['正常', '即将到期', '已过期', '已停用'],
      datasets: [{
        data: [
          statusCounts.active,
          statusCounts.expiring,
          statusCounts.expired,
          statusCounts.disabled
        ],
        backgroundColor: ['#10b981', '#f59e0b', '#ef4444', '#6b7280']
      }]
    };
  }

  generateTypeDistributionChart(subscriptions) {
    const typeCounts = {};
    
    for (const subscription of subscriptions) {
      const type = subscription.customType || '其他';
      typeCounts[type] = (typeCounts[type] || 0) + 1;
    }
    
    return {
      labels: Object.keys(typeCounts),
      datasets: [{
        data: Object.values(typeCounts),
        backgroundColor: this.generateColors(Object.keys(typeCounts).length)
      }]
    };
  }

  generateExpiryTimelineChart(subscriptions, options) {
    const { days = 30 } = options;
    const now = getBeijingTime();
    const timeline = {};
    
    for (let i = 0; i <= days; i++) {
      const date = new Date(now.getTime() + i * 24 * 60 * 60 * 1000);
      const dateKey = formatBeijingTime(date, 'date');
      timeline[dateKey] = 0;
    }
    
    for (const subscription of subscriptions) {
      if (!subscription.isActive) continue;
      
      const expiryDate = new Date(subscription.expiryDate);
      const dateKey = formatBeijingTime(expiryDate, 'date');
      
      if (timeline.hasOwnProperty(dateKey)) {
        timeline[dateKey]++;
      }
    }
    
    return {
      labels: Object.keys(timeline),
      datasets: [{
        label: '到期订阅数量',
        data: Object.values(timeline),
        borderColor: '#667eea',
        backgroundColor: 'rgba(102, 126, 234, 0.1)',
        tension: 0.4
      }]
    };
  }

  generateColors(count) {
    const colors = [
      '#667eea', '#764ba2', '#f093fb', '#f5576c',
      '#4facfe', '#00f2fe', '#43e97b', '#38f9d7',
      '#ffecd2', '#fcb69f', '#a8edea', '#fed6e3'
    ];
    
    const result = [];
    for (let i = 0; i < count; i++) {
      result.push(colors[i % colors.length]);
    }
    return result;
  }

  // 默认数据方法

  getDefaultOverviewStats() {
    return {
      total: 0,
      active: 0,
      inactive: 0,
      expired: 0,
      expiring: 0,
      byType: {},
      byStatus: { active: 0, expiring: 0, expired: 0, disabled: 0 },
      recentlyAdded: 0,
      autoRenewEnabled: 0,
      lunarEnabled: 0,
      activePercentage: 0,
      autoRenewPercentage: 0,
      lunarPercentage: 0
    };
  }

  getDefaultCostAnalysis(baseCurrency = 'CNY') {
    return {
      baseCurrency,
      monthly: { total: 0, byType: {}, byCurrency: {} },
      yearly: { total: 0, byType: {}, byCurrency: {} },
      upcoming: { thisMonth: 0, nextMonth: 0, thisYear: 0 },
      topExpensive: [],
      costTrends: [],
      summary: { averageMonthly: 0, totalActiveSubscriptions: 0, totalCostPerYear: 0 }
    };
  }

  getDefaultExpiryAnalysis() {
    return {
      distribution: {
        thisWeek: 0, nextWeek: 0, thisMonth: 0, nextMonth: 0,
        next3Months: 0, next6Months: 0, thisYear: 0, nextYear: 0, overdue: 0
      },
      byMonth: {},
      byWeek: {},
      urgent: [],
      overdue: [],
      calendar: []
    };
  }

  getDefaultTrendAnalysis() {
    return {
      growth: { monthly: {}, quarterly: {}, yearly: {} },
      patterns: { mostPopularTypes: {}, seasonalTrends: {}, renewalPatterns: {} },
      predictions: { nextMonthExpiring: 0, nextQuarterExpiring: 0, costProjection: {} }
    };
  }

  getDefaultDashboardData() {
    return {
      overview: this.getDefaultOverviewStats(),
      costAnalysis: this.getDefaultCostAnalysis(),
      expiryAnalysis: this.getDefaultExpiryAnalysis(),
      trendAnalysis: this.getDefaultTrendAnalysis(),
      charts: {
        costPie: { labels: [], datasets: [] },
        statusBar: { labels: [], datasets: [] },
        typeDistribution: { labels: [], datasets: [] },
        expiryTimeline: { labels: [], datasets: [] }
      },
      generatedAt: new Date().toISOString(),
      dataVersion: '1.0'
    };
  }
}

// 导出类
export default AnalyticsEngine;