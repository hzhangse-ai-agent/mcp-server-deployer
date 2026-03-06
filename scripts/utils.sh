#!/bin/bash

# === 依赖声明 ===
# 此脚本依赖以下变量（必须在加载前定义）：
# - LOG_FILE: 日志文件路径
# - INSTALL_NS: 安装命名空间
# - BASE_REPO: 基础仓库地址
# - WORKSPACE: 工作空间路径
# - build_tools: 构建工具名称
# - REPO_CREDENTIALS: 仓库凭据

# 此脚本依赖以下函数（必须在加载前定义）：
# - get_module_name: 获取模块名称（来自 git.sh）
# - get_local_path: 获取本地路径（来自 git.sh）

# === 日志函数：双重输出 - 既写文件也输出到stdout ===
log_info() {
    local msg="[INFO] $(date '+%Y-%m-%d %H:%M:%S') $1"
    echo "$msg" >> "$LOG_FILE"
    echo "$msg"  # 同时输出到stdout，供Node.js捕获
}

log_error() {
    local msg="[ERROR] $(date '+%Y-%m-%d %H:%M:%S') $1"
    echo "$msg" >> "$LOG_FILE"
    echo "$msg"  # 同时输出到stdout，供Node.js捕获
}

# === 替换脚本变量 ===
replace_script_vars() {
    local file=$1
    local temp_file="${file}.tmp"
    
    if [[ -f "$file" ]]; then
        log_info "Replacing script variables in file: $file"
        
        # 使用 sed 替换脚本变量
        sed "s/\${INSTALL_NS}/$INSTALL_NS/g" "$file" > "$temp_file"
        
        if mv "$temp_file" "$file"; then
            log_info "Script variables replaced in file: $file"
        else
            log_error "Failed to replace script variables in file: $file"
            return 1
        fi
    else
        log_error "File not found: $file"
        return 1
    fi
}

# === 更新 Kubernetes 部署文件中的镜像版本 ===
update_deployment_file() {
    local deployment_file=$1
    local image_name=$2
    local image_tag=$3
    local subproject=$4

    if [[ -f "$deployment_file" ]]; then
        # 获取模块名
        local module_name=$(get_module_name "$subproject")
        log_info "Updating image in deployment file: $deployment_file to ${BASE_REPO}/${module_name}/${image_name}:${image_tag}"

        local temp_file="${deployment_file}.tmp"
        # 使用 cat 确保读取所有内容，包括最后一行
        cat "$deployment_file" | while IFS= read -r line || [[ -n "$line" ]]; do
            if [[ "$line" == *"image: "*"$image_name"* ]]; then
                local indent="${line%%image:*}"
                echo "${indent}image: ${BASE_REPO}/${module_name}/${image_name}:${image_tag}"
            else
                echo "$line"
            fi
        done > "$temp_file"

        if mv "$temp_file" "$deployment_file"; then
            log_info "Updated deployment file: $deployment_file"
        else
            log_error "Failed to save updated deployment file: $deployment_file"
            return 1
        fi
    else
        log_error "Deployment file not found: $deployment_file"
        return 1
    fi
}

# === 查找包含 Dockerfile 的目录 ===
find_docker_directories() {
    local subproject=$1
    local local_path=$(get_local_path "$subproject")
    local base_dir="${WORKSPACE%/}/$local_path"
    find "$base_dir" -type f -name "Dockerfile" -exec dirname {} \;
}

# === 检查镜像是否存在（远程和本地） ===
# 返回值：0-远程存在，1-本地存在，2-都不存在
check_image() {
    local image_full=$1
    # 使用更可靠的方法分离仓库名和标签
    local tag="${image_full##*:}"
    local repo_name="${image_full%:*}"
    
    log_info "Checking image: $image_full"
    
    # 1. 检查远程镜像是否存在
    log_info "Checking remote image: skopeo list-tags --tls-verify=false --creds ${REPO_CREDENTIALS} docker://${repo_name}"
    local tags_json=$(skopeo list-tags --tls-verify=false --creds ${REPO_CREDENTIALS} docker://${repo_name} 2>> $LOG_FILE)
    
    if [[ $? -eq 0 ]]; then
        # 检查标签是否在返回的标签列表中
        if echo "$tags_json" | grep -q "\"${tag}\""; then
            log_info "Remote image exists: $image_full"
            return 0
        fi
    else
        # 如果 skopeo 失败，尝试直接检查镜像是否存在
        log_info "Trying to inspect image directly: skopeo inspect --tls-verify=false --creds ${REPO_CREDENTIALS} docker://${repo_name}:${tag}"
        if skopeo inspect --tls-verify=false --creds ${REPO_CREDENTIALS} docker://${repo_name}:${tag} >> $LOG_FILE 2>&1; then
            log_info "Remote image exists: $image_full"
            return 0
        fi
    fi
    
    log_info "Remote image does not exist: $image_full"
    
    # 2. 检查本地镜像是否存在
    log_info "Checking local image: $image_full"
    if $build_tools images --format "{{.Name}}:{{.Tag}}" | grep -q "^${image_full}$"; then
        log_info "Local image exists: $image_full"
        return 1
    fi
    
    log_info "Local image does not exist: $image_full"
    return 2
}