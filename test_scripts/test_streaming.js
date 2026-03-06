#!/usr/bin/env node

const http = require('http');

// 测试配置
const SERVER_URL = 'http://your-domain.com/mcp-servers/deployer';
const TEST_REQUEST = {
  jsonrpc: "2.0",
  id: Date.now(),
  method: "tools/call",
  params: {
    name: "deploy_subproject",
    arguments: {
      subproject: "your-project-name"
    }
  }
};

console.log('🚀 开始测试MCP流式推送...');
console.log('📤 发送请求:', JSON.stringify(TEST_REQUEST, null, 2));
console.log('---');

const requestData = JSON.stringify(TEST_REQUEST);

const options = {
  hostname: 'your-domain.com',
  port: 80,
  path: '/mcp-servers/deployer',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'text/event-stream',
    'Content-Length': Buffer.byteLength(requestData)
  }
};

const req = http.request(options, (res) => {
  console.log(`📡 响应状态码: ${res.statusCode}`);
  console.log(`📡 响应头:`, res.headers);
  console.log('---');
  
  let responseBuffer = '';
  let messageCount = 0;
  
  res.on('data', (chunk) => {
    responseBuffer += chunk.toString();
    messageCount++;
    
    // 解析SSE消息
    const lines = chunk.toString().split('\n');
    for (const line of lines) {
      if (line.startsWith('data: ')) {
        try {
          const data = JSON.parse(line.substring(6));
          console.log(`📨 消息 #${messageCount}:`, JSON.stringify(data, null, 2));
          console.log('---');
        } catch (e) {
          console.log(`📨 原始数据: ${line}`);
          console.log('---');
        }
      }
    }
  });
  
  res.on('end', () => {
    console.log('✅ 响应结束');
    console.log(`📊 总共收到 ${messageCount} 次数据推送`);
    console.log('📄 完整响应:');
    console.log(responseBuffer);
  });
  
  res.on('error', (err) => {
    console.error('❌ 响应错误:', err);
  });
});

req.on('error', (err) => {
  console.error('❌ 请求错误:', err);
});

// 发送请求
req.write(requestData);
req.end();

console.log('⏳ 等待响应...');