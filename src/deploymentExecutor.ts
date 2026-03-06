import { spawn } from "child_process";
import { dirname, join } from "path";
import {
  BuildImagesArgs,
  DeployModuleArgs,
  DeploySubprojectArgs,
  ListModulesArgs,
  ListSubprojectsArgs,
} from "./deploytools";
import {
  executeDeploymentTask,
  executeDeploymentTaskWithLogPath,
  executeDeploymentTaskWithLogUrl,
  deployModuleWithStream,
  deploySubprojectWithStream,
  TaskType
} from "./deploymentUtils";

// 动态确定脚本所在目录
const DEPLOYMENT_TOOLS_DIR = dirname(__dirname);
const SETUP_SCRIPT = join(DEPLOYMENT_TOOLS_DIR, "setup.sh");

export class DeploymentExecutor {
  // 验证模块是否存在
  private async validateModule(module: string): Promise<boolean> {
    const { stdout, code } = await this.executeCommand("/bin/bash", [
      "-c",
      `source "${SETUP_SCRIPT}" && get_all_modules | grep -q "^${module}$"`
    ]);
    return code === 0;
  }

  // 验证子项目是否存在
  private async validateSubproject(subproject: string): Promise<boolean> {
    const { stdout, code } = await this.executeCommand("/bin/bash", [
      "-c",
      `source "${SETUP_SCRIPT}" && echo "\${!SUBPROJECTS[@]}" | grep -q -w "${subproject}"`
    ]);
    return code === 0;
  }

  private async executeCommand(
    command: string,
    args: string[] = [],
    cwd?: string
  ): Promise<{ stdout: string; stderr: string; code: number }> {
    return new Promise((resolve) => {
      const options: any = {
        cwd: cwd || process.cwd(),
        env: process.env, // 自动继承当前进程的环境变量
      };
      const child = spawn(command, args, options);

      let stdout = "";
      let stderr = "";

      child.stdout.on("data", (data) => {
        stdout += data.toString();
      });

      child.stderr.on("data", (data) => {
        stderr += data.toString();
      });

      child.on("close", (code) => {
        resolve({ stdout, stderr, code: code || 0 });
      });
    });
  }

  // 流式构建方法
  async buildAllImagesStream(_args: BuildImagesArgs): Promise<AsyncIterable<string>> {
    console.info("DEBUG: buildAllImagesStream called with args:", _args);
    const result = await executeDeploymentTask('build_all_images', _args);
    console.info("DEBUG: executeDeploymentTask returned for build_all_images");
    
    return result;
  }

  async deployModuleStream(args: DeployModuleArgs): Promise<AsyncIterable<string>> {
    console.info("DEBUG: deployModuleStream called with args:", args);
    const result = await deployModuleWithStream('deploy_module', args);
    console.info("DEBUG: deployModuleWithStream returned for deploy_module");
    
    return result;
  }

  async deploySubprojectStream(args: DeploySubprojectArgs): Promise<AsyncIterable<string>> {
    console.info("DEBUG: deploySubprojectStream called with args:", args);
    const result = await deploySubprojectWithStream('deploy_subproject', args);
    console.info("DEBUG: deploySubprojectWithStream returned for deploy_subproject");
    
    return result;
  }

  // 返回日志文件路径的部署方法
  async buildAllImagesWithLogPath(_args: BuildImagesArgs): Promise<string> {
    console.info("DEBUG: buildAllImagesWithLogPath called with args:", _args);
    const result = await executeDeploymentTaskWithLogPath('build_all_images', _args);
    console.info("DEBUG: executeDeploymentTaskWithLogPath returned for build_all_images");
    return result;
  }

  async deployModuleWithLogPath(args: DeployModuleArgs): Promise<string> {
    console.info("DEBUG: deployModuleWithLogPath called with args:", args);
    const result = await executeDeploymentTaskWithLogPath('deploy_module', args);
    console.info("DEBUG: executeDeploymentTaskWithLogPath returned for deploy_module");
    return result;
  }

  async deploySubprojectWithLogPath(args: DeploySubprojectArgs): Promise<string> {
    console.info("DEBUG: deploySubprojectWithLogPath called with args:", args);
    const result = await executeDeploymentTaskWithLogPath('deploy_subproject', args);
    console.info("DEBUG: executeDeploymentTaskWithLogPath returned for deploy_subproject");
    return result;
  }

  // 返回日志文件URL的部署方法
  async buildAllImagesWithLogUrl(_args: BuildImagesArgs, reqHost: string, reqProtocol: string): Promise<string> {
    console.info("DEBUG: buildAllImagesWithLogUrl called with args:", _args);
    const result = await executeDeploymentTaskWithLogUrl('build_all_images', _args, reqHost, reqProtocol);
    console.info("DEBUG: executeDeploymentTaskWithLogUrl returned for build_all_images");
    return result;
  }

  async deployModuleWithLogUrl(args: DeployModuleArgs, reqHost: string, reqProtocol: string): Promise<string> {
    console.info("DEBUG: deployModuleWithLogUrl called with args:", args);
    const result = await executeDeploymentTaskWithLogUrl('deploy_module', args, reqHost, reqProtocol);
    console.info("DEBUG: executeDeploymentTaskWithLogUrl returned for deploy_module");
    return result;
  }

  async deploySubprojectWithLogUrl(args: DeploySubprojectArgs, reqHost: string, reqProtocol: string): Promise<string> {
    console.info("DEBUG: deploySubprojectWithLogUrl called with args:", args);
    const result = await executeDeploymentTaskWithLogUrl('deploy_subproject', args, reqHost, reqProtocol);
    console.info("DEBUG: executeDeploymentTaskWithLogUrl returned for deploy_subproject");
    return result;
  }

  // 保持原有的同步方法用于兼容
  async buildAllImages(_args: BuildImagesArgs): Promise<string> {
    // 直接调用脚本中的构建逻辑，环境变量会自动传递
    // 使用head -n -1去掉最后一行的show_menu调用，避免进入交互模式
    const { stdout, stderr, code } = await this.executeCommand(
      "bash",
      ["-c", `source <(head -n -1 ${SETUP_SCRIPT}) && echo "2" | show_menu`],
      DEPLOYMENT_TOOLS_DIR
    );

    if (code !== 0) {
      throw new Error(`Build failed with code ${code}: ${stderr}`);
    }

    return `Build completed successfully:\n${stdout}`;
  }



  async listModules(_args: ListModulesArgs): Promise<string> {
    // 调用 setup.sh 脚本中的 get_all_modules 函数
    const { stdout, stderr, code } = await this.executeCommand("/bin/bash", [
      "-c",
      `source "${SETUP_SCRIPT}" && get_all_modules`,
    ]);

    if (code !== 0) {
      throw new Error(`Failed to list modules with code ${code}: ${stderr}`);
    }

    // 解析输出并创建数组
    const modules = stdout
      .trim()
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    return JSON.stringify({ modules });
  }

  async listSubprojects(_args: ListSubprojectsArgs): Promise<string> {
    // 调用 setup.sh 脚本获取 SUBPROJECTS 数组的键
    const { stdout, stderr, code } = await this.executeCommand("/bin/bash", [
      "-c",
      `source "${SETUP_SCRIPT}" && echo "\${!SUBPROJECTS[@]}"`,
    ]);

    if (code !== 0) {
      throw new Error(
        `Failed to list subprojects with code ${code}: ${stderr}`
      );
    }

    // 解析输出并创建数组
    const subprojects = stdout
      .trim()
      .split(" ")
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    return JSON.stringify({ subprojects });
  }
}
