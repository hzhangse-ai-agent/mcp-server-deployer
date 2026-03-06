# MCP Server Deployer

一个基于 Model Context Protocol (MCP) 的部署工具，用于构建和部署项目组件。支持 Docker 镜像构建、Kubernetes 部署、GitLab webhook 集成等功能。

## 功能特性

- 🚀 **流式部署**：支持长时间运行的部署任务的实时日志输出
- 🔧 **模块化部署**：支持按模块和子项目进行独立部署
- 🐳 **Docker 镜像管理**：自动构建和推送 Docker 镜像
- ☸️ **Kubernetes 集成**：原生支持 K8s 部署和管理
- 🔄 **Webhook 集成**：GitLab webhook 自动触发部署
- 📊 **日志管理**：完整的部署日志记录和查询功能
- 🌐 **多种传输模式**：支持 stdio 和 HTTP 传输模式

## 系统要求

- Node.js >= 18.0.0
- Docker / Buildah
- kubectl
- Bash shell

## 安装

### 从源码安装

```bash
# 克隆仓库
git clone https://github.com/your-org/mcp-server-deployer.git
cd mcp-server-deployer

# 安装依赖
npm install

# 构建项目
npm run build

# 设置可执行权限
chmod +x build/index.js
```

### 全局安装

```bash
npm install -g .
```

## 配置

### 环境变量

创建 `.env` 文件并配置以下变量：

```bash
# 服务器配置
PORT=3000
HOST=0.0.0.0

# Git 配置
GIT_REPO_URL=ssh://git@your-git-server.com:port
GIT_USERNAME=your-git-username
GIT_PASSWORD=your-git-password
GIT_BRANCH=main

# 容器仓库配置
BASE_REPO=your-registry.com
BASE_REPO_USER=your-username
BASE_REPO_PASS=your-password

# Kubernetes 配置
INSTALL_NS=your-namespace

# Webhook 配置
GITLAB_WEBHOOK_TOKEN=your-webhook-token-here
```

### Kubernetes 配置

修改 `k8s/deployments.yaml` 中的配置：

```yaml
# 替换占位符
YOUR_BASE64_ENCODED_CA_CERTIFICATE_HERE
YOUR_BASE64_ENCODED_CLIENT_CERTIFICATE_HERE
YOUR_BASE64_ENCODED_CLIENT_PRIVATE_KEY_HERE
```

## 使用方法

### 启动服务

#### HTTP 模式（推荐）

```bash
npm start
# 或
node build/index.js http
```

服务将在 `http://localhost:3000` 启动

#### Stdio 模式

```bash
node build/index.js stdio
```

### MCP 工具

#### 1. 列出可用模块

```bash
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "list_modules",
      "arguments": {}
    }
  }'
```

#### 2. 列出可用子项目

```bash
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc": "2.0",
    "id": 2,
    "method": "tools/call",
    "params": {
      "name": "list_subprojects",
      "arguments": {}
    }
  }'
```

#### 3. 构建所有镜像

```bash
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: text/event-stream" \
  -d '{
    "jsonrpc": "2.0",
    "id": 3,
    "method": "tools/call",
    "params": {
      "name": "build_all_images",
      "arguments": {}
    }
  }'
```

#### 4. 部署模块

```bash
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: text/event-stream" \
  -d '{
    "jsonrpc": "2.0",
    "id": 4,
    "method": "tools/call",
    "params": {
      "name": "deploy_module",
      "arguments": {
        "module": "your-module-name"
      }
    }
  }'
```

#### 5. 部署子项目

```bash
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type": application/json" \
  -H "Accept: text/event-stream" \
  -d '{
    "jsonrpc": "2.0",
    "id": 5,
    "method": "tools/call",
    "params": {
      "name": "deploy_subproject",
      "arguments": {
        "subproject": "your-project-name"
      }
    }
  }'
```

### 交互式菜单

```bash
./setup.sh
```

提供以下选项：
1. Git 操作
2. 构建镜像
3. 部署模块
4. 部署子项目
5. 退出

### GitLab Webhook 配置

1. 在 GitLab 项目设置中添加 webhook
2. URL: `http://your-server.com/gitlab`
3. Secret token: 与 `GITLAB_WEBHOOK_TOKEN` 一致
4. 触发事件：Push events

## 日志管理

### 查看日志列表

```bash
curl http://localhost:3000/logs
```

### 获取特定日志

```bash
curl http://localhost:3000/logs/log-filename.log
```

### 删除日志

```bash
curl -X DELETE http://localhost:3000/logs/log-filename.log
```

## 测试

运行测试脚本：

```bash
# 完整部署测试
node test_scripts/full_deployment_test.js

# 流式响应测试
node test_scripts/test_quick_stream.js

# 心跳测试
node test_scripts/test_heartbeat.js

# 客户端模拟测试
node test_scripts/mcp_client_test.js
```

## 项目结构

```
mcp-server-deployer/
├── src/                    # TypeScript 源代码
│   ├── index.ts           # 入口文件
│   ├── mcpServer.ts       # MCP 服务器实现
│   ├── deploytools.ts     # 工具定义
│   ├── deploymentExecutor.ts # 部署执行器
│   └── deploymentUtils.ts # 部署工具函数
├── scripts/                # Shell 脚本
│   ├── config.sh          # 配置脚本
│   ├── git.sh             # Git 操作
│   ├── build-image.sh     # 镜像构建
│   ├── deploy.sh          # 部署脚本
│   └── utils.sh           # 工具函数
├── k8s/                   # Kubernetes 配置
│   ├── deployments.yaml   # 部署配置
│   ├── ingress.yaml       # Ingress 配置
│   ├── higress/           # Higress 网关配置
│   ├── redis-stack/       # Redis 配置
│   └── local-pv/          # 本地存储配置
├── test_scripts/          # 测试脚本
├── embedding-model/       # 嵌入模型配置
├── Dockerfile             # Docker 镜像
├── setup.sh              # 交互式设置脚本
└── package.json          # 项目配置
```

## 开发指南

### 构建项目

```bash
npm run build
```

### 监听模式开发

```bash
npm run dev
```

### 添加新工具

1. 在 `src/deploytools.ts` 中定义工具 schema
2. 在 `src/deploymentExecutor.ts` 中实现逻辑
3. 在 `src/mcpServer.ts` 中注册处理器

## 故障排除

### 连接超时

- 检查服务是否正常运行：`curl http://localhost:3000/`
- 增加超时时间
- 检查防火墙设置

### 权限错误

- 确保 kubectl 配置正确
- 检查 Docker 权限
- 验证 Kubernetes 访问权限

### 部署失败

- 查看部署日志：`curl http://localhost:3000/logs`
- 检查网络连接
- 验证配置文件格式

## 安全注意事项

- ⚠️ 不要将实际的私钥、密码等敏感信息提交到版本控制
- ⚠️ 使用 `.env` 文件管理环境变量
- ⚠️ 定期更新依赖包
- ⚠️ 在生产环境中使用 HTTPS

## 许可证

MIT License

## 贡献

欢迎提交 Issue 和 Pull Request！

## 联系方式

- 项目主页：https://github.com/your-org/mcp-server-deployer
- 问题反馈：https://github.com/your-org/mcp-server-deployer/issues

## 致谢

感谢所有贡献者对本项目的支持！