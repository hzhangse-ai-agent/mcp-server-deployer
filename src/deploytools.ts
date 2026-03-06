import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";

// 定义工具的输入参数模式
export const buildImagesSchema = z.object({});

export const deployModuleSchema = z.object({
  module: z.string().min(1, "Module name is required"),
});

export const deploySubprojectSchema = z.object({
  subproject: z.string().min(1, "Subproject name is required"),
});

// 添加获取模块和子项目列表的schema
export const listModulesSchema = z.object({});

export const listSubprojectsSchema = z.object({});

export type BuildImagesArgs = z.infer<typeof buildImagesSchema>;
export type DeployModuleArgs = z.infer<typeof deployModuleSchema>;
export type DeploySubprojectArgs = z.infer<typeof deploySubprojectSchema>;
export type ListModulesArgs = z.infer<typeof listModulesSchema>;
export type ListSubprojectsArgs = z.infer<typeof listSubprojectsSchema>;

export const tools = [
  {
    name: "build_all_images",
    description: "Build all Docker images for the project",
    inputSchema: zodToJsonSchema(buildImagesSchema),
  },
  {
    name: "deploy_module",
    description: "Deploy a specific module of the project",
    inputSchema: zodToJsonSchema(deployModuleSchema),
  },
  {
    name: "deploy_subproject",
    description: "Deploy a specific subproject of the project",
    inputSchema: zodToJsonSchema(deploySubprojectSchema),
  },
  {
    name: "list_modules",
    description: "List all available modules for deployment",
    inputSchema: zodToJsonSchema(listModulesSchema),
  },
  {
    name: "list_subprojects",
    description: "List all available subprojects for deployment",
    inputSchema: zodToJsonSchema(listSubprojectsSchema),
  },
];

// 确保正确导出所有内容
export { z };