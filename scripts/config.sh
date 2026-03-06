#!/bin/bash

# === 全局变量定义 ===
WORKSPACE="${WORKSPACE:-/path/to/your/workspace/}"
BASE_REPO="${BASE_REPO:-your-registry.com}"
BASE_REPO_USER=your-username
BASE_REPO_PASS=your-password
REPO_CREDENTIALS="${REPO_CREDENTIALS:-$BASE_REPO_USER:$BASE_REPO_PASS}"
INSTALL_NS="${INSTALL_NS:-your-namespace}"
build_tools="buildah"

GIT_REPO_URL="${GIT_REPO_URL:-ssh://git@your-git-server.com:port}"
GIT_USERNAME="${GIT_USERNAME:-your-git-username}"
GIT_PASSWORD="${GIT_PASSWORD:-your-git-password}"
GIT_BRANCH="${GIT_BRANCH:-}"
sync_code=${sync_code:-true} 

${build_tools} login -u ${BASE_REPO_USER} -p ${BASE_REPO_PASS} ${BASE_REPO} > /dev/null 2>&1

# === 镜像复制相关变量 ===
# 源仓库配置
SOURCE_REGISTRY="${SOURCE_REGISTRY:-higress-registry.cn-hangzhou.cr.aliyuncs.com}"
#SOURCE_CREDENTIALS="${SOURCE_CREDENTIALS:-admin:passw0rd}"

# === 日志文件定义 ===
workdir=`pwd`
LOG_DIR="${workdir}/logs"
LOG_FILE="$LOG_DIR/build_deploy_$(date +%Y%m%d_%H%M%S).log"
mkdir -p "$LOG_DIR"

# === 检查是否是 root 用户，如果不是则使用 sudo ===
SUDO=''
if (( EUID != 0 )); then
    SUDO='sudo'
fi

# === 检查必要命令是否存在 ===
for cmd in $build_tools kubectl; do
    if ! command -v $cmd &> /dev/null; then
        log_error "$cmd is not installed or not in PATH"
        echo "Error: $cmd is not installed or not in PATH."
        exit 1
    fi
done

# === 子项目信息：GitURL ===
declare -A SUBPROJECTS=(
    ["project-name-1"]="${GIT_REPO_URL}/your-org/project-name-1.git"
    ["project-name-2"]="${GIT_REPO_URL}/your-org/project-name-2.git"
    ["project-name-3"]="${GIT_REPO_URL}/your-org/project-name-3.git"
    ["project-name-4"]="${GIT_REPO_URL}/your-org/project-name-4.git"
    ["project-name-5"]="${GIT_REPO_URL}/your-org/project-name-5.git"
    ["project-name-6"]="${GIT_REPO_URL}/your-org/project-name-6.git"
)