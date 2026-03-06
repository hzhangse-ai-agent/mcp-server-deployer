#!/usr/bin/env node

/**
 * CherryStudio MCP客户端配置测试工具
 * 用于测试和验证CherryStudio与MCP服务器的连接配置
 */

const fs = require('fs');
const path = require('path');

// Node.js 18+ 内置fetch，兼容旧版本
if (!global.fetch) {
    console.log('⚠️  需要Node.js 18+或安装node-fetch');
    process.exit(1);
}

class CherryStudioConfigTest {
    constructor() {
        this.serverUrl = 'http://localhost:3000';
        this.mcpEndpoint = `${this.serverUrl}/mcp`;
        this.timeout = 300000; // 5分钟超时
    }

    /**
     * 测试服务器连接
     */
    async testServerConnection() {
        console.log('🔍 测试服务器连接...');
        try {
            const response = await fetch(this.serverUrl, {
                method: 'GET',
                timeout: 5000
            });
            
            if (response.ok) {
                const data = await response.json();
                console.log('✅ 服务器连接成功:', data);
                return true;
            } else {
                console.error('❌ 服务器连接失败:', response.status, response.statusText);
                return false;
            }
        } catch (error) {
            console.error('❌ 服务器连接错误:', error.message);
            return false;
        }
    }

    /**
     * 测试MCP端点
     */
    async testMCPEndpoint() {
        console.log('🔍 测试MCP端点...');
        try {
            const testRequest = {
                jsonrpc: "2.0",
                id: 1,
                method: "tools/list",
                params: {}
            };

            const response = await fetch(this.mcpEndpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(testRequest),
                timeout: 10000
            });

            if (response.ok) {
                const data = await response.json();
                console.log('✅ MCP端点响应成功:', JSON.stringify(data, null, 2));
                return true;
            } else {
                console.error('❌ MCP端点响应失败:', response.status, response.statusText);
                return false;
            }
        } catch (error) {
            console.error('❌ MCP端点测试错误:', error.message);
            return false;
        }
    }

    /**
     * 测试流式部署请求
     */
    async testStreamingDeployment() {
        console.log('🔍 测试流式部署请求...');
        try {
            const deployRequest = {
                jsonrpc: "2.0",
                id: 2,
                method: "tools/call",
                params: {
                    name: "deploy_subproject",
                    arguments: {
                        subproject: "your-project-name"
                    }
                }
            };

            const response = await fetch(this.mcpEndpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(deployRequest),
                timeout: this.timeout
            });

            if (!response.ok) {
                console.error('❌ 流式部署请求失败:', response.status, response.statusText);
                return false;
            }

            // 检查是否是流式响应
            const contentType = response.headers.get('content-type');
            if (contentType && contentType.includes('text/event-stream')) {
                console.log('✅ 检测到流式响应');
                
                // 处理流式响应
                return this.handleStreamResponse(response);
            } else {
                console.log('📝 非流式响应，读取完整响应...');
                const data = await response.text();
                console.log('响应内容:', data.substring(0, 500) + '...');
                return true;
            }
        } catch (error) {
            console.error('❌ 流式部署测试错误:', error.message);
            return false;
        }
    }

    /**
     * 处理流式响应
     */
    async handleStreamResponse(response) {
        return new Promise((resolve, reject) => {
            let messageCount = 0;
            let lastMessageTime = Date.now();
            const timeout = setTimeout(() => {
                reject(new Error('流式响应超时'));
            }, this.timeout);

            response.body.on('data', (chunk) => {
                const message = chunk.toString();
                messageCount++;
                lastMessageTime = Date.now();
                
                console.log(`📨 消息 ${messageCount}:`, message.substring(0, 200) + '...');
                
                // 重置超时
                clearTimeout(timeout);
                timeout.setTimeout(() => {
                    reject(new Error('流式响应超时'));
                }, 30000); // 30秒无消息则超时
            });

            response.body.on('end', () => {
                clearTimeout(timeout);
                console.log(`✅ 流式响应结束，共收到 ${messageCount} 条消息`);
                resolve(true);
            });

            response.body.on('error', (error) => {
                clearTimeout(timeout);
                console.error('❌ 流式响应错误:', error.message);
                reject(error);
            });
        });
    }

    /**
     * 生成CherryStudio配置文件
     */
    generateCherryStudioConfig() {
        const config = {
            mcpServers: {
                "deployment-tool": {
                    command: "node",
                    args: [path.resolve(__dirname, '../src/mcpServer.ts'), "http"],
                    env: {
                        PORT: "3000",
                        HOST: "localhost"
                    },
                    timeout: 300000,
                    keepAlive: true,
                    streaming: true
                }
            }
        };

        const configPath = path.join(__dirname, 'cherrystudio-mcp-config.json');
        fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
        
        console.log('📝 CherryStudio配置文件已生成:', configPath);
        console.log('配置内容:');
        console.log(JSON.stringify(config, null, 2));
        
        return configPath;
    }

    /**
     * 运行完整测试
     */
    async runFullTest() {
        console.log('🚀 开始CherryStudio MCP配置完整测试...\n');

        const tests = [
            { name: '服务器连接', test: () => this.testServerConnection() },
            { name: 'MCP端点', test: () => this.testMCPEndpoint() },
            { name: '流式部署', test: () => this.testStreamingDeployment() }
        ];

        let passedTests = 0;
        const totalTests = tests.length;

        for (const { name, test } of tests) {
            console.log(`\n--- 测试 ${name} ---`);
            try {
                const result = await test();
                if (result) {
                    passedTests++;
                    console.log(`✅ ${name} 测试通过`);
                } else {
                    console.log(`❌ ${name} 测试失败`);
                }
            } catch (error) {
                console.log(`❌ ${name} 测试出错:`, error.message);
            }
        }

        console.log(`\n--- 测试结果 ---`);
        console.log(`通过: ${passedTests}/${totalTests}`);

        if (passedTests === totalTests) {
            console.log('🎉 所有测试通过！CherryStudio应该能够正常连接。');
            this.generateCherryStudioConfig();
        } else {
            console.log('⚠️  部分测试失败，请检查配置和网络连接。');
        }
    }
}

// 如果直接运行此脚本
if (require.main === module) {
    const tester = new CherryStudioConfigTest();
    tester.runFullTest().catch(console.error);
}

module.exports = CherryStudioConfigTest;