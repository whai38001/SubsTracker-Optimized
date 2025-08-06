import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    // 测试环境配置
    environment: 'jsdom',
    
    // 全局设置
    globals: true,
    
    // 超时设置
    testTimeout: 10000,
    hookTimeout: 10000,
    
    // 覆盖率配置
    coverage: {
      reporter: ['text', 'json', 'html', 'lcov'],
      exclude: [
        'node_modules/',
        'tests/',
        '*.config.js',
        '*.config.ts',
        'local-server.js',
        'docker/',
        'coverage/',
        'dist/',
        'build/'
      ],
      threshold: {
        global: {
          branches: 80,
          functions: 80,
          lines: 80,
          statements: 80
        }
      }
    },
    
    // 设置文件
    setupFiles: ['./tests/setup.js'],
    
    // 测试文件匹配模式
    include: [
      'tests/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}',
      'src/**/__tests__/**/*.{js,mjs,cjs,ts,mts,cts,jsx,tsx}',
      'src/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'
    ],
    
    // 排除文件
    exclude: [
      'node_modules/',
      'dist/',
      'build/',
      '.git/',
      '.cache/'
    ],
    
    // 监听模式配置
    watchExclude: [
      'node_modules/',
      'dist/',
      'build/',
      'coverage/',
      'logs/'
    ],
    
    // 报告器配置
    reporter: ['verbose', 'json', 'html'],
    
    // 输出目录
    outputFile: {
      json: './coverage/test-results.json',
      html: './coverage/test-report.html'
    }
  },
  
  // 解析配置
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@tests': path.resolve(__dirname, './tests')
    }
  },
  
  // 定义全局变量
  define: {
    'process.env.NODE_ENV': '"test"'
  }
});