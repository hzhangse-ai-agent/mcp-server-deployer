#!/bin/bash

# === 部署单个子项目的核心逻辑 ===
deploy_single_subproject() {
    local subproject=$1
    local git_url=$(get_git_url "$subproject")
    local local_path=$(get_local_path "$subproject")
    local image_name=$(get_image_name "$subproject")
    # 避免WORKSPACE结尾斜杠导致的双斜杠问题
    local dir="${WORKSPACE%/}/$local_path"
    local result_var="result"

    if [[ -z "$git_url" ]]; then
        log_error "Unknown subproject: $subproject"
        echo "❌ Error: Unknown subproject: $subproject"
        return 1
    fi

    log_info "🚀 Deploying subproject: $subproject from $dir"

    # 检查是否有 Dockerfile
    # local has_dockerfile=false
    # if [[ -f "$dir/Dockerfile" ]]; then
    #     has_dockerfile=true
    # else
    #     # 递归查找 Dockerfile
    #     local dockerfile_dir=$(find "$dir" -name "Dockerfile" -printf "%h\n" | head -1)
    #     if [[ -n "$dockerfile_dir" ]]; then
    #         has_dockerfile=true
    #     fi
    # fi

    local image_tag=""
    
    if build_image "$subproject" "$image_name" "$result_var"; then
        image_tag="${!result_var}"
        log_info "✅ Image built successfully: $image_tag"
    else
        log_error "❌ Image build failed for $subproject"
        echo "❌ Error: Image build failed for $subproject"
        return 1
    fi

    # 部署 k8s 资源
    local k8s_dir="$dir/k8s"
    local k8s_apply_dir="$dir/k8s_apply"
    
    # 使用通用函数进行部署（已包含 patch 处理）
    if deploy_k8s_component "$k8s_dir" "$k8s_apply_dir" "$subproject" "$image_name" "$image_tag" "$subproject"; then
        if [[ "$has_dockerfile" == "true" ]]; then
            log_info "🎉 Subproject fully deployed: $subproject (with new image)"
            echo "✅ Subproject fully deployed: $subproject (with new image)"
        else
            log_info "🎉 Subproject k8s resources deployed: $subproject (no image build)"
            echo "✅ Subproject k8s resources deployed: $subproject (no image build)"
        fi
        return 0
    else
        log_error "❌ Failed to deploy k8s resources for: $subproject"
        return 1
    fi
}

# === 部署子项目（关键：失败立即中止）===
deploy_subproject() {
    local subproject=$1
    deploy_single_subproject "$subproject"
}

# === 部署模块（核心函数）===
deploy_module() {
    local module_name=$1
    
    # 验证模块是否存在
    local modules=($(get_all_modules))
    local found=false
    
    for module in "${modules[@]}"; do
        if [[ "$module" == "$module_name" ]]; then
            found=true
            break
        fi
    done
    
    if [[ "$found" == false ]]; then
        echo "❌ Module not found: $module_name"
        log_error "Module not found: $module_name"
        return 1
    fi
    
    log_info "Starting deployment for module: $module_name"
    echo "🚀 Starting deployment for module: $module_name"
    
    # 获取该模块下的所有子项目并部署
    local module_subprojects=($(get_subprojects_by_module "$module_name"))
    
    if [[ ${#module_subprojects[@]} -eq 0 ]]; then
        echo "❌ No subprojects found for module: $module_name"
        log_error "No subprojects found for module: $module_name"
        return 1
    fi
    
    echo "Found ${#module_subprojects[@]} subprojects in module '$module_name':"
    printf ' - %s\n' "${module_subprojects[@]}"
    
    local failed_count=0
    local total_count=0
    
    for subproject in "${module_subprojects[@]}"; do
        ((total_count++))
        echo "📦 Deploying $subproject ($total_count/${#module_subprojects[@]})"
        log_info "Deploying subproject: $subproject ($total_count/${#module_subprojects[@]})"
        
        if deploy_single_subproject "$subproject"; then
            echo "✅ $subproject deployed successfully"
            log_info "Successfully deployed subproject: $subproject"
        else
            echo "❌ $subproject deployment failed"
            log_error "Failed to deploy subproject: $subproject"
            ((failed_count++))
        fi
        echo "---"
    done
    
    echo "📊 Module deployment completed: $((total_count - failed_count))/$total_count succeeded"
    log_info "Module deployment completed for '$module_name': $((total_count - failed_count))/$total_count succeeded"
    
    if [[ $failed_count -eq 0 ]]; then
        echo "✅ Module '$module_name' deployed successfully"
        log_info "Module '$module_name' deployed successfully"
        return 0
    else
        echo "❌ Module '$module_name' deployment failed"
        log_error "Module '$module_name' deployment failed"
        return 1
    fi
}

# === 部署模块（通过序号选择）===
deploy_module_by_number() {
    echo "Available modules:"
    local modules=($(get_all_modules))
    local i=1
    
    for module in "${modules[@]}"; do
        echo "$i. $module"
        ((i++))
    done

    read -p "Enter the module number to deploy: " module_number
    if [[ $module_number -ge 1 && $module_number -le ${#modules[@]} ]]; then
        local selected_module=${modules[$((module_number-1))]}
        echo "Selected module: $selected_module"
        log_info "Selected module for deployment: $selected_module"
        
        # 调用核心函数执行部署
        deploy_module "$selected_module"
    else
        echo "❌ Invalid module number: $module_number"
        log_error "Invalid module number selected: $module_number"
        return 1
    fi
}

# === 部署子项目（通过序号选择）===
deploy_subproject_by_number() {
    echo "Available subprojects:"
    local subprojects=()
    local i=1
    for subproject in "${!SUBPROJECTS[@]}"; do
        echo "$i. $subproject"
        subprojects+=("$subproject")
        ((i++))
    done

    read -p "Enter the subproject number to deploy: " subproject_number
    if [[ $subproject_number -ge 1 && $subproject_number -le ${#subprojects[@]} ]]; then
        local selected_subproject=${subprojects[$((subproject_number-1))]}
        echo "Selected subproject: $selected_subproject"
        deploy_subproject "$selected_subproject"
    else
        echo "❌ Invalid subproject number: $subproject_number"
    fi
}

# === K8s 通用工具函数 ===

# 准备 k8s_apply 目录（复制文件并替换变量）
# 参数: $1 - 源目录路径, $2 - 目标目录路径
prepare_k8s_apply_dir() {
    local source_dir="$1"
    local target_dir="$2"
    
    log_info "📁 Preparing k8s_apply directory: $target_dir from $source_dir"
    
    # 检查源目录是否存在
    if [[ ! -d "$source_dir" ]]; then
        log_error "❌ Source directory not found: $source_dir"
        echo "❌ Error: Source directory not found: $source_dir"
        return 1
    fi
    
    # 检查目标目录是否存在，如果存在则删除
    if [[ -d "$target_dir" ]]; then
        log_info "🗑️ Removing existing k8s_apply directory: $target_dir"
        echo "Removing existing k8s_apply directory: $target_dir"
        rm -rf "$target_dir"
        if [[ $? -ne 0 ]]; then
            log_error "❌ Failed to remove existing directory: $target_dir"
            echo "❌ Error: Failed to remove existing directory: $target_dir"
            return 1
        fi
    fi
    
    # 创建目标目录
    mkdir -p "$target_dir"
    
    # 复制文件
    log_info "📋 Copying configuration files from $source_dir to $target_dir"
    cp -r "$source_dir"/* "$target_dir/"
    
    if [[ $? -ne 0 ]]; then
        log_error "❌ Failed to copy configuration files"
        echo "❌ Error: Failed to copy configuration files"
        return 1
    fi
    
    # 替换所有 yaml 文件中的脚本变量
    log_info "🔧 Replacing script variables in configuration files"
    find "$target_dir" -name "*.yaml" -o -name "*.yml" | while read -r file; do
        replace_script_vars "$file"
        if [[ $? -ne 0 ]]; then
            log_error "❌ Failed to replace script variables in file: $file"
            echo "❌ Error: Failed to replace script variables in file: $file"
            return 1
        fi
    done
    
    log_info "✅ k8s_apply directory prepared successfully: $target_dir"
    return 0
}

# 更新部署文件中的镜像标签
# 参数: $1 - k8s_apply 目录路径, $2 - 镜像名称, $3 - 镜像标签, $4 - 子项目名称
update_deployment_image() {
    local k8s_apply_dir="$1"
    local image_name="$2"
    local image_tag="$3"
    local subproject="$4"
    
    # 只在 deployments.yaml 文件中更新镜像标签
    local deployment_file="$k8s_apply_dir/deployments.yaml"
    if [[ -f "$deployment_file" ]]; then
        log_info "🏷️ Updating image in deployment file: $deployment_file with tag: $image_tag"
        update_deployment_file "$deployment_file" "$image_name" "$image_tag" "$subproject"
        if [[ $? -ne 0 ]]; then
            log_error "❌ Failed to update deployment file: $deployment_file"
            echo "❌ Error: Failed to update deployment file: $deployment_file"
            return 1
        fi
    else
        log_info "🟡 No deployment file found: $deployment_file"
    fi
    
    return 0
}

# 应用 k8s 配置
# 参数: $1 - k8s_apply 目录路径, $2 - 组件名称（用于日志）
apply_k8s_config() {
    local k8s_apply_dir="$1"
    local component_name="$2"
    
    if [[ ! -d "$k8s_apply_dir" ]]; then
        log_error "❌ k8s_apply directory not found: $k8s_apply_dir"
        echo "❌ Error: k8s_apply directory not found: $k8s_apply_dir"
        return 1
    fi
    
    log_info "📍 About to run: kubectl apply --server-side --force-conflicts -f \"$k8s_apply_dir\""
    echo "About to run: kubectl apply --server-side --force-conflicts -f \"$k8s_apply_dir\""
    
    if kubectl apply --server-side --force-conflicts -f "$k8s_apply_dir"; then
        log_info "✅ $component_name configuration applied successfully"
        echo "✅ $component_name configuration applied successfully"
        return 0
    else
        log_error "❌ Failed to apply $component_name configuration"
        echo "❌ Error: Failed to apply $component_name configuration"
        return 1
    fi
}

# 检查 patch 是否已经应用
# 智能过滤并应用patch
# 参数: $1 - 资源名称, $2 - 资源实例, $3 - 命名空间, $4 - patch 文件路径
apply_filtered_patch() {
    local resource_name="$1"
    local resource_instance="$2"
    local namespace="$3"
    local patch_file="$4"
    
    # 获取当前资源的配置
    local current_config=$(kubectl get "$resource_name" "$resource_instance" -n "$namespace" -o json 2>/dev/null)
    
    if [[ $? -ne 0 ]]; then
        log_info "🔍 Resource $resource_name/$resource_instance not found in namespace $namespace, applying original patch"
        # 执行 kubectl patch 命令
        if kubectl patch "$resource_name" "$resource_instance" -n "$namespace" --type=json -p "$(cat "$patch_file")" 2>&1 | tee -a "$LOG_FILE"; then
            log_info "✅ Successfully applied patch: $patch_file"
            return 0
        else
            log_error "❌ Failed to apply patch: $patch_file"
            return 1
        fi
    fi
    
    # 读取 patch 内容
    local patch_content=$(cat "$patch_file")
    local patch_length=$(echo "$patch_content" | jq '. | length')
    local operations_to_apply=()
    
    for ((i=0; i<patch_length; i++)); do
        local op=$(echo "$patch_content" | jq -r ".[$i].op")
        local path=$(echo "$patch_content" | jq -r ".[$i].path")
        local value=$(echo "$patch_content" | jq ".[$i].value")
        
        if [[ "$op" == "add" && "$path" =~ ^/.+/-$ ]]; then
            # 提取数组路径
            local array_path="${path%/-}"
            local jq_path=".$(echo "$array_path" | sed 's/^\///' | sed 's/\//\./g')"
            
            # 生成匹配条件
            local conditions=$(echo "$value" | jq -r 'to_entries | map(".\(.key) == \(.value | @json)") | join(" and ")')
            
            # 检查元素是否已存在
            local match_result=$(echo "$current_config" | jq -r "$jq_path | map(select($conditions)) | length > 0" 2>/dev/null)
            
            if [[ "$match_result" == "true" ]]; then
                local element_desc=$(echo "$value" | jq -r 'if .name then .name elif .key then .key else "element" end')
                local element_content=$(echo "$value" | jq -c '.')
                log_info "⏭️  SKIP: Element '$element_desc' already exists in $array_path"
                log_info "      Content: $element_content"
            else
                local element_desc=$(echo "$value" | jq -r 'if .name then .name elif .key then .key else "element" end')
                local element_content=$(echo "$value" | jq -c '.')
                log_info "➕  ADD: Element '$element_desc' will be added to $array_path"
                log_info "      Content: $element_content"
                # 将操作添加到待应用列表
                operations_to_apply+=("$(echo "$patch_content" | jq ".[$i]")")
            fi
        else
            # 非add操作，直接添加
            log_info "🔍 Non-add operation $op on $path, will apply"
            operations_to_apply+=("$(echo "$patch_content" | jq ".[$i]")")
        fi
    done
    
    # 应用过滤后的操作
    if [[ ${#operations_to_apply[@]} -gt 0 ]]; then
        local filtered_patch=$(printf '%s\n' "${operations_to_apply[@]}" | jq -s '.')
        local elements_to_add=$(echo "$filtered_patch" | jq -r '.[] | .value | if .name then .name elif .key then .key else "element" end' | tr '\n' ', ' | sed 's/,$//')
        
        log_info "🔧 Adding ${#operations_to_apply[@]} elements: $elements_to_add"
        
        # 执行 kubectl patch 命令
        if kubectl patch "$resource_name" "$resource_instance" -n "$namespace" --type=json -p "$filtered_patch" 2>&1 | tee -a "$LOG_FILE"; then
            log_info "✅ Successfully added elements: $elements_to_add to $resource_name/$resource_instance"
            return 0
        else
            log_error "❌ Failed to add elements: $elements_to_add to $resource_name/$resource_instance"
            return 1
        fi
    else
        log_info "✅ All elements already exist in $resource_name/$resource_instance, no changes needed"
        return 0
    fi
}

# 应用 k8s patch 文件
# 参数: $1 - k8s_apply 目录路径, $2 - 组件名称（用于日志）
apply_k8s_patches() {
    local k8s_apply_dir="$1"
    local component_name="$2"
    
    if [[ ! -d "$k8s_apply_dir" ]]; then
        log_error "❌ k8s_apply directory not found: $k8s_apply_dir"
        echo "❌ Error: k8s_apply directory not found: $k8s_apply_dir"
        return 1
    fi
    
    # 查找所有 .patch 文件
    local patch_files=($(find "$k8s_apply_dir" -name "*.patch" -type f))
    
    if [[ ${#patch_files[@]} -eq 0 ]]; then
        log_info "🟡 No patch files found in $k8s_apply_dir"
        return 0
    fi
    
    log_info "🔧 Found ${#patch_files[@]} patch file(s) in $k8s_apply_dir"
    
    local failed_count=0
    local skipped_count=0
    
    for patch_file in "${patch_files[@]}"; do
        # 解析文件名: resource.name.namespace.patch
        local basename=$(basename "$patch_file" .patch)
        
        # 使用 . 作为分隔符分割文件名
        #if [[ "$basename" =~ ^(.+)\.(.+)\.(.+)$ ]]; then
        IFS='.' read -ra parts <<< "$basename"
        if [[ ${#parts[@]} -eq 3 ]]; then
            #local resource_name="${BASH_REMATCH[1]}"
            #local resource_instance="${BASH_REMATCH[2]}"
            #local namespace="${BASH_REMATCH[3]}"
            local resource_name="${parts[0]}"
            local resource_instance="${parts[1]}"
            local namespace="${parts[2]}"
            
            
            # 智能应用patch（自动过滤已存在的元素）
            log_info "🔧 Applying patch: $patch_file (resource: $resource_name, instance: $resource_instance, namespace: $namespace)"
            echo "Applying patch: $patch_file (resource: $resource_name, instance: $resource_instance, namespace: $namespace)"
            
            if apply_filtered_patch "$resource_name" "$resource_instance" "$namespace" "$patch_file"; then
                echo "✅ Successfully applied patch: $patch_file"
            else
                echo "❌ Error: Failed to apply patch: $patch_file"
                ((failed_count++))
            fi
        else
            log_error "❌ Invalid patch file name format: $basename (expected: resource.name.namespace.patch)"
            echo "❌ Error: Invalid patch file name format: $basename"
            ((failed_count++))
        fi
        echo "---"
    done
    
    if [[ $failed_count -eq 0 ]]; then
        if [[ $skipped_count -gt 0 ]]; then
            log_info "✅ All patches processed successfully for $component_name (${skipped_count} skipped, already applied)"
            echo "✅ All patches processed successfully for $component_name (${skipped_count} skipped, already applied)"
        else
            log_info "✅ All patches applied successfully for $component_name"
            echo "✅ All patches applied successfully for $component_name"
        fi
        return 0
    else
        log_error "❌ Some patches failed for $component_name: $failed_count/${#patch_files[@]}"
        echo "❌ Error: Some patches failed for $component_name: $failed_count/${#patch_files[@]}"
        return 1
    fi
}

# === 通用 K8s 组件部署函数 ===
# 参数: $1 - k8s 目录路径, $2 - k8s_apply 目录路径, $3 - 子项目名称, $4 - 镜像名称, $5 - 镜像标签, $6 - 组件名称（用于日志）
deploy_k8s_component() {
    local k8s_dir="$1"
    local k8s_apply_dir="$2"
    local subproject="$3"
    local image_name="$4"
    local image_tag="$5"
    local component_name="$6"
    
    # 检查 k8s 目录是否存在
    if [[ ! -d "$k8s_dir" ]]; then
        log_info "🟡 No k8s directory found for $component_name, skipping deployment"
        echo "🟡 No k8s directory found for $component_name, skipping deployment"
        return 0
    fi
    
    log_info "🚀 Deploying k8s resources for $component_name"
    echo "🚀 Deploying k8s resources for $component_name"
    
    # 准备 k8s_apply 目录
    if ! prepare_k8s_apply_dir "$k8s_dir" "$k8s_apply_dir"; then
        log_error "❌ Failed to prepare k8s_apply directory for $component_name"
        echo "❌ Error: Failed to prepare k8s_apply directory for $component_name"
        return 1
    fi
    
    # 更新镜像标签（如果有镜像标签）
    if [[ -n "$image_tag" ]]; then
        if ! update_deployment_image "$k8s_apply_dir" "$image_name" "$image_tag" "$subproject"; then
            log_error "❌ Failed to update deployment image for $component_name"
            echo "❌ Error: Failed to update deployment image for $component_name"
            return 1
        fi
    fi
    
    # 应用 k8s 配置
    if ! apply_k8s_config "$k8s_apply_dir" "$component_name"; then
        log_error "❌ Failed to apply k8s config for $component_name"
        echo "❌ Error: Failed to apply k8s config for $component_name"
        return 1
    fi
    
    # 应用 patch 文件
    if ! apply_k8s_patches "$k8s_apply_dir" "$component_name"; then
        log_error "❌ Failed to apply patches for $component_name"
        echo "❌ Error: Failed to apply patches for $component_name"
        return 1
    fi
    
    log_info "✅ K8s deployment completed for $component_name"
    echo "✅ K8s deployment completed for $component_name"
    return 0
}