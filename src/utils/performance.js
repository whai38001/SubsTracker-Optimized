/**
 * SubsTracker 性能监控和优化工具
 * 提供性能指标收集、监控和优化建议
 */

export class PerformanceMonitor {
  constructor() {
    this.metrics = {
      requests: new Map(),
      operations: new Map(),
      memory: [],
      errors: []
    };
    this.thresholds = {
      responseTime: 1000, // 1秒
      memoryUsage: 100 * 1024 * 1024, // 100MB
      errorRate: 0.05 // 5%
    };
  }

  /**
   * 开始监控请求
   */
  startRequest(requestId, method, url) {
    this.metrics.requests.set(requestId, {
      method,
      url,
      startTime: Date.now(),
      startMemory: this.getMemoryUsage()
    });
  }

  /**
   * 结束监控请求
   */
  endRequest(requestId, status, responseSize = 0) {
    const request = this.metrics.requests.get(requestId);
    if (!request) return;

    const endTime = Date.now();
    const endMemory = this.getMemoryUsage();
    
    const metrics = {
      ...request,
      endTime,
      duration: endTime - request.startTime,
      status,
      responseSize,
      memoryDelta: endMemory - request.startMemory,
      timestamp: new Date().toISOString()
    };

    // 记录性能指标
    this.recordMetrics(metrics);
    
    // 清理请求数据
    this.metrics.requests.delete(requestId);

    return metrics;
  }

  /**
   * 监控数据库操作
   */
  monitorOperation(name, operation) {
    const startTime = Date.now();
    const startMemory = this.getMemoryUsage();

    const finish = (error = null) => {
      const endTime = Date.now();
      const duration = endTime - startTime;
      const memoryDelta = this.getMemoryUsage() - startMemory;

      const operationMetrics = {
        name,
        duration,
        memoryDelta,
        error: error ? error.message : null,
        timestamp: new Date().toISOString()
      };

      if (!this.metrics.operations.has(name)) {
        this.metrics.operations.set(name, []);
      }
      
      this.metrics.operations.get(name).push(operationMetrics);
      
      // 保持最近100条记录
      const operations = this.metrics.operations.get(name);
      if (operations.length > 100) {
        operations.shift();
      }

      return operationMetrics;
    };

    if (typeof operation === 'function') {
      try {
        const result = operation();
        if (result && typeof result.then === 'function') {
          // 异步操作
          return result
            .then(data => {
              finish();
              return data;
            })
            .catch(error => {
              finish(error);
              throw error;
            });
        } else {
          // 同步操作
          finish();
          return result;
        }
      } catch (error) {
        finish(error);
        throw error;
      }
    }

    return finish;
  }

  /**
   * 记录错误
   */
  recordError(error, context = {}) {
    const errorMetric = {
      message: error.message,
      stack: error.stack,
      context,
      timestamp: new Date().toISOString()
    };

    this.metrics.errors.push(errorMetric);
    
    // 保持最近50条错误记录
    if (this.metrics.errors.length > 50) {
      this.metrics.errors.shift();
    }
  }

  /**
   * 获取内存使用情况
   */
  getMemoryUsage() {
    // 在 Cloudflare Workers 中，我们无法获取真实的内存使用情况
    // 这里返回一个估算值或占位符
    if (typeof process !== 'undefined' && process.memoryUsage) {
      return process.memoryUsage().heapUsed;
    }
    return 0;
  }

  /**
   * 记录性能指标
   */
  recordMetrics(metrics) {
    // 检查性能阈值
    if (metrics.duration > this.thresholds.responseTime) {
      console.warn(`Slow request detected: ${metrics.method} ${metrics.url} - ${metrics.duration}ms`);
    }

    if (metrics.memoryDelta > this.thresholds.memoryUsage) {
      console.warn(`High memory usage detected: ${metrics.memoryDelta / 1024 / 1024}MB`);
    }
  }

  /**
   * 获取性能报告
   */
  getPerformanceReport() {
    const report = {
      summary: this.getSummaryStats(),
      slowQueries: this.getSlowOperations(),
      errorRate: this.getErrorRate(),
      memoryTrends: this.getMemoryTrends(),
      recommendations: this.getRecommendations()
    };

    return report;
  }

  /**
   * 获取汇总统计
   */
  getSummaryStats() {
    const allOperations = Array.from(this.metrics.operations.values()).flat();
    
    if (allOperations.length === 0) {
      return { totalOperations: 0 };
    }

    const durations = allOperations.map(op => op.duration);
    const errors = allOperations.filter(op => op.error).length;

    return {
      totalOperations: allOperations.length,
      averageResponseTime: durations.reduce((a, b) => a + b, 0) / durations.length,
      medianResponseTime: this.calculateMedian(durations),
      p95ResponseTime: this.calculatePercentile(durations, 95),
      errorCount: errors,
      errorRate: errors / allOperations.length
    };
  }

  /**
   * 获取慢操作
   */
  getSlowOperations() {
    const allOperations = Array.from(this.metrics.operations.entries())
      .map(([name, operations]) => ({
        name,
        operations: operations.filter(op => op.duration > this.thresholds.responseTime)
      }))
      .filter(item => item.operations.length > 0);

    return allOperations;
  }

  /**
   * 获取错误率
   */
  getErrorRate() {
    const totalErrors = this.metrics.errors.length;
    const totalOperations = Array.from(this.metrics.operations.values())
      .reduce((total, ops) => total + ops.length, 0);

    return totalOperations > 0 ? totalErrors / totalOperations : 0;
  }

  /**
   * 获取内存趋势
   */
  getMemoryTrends() {
    return this.metrics.memory.slice(-20); // 最近20个数据点
  }

  /**
   * 获取优化建议
   */
  getRecommendations() {
    const recommendations = [];
    const stats = this.getSummaryStats();

    if (stats.averageResponseTime > this.thresholds.responseTime) {
      recommendations.push({
        type: 'performance',
        priority: 'high',
        message: 'Average response time exceeds threshold',
        suggestions: [
          'Add caching for frequently accessed data',
          'Optimize database queries',
          'Consider implementing pagination',
          'Review and optimize heavy computations'
        ]
      });
    }

    if (stats.errorRate > this.thresholds.errorRate) {
      recommendations.push({
        type: 'reliability',
        priority: 'high',
        message: 'Error rate exceeds threshold',
        suggestions: [
          'Review error logs for common patterns',
          'Implement better error handling',
          'Add input validation',
          'Consider circuit breaker pattern for external services'
        ]
      });
    }

    const slowOperations = this.getSlowOperations();
    if (slowOperations.length > 0) {
      recommendations.push({
        type: 'performance',
        priority: 'medium',
        message: `Found ${slowOperations.length} slow operations`,
        suggestions: [
          'Profile slow operations',
          'Add database indexes',
          'Implement result caching',
          'Consider async processing for heavy operations'
        ]
      });
    }

    return recommendations;
  }

  /**
   * 计算中位数
   */
  calculateMedian(values) {
    if (values.length === 0) return 0;
    
    const sorted = values.slice().sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    
    if (sorted.length % 2 === 0) {
      return (sorted[middle - 1] + sorted[middle]) / 2;
    }
    return sorted[middle];
  }

  /**
   * 计算百分位数
   */
  calculatePercentile(values, percentile) {
    if (values.length === 0) return 0;
    
    const sorted = values.slice().sort((a, b) => a - b);
    const index = Math.ceil((percentile / 100) * sorted.length) - 1;
    return sorted[index];
  }

  /**
   * 清理旧数据
   */
  cleanup() {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000; // 24小时前
    
    // 清理操作数据
    for (const [name, operations] of this.metrics.operations.entries()) {
      const filtered = operations.filter(op => 
        new Date(op.timestamp).getTime() > cutoff
      );
      this.metrics.operations.set(name, filtered);
    }

    // 清理错误数据
    this.metrics.errors = this.metrics.errors.filter(error =>
      new Date(error.timestamp).getTime() > cutoff
    );

    // 清理内存数据
    this.metrics.memory = this.metrics.memory.filter(mem =>
      mem.timestamp > cutoff
    );
  }

  /**
   * 导出性能数据
   */
  exportData(format = 'json') {
    const data = {
      summary: this.getSummaryStats(),
      operations: Object.fromEntries(this.metrics.operations),
      errors: this.metrics.errors,
      memory: this.metrics.memory,
      exportTime: new Date().toISOString()
    };

    if (format === 'csv') {
      return this.convertToCSV(data);
    }

    return JSON.stringify(data, null, 2);
  }

  /**
   * 转换为CSV格式
   */
  convertToCSV(data) {
    const lines = [];
    
    // 添加汇总数据
    lines.push('Metric,Value');
    Object.entries(data.summary).forEach(([key, value]) => {
      lines.push(`${key},${value}`);
    });

    return lines.join('\n');
  }
}

// 全局性能监控实例
export const performanceMonitor = new PerformanceMonitor();

// 中间件函数
export function withPerformanceMonitoring(handler) {
  return async (request, env, ctx) => {
    const requestId = `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const url = new URL(request.url);
    
    performanceMonitor.startRequest(requestId, request.method, url.pathname);
    
    try {
      const response = await handler(request, env, ctx);
      
      performanceMonitor.endRequest(
        requestId, 
        response.status,
        response.headers.get('content-length') || 0
      );
      
      return response;
    } catch (error) {
      performanceMonitor.recordError(error, {
        method: request.method,
        url: url.pathname,
        requestId
      });
      
      performanceMonitor.endRequest(requestId, 500);
      throw error;
    }
  };
}