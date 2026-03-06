#!/bin/bash

# 测试MCP服务器的简单脚本

SERVER_URL="http://your-domain.com/mcp-servers/deployer"

echo "=== 测试MCP服务器 ==="
echo "服务器地址: $SERVER_URL"
echo ""


# 测试工具列表
echo "2. 获取工具列表:"
curl -s -X POST "$SERVER_URL" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | jq '.'| head -200
echo ""

# 测试模块列表
echo "3. 获取模块列表:"
curl -s -X POST $SERVER_URL \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"list_modules","arguments":{}}}' | jq '.'| head -200
echo ""

# 测试子项目列表
echo "4. 获取子项目列表:"
curl -s -X POST $SERVER_URL \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"list_subprojects","arguments":{}}}' | jq '.' | head -200
echo ""


curl -s -X POST $SERVER_URL \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"deploy_subproject","arguments":{"subproject": "your-project-name"}}}' 


echo "=== 测试完成 ==="