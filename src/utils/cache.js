/**
 * SubsTracker 缓存管理器
 * 提供智能缓存策略和管理功能
 */

export class CacheManager {
  constructor(kvNamespace, options = {}) {
    this.kv = kvNamespace;
    this.options = {
      defaultTTL: 3600, // 1小时
      maxEntries: 10000,
      compressionThreshold: 1024, // 1KB
      ...options
    };
    
    this.stats = {
      hits: 0,
      misses: 0,
      sets: 0,
      deletes: 0,
      evictions: 0
    };

    this.cacheKeys = new Set();
  }

  /**
   * 获取缓存项
   */
  async get(key, options = {}) {
    const cacheKey = this.buildCacheKey(key);
    
    try {
      const cached = await this.kv.get(cacheKey, { type: 'json' });
      
      if (cached && this.isValidCache(cached)) {
        this.stats.hits++;
        return cached.data;
      }
      
      this.stats.misses++;
      return null;
    } catch (error) {
      console.error('Cache get error:', error);
      this.stats.misses++;
      return null;
    }
  }

  /**
   * 设置缓存项
   */
  async set(key, data, options = {}) {
    const cacheKey = this.buildCacheKey(key);
    const ttl = options.ttl || this.options.defaultTTL;
    
    const cacheData = {
      data,
      timestamp: Date.now(),
      ttl,
      expires: Date.now() + (ttl * 1000),
      compressed: false,
      size: JSON.stringify(data).length
    };

    // 压缩大数据
    if (cacheData.size > this.options.compressionThreshold) {
      cacheData.data = this.compress(data);
      cacheData.compressed = true;
    }

    try {
      await this.kv.put(cacheKey, JSON.stringify(cacheData), {
        expirationTtl: ttl
      });
      
      this.cacheKeys.add(cacheKey);
      this.stats.sets++;
      
      // 检查缓存大小
      await this.checkCacheSize();
      
      return true;
    } catch (error) {
      console.error('Cache set error:', error);
      return false;
    }
  }

  /**
   * 删除缓存项
   */
  async delete(key) {
    const cacheKey = this.buildCacheKey(key);
    
    try {
      await this.kv.delete(cacheKey);
      this.cacheKeys.delete(cacheKey);
      this.stats.deletes++;
      return true;
    } catch (error) {
      console.error('Cache delete error:', error);
      return false;
    }
  }

  /**
   * 获取或设置缓存（缓存穿透保护）
   */
  async getOrSet(key, dataFunction, options = {}) {
    let data = await this.get(key, options);
    
    if (data === null) {
      try {
        data = await dataFunction();
        if (data !== null && data !== undefined) {
          await this.set(key, data, options);
        }
      } catch (error) {
        console.error('Cache getOrSet data function error:', error);
        throw error;
      }
    }
    
    return data;
  }

  /**
   * 批量获取缓存
   */
  async getBatch(keys) {
    const results = {};
    
    await Promise.all(
      keys.map(async (key) => {
        results[key] = await this.get(key);
      })
    );
    
    return results;
  }

  /**
   * 批量设置缓存
   */
  async setBatch(entries, options = {}) {
    const results = {};
    
    await Promise.all(
      Object.entries(entries).map(async ([key, data]) => {
        results[key] = await this.set(key, data, options);
      })
    );
    
    return results;
  }

  /**
   * 标签化缓存管理
   */
  async setWithTags(key, data, tags = [], options = {}) {
    const cacheKey = this.buildCacheKey(key);
    
    // 设置数据缓存
    await this.set(key, data, options);
    
    // 设置标签映射
    for (const tag of tags) {
      const tagKey = this.buildTagKey(tag);
      let taggedKeys = await this.get(`tag:${tag}`) || [];
      
      if (!taggedKeys.includes(cacheKey)) {
        taggedKeys.push(cacheKey);
        await this.set(`tag:${tag}`, taggedKeys, { ttl: options.ttl || this.options.defaultTTL });
      }
    }
  }

  /**
   * 根据标签删除缓存
   */
  async deleteByTag(tag) {
    const taggedKeys = await this.get(`tag:${tag}`) || [];
    
    await Promise.all(
      taggedKeys.map(async (cacheKey) => {
        await this.kv.delete(cacheKey);
        this.cacheKeys.delete(cacheKey);
      })
    );
    
    await this.delete(`tag:${tag}`);
    this.stats.evictions += taggedKeys.length;
  }

  /**
   * 模式匹配删除
   */
  async deleteByPattern(pattern) {
    const regex = new RegExp(pattern);
    const keysToDelete = Array.from(this.cacheKeys).filter(key => regex.test(key));
    
    await Promise.all(
      keysToDelete.map(async (key) => {
        await this.kv.delete(key);
        this.cacheKeys.delete(key);
      })
    );
    
    this.stats.evictions += keysToDelete.length;
  }

  /**
   * 缓存预热
   */
  async warmup(warmupData) {
    const promises = Object.entries(warmupData).map(([key, config]) => {
      if (typeof config.dataFunction === 'function') {
        return this.getOrSet(key, config.dataFunction, config.options);
      }
      return Promise.resolve();
    });
    
    await Promise.all(promises);
  }

  /**
   * 缓存统计
   */
  getStats() {
    const hitRate = this.stats.hits + this.stats.misses > 0 
      ? (this.stats.hits / (this.stats.hits + this.stats.misses)) * 100 
      : 0;
      
    return {
      ...this.stats,
      hitRate: hitRate.toFixed(2) + '%',
      totalKeys: this.cacheKeys.size
    };
  }

  /**
   * 清理过期缓存
   */
  async cleanup() {
    const cutoff = Date.now();
    let cleaned = 0;
    
    // 获取所有缓存键
    const { keys } = await this.kv.list({ prefix: this.buildCacheKey('') });
    
    for (const { name } of keys) {
      try {
        const cached = await this.kv.get(name, { type: 'json' });
        
        if (cached && cached.expires < cutoff) {
          await this.kv.delete(name);
          this.cacheKeys.delete(name);
          cleaned++;
        }
      } catch (error) {
        // 忽略解析错误，删除损坏的缓存项
        await this.kv.delete(name);
        this.cacheKeys.delete(name);
        cleaned++;
      }
    }
    
    this.stats.evictions += cleaned;
    return cleaned;
  }

  /**
   * 构建缓存键
   */
  buildCacheKey(key) {
    return `cache:${key}`;
  }

  /**
   * 构建标签键
   */
  buildTagKey(tag) {
    return `tag:${tag}`;
  }

  /**
   * 验证缓存是否有效
   */
  isValidCache(cached) {
    if (!cached || !cached.expires) return false;
    return Date.now() < cached.expires;
  }

  /**
   * 简单压缩（Base64编码）
   */
  compress(data) {
    try {
      const jsonString = JSON.stringify(data);
      return btoa(jsonString);
    } catch (error) {
      console.error('Compression error:', error);
      return data;
    }
  }

  /**
   * 解压缩
   */
  decompress(compressedData) {
    try {
      const jsonString = atob(compressedData);
      return JSON.parse(jsonString);
    } catch (error) {
      console.error('Decompression error:', error);
      return compressedData;
    }
  }

  /**
   * 检查缓存大小并执行LRU淘汰
   */
  async checkCacheSize() {
    if (this.cacheKeys.size <= this.options.maxEntries) return;
    
    const keysToCheck = Array.from(this.cacheKeys).slice(0, 100);
    const keyAccessTimes = [];
    
    for (const key of keysToCheck) {
      try {
        const cached = await this.kv.get(key, { type: 'json' });
        if (cached) {
          keyAccessTimes.push({
            key,
            lastAccess: cached.timestamp || 0
          });
        }
      } catch (error) {
        // 删除损坏的缓存项
        await this.kv.delete(key);
        this.cacheKeys.delete(key);
      }
    }
    
    // 按访问时间排序，删除最旧的
    keyAccessTimes.sort((a, b) => a.lastAccess - b.lastAccess);
    const toDelete = keyAccessTimes.slice(0, Math.max(1, keyAccessTimes.length * 0.1));
    
    await Promise.all(
      toDelete.map(async ({ key }) => {
        await this.kv.delete(key);
        this.cacheKeys.delete(key);
      })
    );
    
    this.stats.evictions += toDelete.length;
  }
}

/**
 * 缓存装饰器
 */
export function cached(options = {}) {
  return function(target, propertyKey, descriptor) {
    const originalMethod = descriptor.value;
    
    descriptor.value = async function(...args) {
      const cacheKey = options.keyGenerator 
        ? options.keyGenerator(...args)
        : `${propertyKey}:${JSON.stringify(args)}`;
        
      const cacheManager = this.cacheManager || global.cacheManager;
      
      if (cacheManager) {
        return await cacheManager.getOrSet(
          cacheKey,
          () => originalMethod.apply(this, args),
          options
        );
      }
      
      return originalMethod.apply(this, args);
    };
    
    return descriptor;
  };
}