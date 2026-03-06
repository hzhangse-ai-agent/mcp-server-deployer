#!/bin/bash

# === 获取脚本目录 ===
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# === 按依赖顺序加载所有子脚本 ===
# 1. 首先加载配置（定义所有全局变量）
source "${SCRIPT_DIR}/scripts/config.sh"

# 2. 加载Git相关函数（被其他模块依赖）
source "${SCRIPT_DIR}/scripts/git.sh"

# 3. 加载工具函数（依赖config.sh和git.sh的部分函数）
source "${SCRIPT_DIR}/scripts/utils.sh"

# 4. 加载构建函数（依赖config.sh、git.sh、utils.sh）
source "${SCRIPT_DIR}/scripts/build-image.sh"

# 5. 最后加载部署函数（依赖所有前面的模块）
source "${SCRIPT_DIR}/scripts/deploy.sh"

# === 验证加载是否成功 ===
if [[ $? -ne 0 ]]; then
    echo "❌ Error: Failed to load required scripts"
    exit 1
fi

# === 主菜单 ===
show_main_menu() {
    echo ""
    echo "=========================================="
    echo "    Deployment Tool - Main Menu"
    echo "=========================================="
    echo "1. Git Operations"
    echo "2. Build Images"
    echo "3. Deploy Modules"
    echo "4. Deploy Subprojects"
    echo "5. Exit"
    echo "=========================================="
    read -p "Please select an option (1-5): " choice
    
    case $choice in
        1)
            show_git_menu
            ;;
        2)
            show_build_menu
            ;;
        3)
            show_deploy_module_menu
            ;;
        4)
            show_deploy_subproject_menu
            ;;
        5)
            echo "Exiting..."
            exit 0
            ;;
        *)
            echo "Invalid option. Please try again."
            show_main_menu
            ;;
    esac
}

# === Git 操作菜单 ===
show_git_menu() {
    echo ""
    echo "=========================================="
    echo "        Git Operations Menu"
    echo "=========================================="
    echo "1. Pull all subprojects"
    echo "2. Pull specific subproject"
    echo "3. Back to main menu"
    echo "=========================================="
    read -p "Please select an option (1-3): " choice
    
    case $choice in
        1)
            git_pull_all_subprojects "$GIT_BRANCH"
            show_git_menu
            ;;
        2)
            git_pull_specific_subproject "$GIT_BRANCH"
            show_git_menu
            ;;
        3)
            show_main_menu
            ;;
        *)
            echo "Invalid option. Please try again."
            show_git_menu
            ;;
    esac
}

# === 构建菜单 ===
show_build_menu() {
    echo ""
    echo "=========================================="
    echo "        Build Images Menu"
    echo "=========================================="
    echo "1. Build all images"
    echo "2. Back to main menu"
    echo "=========================================="
    read -p "Please select an option (1-2): " choice
    
    case $choice in
        1)
            build_all_images
            show_build_menu
            ;;
        2)
            show_main_menu
            ;;
        *)
            echo "Invalid option. Please try again."
            show_build_menu
            ;;
    esac
}

# === 部署模块菜单 ===
show_deploy_module_menu() {
    echo ""
    echo "=========================================="
    echo "        Deploy Modules Menu"
    echo "=========================================="
    echo "1. Deploy module by name"
    echo "2. Deploy module by number"
    echo "3. Back to main menu"
    echo "=========================================="
    read -p "Please select an option (1-3): " choice
    
    case $choice in
        1)
            read -p "Enter module name: " module_name
            deploy_module "$module_name"
            show_deploy_module_menu
            ;;
        2)
            deploy_module_by_number
            show_deploy_module_menu
            ;;
        3)
            show_main_menu
            ;;
        *)
            echo "Invalid option. Please try again."
            show_deploy_module_menu
            ;;
    esac
}

# === 部署子项目菜单 ===
show_deploy_subproject_menu() {
    echo ""
    echo "=========================================="
    echo "      Deploy Subprojects Menu"
    echo "=========================================="
    echo "1. Deploy subproject by name"
    echo "2. Deploy subproject by number"
    echo "3. Back to main menu"
    echo "=========================================="
    read -p "Please select an option (1-3): " choice
    
    case $choice in
        1)
            read -p "Enter subproject name: " subproject_name
            deploy_subproject "$subproject_name"
            show_deploy_subproject_menu
            ;;
        2)
            deploy_subproject_by_number
            show_deploy_subproject_menu
            ;;
        3)
            show_main_menu
            ;;
        *)
            echo "Invalid option. Please try again."
            show_deploy_subproject_menu
            ;;
    esac
}

# === 命令行参数处理 ===
if [[ $# -gt 0 ]]; then
    case "$1" in
        "pull-all")
            git_pull_all_subprojects "$GIT_BRANCH"
            ;;
        "pull")
            if [[ $# -gt 1 ]]; then
                git_pull_subproject "$2" "$GIT_BRANCH"
            else
                git_pull_specific_subproject "$GIT_BRANCH"
            fi
            ;;
        "build-all")
            build_all_images
            ;;
        "deploy-module")
            if [[ $# -gt 1 ]]; then
                deploy_module "$2"
            else
                deploy_module_by_number
            fi
            ;;
        "deploy-subproject")
            if [[ $# -gt 1 ]]; then
                deploy_subproject "$2"
            else
                deploy_subproject_by_number
            fi
            ;;
        *)
            echo "Usage: $0 [command] [args]"
            echo ""
            echo "Commands:"
            echo "  pull-all                    Pull all subprojects"
            echo "  pull [subproject]           Pull specific subproject or show selection menu"
            echo "  build-all                   Build all images"
            echo "  deploy-module [module]      Deploy specific module or show selection menu"
            echo "  deploy-subproject [name]    Deploy specific subproject or show selection menu"
            echo ""
            echo "If no command is provided, the interactive menu will be shown."
            exit 1
            ;;
    esac
else
    # 如果没有命令行参数，显示交互式菜单
    if [[ "${BASH_SOURCE[0]}" == "${0}" ]]; then
        show_main_menu
    fi
   
fi