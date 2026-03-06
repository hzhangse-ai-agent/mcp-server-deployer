#!/usr/bin/env node

const http = require('http');

class MCPClient {
  constructor(serverUrl = 'http://your-server-ip:3000') {
    this.serverUrl = serverUrl;
    this.requestId = 1;
  }

  // 发送MCP请求并监听流式响应
  async callTool(toolName, args, timeout = 300000) { // 5分钟超时
    return new Promise((resolve, reject) => {
      const postData = JSON.stringify({
        jsonrpc: '2.0',
        id: this.requestId++,
        method: 'tools/call',
        params: {
          name: toolName,
          arguments: args
        }
      });

      const options = {
        hostname: 'your-server-ip',
        port: 3000,
        path: '/mcp',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream',
          'Content-Length': Buffer.byteLength(postData)
        }
      };

      console.log(`\n=== 发送请求: ${toolName} ===`);
      console.log(`请求ID: ${this.requestId - 1}`);
      console.log(`参数: ${JSON.stringify(args, null, 2)}`);
      console.log(`超时时间: ${timeout}ms\n`);

      const req = http.request(options, (res) => {
        console.log(`=== 响应状态 ===`);
        console.log(`状态码: ${res.statusCode}`);
        console.log(`状态消息: ${res.statusMessage}`);
        console.log(`响应头: ${JSON.stringify(res.headers, null, 2)}\n`);

        let responseCount = 0;
        let lastResponseTime = Date.now();
        let timeoutTimer;

        // 设置超时
        const timeoutHandler = () => {
          console.log(`\n❌ 请求超时! (超过${timeout}ms)`);
          req.destroy();
          reject(new Error(`Request timeout after ${timeout}ms`));
        };

        timeoutTimer = setTimeout(timeoutHandler, timeout);

        // 重置超时定时器
        const resetTimeout = () => {
          clearTimeout(timeoutTimer);
          timeoutTimer = setTimeout(timeoutHandler, timeout);
        };

        res.on('data', (chunk) => {
          resetTimeout();
          lastResponseTime = Date.now();
          responseCount++;

          const data = chunk.toString();
          console.log(`\n=== 收到响应 #${responseCount} ===`);
          console.log(`时间: ${new Date().toISOString()}`);
          console.log(`数据长度: ${data.length} 字节`);
          console.log(`原始数据:\n${data}\n`);

          // 解析SSE格式
          const lines = data.split('\n');
          let eventData = '';
          let jsonData = '';

          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventData = line.substring(6).trim();
            } else if (line.startsWith('data:')) {
              jsonData = line.substring(5).trim();
              try {
                const parsed = JSON.parse(jsonData);
                console.log(`解析后的JSON:`);
                console.log(JSON.stringify(parsed, null, 2));
                
                // 检查是否是任务完成消息
                if (parsed.result && parsed.result.content) {
                  const text = parsed.result.content[0].text;
                  if (text.includes('Task completed successfully')) {
                    console.log(`\n✅ 任务完成!`);
                    clearTimeout(timeoutTimer);
                    resolve({
                      success: true,
                      totalResponses: responseCount,
                      duration: Date.now() - lastResponseTime + timeout,
                      finalResponse: parsed
                    });
                  }
                }
              } catch (e) {
                console.log(`JSON解析失败: ${e.message}`);
              }
            }
          }

          console.log(`--- 响应 #${responseCount} 结束 ---\n`);
        });

        res.on('end', () => {
          clearTimeout(timeoutTimer);
          console.log(`\n=== 响应结束 ===`);
          console.log(`总响应数: ${responseCount}`);
          console.log(`总耗时: ${Date.now() - lastResponseTime + timeout}ms`);
          
          resolve({
            success: true,
            totalResponses: responseCount,
            duration: Date.now() - lastResponseTime + timeout,
            completed: true
          });
        });

        res.on('error', (error) => {
          clearTimeout(timeoutTimer);
          console.error(`\n❌ 响应错误: ${error.message}`);
          reject(error);
        });
      });

      req.on('error', (error) => {
        console.error(`\n❌ 请求错误: ${error.message}`);
        reject(error);
      });

      req.on('timeout', () => {
        console.log(`\n❌ 请求超时`);
        req.destroy();
        reject(new Error('Request timeout'));
      });

      req.setTimeout(timeout);

      // 发送请求数据
      req.write(postData);
      req.end();
    });
  }
}

// 主函数
async function main() {
  const client = new MCPClient();
  
  try {
    console.log('🚀 MCP客户端模拟器启动');
    console.log(`目标服务器: ${client.serverUrl}`);
    console.log('开始测试 deploy_subproject 工具...\n');

    // 发送部署请求
    const result = await client.callTool('deploy_subproject', {
      subproject: 'your-project-name'
    }, 600000); // 10分钟超时

    console.log('\n🎉 测试完成!');
    console.log('测试结果:', JSON.stringify(result, null, 2));

  } catch (error) {
    console.error('\n💥 测试失败!');
    console.error('错误:', error.message);
    process.exit(1);
  }
}

// 运行测试
main();