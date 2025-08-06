FROM node:18-alpine

LABEL maintainer="SubsTracker Team <team@substracker.app>"
LABEL description="SubsTracker Optimized - Subscription Management System"
LABEL version="2.0.0"

# 设置工作目录
WORKDIR /app

# 复制 package 文件
COPY package*.json ./

# 安装依赖 (仅生产依赖)
RUN npm ci --only=production && \
    npm cache clean --force

# 创建非root用户
RUN addgroup -g 1001 -S nodejs && \
    adduser -S substracker -u 1001

# 复制应用代码
COPY --chown=substracker:nodejs . .

# 切换到非root用户
USER substracker

# 暴露端口
EXPOSE 3000

# 健康检查
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD node -e "require('http').get('http://localhost:3000/health', (res) => { process.exit(res.statusCode === 200 ? 0 : 1) }).on('error', () => { process.exit(1) })"

# 启动命令
CMD ["npm", "run", "local"]