#!/usr/bin/env node

const http = require('http');
const fs = require('fs');

class FullDeploymentTest {
  constructor() {
    this.serverUrl = 'http://your-server-ip:3000';
    this.requestId = 1;
    this.logFile = `full_deployment_test_${Date.now()}.log`;
    this.responses = [];
    this.startTime = null;
    this.endTime = null;
    this.deploymentStarted = false;
    this.buildStarted = false;
    this.pushStarted = false;
    this.deploymentCompleted = false;
  }

  log(message) {
    const timestamp = new Date().toISOString();
    const logMessage = `[${timestamp}] ${message}`;
    console.log(logMessage);
    fs.appendFileSync(this.logFile, logMessage + '\n');
  }

  async startFullDeploymentTest() {
    this.log('🚀 开始完整的项目部署测试');
    this.log(`日志文件: ${this.logFile}`);
    this.startTime = Date.now();

    const postData = JSON.stringify({
      jsonrpc: '2.0',
      id: this.requestId,
      method: 'tools/call',
      params: {
        name: 'deploy_subproject',
        arguments: {
          subproject: 'your-project-name'
        }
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

    return new Promise((resolve, reject) => {
      const req = http.request(options, (res) => {
        this.log(`✅ 连接建立 - 状态码: ${res.statusCode}`);
        this.log(`📋 响应头: ${JSON.stringify(res.headers, null, 2)}`);

        let responseCount = 0;
        let lastHeartbeat = Date.now();

        res.on('data', (chunk) => {
          responseCount++;
          const currentTime = Date.now();
          const elapsed = currentTime - this.startTime;

          // 记录原始响应
          const rawData = chunk.toString();
          this.log(`\n=== 响应 #${responseCount} (第${elapsed}ms) ===`);
          this.log(`原始数据: ${rawData}`);

          // 解析SSE格式
          const lines = rawData.split('\n');
          for (const line of lines) {
            if (line.startsWith('data:')) {
              try {
                const jsonData = line.substring(5).trim();
                if (jsonData) {
                  const parsed = JSON.parse(jsonData);
                  this.responses.push({
                    timestamp: currentTime,
                    elapsed: elapsed,
                    data: parsed
                  });

                  // 分析响应内容
                  if (parsed.result && parsed.result.content) {
                    const text = parsed.result.content[0].text;
                    this.analyzeResponse(text, responseCount, elapsed);
                  }
                }
              } catch (e) {
                this.log(`⚠️ JSON解析失败: ${e.message}`);
              }
            }
          }

          // 检查心跳
          if (rawData.includes('HEARTBEAT')) {
            lastHeartbeat = currentTime;
            this.log(`🫀 心跳检测 - 距上次心跳: ${currentTime - lastHeartbeat}ms`);
          }
        });

        res.on('end', () => {
          this.endTime = Date.now();
          const totalTime = this.endTime - this.startTime;
          this.log(`\n🏁 部署流程结束`);
          this.log(`⏱️ 总耗时: ${totalTime}ms (${Math.round(totalTime/1000)}秒)`);
          this.log(`📊 总响应数: ${responseCount}`);
          
          this.generateTestReport(responseCount, totalTime);
          resolve({
            success: this.deploymentCompleted,
            totalResponses: responseCount,
            duration: totalTime,
            completed: this.deploymentCompleted
          });
        });

        res.on('error', (error) => {
          this.log(`❌ 响应错误: ${error.message}`);
          reject(error);
        });
      });

      req.on('error', (error) => {
        this.log(`❌ 请求错误: ${error.message}`);
        reject(error);
      });

      // 设置超时（30分钟）
      req.setTimeout(1800000, () => {
        this.log(`⏰ 请求超时 (30分钟)`);
        req.destroy();
        reject(new Error('Request timeout after 30 minutes'));
      });

      this.log(`📤 发送部署请求`);
      this.log(`🎯 目标: deploy_subproject(your-project-name)`);
      this.log(`⏱️ 超时时间: 30分钟`);

      req.write(postData);
      req.end();
    });
  }

  analyzeResponse(text, responseCount, elapsed) {
    // 检测部署阶段
    if (text.includes('Starting deployment for subproject')) {
      this.log(`🚀 部署阶段: 开始部署your-project-name`);
      this.deploymentStarted = true;
    }
    
    if (text.includes('🔄 Pulling code')) {
      this.log(`📥 部署阶段: 代码拉取`);
    }
    
    if (text.includes('✅ Git pull succeeded')) {
      this.log(`✅ 部署阶段: 代码拉取完成`);
    }
    
    if (text.includes('📦 Building image') && !this.buildStarted) {
      this.log(`🔨 部署阶段: 镜像构建开始`);
      this.buildStarted = true;
    }
    
    if (text.includes('✅ Build succeeded')) {
      this.log(`✅ 部署阶段: 镜像构建完成`);
    }
    
    if (text.includes('🔄 Pushing image') && !this.pushStarted) {
      this.log(`📤 部署阶段: 镜像推送开始`);
      this.pushStarted = true;
    }
    
    if (text.includes('✅ Push succeeded')) {
      this.log(`✅ 部署阶段: 镜像推送完成`);
    }
    
    if (text.includes('🚀 Deploying') || text.includes('Deployment')) {
      this.log(`🎯 部署阶段: 应用部署`);
    }
    
    if (text.includes('Task completed successfully')) {
      this.log(`🎉 部署阶段: 任务完成`);
      this.deploymentCompleted = true;
    }

    // 检测错误
    if (text.includes('ERROR') || text.includes('Failed') || text.includes('failed')) {
      this.log(`❌ 检测到错误: ${text}`);
    }

    // 检测心跳
    if (text.includes('HEARTBEAT')) {
      this.log(`🫀 心跳消息: ${text}`);
    }
  }

  generateTestReport(responseCount, totalTime) {
    const report = {
      testType: 'Full Deployment Test',
      target: 'your-project-name',
      startTime: new Date(this.startTime).toISOString(),
      endTime: new Date(this.endTime).toISOString(),
      duration: totalTime,
      totalResponses: responseCount,
      responses: this.responses,
      summary: {
        averageResponseInterval: Math.round(totalTime / responseCount),
        phases: this.extractDeploymentPhases(),
        errors: this.extractErrors(),
        heartbeats: this.responses.filter(r => r.data.result?.content[0].text.includes('HEARTBEAT')).length
      }
    };

    const reportFile = `deployment_report_${Date.now()}.json`;
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
    this.log(`📄 测试报告已保存: ${reportFile}`);
  }

  extractDeploymentPhases() {
    const phases = [];
    let currentPhase = null;
    
    for (const response of this.responses) {
      const text = response.data.result?.content[0].text || '';
      
      if (text.includes('Starting deployment')) {
        if (currentPhase) phases.push(currentPhase);
        currentPhase = { name: '部署开始', startTime: response.elapsed, responses: [] };
      } else if (text.includes('Pulling code') && currentPhase?.name !== '代码拉取') {
        if (currentPhase) phases.push(currentPhase);
        currentPhase = { name: '代码拉取', startTime: response.elapsed, responses: [] };
      } else if (text.includes('Building image') && currentPhase?.name !== '镜像构建') {
        if (currentPhase) phases.push(currentPhase);
        currentPhase = { name: '镜像构建', startTime: response.elapsed, responses: [] };
      } else if (text.includes('Pushing image') && currentPhase?.name !== '镜像推送') {
        if (currentPhase) phases.push(currentPhase);
        currentPhase = { name: '镜像推送', startTime: response.elapsed, responses: [] };
      } else if (text.includes('Task completed')) {
        if (currentPhase) {
          phases.push(currentPhase);
          currentPhase = { name: '任务完成', startTime: response.elapsed, responses: [] };
        }
      }
      
      if (currentPhase) {
        currentPhase.responses.push(response);
      }
    }
    
    if (currentPhase) {
      phases.push(currentPhase);
    }
    
    return phases;
  }

  extractErrors() {
    return this.responses.filter(response => {
      const text = response.data.result?.content[0].text || '';
      return text.includes('ERROR') || text.includes('Failed') || text.includes('failed');
    });
  }
}

// 主函数
async function main() {
  const tester = new FullDeploymentTest();
  
  try {
    const result = await tester.startFullDeploymentTest();
    console.log('\n🎉 完整部署测试完成!');
    console.log('结果:', JSON.stringify(result, null, 2));
  } catch (error) {
    console.error('\n💥 部署测试失败!');
    console.error('错误:', error.message);
    process.exit(1);
  }
}

// 运行测试
main();