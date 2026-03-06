import { spawn } from "child_process";
import { dirname, join, basename } from "path";
import * as fs from "fs";
import { DeployModuleArgs, DeploySubprojectArgs, BuildImagesArgs } from "./deploytools";

// 动态确定脚本所在目录
const DEPLOYMENT_TOOLS_DIR = dirname(__dirname);
const SETUP_SCRIPT = join(DEPLOYMENT_TOOLS_DIR, "setup.sh");

// 任务类型
export type TaskType = 'deploy_module' | 'deploy_subproject' | 'build_all_images';

// 日志条目接口
export interface LogEntry {
  type: 'log' | 'status' | 'error';
  content: string;
  timestamp?: Date;
}

// 部署配置接口
export interface DeploymentConfig {
  command: string;
  args: string[];
  taskName: string;
  successMessage: string;
  errorMessage: string;
}

/**
 * 创建唯一的日志文件路径
 * @param taskType 任务类型
 * @returns 日志文件路径
 */
export function createLogFile(taskType: TaskType): string {
  const timestamp = Date.now();
  const logFile = join(DEPLOYMENT_TOOLS_DIR, 'logs', `build_deploy_${timestamp}.log`);
  
  // 确保日志目录存在
  const logDir = dirname(logFile);
  if (!fs.existsSync(logDir)) {
    fs.mkdirSync(logDir, { recursive: true });
  }
  
  return logFile;
}

/**
 * 执行命令并返回日志流
 * @param command 要执行的命令
 * @param args 命令参数
 * @param cwd 工作目录
 * @param logFile 日志文件路径
 * @param config 部署配置
 * @returns 异步可迭代的日志流
 */
export function executeCommandWithLogStream(
  command: string,
  args: string[],
  cwd: string,
  logFile: string,
  config: DeploymentConfig
): AsyncIterable<string> {
  console.error("DEBUG: executeCommandWithLogStream called with:", { command, args, cwd, logFile, config });
  
  return {
    async *[Symbol.asyncIterator]() {
      console.error("DEBUG: AsyncIterator started");
      // 发送开始状态
      yield `Starting ${config.taskName}\n`;
      
      try {
        console.error("DEBUG: About to spawn command:", command, args);
        const child = spawn(command, args, {
          cwd,
          env: { 
            ...process.env,
            LOG_FILE: logFile
          }
          //shell: '/bin/bash' // 使用shell模式，确保bash命令能正确执行
        });
        
        console.error("DEBUG: Process spawned with PID:", child.pid);
        
        // 创建Promise来跟踪进程完成，添加超时机制
        const exitPromise = new Promise<number>((resolve, reject) => {
          // 设置2小时超时，适应长时间部署任务
          const timeout = setTimeout(() => {
            console.error("DEBUG: Process timeout after 2 hours, killing PID:", child.pid);
            child.kill('SIGTERM');
            reject(new Error('Process timeout after 2 hours'));
          }, 2 * 60 * 60 * 1000); // 2小时超时
          
          child.on("close", (code) => {
            clearTimeout(timeout);
            console.error("DEBUG: Process closed with code:", code);
            resolve(code || 0);
          });
          
          child.on("error", (error) => {
            clearTimeout(timeout);
            console.error("DEBUG: Process error:", error);
            reject(error);
          });
        });
        
        // 实时处理stdout
        let lastHeartbeat = Date.now();
        for await (const chunk of child.stdout) {
          const text = chunk.toString();
          console.error("DEBUG: stdout data:", text);
          yield text;
          
          // 如果超过10秒没有输出，发送心跳
          if (Date.now() - lastHeartbeat > 10000) {
            const timestamp = new Date().toISOString();
            yield `[HEARTBEAT] ${timestamp}\n`;
            lastHeartbeat = Date.now();
          }
        }
        
        // 实时处理stderr
        let lastHeartbeatError = Date.now();
        for await (const chunk of child.stderr) {
          const text = chunk.toString();
          console.error("DEBUG: stderr data:", text);
          yield `[ERROR] ${text}`;
          
          // 如果超过10秒没有输出，发送心跳
          if (Date.now() - lastHeartbeatError > 10000) {
            const timestamp = new Date().toISOString();
            yield `[HEARTBEAT] ${timestamp}
`;
            lastHeartbeatError = Date.now();
          }
        }
        
        // 等待进程完成
        const code = await exitPromise;
        console.error("DEBUG: Command execution completed with code:", code);
        
        if (code !== 0) {
          yield `${config.errorMessage} with code ${code}\n`;
          throw new Error(`${config.errorMessage} with code ${code}`);
        }
        
        // 发送完成状态
        yield `${config.successMessage}\n`;
        yield `=== FINAL RESULT ===\n`;
        yield `${config.successMessage}\n`;
      } catch (error) {
        console.error("DEBUG: Error in executeCommandWithLogStream:", error);
        yield `${config.errorMessage}: ${error instanceof Error ? error.message : String(error)}\n`;
        throw error;
      }
    }
  };
}

/**
 * 获取部署配置
 * @param taskType 任务类型
 * @param args 任务参数
 * @returns 部署配置
 */
export function getDeploymentConfig(taskType: TaskType, args: any): DeploymentConfig {
  switch (taskType) {
    case 'deploy_subproject':
      return {
        command: "bash",
        args: [
          "-c",
          `echo "Starting deployment for subproject: ${(args as DeploySubprojectArgs).subproject}" && source "${SETUP_SCRIPT}" && deploy_subproject "${(args as DeploySubprojectArgs).subproject}" && echo "Deployment completed successfully"`
        ],
        taskName: `deployment for subproject: ${(args as DeploySubprojectArgs).subproject}`,
        successMessage: `Deployment completed successfully for subproject: ${(args as DeploySubprojectArgs).subproject}`,
        errorMessage: `Deployment failed for subproject: ${(args as DeploySubprojectArgs).subproject}`
      };
    case 'deploy_module':
      return {
        command: "bash",
        args: [
          "-c",
          `echo "Starting deployment for module: ${(args as DeployModuleArgs).module}" && source "${SETUP_SCRIPT}" && deploy_module "${(args as DeployModuleArgs).module}" && echo "Deployment completed successfully"`
        ],
        taskName: `deployment for module: ${(args as DeployModuleArgs).module}`,
        successMessage: `Module deployment completed successfully: ${(args as DeployModuleArgs).module}`,
        errorMessage: `Module deployment failed: ${(args as DeployModuleArgs).module}`
      };
    case 'build_all_images':
      return {
        command: "bash",
        args: [
          "-c",
          `echo "Starting build all images..." && head -n -1 ${SETUP_SCRIPT} > /tmp/setup_tmp.sh && source /tmp/setup_tmp.sh && echo "2" | show_menu && rm -f /tmp/setup_tmp.sh && echo "Build completed successfully"`
        ],
        taskName: "build all images",
        successMessage: "Build all images completed successfully",
        errorMessage: "Build failed"
      };
    default:
      throw new Error(`Unknown task type: ${taskType}`);
  }
}

/**
 * 执行部署任务并返回日志流
 * @param taskType 任务类型
 * @param args 任务参数
 * @returns 异步可迭代的日志流
 */
export async function executeDeploymentTask(
  taskType: TaskType,
  args: any
): Promise<AsyncIterable<string>> {
  console.log("DEBUG: executeDeploymentTask called with taskType:", taskType, "args:", args);
  const logFile = createLogFile(taskType);
  const config = getDeploymentConfig(taskType, args);
  console.log("DEBUG: Config created:", config);
  
  console.log("DEBUG: About to call executeCommandWithLogStream");
  const result = executeCommandWithLogStream(
    config.command,
    config.args,
    DEPLOYMENT_TOOLS_DIR,
    logFile,
    config
  );
  console.log("DEBUG: executeCommandWithLogStream returned");
  
  return result;
}

/**
 * 执行部署任务并返回日志文件路径
 * @param taskType 任务类型
 * @param args 任务参数
 * @returns 日志文件路径
 */
export async function executeDeploymentTaskWithLogPath(
  taskType: TaskType,
  args: any
): Promise<string> {
  console.log("DEBUG: executeDeploymentTaskWithLogPath called with taskType:", taskType, "args:", args);
  const logFile = createLogFile(taskType);
  const config = getDeploymentConfig(taskType, args);
  console.log("DEBUG: Config created:", config);
  
  console.log("DEBUG: About to call executeCommandWithLogStream");
  const logStream = executeCommandWithLogStream(
    config.command,
    config.args,
    DEPLOYMENT_TOOLS_DIR,
    logFile,
    config
  );
  console.log("DEBUG: executeCommandWithLogStream returned");
  
  // 启动后台任务执行但不等待结果
  (async () => {
    try {
      for await (const chunk of logStream) {
        console.error(`DEBUG: Log from ${taskType}:`, chunk);
      }
      console.error(`DEBUG: ${taskType} completed successfully`);
    } catch (error) {
      console.error(`DEBUG: Error in ${taskType}:`, error);
    }
  })();
  
  return logFile;
}

// 返回流式响应的部署方法
export async function deployModuleWithStream(
  taskType: TaskType,
  args: any
): Promise<AsyncIterable<string>> {
  console.log("DEBUG: executeDeploymentTaskWithStream called with taskType:", taskType, "args:", args);
  
  const logFile = createLogFile(taskType);
  const config = getDeploymentConfig(taskType, args);
  console.log("DEBUG: Config created:", config);
  
  console.log("DEBUG: About to call executeCommandWithLogStream");
  const result = executeCommandWithLogStream(
    config.command,
    config.args,
    DEPLOYMENT_TOOLS_DIR,
    logFile,
    config
  );
  console.log("DEBUG: executeCommandWithLogStream returned");
  
  return result;
}

  // 返回流式响应的部署方法
export async function deploySubprojectWithStream(
  taskType: TaskType,
  args: any
): Promise<AsyncIterable<string>> {
  console.log("DEBUG: executeDeploymentTaskWithStream called with taskType:", taskType, "args:", args);
  
  const logFile = createLogFile(taskType);
  const config = getDeploymentConfig(taskType, args);
  console.log("DEBUG: Config created:", config);
  
  console.log("DEBUG: About to call executeCommandWithLogStream");
  const result = executeCommandWithLogStream(
    config.command,
    config.args,
    DEPLOYMENT_TOOLS_DIR,
    logFile,
    config
  );
  console.log("DEBUG: executeCommandWithLogStream returned");
  
  return result;
}

  // 执行部署任务并返回日志文件URL
export async function executeDeploymentTaskWithLogUrl(
  taskType: TaskType,
  args: any,
  reqHost: string,
  reqProtocol: string
): Promise<string> {
  console.error("DEBUG: executeDeploymentTaskWithLogUrl called with taskType:", taskType, "args:", args);
  const logFile = await executeDeploymentTaskWithLogPath(taskType, args);
  
  // 从文件路径中提取文件名
  const logFileName = basename(logFile);
  
  // 构建日志文件URL
  const logUrl = `${reqProtocol}://${reqHost}/logs/${logFileName}`;
  
  console.error("DEBUG: Log URL created:", logUrl);
  return logUrl;
}

// 返回日志文件URL的构建方法（保留用于兼容性）
export async function buildAllImagesWithLogUrl(
  _args: BuildImagesArgs,
  reqHost: string,
  reqProtocol: string
): Promise<string> {
  return executeDeploymentTaskWithLogUrl("build_all_images", _args, reqHost, reqProtocol);
}