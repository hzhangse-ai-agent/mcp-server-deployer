# CherryStudio MCP客户端配置指南

## 问题分析

CherryStudio MCP客户端超时问题主要由以下原因造成：

1. **客户端超时设置过短**：默认30秒，部署任务需要几分钟
2. **流式响应处理不当**：客户端可能没有正确处理SSE流式响应
3. **连接保持配置缺失**：长连接需要正确的keep-alive配置

## 解决方案

### 1. 服务器端配置（已优化）

当前服务器配置已经优化：
- 超时时间：2小时（适应长时间部署）
- 流式响应：正确的SSE格式
- 心跳机制：每10秒发送心跳

### 2. CherryStudio客户端配置

在CherryStudio的MCP配置文件中添加以下配置：

```json
{
  "mcpServers": {
    "deployment-tool": {
      "command": "node",
      "args": ["/path/to/mcp-server-deployer/src/mcpServer.ts", "http"],
      "env": {
        "PORT": "3000",
        "HOST": "localhost"
      },
      "timeout": 300000,
      "keepAlive": true,
      "streaming": true,
      "headers": {
        "Content-Type": "application/json",
        "Accept": "text/event-stream"
      }
    }
  }
}
```

### 3. 关键配置参数说明

| 参数 | 值 | 说明 |
|------|-----|------|
| `timeout` | 300000 | 5分钟超时，适应长时间部署 |
| `keepAlive` | true | 保持长连接 |
| `streaming` | true | 启用流式响应 |
| `PORT` | 3000 | 服务器端口 |
| `HOST` | localhost | 服务器地址 |

### 4. 启动和测试步骤

#### 4.1 启动MCP服务器
```bash
# 在mcp-server-deployer目录下
npm start
# 或者
node src/mcpServer.ts http
```

#### 4.2 验证服务器运行
```bash
curl http://localhost:3000/
```

应该返回：
```json
{
  "status": "ok",
  "service": "Deployment MCP Tool",
  "endpoints": ["/mcp"]
}
```

#### 4.3 测试MCP端点
```bash
curl -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

### 5. 常见问题解决

#### 5.1 连接超时
**问题**：`MCP error -32001: Request timed out`

**解决方案**：
1. 确保服务器正在运行：`curl http://localhost:3000/`
2. 增加客户端超时时间：`"timeout": 300000`
3. 检查网络连接和防火墙设置

#### 5.2 流式响应不工作
**问题**：客户端无法接收实时日志

**解决方案**：
1. 确保启用流式响应：`"streaming": true`
2. 检查Accept头：`"Accept": "text/event-stream"`
3. 验证服务器SSE格式是否正确

#### 5.3 连接断开
**问题**：部署过程中连接意外断开

**解决方案**：
1. 启用keep-alive：`"keepAlive": true`
2. 检查服务器心跳机制
3. 增加客户端重试逻辑

### 6. 完整配置示例

```json
{
  "mcpServers": {
    "deployment-tool": {
      "command": "node",
      "args": ["/path/to/mcp-server-deployer/src/mcpServer.ts", "http"],
      "env": {
        "PORT": "3000",
        "HOST": "localhost",
        "NODE_ENV": "production"
      },
      "timeout": 300000,
      "keepAlive": true,
      "streaming": true,
      "headers": {
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive"
      },
      "retry": {
        "maxAttempts": 3,
        "delay": 1000
      }
    }
  }
}
```

### 7. 验证部署功能

配置完成后，可以在CherryStudio中测试部署功能：

1. 选择`deploy_subproject`工具
2. 输入参数：`{"subproject": "your-project-name"}`
3. 观察实时日志输出
4. 等待部署完成（约5分钟）

### 8. 性能优化建议

1. **服务器端**：
   - 增加日志缓冲区大小
   - 优化心跳频率
   - 添加连接池管理

2. **客户端**：
   - 实现本地日志缓存
   - 添加进度显示
   - 支持断点续传

### 9. 故障排除

如果仍然遇到超时问题，请按以下步骤排查：

1. 检查服务器日志：`tail -f logs/build_deploy_*.log`
2. 验证网络连接：`telnet localhost 3000`
3. 测试简单请求：`curl -X POST http://localhost:3000/mcp -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'`
4. 检查系统资源：`top` 或 `htop`

通过以上配置和优化，CherryStudio应该能够正常处理长时间的部署任务而不会出现超时问题。