 #!/bin/bash
c_workdir=$(pwd)/k8s/redis-stack/
#SCRIPT_DIR=$(dirname $(dirname $workdir))
SCRIPT_DIR=$(pwd)
echo $SCRIPT_DIR

# === 加载所有子脚本 ===
source "${SCRIPT_DIR}/scripts/config.sh"
source "${SCRIPT_DIR}/scripts/utils.sh"
source "${SCRIPT_DIR}/scripts/git.sh"
source "${SCRIPT_DIR}/scripts/build-image.sh"
source "${SCRIPT_DIR}/scripts/deploy.sh"

export INSTALL_NS=redis-stack
export PORT=6380




envsubst < $c_workdir/tcp-route-template.yaml > ${c_workdir}/tcp-route.yaml
#sealos run your-registry.com/sealos/redis-stack:v1.0-sealos --env action=install --env install_ns=${INSTALL_NS}

kubectl apply --server-side -f $c_workdir/tcp-route.yaml

apply_k8s_patches $c_workdir "higress-gateway-service"

