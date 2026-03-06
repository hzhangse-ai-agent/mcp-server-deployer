#!/bin/bash


SCRIPT_DIR=$(pwd)


# === 加载所有子脚本 ===
source "${SCRIPT_DIR}/scripts/config.sh"
source "${SCRIPT_DIR}/scripts/utils.sh"
source "${SCRIPT_DIR}/scripts/git.sh"
source "${SCRIPT_DIR}/scripts/build-image.sh"
source "${SCRIPT_DIR}/scripts/deploy.sh"

# 待扫描的文件路径（支持多个文件，用空格分隔）
SCAN_FILES="${SCAN_FILES:-$WORKSPACE/your-org/your-project/k8s/higress/wasmplugins.yaml}"

# URL匹配模式（只匹配真正的镜像URL）
URL_PATTERNS="${URL_PATTERNS:-url:[[:space:]]*oci://}"

# === 扫描并复制 wasmplugin 中的 OCI 镜像 ===
scan_and_copy_wasm_images() {
    local wasmplugin_file="$1"
    
    log_info "🔍 Scanning WasmPlugin file for OCI URLs: $wasmplugin_file"
    
    # 查找所有匹配的URL
    while IFS= read -r line; do
        # 匹配 url: oci://registry/image:tag 格式
        if [[ "$line" =~ ^[[:space:]]*url:[[:space:]]*oci://([^[:space:]]+)[[:space:]]*$ ]]; then
            local oci_url="${BASH_REMATCH[1]}"
            
            # 验证是否是有效的镜像格式（包含/和:）
            if [[ ! "$oci_url" =~ ^.*/.+:.+$ ]]; then
                continue
            fi
            
            # 提取源仓库
            local source_registry=$(echo "$oci_url" | sed 's|/.*||')
            
            # 如果源仓库和目标仓库相同，跳过复制
            if [[ "$source_registry" == "$BASE_REPO" ]]; then
                echo "⏭️ Skipping copy: source and target registry are the same ($source_registry)"
                log_info "Skipping copy for $oci_url - source and target registry are identical"
                continue
            fi
            
            log_info "🔄 Processing oci://$oci_url"
            
            # 构建源镜像和目标镜像的完整路径
            local source_image="docker://$oci_url"
            # 保留完整的镜像路径，只替换仓库部分
            local target_image="docker://$BASE_REPO/$(echo "$oci_url" | sed 's|^[^/]*/||')"
            
            echo "🔄 Copying: $source_image -> $target_image"
            log_info "Copying image: $source_image to $target_image"
            
            # 执行skopeo copy命令
            local skopeo_cmd="skopeo copy --dest-tls-verify=false --dest-creds "$REPO_CREDENTIALS""
            
            # 如果源仓库有认证信息，添加认证参数
            if [[ -n "$SOURCE_CREDENTIALS" && "$SOURCE_CREDENTIALS" != "your-username:your-password" ]]; then
                skopeo_cmd="$skopeo_cmd --src-creds "$SOURCE_CREDENTIALS" --src-tls-verify=false"
            else
                skopeo_cmd="$skopeo_cmd --src-tls-verify=false"
            fi
            
            skopeo_cmd="$skopeo_cmd "$source_image" "$target_image""
            
            if eval "$skopeo_cmd" 2>&1 | tee -a "$LOG_FILE"; then
                echo "✅ Successfully copied: $oci_url"
                log_info "Successfully copied image: $oci_url"
                
                # 更新文件中的OCI地址
                local target_oci_url="$BASE_REPO/$(echo "$oci_url" | sed 's|^[^/]*/||')"
                log_info "📝 Updating OCI URL in file: $oci_url -> $target_oci_url"
                
                # 使用sed替换文件中的URL
                sed -i "s|oci://$oci_url|oci://$target_oci_url|g" "$wasmplugin_file"
                
                if [[ $? -eq 0 ]]; then
                    log_info "✅ Successfully updated OCI URL in file"
                    echo "✅ Successfully updated OCI URL in file"
                else
                    log_error "❌ Failed to update OCI URL in file"
                    echo "❌ Failed to update OCI URL in file"
                    return 1
                fi
            else
                echo "❌ Failed to copy: $oci_url"
                log_error "Failed to copy image: $oci_url"
                return 1
            fi
            echo "---"
        fi
    done < "$wasmplugin_file"
    
    return 0
}

# === Higress 配置更新函数 ===
update_higress() {
    local higress_k8s_dir="${WORKSPACE%/}/your-org/your-project/k8s/higress"
    local higress_apply_dir="${WORKSPACE%/}/your-org/your-project/k8s_apply/higress"    
    log_info "🔄 Updating Higress configuration from $higress_k8s_dir"
    
    # 1. 准备 k8s_apply 目录（复制文件并替换变量）
    if ! prepare_k8s_apply_dir "$higress_k8s_dir" "$higress_apply_dir"; then
        return 1
    fi
    
    # 2. 扫描并复制 wasmplugin 中的 OCI 镜像
    local wasmplugin_file="$higress_apply_dir/wasmplugins.yaml"
    if [[ -f "$wasmplugin_file" ]]; then
        log_info "🔍 Processing WasmPlugin file: $wasmplugin_file"
        if ! scan_and_copy_wasm_images "$wasmplugin_file"; then
            log_error "❌ Failed to process WasmPlugin images"
            return 1
        fi
    else
        log_info "🟡 No WasmPlugin file found: $wasmplugin_file"
    fi
    
    # 3. 应用配置（higress 不需要更新镜像标签）
    if ! apply_k8s_config "$higress_apply_dir" "Higress"; then
        return 1
    fi
    
    apply_k8s_patches "$higress_apply_dir" "higress-gateway-service"
    # # 4. 重启 higress-gateway
    # log_info "🔄 Restarting higress-gateway deployment..."
    # echo "Restarting higress-gateway deployment..."
    
    # if kubectl rollout restart deployment/higress-gateway -n "$INSTALL_NS"; then
    #     log_info "✅ higress-gateway restarted successfully"
    #     echo "✅ higress-gateway restarted successfully"
        
    #     # 等待部署完成
    #     log_info "⏳ Waiting for higress-gateway rollout to complete..."
    #     echo "Waiting for higress-gateway rollout to complete..."
        
    #     if kubectl rollout status deployment/higress-gateway -n "$INSTALL_NS" --timeout=300s; then
    #         log_info "✅ higress-gateway rollout completed successfully"
    #         echo "✅ higress-gateway rollout completed successfully"
    #     else
    #         log_error "❌ higress-gateway rollout failed or timed out"
    #         echo "❌ Error: higress-gateway rollout failed or timed out"
    #         return 1
    #     fi
    # else
    #     log_error "❌ Failed to restart higress-gateway"
    #     echo "❌ Error: Failed to restart higress-gateway"
    #     return 1
    # fi
    
    log_info "✅ Higress configuration updated successfully"
    return 0
}


# === 复制镜像到目标仓库（通用版本）===
copy_registry_images() {
    echo "🔄 Copying images to target registry..."
    log_info "Starting to copy images with configuration:"
    log_info "  Source registry: $SOURCE_REGISTRY"
    log_info "  Target registry: $BASE_REPO"
    log_info "  Scan files: $SCAN_FILES"
    log_info "  URL patterns: $URL_PATTERNS"
    
    local failed_count=0
    local total_count=0
    
    # 处理每个文件
    for file_path in $SCAN_FILES; do
        if [[ ! -f "$file_path" ]]; then
            echo "⚠️ File not found: $file_path"
            log_error "File not found: $file_path"
            continue
        fi
        
        echo "📄 Scanning file: $file_path"
        log_info "Scanning file: $file_path"
        
        # 查找所有匹配的URL
        while IFS= read -r line; do
            # 匹配 url: oci://registry/image:tag 格式
            if [[ "$line" =~ ^[[:space:]]*url:[[:space:]]*oci://([^[:space:]]+)[[:space:]]*$ ]]; then
                local oci_url="${BASH_REMATCH[1]}"
                
                # 验证是否是有效的镜像格式（包含/和:）
                if [[ ! "$oci_url" =~ ^.*/.+:.+$ ]]; then
                    continue
                fi
                
                # 提取源仓库
                local source_registry=$(echo "$oci_url" | sed 's|/.*||')
                
                # 如果源仓库和目标仓库相同，跳过复制
                if [[ "$source_registry" == "$BASE_REPO" ]]; then
                    echo "⏭️ Skipping copy: source and target registry are the same ($source_registry)"
                    log_info "Skipping copy for $oci_url - source and target registry are identical"
                    continue
                fi
                
                ((total_count++))
                
                echo "📦 Processing oci://$oci_url ($total_count)"
                log_info "Processing oci://$oci_url"
                
                # 构建源镜像和目标镜像的完整路径
                local source_image="docker://$oci_url"
                # 保留完整的镜像路径，只替换仓库部分
                local target_image="docker://$BASE_REPO/$(echo "$oci_url" | sed 's|^[^/]*/||')"
                
                echo "🔄 Copying: $source_image -> $target_image"
                log_info "Copying image: $source_image to $target_image"
                
                #skopeo delete $target_image
                # 执行skopeo copy命令
                local skopeo_cmd="skopeo copy --dest-tls-verify=false --dest-creds \"$REPO_CREDENTIALS\""
                
                # 如果源仓库有认证信息，添加认证参数
                if [[ -n "$SOURCE_CREDENTIALS" && "$SOURCE_CREDENTIALS" != "your-username:your-password" ]]; then
                    skopeo_cmd="$skopeo_cmd --src-creds \"$SOURCE_CREDENTIALS\" --src-tls-verify=false"
                else
                    skopeo_cmd="$skopeo_cmd --src-tls-verify=false"
                fi"
                
                skopeo_cmd="$skopeo_cmd \"$source_image\" \"$target_image\""
                
                if eval "$skopeo_cmd" 2>&1 | tee -a "$LOG_FILE"; then
                    echo "✅ Successfully copied: $image_name"
                    log_info "Successfully copied image: $image_name"
                else
                    echo "❌ Failed to copy: $image_name"
                    log_error "Failed to copy image: $image_name"
                    ((failed_count++))
                fi
                echo "---"
            fi
        done < "$file_path"
    done
    
    echo "📊 Copy completed: $((total_count - failed_count))/$total_count succeeded"
    log_info "Images copy completed: $((total_count - failed_count))/$total_count succeeded"
    
    if [[ $failed_count -eq 0 ]]; then
        echo "🎉 All images copied successfully!"
        return 0
    else
        echo "⚠️ Some images failed to copy. Check log for details: $LOG_FILE"
        return 1
    fi
}


update_higress