#!/usr/bin/env node

const http = require('http');

// 简化的测试客户端，只运行30秒
function testStreaming() {
  console.log('🚀 开始流式响应测试 (30秒)');

  const postData = JSON.stringify({
    jsonrpc: '2.0',
    id: 999,
    method: 'tools/call',
    params: {
      name: 'deploy_subproject',
      arguments: { subproject: 'your-project-name' }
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
    let startTime = Date.now();

    res.on('data', (chunk) => {
      responseCount++;
      const elapsed = Date.now() - startTime;
      
      console.log(`\n=== 响应 #${responseCount} (第${elapsed}ms) ===`);
      console.log(chunk.toString());
      
      // 检查是否包含心跳
      if (chunk.toString().includes('HEARTBEAT')) {
        console.log('🫀 收到心跳消息!');
      }
    });

    res.on('end', () => {
      console.log(`\n✅ 响应结束，总共收到 ${responseCount} 个响应`);
      console.log(`总耗时: ${Date.now() - startTime}ms`);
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

  // 30秒后自动结束
  setTimeout(() => {
    console.log('\n⏰ 30秒测试结束，关闭连接');
    req.destroy();
    process.exit(0);
  }, 30000);
}

testStreaming();