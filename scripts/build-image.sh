#!/bin/bash

# === 依赖声明 ===
# 此脚本依赖以下变量（必须在加载前定义）：
# - WORKSPACE: 工作空间路径
# - BASE_REPO: 基础仓库地址
# - GIT_BRANCH: Git分支名称
# - sync_code: 是否同步代码标志
# - GIT_USERNAME: Git用户名
# - GIT_PASSWORD: Git密码
# - LOG_FILE: 日志文件路径
# - build_tools: 构建工具名称
# - REPO_CREDENTIALS: 仓库凭据

# 此脚本依赖以下函数（必须在加载前定义）：
# - get_local_path: 获取本地路径（来自 git.sh）
# - get_module_name: 获取模块名称（来自 git.sh）
# - get_git_url: 获取Git URL（来自 git.sh）
# - determine_target_branch: 确定目标分支（来自 git.sh）
# - build_auth_url: 构建认证URL（来自 git.sh）
# - git_pull_subproject: 拉取子项目代码（来自 git.sh）
# - log_info: 记录信息日志（来自 utils.sh）
# - log_error: 记录错误日志（来自 utils.sh）
# - check_image: 检查镜像是否存在（来自 utils.sh）

# === 构建镜像函数（适配新数据结构）===
build_image() {
    local subproject=$1     # 修改：接收项目名称
    local image_name=$2     # 镜像名
    local result_var_name=$3
    
    # 参数校验
    if [[ -z "$subproject" ]]; then
        echo "❌ Error: subproject argument is empty" >&2
        log_error "build_image: subproject argument is empty"
        return 1
    fi
    if [[ -z "$image_name" ]]; then
        echo "❌ Error: image name argument is empty" >&2
        log_error "build_image: image name argument is empty"
        return 1
    fi
    if [[ -z "$result_var_name" ]]; then
        echo "❌ Error: result variable name not provided" >&2
        log_error "build_image: result variable name not provided"
        return 1
    fi

    # 通过项目名称获取目录路径和模块信息
    local local_path=$(get_local_path "$subproject")
    local module_name=$(get_module_name "$subproject")
    local dir="${WORKSPACE%/}/$local_path"
    # 构建带模块前缀的镜像名
    local full_image_name="$module_name/$image_name"

    # 自动拉取代码,有就pull,没有就clone
    if git_pull_subproject "$subproject" "$GIT_BRANCH"; then
        echo "✅ Code pulled successfully for $subproject"
        log_info "Code pulled successfully for $subproject"
    else
        echo "❌ Failed to pull code for $subproject"
        log_error "Failed to pull code for $subproject"
        eval "$result_var_name='error'"
        return 1
    fi
    

    # 从远程获取分支名和commit ID
    local git_url=$(get_git_url "$subproject")
    local target_branch=$(determine_target_branch "$git_url" "$GIT_USERNAME" "$GIT_PASSWORD" "$GIT_BRANCH")
    local branch_name="$target_branch"
    
    # 获取远程仓库的最新commit ID
    local auth_url=$(build_auth_url "$git_url" "$GIT_USERNAME" "$GIT_PASSWORD")
    local commit_id=$(git ls-remote "$auth_url" "refs/heads/$branch_name" 2>> "$LOG_FILE" | cut -f1 | cut -c1-7)
    
    if [[ -z "$commit_id" ]]; then
        echo "❌ Failed to get remote commit ID for $subproject"
        log_error "Failed to get remote commit ID for $subproject"
        eval "$result_var_name='error'"
        return 1
    fi
    
    # 生成镜像标签：分支名-commit ID
    local image_tag="${branch_name}-${commit_id}"
    local image_full="$BASE_REPO/$full_image_name:$image_tag"
    local latest_full="$BASE_REPO/$full_image_name:latest"

    echo "📦 Building image: $image_full ..."

    # 检查镜像状态（远程和本地）
    check_image "$image_full"
    local check_result=$?
    
    case $check_result in
        0)
            echo "⏭️ Image already exists in remote registry, skipping all operations: $image_full"
            log_info "Remote image exists, skipping all operations: $image_full"
            eval "$result_var_name='$image_tag'"
            return 0
            ;;
        1)
            echo "📦 Local image exists, skipping build, proceeding with push: $image_full"
            log_info "Local image exists, skipping build: $image_full"
            # 跳过构建，直接进行推送操作
            ;;
        2)
            echo "🔨 Image not found locally or remotely, starting build: $image_full"
            log_info "Starting build for image: $image_full in $dir"
            
            # 使用大括号 { } 替代子 shell ()，避免 return 失效
            {
                cd "$dir" || { echo "❌ Failed to enter directory: $dir" >&2; log_error "Failed to cd to $dir"; return 1; }

                if [[ ! -f Dockerfile ]]; then
                    echo "❌ No Dockerfile found in $dir" >&2
                    log_error "No Dockerfile in $dir"
                    return 1
                fi

                log_info "Building image: $image_full"
                # 使用tee命令：既写日志文件，又输出到stdout，同时保留错误码
                $build_tools build --tls-verify=false  --net host -t "$image_full" . 2>&1 | tee -a "$LOG_FILE"
                local build_result=${PIPESTATUS[0]}
                if [[ $build_result -eq 0 ]]; then
                    echo "✅ Build succeeded: $image_full"
                    log_info "Build succeeded: $image_full"
                else
                    echo "❌ Build failed: $image_full" >&2
                    log_error "Build failed: $image_full"
                    return 1
                fi
            } || {
                # 外层捕获大括号内的失败
                log_error "Build process failed for $dir"
                eval "$result_var_name='error'"
                return 1
            }
            ;;
    esac

    # 推送镜像（无论是新构建的还是本地已存在的）
    log_info "Pushing image: $image_full"
    $build_tools push --tls-verify=false --creds=${REPO_CREDENTIALS} "$image_full" 2>&1 | tee -a "$LOG_FILE"
    local push_result=${PIPESTATUS[0]}
    if [[ $push_result -eq 0 ]]; then
        echo "✅ Push succeeded: $image_full"
        log_info "Push succeeded: $image_full"
    else
        echo "❌ Push failed: $image_full" >&2
        log_error "Push failed: $image_full"
        return 1
    fi

    # 打 latest 标签
    log_info "Tagging $image_full as $latest_full"
    if $build_tools tag  "$image_full" "$latest_full"; then
        log_info "Pushing latest tag: $latest_full"
        $build_tools push --tls-verify=false --creds=${REPO_CREDENTIALS} "$latest_full" 2>&1 | tee -a "$LOG_FILE"
        local push_latest_result=${PIPESTATUS[0]}
        if [[ $push_latest_result -eq 0 ]]; then
            echo "✅ Push latest succeeded: $latest_full"
            log_info "Push latest succeeded: $latest_full"
        else
            echo "❌ Push latest failed: $latest_full" >&2
            log_error "Push latest failed: $latest_full"
            return 1
        fi
    else
        echo "❌ Failed to tag $image_full as $latest_full" >&2
        log_error "Failed to tag as latest"
        return 1
    fi

    # 仅当所有步骤成功时才设置返回值
    eval "$result_var_name='$image_tag'"
    return 0
}

# === 构建所有镜像（包括代码拉取）===
build_all_images() {
    echo "🔄 Building all images (including code pull)..."
    local failed_count=0
    local total_count=0
    
    for subproject in "${!SUBPROJECTS[@]}"; do
        ((total_count++))
        echo "📦 Processing $subproject ($total_count/${#SUBPROJECTS[@]})"
        
        # 先拉取代码
        if git_pull_subproject "$subproject" "$GIT_BRANCH"; then
            # 拉取成功，构建镜像
            local local_path=$(get_local_path "$subproject")
            local image_name=$(get_image_name "$subproject")
            local dir="${WORKSPACE%/}/$local_path"
            local result_var="result"
            
            # 检查目录是否存在
            if [[ -d "$dir" ]]; then
                # 在子项目目录中查找包含Dockerfile的目录
                local docker_dir=""
                if [[ -f "$dir/Dockerfile" ]]; then
                    docker_dir="$dir"
                else
                    # 递归查找Dockerfile
                    docker_dir=$(find "$dir" -name "Dockerfile" -printf "%h\n" | head -1)
                fi
                
                if [[ -n "$docker_dir" && -f "$docker_dir/Dockerfile" ]]; then
                    if build_image "$subproject" "$image_name" "$result_var"; then
                        local result="${!result_var}"
                        echo "✅ $subproject built and tagged: $result"
                    else
                        echo "❌ $subproject build failed"
                        ((failed_count++))
                    fi
                else
                    echo "⏭️ $subproject - No Dockerfile found, skipping build"
                fi
            else
                echo "❌ $subproject - Directory not found: $dir"
                ((failed_count++))
            fi
        else
            echo "❌ $subproject code pull failed"
            ((failed_count++))
        fi
        echo "---"
    done
    
    echo "📊 Build completed: $((total_count - failed_count))/$total_count succeeded"
    if [[ $failed_count -eq 0 ]]; then
        echo "🎉 All subprojects built successfully!"
        return 0
    else
        echo "⚠️ Some subprojects failed to build. Check log for details: $LOG_FILE"
        return 1
    fi
}