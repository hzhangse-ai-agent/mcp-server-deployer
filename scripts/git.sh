#!/bin/bash

# === 子项目信息解析函数 ===
# 获取Git URL
get_git_url() {
    local subproject=$1
    echo "${SUBPROJECTS[$subproject]}"
}

# 从Git URL提取本地路径
get_local_path() {
    local subproject=$1
    local git_url="${SUBPROJECTS[$subproject]}"
    # 从URL中提取完整路径部分，如：${GIT_REPO_URL}/your-org/your-project.git -> your-org/your-project
    # 移除协议和域名部分，保留路径
    echo "$git_url" | sed 's|^[^:]*://[^/]*/||' | sed 's|\.git||'
}

# 获取镜像名（直接使用子项目key）
get_image_name() {
    local subproject=$1
    echo "$subproject"
}

# === 从 Git URL 提取模块名 ===
get_module_name() {
    local subproject=$1
    local git_url="${SUBPROJECTS[$subproject]}"
    # 移除 ${GIT_REPO_URL}/ 前缀，然后取第一级目录
    echo "$git_url" | sed "s|${GIT_REPO_URL}/||" | cut -d'/' -f1
}

# === 获取所有唯一的模块列表 ===
get_all_modules() {
    local modules=()
    for subproject in "${!SUBPROJECTS[@]}"; do
        local module=$(get_module_name "$subproject")
        # 添加到数组，去重
        if [[ ! " ${modules[*]} " =~ " ${module} " ]]; then
            modules+=("$module")
        fi
    done
    printf '%s\n' "${modules[@]}"
}

# === 获取指定模块下的所有子项目 ===
get_subprojects_by_module() {
    local target_module=$1
    local subprojects=()
    for subproject in "${!SUBPROJECTS[@]}"; do
        local module=$(get_module_name "$subproject")
        if [[ "$module" == "$target_module" ]]; then
            subprojects+=("$subproject")
        fi
    done
    printf '%s\n' "${subprojects[@]}"
}

# === 获取远程仓库默认分支 ===
get_remote_default_branch() {
    local repo_url="$1"
    local username="$2"
    local password="$3"
    
    # 将日志信息重定向到stderr，避免污染返回值
    {
        log_info "Detecting default branch for $repo_url"
    } >&2
    
    # 根据协议类型处理
    if [[ "$repo_url" == ssh://* ]]; then
        # SSH协议
        local default_branch=$(git ls-remote --symref "$repo_url" HEAD 2>> "$LOG_FILE" | grep 'ref: refs/heads/' | sed 's|.*ref: refs/heads/||' | awk '{print $1}')
        echo "$default_branch"
    elif [[ -n "$username" && -n "$password" ]]; then
        # HTTP协议且有用户名密码
        if [[ "$repo_url" == http://* ]]; then
            local auth_url="http://${username}:${password}@${repo_url#http://}"
            local default_branch=$(git ls-remote --symref "$auth_url" HEAD 2>> "$LOG_FILE" | grep 'ref: refs/heads/' | sed 's|.*ref: refs/heads/||' | awk '{print $1}')
            echo "$default_branch"
        elif [[ "$repo_url" == https://* ]]; then
            local auth_url="https://${username}:${password}@${repo_url#https/}"
            local default_branch=$(git ls-remote --symref "$auth_url" HEAD 2>> "$LOG_FILE" | grep 'ref: refs/heads/' | sed 's|.*ref: refs/heads/||' | awk '{print $1}')
            echo "$default_branch"
        fi
    else
        # HTTP协议但无用户名密码
        local default_branch=$(git ls-remote --symref "$repo_url" HEAD 2>> "$LOG_FILE" | grep 'ref: refs/heads/' | sed 's|.*ref: refs/heads/||' | awk '{print $1}')
        echo "$default_branch"
    fi
}

# === 构建带认证的URL ===
build_auth_url() {
    local repo_url="$1"
    local username="$2"
    local password="$3"
    
    if [[ "$repo_url" == ssh://* ]]; then
        echo "$repo_url"
    elif [[ -n "$username" && -n "$password" ]]; then
        if [[ "$repo_url" == http://* ]]; then
            echo "http://${username}:${password}@${repo_url#http://}"
        elif [[ "$repo_url" == https://* ]]; then
            echo "https://${username}:${password}@${repo_url#https://}"
        fi
    else
        echo "$repo_url"
    fi
}

# === 确定目标分支 ===
determine_target_branch() {
    local repo_url="$1"
    local username="$2"
    local password="$3"
    local branch_name="$4"
    
    if [[ -n "$branch_name" ]]; then
        echo "$branch_name"
    else
        # 检测远程仓库的默认分支
        local default_branch=$(get_remote_default_branch "$repo_url" "$username" "$password")
        if [[ -n "$default_branch" ]]; then
            echo "$default_branch"
        else
            echo "main"  # 默认回退到main分支
        fi
    fi
}

# === Git拉取代码函数（重构版本）===
git_pull_code() {
    local repo_url="$1"
    local username="$2"
    local password="$3"
    local target_dir="$4"
    local branch_name="$5"
    
    echo "🔄 Pulling code from $repo_url to $target_dir"
    log_info "Starting git pull from $repo_url to $target_dir"
    
    # 统一决定操作类型和准备目录
    local operation=""
    if [[ -d "$target_dir/.git" ]]; then
        operation="pull"
        echo "📂 Repository exists, pulling latest changes..."
        log_info "Repository exists, pulling latest changes"
    else
        operation="clone"
        echo "📥 Cloning repository..."
        log_info "Cloning repository to $target_dir"
        
        # 如果目录存在但不是git仓库，需要清理
        if [[ -d "$target_dir" ]]; then
            echo "🗑️ Directory exists but is not a git repository, cleaning..."
            log_info "Directory exists but is not a git repository, cleaning: $target_dir"
            rm -rf "$target_dir"
        fi
        mkdir -p "$target_dir"
    fi
    
    # 统一处理分支检测
    local target_branch=$(determine_target_branch "$repo_url" "$username" "$password" "$branch_name")
    if [[ -z "$branch_name" ]]; then
        if [[ -n "$target_branch" && "$target_branch" != "main" ]]; then
            log_info "Detected remote default branch: $target_branch"
        else
            log_info "Using default branch: $target_branch"
        fi
    fi
    
    # 统一处理认证URL
    local auth_url=$(build_auth_url "$repo_url" "$username" "$password")
    
    # 执行相应操作
    local git_result=0
    if [[ "$operation" == "pull" ]]; then
        cd "$target_dir" || { log_error "Failed to cd to $target_dir"; return 1; }
        log_info "git pull $auth_url $target_branch"
        git pull "$auth_url" "$target_branch" 2>> "$LOG_FILE"
        git_result=$?
    else
        if [[ "$target_branch" != "main" ]]; then
            log_info "git clone -b $target_branch $auth_url $target_dir"
            git clone -b "$target_branch" "$auth_url" "$target_dir" 2>> "$LOG_FILE"
        else
            log_info "git clone $auth_url $target_dir"
            git clone "$auth_url" "$target_dir" 2>> "$LOG_FILE"
        fi
        git_result=$?
    fi
    
    # 检查结果
    if [[ $git_result -eq 0 ]]; then
        echo "✅ Git $operation succeeded"
        log_info "Git $operation succeeded for $repo_url"
        return 0
    else
        echo "❌ Git $operation failed"
        log_error "Git $operation failed for $repo_url"
        echo "Error details:"
        tail -n 10 "$LOG_FILE" | grep -E "(error|failed|Error|Failed)"
        return 1
    fi
}

# === 新的多仓库拉取功能 ===
# 拉取单个子项目
git_pull_subproject() {
    local subproject=$1
    local branch_name="$2"  # 新增分支参数
    local git_url=$(get_git_url "$subproject")
    local local_path=$(get_local_path "$subproject")
    local target_dir="${WORKSPACE%/}/$local_path"
    
    if [[ -z "$git_url" ]]; then
        echo "❌ Error: Git URL not found for subproject: $subproject"
        log_error "Git URL not found for subproject: $subproject"
        return 1
    fi
    
    echo "🔄 Pulling $subproject from $git_url to $target_dir"
    log_info "Pulling $subproject from $git_url to $target_dir (branch: ${branch_name:-auto-detect})"
    
    if git_pull_code "$git_url" "$GIT_USERNAME" "$GIT_PASSWORD" "$target_dir" "$branch_name"; then
        echo "✅ Successfully pulled $subproject"
        log_info "Successfully pulled $subproject"
        return 0
    else
        echo "❌ Failed to pull $subproject"
        log_error "Failed to pull $subproject"
        return 1
    fi
}

# 批量拉取所有子项目
git_pull_all_subprojects() {
    local branch_name="$1"  # 新增分支参数
    
    echo "🔄 Pulling all subprojects..."
    log_info "Starting to pull all subprojects (branch: ${branch_name:-auto-detect})"
    
    local failed_count=0
    local total_count=0
    
    for subproject in "${!SUBPROJECTS[@]}"; do
        ((total_count++))
        echo "📦 Processing $subproject ($total_count/${#SUBPROJECTS[@]})"
        
        if git_pull_subproject "$subproject" "$branch_name"; then
            echo "✅ $subproject"
        else
            echo "❌ $subproject"
            ((failed_count++))
        fi
        echo "---"
    done
    
    echo "📊 Pull completed: $((total_count - failed_count))/$total_count succeeded"
    log_info "Pull completed: $((total_count - failed_count))/$total_count succeeded"
    
    if [[ $failed_count -eq 0 ]]; then
        echo "🎉 All subprojects pulled successfully!"
        return 0
    else
        echo "⚠️ Some subprojects failed to pull. Check log for details: $LOG_FILE"
        return 1
    fi
}

# 选择性拉取子项目
git_pull_specific_subproject() {
    local branch_name="$1"  # 新增分支参数
    
    echo "Available subprojects:"
    local subprojects=()
    local i=1
    
    for subproject in "${!SUBPROJECTS[@]}"; do
        echo "$i. $subproject ($(get_git_url "$subproject"))"
        subprojects+=("$subproject")
        ((i++))
    done
    
    read -p "Enter the subproject number to pull (or 0 to cancel): " subproject_number
    
    if [[ $subproject_number -eq 0 ]]; then
        echo "❌ Cancelled"
        return 0
    elif [[ $subproject_number -ge 1 && $subproject_number -le ${#subprojects[@]} ]]; then
        local selected_subproject=${subprojects[$((subproject_number-1))]}
        echo "Selected subproject: $selected_subproject"
        git_pull_subproject "$selected_subproject" "$branch_name"
    else
        echo "❌ Invalid subproject number: $subproject_number"
        return 1
    fi
}