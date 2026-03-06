#!/usr/bin/env node

const http = require('http');

// 测试心跳功能 - 运行60秒
function testHeartbeat() {
  console.log('🚀 开始心跳测试 (60秒)');

  const postData = JSON.stringify({
    jsonrpc: '2.0',
    id: 1000,
    method: 'tools/call',
    params: {
      name: 'build_all_images',
      arguments: {}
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

  const req = http.request(options, (res) => {
    console.log(`状态码: ${res.statusCode}`);
    console.log(`Content-Type: ${res.headers['content-type']}`);
    
    let responseCount = 0;
    let lastResponseTime = Date.now();
    let heartbeatCount = 0;

    res.on('data', (chunk) => {
      responseCount++;
      const currentTime = Date.now();
      const timeSinceLastResponse = currentTime - lastResponseTime;
      lastResponseTime = currentTime;
      
      console.log(`\n=== 响应 #${responseCount} (距上次: ${timeSinceLastResponse}ms) ===`);
      
      const data = chunk.toString();
      console.log(data);
      
      // 检查是否包含心跳
      if (data.includes('HEARTBEAT')) {
        heartbeatCount++;
        console.log(`🫀 心跳 #${heartbeatCount} - 距上次心跳: ${timeSinceLastResponse}ms`);
      }
    });

    res.on('end', () => {
      console.log(`\n✅ 响应结束`);
      console.log(`总响应数: ${responseCount}`);
      console.log(`心跳次数: ${heartbeatCount}`);
    });

    res.on('error', (error) => {
      console.error(`❌ 响应错误: ${error.message}`);
    });
  });

  req.on('error', (error) => {
    console.error(`❌ 请求错误: ${error.message}`);
  });

  req.write(postData);
  req.end();

  // 60秒后自动结束
  setTimeout(() => {
    console.log('\n⏰ 60秒心跳测试结束，关闭连接');
    req.destroy();
    process.exit(0);
  }, 60000);
}

testHeartbeat();