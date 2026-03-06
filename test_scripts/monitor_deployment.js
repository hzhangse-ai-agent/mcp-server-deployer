#!/usr/bin/env node

const http = require('http');
const fs = require('fs');

// 监控部署进度
function monitorDeployment() {
  console.log('🔍 开始监控部署进度...');
  
  // 检查构建进程
  setInterval(() => {
    const { exec } = require('child_process');
    exec('ps aux | grep buildah | grep -v grep', (error, stdout, stderr) => {
      if (stdout && stdout.trim()) {
        console.log(`\n📊 ${new Date().toISOString()}`);
        console.log('🔨 构建进程状态:');
        const lines = stdout.trim().split('\n');
        lines.forEach((line, index) => {
          console.log(`   进程${index + 1}: ${line.trim()}`);
        });
        
        // 检查CPU和内存使用
        const parts = lines[0].split(/\s+/);
        if (parts.length > 10) {
          const cpu = parts[2];
          const mem = parts[3];
          const time = parts[9];
          console.log(`   资源使用: CPU ${cpu}, 内存 ${mem}, 运行时间 ${time}`);
        }
      } else {
        console.log(`\n📊 ${new Date().toISOString()}: 构建进程已结束`);
      }
    });
  }, 10000); // 每10秒检查一次

  // 检查镜像是否已构建
  setInterval(() => {
    const { exec } = require('child_process');
    exec('buildah images | grep your-project-name', (error, stdout, stderr) => {
      if (stdout && stdout.trim()) {
        console.log(`\n🖼️  ${new Date().toISOString()}`);
        console.log('📋 已构建的your-project-name镜像:');
        console.log(stdout.trim());
      }
    });
  }, 30000); // 每30秒检查一次
}

// 检查服务器日志
function checkServerLogs() {
  setInterval(() => {
    if (fs.existsSync('server.log')) {
      const stats = fs.statSync('server.log');
      console.log(`\n📝 ${new Date().toISOString()}`);
      console.log(`📄 服务器日志大小: ${Math.round(stats.size / 1024)}KB`);
      
      // 显示最后几行日志
      const { exec } = require('child_process');
      exec('tail -5 server.log', (error, stdout, stderr) => {
        if (stdout) {
          console.log('📋 最新服务器日志:');
          console.log(stdout);
        }
      });
    }
  }, 20000); // 每20秒检查一次
}

// 启动监控
monitorDeployment();
checkServerLogs();

console.log('🚀 部署监控已启动，按 Ctrl+C 停止...');

// 处理退出
process.on('SIGINT', () => {
  console.log('\n🛑 监控已停止');
  process.exit(0);
});