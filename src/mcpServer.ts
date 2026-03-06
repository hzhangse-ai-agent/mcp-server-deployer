#!/usr/bin/env node

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express, { Express, Request, Response } from "express";
import { ServerResponse } from "http";
import { dirname, join } from "path";
import * as fs from "fs";
import { randomUUID } from "crypto";

// 动态确定脚本所在目录
const DEPLOYMENT_TOOLS_DIR = process.cwd();
import { 
  CallToolRequestSchema,
  ListToolsRequestSchema
} from "@modelcontextprotocol/sdk/types.js";
import { tools, DeployModuleArgs, DeploySubprojectArgs, BuildImagesArgs, ListModulesArgs, ListSubprojectsArgs } from "./deploytools";
import { DeploymentExecutor } from "./deploymentExecutor";
import { Readable } from "stream";

// 解析命令行参数以确定运行模式
const args = process.argv.slice(2);
const mode = args[0] || "http"; // 默认为stdio模式
const port = process.env.PORT ? parseInt(process.env.PORT) : 3000;
const host = process.env.HOST || "0.0.0.0"; // 默认监听所有接口

console.log(`Starting MCP server in ${mode} mode on ${host}:${port}`);

// 创建部署执行器实例
const executor = new DeploymentExecutor();





// 设置服务器请求处理函数
function setupServerRequestHandlers(server: Server) {
  // 注册工具列表
  server.setRequestHandler(ListToolsRequestSchema, async () => {
    console.log("ListTools request received");
    const toolList = tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    }));
    console.log("Returning tool list:", toolList);
    return {
      tools: toolList,
    };
  });

  // 注册工具调用处理器
  server.setRequestHandler(CallToolRequestSchema, async (request: any) => {
    const { name, arguments: args = {}, _meta } = request.params;
    const progressToken = _meta?.progressToken;
    console.error(`DEBUG: CallTool request received for tool: ${name}`, args, "progressToken:", progressToken);
    
    try {
      // 处理需要验证的工具
      if (name === "deploy_module") {
        const module = (args as DeployModuleArgs).module;
        console.log("Validating module:", module);
        const isValid = await (executor as any).validateModule(module);
        if (!isValid) {
          const availableModules = await executor.listModules({} as ListModulesArgs);
          throw new Error(`Invalid module: ${module}.\nAvailable modules: ${availableModules}`);
        }
      }
      
      if (name === "deploy_subproject") {
        const subproject = (args as DeploySubprojectArgs).subproject;
        console.log("Validating subproject:", subproject);
        const isValid = await (executor as any).validateSubproject(subproject);
        if (!isValid) {
          const availableSubprojects = await executor.listSubprojects({} as ListSubprojectsArgs);
          throw new Error(`Invalid subproject: ${subproject}.\nAvailable subprojects: ${availableSubprojects}`);
        }
      }
      
      // 处理流式工具 - 直接使用原始stream，无中间层
      if (["build_all_images", "deploy_module", "deploy_subproject"].includes(name)) {
        let stream: AsyncIterable<string>;
        
        switch (name) {
          case "build_all_images":
            stream = await executor.buildAllImagesStream(args as BuildImagesArgs);
            break;
          case "deploy_module":
            stream = await executor.deployModuleStream(args as DeployModuleArgs);
            break;
          case "deploy_subproject":
            stream = await executor.deploySubprojectStream(args as DeploySubprojectArgs);
            break;
          default:
            throw new Error(`Unknown streaming tool: ${name}`);
        }
        
        // 直接返回stream，让客户端处理真正的流式数据
        return {
          content: stream
        };
      }
      
      // 处理普通工具（非流式）
      let result: string;
      
      switch (name) {
        case "list_modules":
          console.log("Executing list_modules with args:", args);
          result = await executor.listModules(args as ListModulesArgs);
          break;
        case "list_subprojects":
          console.log("Executing list_subprojects with args:", args);
          result = await executor.listSubprojects(args as ListSubprojectsArgs);
          break;
        default:
          throw new Error(`Unknown tool: ${name}`);
      }
      
      console.log(`Tool ${name} executed successfully`);
      return {
        content: [
          {
            type: "text",
            text: result,
          }
        ],
      };
    } catch (error) {
      console.error(`Error executing tool ${name}:`, error);
      return {
        content: [
          {
            type: "text",
            text: `Error executing tool ${name}: ${error instanceof Error ? error.message : String(error)}`,
          }
        ],
        isError: true,
      };
    }
  });
}

/**
 * 创建MCP服务器实例
 */
function createServer(): Server {
  const server = new Server(
    {
      name: "deployment-tool",
      version: "1.0.0",
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );
  
  setupServerRequestHandlers(server);
  
  return server;
}

// Stdio模式
if (mode === "stdio") {
  async function runStdio() {
    console.log("Starting stdio transport");
    const server = createServer();
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error("Deployment MCP Tool listening via stdio");
  }
  
  runStdio().catch(console.error);
} 
// HTTP模式 (使用StreamableHTTPServerTransport)
else if (mode === "http") {
  console.log("Setting up StreamableHTTPServerTransport");
  const app: Express = express();
  app.use(express.json());
  
  // 为健康检查添加根路径
  app.get("/", (req: Request, res: Response) => {
    console.log("Health check request received");
    res.json({ 
      status: "ok", 
      service: "Deployment MCP Tool",
      endpoints: ["/mcp", "/logs"] 
    });
  });

  // 日志文件访问端点
  const logsDir = join(DEPLOYMENT_TOOLS_DIR, 'logs');
  
  // 获取所有日志文件列表
  app.get("/logs", (req: Request, res: Response) => {
    console.log("Logs list request received");
    try {
      if (!fs.existsSync(logsDir)) {
        return res.status(404).json({ error: "Logs directory not found" });
      }
      
      const files = fs.readdirSync(logsDir)
        .filter(file => file.endsWith('.log'))
        .map(file => {
          const filePath = join(logsDir, file);
          const stats = fs.statSync(filePath);
          return {
            filename: file,
            size: stats.size,
            created: stats.birthtime,
            modified: stats.mtime,
            url: `${req.protocol}://${req.get('host')}/logs/${file}`
          };
        })
        .sort((a, b) => b.created.getTime() - a.created.getTime());
      
      res.json({ logs: files });
    } catch (error) {
      console.error("Error listing logs:", error);
      res.status(500).json({ error: "Failed to list logs" });
    }
  });
  
  // 获取特定日志文件内容
  app.get("/logs/:filename", (req: Request, res: Response) => {
    const { filename } = req.params;
    console.log(`Log file request received: ${filename}`);
    
    // 安全检查：确保文件名不包含路径遍历字符
    if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      return res.status(400).json({ error: "Invalid filename" });
    }
    
    const filePath = join(logsDir, filename);
    
    try {
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: "Log file not found" });
      }
      
      // 支持范围请求（用于分页或流式读取大文件）
      const stat = fs.statSync(filePath);
      const fileSize = stat.size;
      
      // 检查是否有范围请求头
      const range = req.headers.range;
      
      if (range) {
        const parts = range.replace(/bytes=/, "").split("-");
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
        const chunksize = (end - start) + 1;
        
        const file = fs.createReadStream(filePath, { start, end });
        const head = {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunksize,
          'Content-Type': 'text/plain',
        };
        
        res.writeHead(206, head);
        file.pipe(res);
      } else {
        // 没有范围请求，返回整个文件
        const head = {
          'Content-Length': fileSize,
          'Content-Type': 'text/plain',
        };
        
        res.writeHead(200, head);
        fs.createReadStream(filePath).pipe(res);
      }
    } catch (error) {
      console.error(`Error reading log file ${filename}:`, error);
      res.status(500).json({ error: "Failed to read log file" });
    }
  });
  
  // 删除日志文件
  app.delete("/logs/:filename", (req: Request, res: Response) => {
    const { filename } = req.params;
    console.log(`Log file deletion request received: ${filename}`);
    
    // 安全检查
    if (filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
      return res.status(400).json({ error: "Invalid filename" });
    }
    
    const filePath = join(logsDir, filename);
    
    try {
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: "Log file not found" });
      }
      
      fs.unlinkSync(filePath);
      res.json({ success: true, message: `Log file ${filename} deleted successfully` });
    } catch (error) {
      console.error(`Error deleting log file ${filename}:`, error);
      res.status(500).json({ error: "Failed to delete log file" });
    }
  });
  
  // 创建MCP服务器实例
  const server = createServer();
  
  // 使用StreamableHTTPServerTransport处理MCP请求
  app.post('/mcp', async (req: Request, res: Response) => {
    console.log(`MCP request received: ${req.method} ${req.url}`, {
      headers: req.headers,
      body: req.body,
      query: req.query
    });
    
    // 检查是否是流式工具调用
    const isStreamingTool = req.body?.method === "tools/call" && 
      ["build_all_images", "deploy_module", "deploy_subproject"].includes(req.body?.params?.name);
    
    // 如果是流式工具且客户端接受text/event-stream，使用SSE
    if (isStreamingTool && req.headers.accept?.includes('text/event-stream')) {
      try {
        // 设置SSE headers
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': 'Cache-Control'
        });
        
        const { name, arguments: args = {}, _meta } = req.body.params;
        const progressToken = _meta?.progressToken;
        
        let stream: AsyncIterable<string>;
        
        switch (name) {
          case "build_all_images":
            stream = await executor.buildAllImagesStream(args as BuildImagesArgs);
            break;
          case "deploy_module":
            stream = await executor.deployModuleStream(args as DeployModuleArgs);
            break;
          case "deploy_subproject":
            stream = await executor.deploySubprojectStream(args as DeploySubprojectArgs);
            break;
          default:
            throw new Error(`Unknown streaming tool: ${name}`);
        }
        
        let messageCount = 0;
        let totalSteps = name === "build_all_images" ? 50 : 30;
        let accumulatedContent = "";
        
        try {
          for await (const chunk of stream) {
            messageCount++;
            accumulatedContent += chunk;
            
            // 计算进度百分比
            const progress = Math.min(Math.round((messageCount / totalSteps) * 100), 100);
            
            // 始终发送内容块（无论是否有progressToken）
            const contentData = {
              jsonrpc: "2.0",
              method: "notifications/message", 
              params: {
                data: chunk,
                level: "info"
              }
            };
            res.write(`data: ${JSON.stringify(contentData)}\n\n`);
            
            // 如果有progressToken，额外发送进度通知
            if (progressToken) {
              const progressData = {
                jsonrpc: "2.0",
                method: "notifications/progress",
                params: {
                  progressToken,
                  progress,
                  total: totalSteps,
                  message: chunk
                }
              };
              res.write(`data: ${JSON.stringify(progressData)}\n\n`);
            }
            
            // 刷新缓冲区 (Express Response对象可能有flush方法)
            if (typeof (res as any).flush === 'function') {
              (res as any).flush();
            }
            
            // 小延迟以便观察流式效果
            await new Promise(resolve => setTimeout(resolve, 200));
          }
          
          // 发送最终完成响应
          const finalResponse = {
            jsonrpc: "2.0",
            id: req.body.id,
            result: {
              content: [
                {
                  type: "text",
                  text: accumulatedContent + "\n=== Task completed successfully ===\n"
                }
              ]
            }
          };
          res.write(`data: ${JSON.stringify(finalResponse)}\n\n`);
          res.end();
          
        } catch (error) {
          const errorResponse = {
            jsonrpc: "2.0",
            id: req.body.id,
            error: {
              code: -32603,
              message: error instanceof Error ? error.message : String(error)
            }
          };
          res.write(`data: ${JSON.stringify(errorResponse)}\n\n`);
          res.end();
        }
        
      } catch (error) {
        console.error("Error in streaming response:", error);
        if (!res.headersSent) {
          res.status(500).json({
            jsonrpc: '2.0',
            error: { code: -32603, message: error instanceof Error ? error.message : String(error) },
            id: req.body.id || null,
          });
        }
      }
    } else {
      // 非流式请求，使用标准MCP处理
      try {
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
          enableJsonResponse: true,
        });
        
        res.on('close', () => {
          console.log('Request closed');
          transport.close();
        });
        
        await server.connect(transport);
        await transport.handleRequest(req, res, req.body);
        
      } catch (error) {
        console.error("Error handling MCP request:", error);
        if (!res.headersSent) {
          res.status(500).json({
            jsonrpc: '2.0',
            error: { code: -32603, message: error instanceof Error ? error.message : String(error) },
            id: req.body.id || null,
          });
        }
      }
    }
  });
  
  // 处理不支持的HTTP方法
  app.get("/mcp", (req: Request, res: Response) => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed" },
      id: null
    });
  });
  
  app.delete("/mcp", (req: Request, res: Response) => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed" },
      id: null
    });
  });
  
  app.put("/mcp", (req: Request, res: Response) => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed" },
      id: null
    });
  });
  
  app.patch("/mcp", (req: Request, res: Response) => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed" },
      id: null
    });
  });
  
  // GitLab webhook端点
  app.post('/gitlab', async (req: Request, res: Response) => {
    console.log('GitLab webhook received:', {
      headers: req.headers,
      event: req.headers['x-gitlab-event'],
      body: req.body
    });
    
    try {
      const event = req.headers['x-gitlab-event'] as string;
      const token = req.headers['x-gitlab-token'] as string;
      
      // 验证webhook token (如果配置了)
      const expectedToken = process.env.GITLAB_WEBHOOK_TOKEN;
      if (expectedToken && token !== expectedToken) {
        console.log('Invalid webhook token');
        return res.status(401).json({ error: 'Invalid token' });
      }
      
      let responseMessage = 'Webhook received';
      let projectInfo: any = null;
      let shouldDeploy = false;
      
      // 只处理push事件
      if (event === 'Push Hook') {
        const pushData = req.body;
        projectInfo = {
          name: pushData.project?.name,
          path_with_namespace: pushData.project?.path_with_namespace,
          branch: pushData.ref?.replace('refs/heads/', ''),
          commit_count: pushData.commits?.length || 0,
          user_name: pushData.user_name
        };
        
        console.log(`Push to ${projectInfo.branch} in ${projectInfo.path_with_namespace} by ${projectInfo.user_name}`);
        console.log(`Commits: ${projectInfo.commit_count}`);
        
        // 检查是否推送到目标分支
        const targetBranches = process.env.DEPLOY_BRANCHES?.split(',') || ['main', 'master'];
        if (targetBranches.includes(projectInfo.branch)) {
          shouldDeploy = true;
          responseMessage = `Push to ${projectInfo.branch} will trigger deployment`;
        } else {
          responseMessage = `Push to ${projectInfo.branch} processed (no deployment)`;
        }
      } else {
        console.log(`Ignoring event type: ${event}`);
        responseMessage = `Event ${event} ignored (only Push Hook triggers deployment)`;
      }
      
      // 如果需要部署，触发部署流程
      if (shouldDeploy && projectInfo) {
        console.log(`Triggering deployment for project: ${projectInfo.path_with_namespace}`);
        
        // 异步触发部署，不阻塞webhook响应
        setTimeout(async () => {
          try {
            // 从项目路径推断子项目名称
            const subprojectName = projectInfo.path_with_namespace?.split('/').pop() || projectInfo.name;
            
            console.log(`Starting deployment for subproject: ${subprojectName}`);
            
            // 调用部署流
            const stream = await executor.deploySubprojectStream({ 
              subproject: subprojectName 
            } as DeploySubprojectArgs);
            
            // 处理部署流输出
            for await (const chunk of stream) {
              console.log(`[Deployment] ${chunk}`);
            }
            
            console.log(`Deployment completed for ${subprojectName}`);
          } catch (deployError) {
            console.error(`Deployment failed:`, deployError);
          }
        }, 1000); // 延迟1秒确保webhook响应已发送
      }
      
      // 返回成功响应
      res.json({ 
        status: 'success', 
        message: responseMessage,
        event: event,
        project: projectInfo,
        will_deploy: shouldDeploy,
        timestamp: new Date().toISOString()
      });
      
    } catch (error) {
      console.error('Error processing GitLab webhook:', error);
      res.status(500).json({ 
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error)
      });
    }
  });
  
  // GitLab webhook健康检查端点
  app.get('/gitlab', (req: Request, res: Response) => {
    res.json({ 
      status: 'ok', 
      service: 'GitLab Webhook Receiver',
      version: 'GitLab 12 CE',
      endpoint: '/gitlab',
      supported_events: [
        'Push Hook',
        'Merge Request Hook', 
        'Tag Push Hook',
        'Pipeline Hook',
        'Build Hook'
      ]
    });
  });
  
  const serverInstance = app.listen(port, host, () => {
    console.log(`Deployment MCP Tool listening on ${host}:${port}`);
    console.log(`Health check: http://${host}:${port}/`);
    console.log(`Streamable HTTP endpoint: http://${host}:${port}/mcp`);
  });
  
  // 设置服务器超时为2小时，适应长时间部署任务
  serverInstance.setTimeout(2 * 60 * 60 * 1000); // 2小时超时
  
  // 当服务器关闭时清理资源
  process.on('SIGINT', () => {
    console.log('Shutting down...');
    serverInstance.close(() => {
      console.log('MCP server closed');
      process.exit(0);
    });
  });
}